import { NextResponse } from "next/server";
import { isAdmin } from "../../../../lib/admin-auth";
import { setCamera, toAdminView } from "../../../../lib/farmers";
import { isCameraUrl } from "../../../../lib/camera-url";

// Save a farmer's ESP32-CAM link (empty clears it)
export async function POST(request: Request) {
  if (!(await isAdmin())) {
    return NextResponse.json({ error: "Not signed in as admin." }, { status: 401 });
  }
  const body = await request.json().catch(() => ({}));
  const id = String(body.id ?? "");
  const host = String(body.host ?? "").trim();

  if (host && !isCameraUrl(host)) {
    return NextResponse.json(
      { error: "Enter the ESP32-CAM https link (e.g. https://name.trycloudflare.com)." },
      { status: 400 },
    );
  }

  const farmer = await setCamera(id, host, 0);
  if (!farmer) return NextResponse.json({ error: "Farmer not found." }, { status: 404 });
  return NextResponse.json({ farmer: toAdminView(farmer) });
}
