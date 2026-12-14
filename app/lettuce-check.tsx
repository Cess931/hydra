"use client";

import { useState } from "react";
import { CheckCircle2, HelpCircle, Loader2, ScanSearch, TriangleAlert, Upload } from "lucide-react";
import { verdictFor, type LettuceBox, type LettuceVerdict } from "./lib/lettuce";
import { toJpeg } from "./lib/to-jpeg";

const VERDICT: Record<LettuceVerdict, { title: string; advice: string; icon: typeof CheckCircle2; cls: string }> = {
  healthy: {
    title: "Looks healthy",
    advice: "Keep the current routine.",
    icon: CheckCircle2,
    cls: "border-[#7cb342]/40 bg-[#7cb342]/10 text-[#3f6a1c]",
  },
  unhealthy: {
    title: "Looks unhealthy",
    advice: "Look at the leaves and roots yourself, then check the water level, pH and EC.",
    icon: TriangleAlert,
    cls: "border-red-300 bg-red-50 text-red-800",
  },
  unsure: {
    title: "Not sure",
    advice: "No lettuce was clearly recognised. This does not mean it is healthy or sick. Fill the picture with one plant, in good light, and try again.",
    icon: HelpCircle,
    cls: "border-stone-300 bg-stone-50 text-stone-800",
  },
};

/** Checks one picture with the trained lettuce model. Runs only when asked, because the picture leaves the site. */
export default function LettuceCheck({ live, getFrame }: { live: boolean; getFrame: () => HTMLImageElement | null }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<{ image: string; boxes: LettuceBox[] } | null>(null);

  async function check(img: HTMLImageElement | null) {
    if (busy || !img?.naturalWidth) return;
    setBusy(true);
    setError("");
    setResult(null);
    try {
      const image = toJpeg(img, 960);
      const res = await fetch("/api/lettuce-check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ image }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) setError(data.error || "The lettuce check didn't work. Please try again.");
      else setResult({ image, boxes: data.boxes });
    } catch {
      setError("No connection. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function onUpload(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.src = url;
    try {
      await img.decode();
      await check(img);
    } catch {
      setError("That photo can't be opened. Try a JPG or PNG.");
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  const verdict = result && VERDICT[verdictFor(result.boxes)];

  return (
    <section className="p-4 rounded-2xl bg-white border border-[#a3c585]/20 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <ScanSearch className="w-4 h-4 text-[#4f7f25]" />
          <h3 className="text-xs font-bold text-[#1f3324] tracking-wide uppercase">AI Lettuce Check</h3>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => check(getFrame())}
            disabled={!live || busy}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#1f3324] px-3 py-2 text-xs font-semibold text-white hover:bg-[#2c4a33] disabled:opacity-50 transition"
          >
            {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ScanSearch className="w-3.5 h-3.5" />}
            {busy ? "Checking..." : "Check camera"}
          </button>
          <label
            className={`inline-flex items-center gap-1.5 rounded-lg border border-stone-300 px-3 py-2 text-xs font-semibold text-[#1f3324] focus-within:ring-2 focus-within:ring-[#7cb342] transition ${busy ? "opacity-50" : "cursor-pointer hover:bg-stone-50"}`}
          >
            <Upload className="w-3.5 h-3.5" /> Upload photo
            <input type="file" accept="image/*" onChange={onUpload} disabled={busy} className="sr-only" />
          </label>
        </div>
      </div>

      <div aria-live="polite">
        {error && <p className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">{error}</p>}
        {result && verdict && (
          <div className="grid gap-3 sm:grid-cols-2 items-start">
            <div className="relative w-fit mx-auto overflow-hidden rounded-xl border border-stone-200">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={result.image} alt="The picture that was checked" className="block max-h-72 max-w-full" />
              {result.boxes.map((b, i) => (
                <div
                  key={i}
                  className={`absolute border-2 rounded ${b.healthy ? "border-[#7cb342]" : "border-red-500"}`}
                  style={{ left: `${b.left}%`, top: `${b.top}%`, width: `${b.width}%`, height: `${b.height}%` }}
                >
                  <span className={`absolute left-0 top-0 px-1.5 py-0.5 text-[10px] font-semibold text-white ${b.healthy ? "bg-[#3f6a1c]" : "bg-red-600"}`}>
                    {b.healthy ? "Healthy" : "Unhealthy"} {b.confidence}%
                  </span>
                </div>
              ))}
            </div>
            <div className={`flex gap-3 rounded-xl border p-3 ${verdict.cls}`}>
              <verdict.icon className="w-5 h-5 shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-bold">{verdict.title}</p>
                {result.boxes.length > 1 && (
                  <p className="text-xs mt-0.5">
                    {result.boxes.filter((b) => !b.healthy).length} of {result.boxes.length} lettuce look unhealthy.
                  </p>
                )}
                <p className="text-xs mt-1 leading-relaxed">{verdict.advice}</p>
              </div>
            </div>
          </div>
        )}
      </div>

      <p className="text-[11px] text-stone-600 leading-relaxed">
        Checks one picture using a model trained on lettuce photos. The picture is sent to Roboflow, an outside AI service, so keep people out of view.
      </p>
    </section>
  );
}
