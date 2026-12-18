import { handleSchedule } from "@vercel/schedules";
import { checkAllSystems } from "../../lib/auto-alerts";

// Private: only Vercel's scheduler can run this (schedule "auto-alerts" in vercel.json, every 15 minutes).
// Emails each farmer whose ESP32 sensors have stopped sending readings. Plant risk emails are
// sent right after each Snapshot AI result instead (see /api/plant-data).
export const POST = handleSchedule(async (metadata) => {
  const results = await checkAllSystems();
  console.log(`auto-alerts ${metadata.executionId}:`, JSON.stringify(results));
});
