import { NextResponse } from "next/server";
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
  return NextResponse.json({
    user: {
      name: farmer.name,
      email: farmer.email,
      role: "Farmer",
      systemId: farmer.systemId,
    },
  });
}
