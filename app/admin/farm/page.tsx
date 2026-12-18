"use client";

// Admin Farm View: the farmer's dashboard as the farmer sees it, opened by the admin without a QR badge.
// Every tab except Reports has a "Notify farmer" button for a manual email/SMS. /admin/farm?systemId=HS-XXXXXX
import Link from "next/link";
import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import LoadingScreen from "../../loading-screen";

const FarmerApp = dynamic(() => import("../../login"), { ssr: false, loading: () => <LoadingScreen /> });

type Farmer = { id: string; name: string; email: string; phone: string; systemId: string };

export default function AdminFarmView() {
  const [state, setState] = useState<"loading" | "signed-out" | "ready" | "error">("loading");
  const [farmers, setFarmers] = useState<Farmer[]>([]);
  const [systemId, setSystemId] = useState("");

  useEffect(() => {
    fetch("/api/admin/farmers", { cache: "no-store" })
      .then(async (r) => {
        if (r.status === 401) return setState("signed-out");
        const list: Farmer[] = (await r.json()).farmers ?? [];
        const wanted = new URLSearchParams(window.location.search).get("systemId");
        setFarmers(list);
        setSystemId(list.find((f) => f.systemId === wanted)?.systemId ?? list[0]?.systemId ?? "");
        setState("ready");
      })
      .catch(() => setState("error"));
  }, []);

  function choose(id: string) {
    setSystemId(id);
    window.history.replaceState(null, "", `/admin/farm?systemId=${encodeURIComponent(id)}`);
  }

  if (state === "loading") return <LoadingScreen />;
  if (state !== "ready" || !farmers.length) {
    const text =
      state === "signed-out" ? "Sign in as admin to view farms." :
      state === "error" ? "Could not load the farms. Check your connection." :
      "No farmer accounts yet. Create one first.";
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-4 bg-[#f6f4ec] text-stone-700">
        <p className="text-sm">{text}</p>
        <Link href="/admin" className="h-10 px-4 rounded-lg bg-[#1f3324] text-white text-sm font-semibold inline-flex items-center">
          Go to admin
        </Link>
      </div>
    );
  }

  const farmer = farmers.find((f) => f.systemId === systemId) ?? farmers[0];
  const switcher = (
    <select
      value={farmer.systemId}
      onChange={(e) => choose(e.target.value)}
      aria-label="Choose a farm"
      className="h-8 max-w-48 px-2 rounded-lg border border-amber-300 bg-white text-xs font-semibold text-amber-900 outline-none"
    >
      {farmers.map((f) => (
        <option key={f.systemId} value={f.systemId}>
          {f.name} · {f.systemId}
        </option>
      ))}
    </select>
  );

  return (
    <FarmerApp
      key={farmer.systemId} // a fresh dashboard per farm: no readings carried over from the previous one
      language="en"
      initialName=""
      adminView={{
        user: { name: farmer.name, email: farmer.email, phone: farmer.phone || undefined, role: "Farmer", systemId: farmer.systemId },
        switcher,
      }}
    />
  );
}
