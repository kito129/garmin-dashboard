import { generateText } from "ai";
import { aiConfig } from "@/lib/ai/config";
import { aiErrorResponse, route } from "@/app/api/_lib/http";
import { prepareModel } from "@/lib/ai/provider";

// A short round trip through the configured model. The first call after a while also measures
// how long Ollama takes to load the model into memory.
export const POST = route(async () => {
  const started = Date.now();
  const name = aiConfig().model;
  try {
    const { model } = await prepareModel();
    // No small maxOutputTokens: reasoning models spend it thinking and then return no text.
    const result = await generateText({
      model,
      prompt: "In one short sentence, tell an athlete you are ready to review their training.",
    });
    return Response.json({ model: name, ms: Date.now() - started, text: result.text.trim() });
  } catch (e) {
    return aiErrorResponse(e, name);
  }
});
