// Synthetic FIT files for tests, so no real (personal) recordings live in the repo.
import { Encoder, Profile } from "@garmin/fitsdk";
import type { FileIdMesg, LapMesg, RecordMesg, SessionMesg } from "@garmin/fitsdk";

const DEG_TO_SEMICIRCLE = 2 ** 31 / 180;
export const start = new Date("2026-03-01T08:00:00Z");
const at = (seconds: number) => new Date(start.getTime() + seconds * 1000);

export function buildFit(sport: SessionMesg["sport"]) {
  const encoder = new Encoder();
  const fileId: FileIdMesg = { type: "activity", manufacturer: "development", product: 1, timeCreated: start };
  encoder.onMesg(Profile.MesgNum.FILE_ID, fileId);
  for (let i = 0; i < 5; i++) {
    const record: RecordMesg = {
      timestamp: at(i),
      positionLat: 45.5 * DEG_TO_SEMICIRCLE,
      positionLong: (8.25 + i * 0.001) * DEG_TO_SEMICIRCLE,
      distance: i * 3,
      enhancedSpeed: 3 + i * 0.01,
      enhancedAltitude: 250 + i,
      heartRate: i === 2 ? undefined : 140 + i,
      cadence: 80,
      power: 250,
    };
    encoder.onMesg(Profile.MesgNum.RECORD, record);
  }
  const lap: LapMesg = {
    timestamp: at(5),
    startTime: start,
    totalElapsedTime: 5,
    totalTimerTime: 5,
    totalDistance: 12,
  };
  encoder.onMesg(Profile.MesgNum.LAP, lap);
  const session: SessionMesg = {
    timestamp: at(5),
    startTime: start,
    sport,
    totalElapsedTime: 5,
    totalTimerTime: 5,
    totalDistance: 12,
    firstLapIndex: 0,
    numLaps: 1,
  };
  encoder.onMesg(Profile.MesgNum.SESSION, session);
  return encoder.close();
}
