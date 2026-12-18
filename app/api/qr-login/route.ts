import { NextResponse } from "next/server";
import { endFarmerSession, startFarmerSession } from "../../lib/farmer-session";
import { findByQr } from "../../lib/farmers";

// Farmer signs in by scanning / uploading their QR badge
export async function POST(request: Request) {
  const { code } = await request.json().catch(() => ({ code: "" }));
  const farmer = await findByQr(String(code ?? ""));
  if (!farmer) {
    return NextResponse.json(
      { error: "This QR code isn't linked to a HydroSense account. Ask your admin for your badge." },
      { status: 401 },
    );
  }
  await startFarmerSession(farmer);
  return NextResponse.json({
    user: {
      name: farmer.name,
      email: farmer.email,
      phone: farmer.phone || undefined, // shown on Alerts/Settings: where SMS alerts go
      role: "Farmer",
      systemId: farmer.systemId,
    },
  });
}

// Sign out
export async function DELETE() {
  await endFarmerSession();
  return NextResponse.json({ ok: true });
}
