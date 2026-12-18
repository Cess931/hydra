import { NextResponse } from "next/server";
import { confirmAdminPassword, isAdmin } from "../../../lib/admin-auth";
import { EMAIL_RE } from "../../../lib/alert-email";
import {
  createFarmer,
  deleteFarmer,
  editFarmer,
  listFarmers,
  regenerateQr,
  toAdminView,
} from "../../../lib/farmers";

const unauthorized = () =>
  NextResponse.json({ error: "Not signed in as admin." }, { status: 401 });

// List farmer accounts
export async function GET() {
  if (!(await isAdmin())) return unauthorized();
  return NextResponse.json({ farmers: (await listFarmers()).map(toAdminView) });
}

// Create a farmer account
export async function POST(request: Request) {
  if (!(await isAdmin())) return unauthorized();
  const body = await request.json().catch(() => ({}));
  const name = String(body.name ?? "").trim();
  const email = String(body.email ?? "").trim();
  if (!name) return NextResponse.json({ error: "Enter the farmer's name." }, { status: 400 });
  if (!EMAIL_RE.test(email)) return NextResponse.json({ error: "Enter a valid email address." }, { status: 400 });

  try {
    const farmer = await createFarmer({
      name,
      email,
      phone: String(body.phone ?? "").trim(),
      farm: String(body.farm ?? "").trim(),
    });
    return NextResponse.json({ farmer: toAdminView(farmer) });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not create account." },
      { status: 409 },
    );
  }
}

// Edit a farmer's details: needs the admin password again
export async function PUT(request: Request) {
  if (!(await isAdmin())) return unauthorized();
  const body = await request.json().catch(() => ({}));
  if (!(await confirmAdminPassword(String(body.password ?? "")))) {
    return NextResponse.json({ error: "Incorrect admin password." }, { status: 403 });
  }
  const name = String(body.name ?? "").trim();
  const email = String(body.email ?? "").trim();
  if (!name) return NextResponse.json({ error: "Enter the farmer's name." }, { status: 400 });
  if (!EMAIL_RE.test(email)) return NextResponse.json({ error: "Enter a valid email address." }, { status: 400 });

  try {
    const farmer = await editFarmer(String(body.id ?? ""), {
      name,
      email,
      phone: String(body.phone ?? "").trim(),
      farm: String(body.farm ?? "").trim(),
    });
    if (!farmer) return NextResponse.json({ error: "Farmer not found." }, { status: 404 });
    return NextResponse.json({ farmer: toAdminView(farmer) });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not save changes." },
      { status: 409 },
    );
  }
}

// Regenerate a farmer's QR code (old code stops working)
export async function PATCH(request: Request) {
  if (!(await isAdmin())) return unauthorized();
  const { id } = await request.json().catch(() => ({ id: "" }));
  const farmer = await regenerateQr(String(id ?? ""));
  if (!farmer) return NextResponse.json({ error: "Farmer not found." }, { status: 404 });
  return NextResponse.json({ farmer: toAdminView(farmer) });
}

// Delete a farmer account
export async function DELETE(request: Request) {
  if (!(await isAdmin())) return unauthorized();
  const id = new URL(request.url).searchParams.get("id") ?? "";
  if (!(await deleteFarmer(id))) {
    return NextResponse.json({ error: "Farmer not found." }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}
