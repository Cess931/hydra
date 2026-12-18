import { NextResponse } from "next/server";
import { isAdmin } from "../../../lib/admin-auth";
import { OFFLINE_AFTER_MS } from "../../../lib/auto-alerts";
import { cameraAllowed } from "../../../lib/camera-key";
import { listFarmers } from "../../../lib/farmers";
import { latestReading } from "../../../lib/sensor-history";

// Admin Overview "Sensors online": for each farm with ESP32 sensors, when it last sent a reading.
// Same rule as the "Sensors offline" alert: no reading for OFFLINE_AFTER_MS (2 min) = offline.
export async function GET() {
  if (!(await isAdmin())) return NextResponse.json({ error: "Not signed in as admin." }, { status: 401 });
  const farms = (await listFarmers()).filter((f) => cameraAllowed(f.systemId));
  const sensors = await Promise.all(
    farms.map(async (f) => {
      const r = await latestReading(f.systemId);
      const lastSeen = r ? new Date(r.created_at).getTime() : null;
      return { systemId: f.systemId, lastSeen, online: lastSeen !== null && Date.now() - lastSeen < OFFLINE_AFTER_MS };
    }),
  );
  return NextResponse.json({ sensors });
}
