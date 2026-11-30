import { NextResponse } from "next/server";
import { findBySystemId } from "../../lib/farmers";

// The DroidCam phone the admin assigned to this farmer's system
export async function GET(request: Request) {
  const systemId = new URL(request.url).searchParams.get("systemId") ?? "";
  const farmer = systemId ? await findBySystemId(systemId) : null;
  if (!farmer?.cameraHost) return NextResponse.json({ camera: null });
  return NextResponse.json({
    camera: { host: farmer.cameraHost, port: farmer.cameraPort ?? 4747 },
  });
}
