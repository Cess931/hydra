import { NextResponse } from "next/server";
import { isAdmin } from "../../../../lib/admin-auth";
import { setCamera, toAdminView } from "../../../../lib/farmers";
import { isCameraUrl } from "../../../../lib/camera-url";

const PRIVATE_IP =
  /^(10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3})$/;

// Save a farmer's DroidCam IP + port (empty host clears it)
export async function POST(request: Request) {
  if (!(await isAdmin())) {
    return NextResponse.json({ error: "Not signed in as admin." }, { status: 401 });
  }
  const body = await request.json().catch(() => ({}));
  const id = String(body.id ?? "");
  const host = String(body.host ?? "").trim();
  const port = Number(body.port ?? 4747);

  if (host && !PRIVATE_IP.test(host) && !isCameraUrl(host)) {
    return NextResponse.json(
      { error: "Enter a phone IP (e.g. 192.168.1.5) or an https camera link." },
      { status: 400 },
    );
  }
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    return NextResponse.json({ error: "Port must be a number (DroidCam uses 4747)." }, { status: 400 });
  }

  const farmer = await setCamera(id, host, port);
  if (!farmer) return NextResponse.json({ error: "Farmer not found." }, { status: 404 });
  return NextResponse.json({ farmer: toAdminView(farmer) });
}
