// Run with: npm run ai:smoke [-- <activityId>] [-- --model=<name>]
// Writes coach feedback for the latest activity (or the given one) with the configured Ollama
// model and prints it as it streams, with timings. Nothing is saved.
import { streamText } from "ai";
import { aiConfig } from "../src/lib/ai/config";
import { describeAiError } from "../src/lib/ai/errors";
import { activityFeedbackInput } from "../src/lib/ai/feedback";
import { ollamaVersion } from "../src/lib/ai/ollama";
import { activityFeedbackInstructions } from "../src/lib/ai/prompts/activity-feedback";
import { prepareModel } from "../src/lib/ai/provider";
import { listActivities } from "../src/lib/queries/activities";
import { getActivityDetail } from "../src/lib/queries/activity-detail";

const step = (title: string) => console.log(`\n== ${title}`);

async function main() {
  const args = process.argv.slice(2);
  const model = args.find((a) => a.startsWith("--model="))?.slice("--model=".length);
  const id = Number(args.find((a) => /^\d+$/.test(a)));
  const cfg = { ...aiConfig(), ...(model ? { model } : {}) };

  step("Ollama");
  console.log(cfg.baseUrl, "version", await ollamaVersion(cfg.baseUrl));
  const prepared = await prepareModel({}, cfg);
  console.log("model:", prepared.name, "·", prepared.capabilities.join(", "), "· num_ctx", cfg.numCtx);

  const all = listActivities();
  const target = id ? all.find((a) => a.id === id) : all[0];
  if (!target) throw new Error(id ? `Activity ${id} not found` : "No activities yet: run npm run sync first");
  const detail = getActivityDetail(target.id)!;
  const { context } = activityFeedbackInput(detail, { all, language: cfg.language });
  const prompt = JSON.stringify(context);

  step(`Feedback for ${target.id} · ${target.name} · ${target.startLocal}`);
  console.log(`context: ${prompt.length} characters (~${Math.round(prompt.length / 3.5)} tokens)\n`);
  const started = Date.now();
  let firstToken = 0;
  const result = streamText({
    model: prepared.model,
    instructions: activityFeedbackInstructions(cfg.language),
    prompt,
    temperature: 0.4,
  });
  for await (const delta of result.textStream) {
    if (!firstToken) firstToken = Date.now();
    process.stdout.write(delta);
  }
  const usage = await result.usage;
  const tokens = usage.inputTokens ? ` · tokens in ${usage.inputTokens} / out ${usage.outputTokens}` : "";
  step("Timing");
  console.log(
    `first token after ${((firstToken - started) / 1000).toFixed(1)} s (includes loading the model if it was not in memory)`,
  );
  console.log(`total ${((Date.now() - started) / 1000).toFixed(1)} s${tokens}`);
}

main().catch((e) => {
  const info = describeAiError(e);
  console.error(`\n✗ ${info.message}${info.hint ? `\n  ${info.hint}` : ""}`);
  process.exit(1);
});
