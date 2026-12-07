import { NextResponse } from "next/server";
import { findBySystemId } from "../../lib/farmers";
import { isCameraUrl } from "../../lib/camera-url";

// The ESP32-CAM link the admin assigned to this farmer's system
export async function GET(request: Request) {
  const systemId = new URL(request.url).searchParams.get("systemId") ?? "";
  const farmer = systemId ? await findBySystemId(systemId) : null;
  // Old DroidCam IPs are ignored: only ESP32-CAM links are used now
  if (!farmer?.cameraHost || !isCameraUrl(farmer.cameraHost)) return NextResponse.json({ camera: null });
  return NextResponse.json({ camera: { url: farmer.cameraHost } });
}
