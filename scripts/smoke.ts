// Run with: npm run smoke
// Checks the real Garmin Personal API end to end and prints a short report.
import { unzipSync } from "fflate";
import { Decoder, Stream } from "@garmin/fitsdk";
import { downloadActivityFile, garmin, getTokenInfo, unwrap } from "../src/lib/garmin/client";

const step = (title: string) => console.log(`\n== ${title}`);

async function main() {
  step("Token");
  const { expiresAt, scopes } = await getTokenInfo();
  console.log("expires:", expiresAt.toISOString());
  console.log("scopes:", scopes.join(", "));

  step("User profile (field names only)");
  const profile = await unwrap(garmin().GET("/userprofile-service/userprofile/settings"));
  console.log(Object.keys(profile).join(", "));

  step("Activities, first page");
  const page = await unwrap(
    garmin().GET("/activitylist-service/activities/search/activities", { params: { query: { limit: 5 } } }),
  );
  console.log("returned:", page.length);
  const first = page[0];
  if (!first?.activityId) {
    console.log("No activities found, skipping the FIT checks.");
    return;
  }
  console.log({
    activityId: first.activityId,
    type: first.activityType,
    name: first.activityName,
    distance: first.distance,
    duration: first.duration,
    averageHR: first.averageHR,
    trainingLoad: first.activityTrainingLoad,
  });

  step("Max page size");
  for (const limit of [200, 500, 1000]) {
    const rows = await unwrap(
      garmin().GET("/activitylist-service/activities/search/activities", { params: { query: { limit } } }),
    );
    console.log(`limit=${limit} -> ${rows.length} rows`);
    if (rows.length < limit) break;
  }

  step(`FIT download, activity ${first.activityId}`);
  const zip = await downloadActivityFile(first.activityId);
  const files = unzipSync(zip);
  for (const [name, bytes] of Object.entries(files)) console.log(`${name}: ${bytes.length} bytes`);
  const fitName = Object.keys(files).find((name) => name.toLowerCase().endsWith(".fit"));
  if (!fitName) throw new Error("The zip does not contain a .fit file");

  const decoder = new Decoder(Stream.fromByteArray(files[fitName]));
  console.log("isFIT:", decoder.isFIT(), "integrity:", decoder.checkIntegrity());
  const { messages, errors } = decoder.read();
  console.log("decode errors:", errors.length);
  for (const [kind, rows] of Object.entries(messages)) {
    console.log(`${kind}: ${(rows as unknown[]).length}`);
  }
  const record = messages.recordMesgs?.[Math.floor((messages.recordMesgs?.length ?? 0) / 2)];
  if (record) console.log("record fields:", Object.keys(record).join(", "));
  const session = messages.sessionMesgs?.[0];
  if (session) console.log("session fields:", Object.keys(session).join(", "));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
