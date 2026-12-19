"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { CheckCircle2, HelpCircle, Leaf, Loader2, ScanSearch, TriangleAlert, Upload } from "lucide-react";
import { analyzeLeaves } from "./lib/leaf-analysis";
import { PLANT_MIN_CONFIDENCE, verdictFor, type HealthGuess, type LettuceBox, type LettuceVerdict, type PlantType } from "./lib/lettuce";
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
    advice: "The AI could not tell clearly. This does not mean it is healthy or sick. Fill the picture with one plant, in good light, and try again.",
    icon: HelpCircle,
    cls: "border-stone-300 bg-stone-50 text-stone-800",
  },
};

const AUTO_EVERY_MIN = 5; // each check sends a picture to Roboflow and may use credits
const LOOK_EVERY_MS = 10_000;
const MIN_LEAF_PCT = 8; // green + yellow share of the picture; nothing is sent below this
const AUTO_KEY = "hydra-auto-lettuce";

type Result = { image: string; boxes: LettuceBox[]; plant: PlantType | null; health: HealthGuess | null; at: number };

const PLANT_LABEL = { lettuce: "Lettuce", basil: "Basil", water_spinach: "Water spinach (kangkong)" } as const;

// Kept while the farmer moves between pages, so coming back here does not send another picture
const last: { systemId: string; sentAt: number; result: Result | null } = { systemId: "", sentAt: 0, result: null };

/** Free check in the browser: is there enough leaf in view to be worth sending? */
function leafInView(img: HTMLImageElement) {
  const r = analyzeLeaves(img, img.naturalWidth, img.naturalHeight);
  return (r.coverage * (r.greenPct + r.yellowPct)) / 100 >= MIN_LEAF_PCT;
}

function savedAuto() {
  try {
    return localStorage.getItem(AUTO_KEY) !== "off";
  } catch {
    return true;
  }
}

/** Checks the camera picture with the trained lettuce model: every few minutes while live, or when asked. */
export default function LettuceCheck({ systemId, live, getFrame }: { systemId: string; live: boolean; getFrame: () => HTMLImageElement | null }) {
  const [auto, setAuto] = useState(savedAuto);
  const [noLeaf, setNoLeaf] = useState(false);
  const [signedOut, setSignedOut] = useState(false);
  const busyRef = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<Result | null>(() => (last.systemId === systemId ? last.result : null));

  const check = useCallback(async (img: HTMLImageElement | null) => {
    if (busyRef.current || !img?.naturalWidth) return;
    busyRef.current = true;
    Object.assign(last, { systemId, sentAt: Date.now(), result: null });
    setBusy(true);
    setError("");
    try {
      const image = toJpeg(img, 960);
      const res = await fetch("/api/lettuce-check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ image, systemId }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 401) setSignedOut(true);
      if (!res.ok) throw new Error(data.error || "The lettuce check didn't work. Please try again.");
      const next: Result = { image, boxes: data.boxes, plant: data.plant ?? null, health: data.health ?? null, at: Date.now() };
      last.result = next;
      setResult(next);
      setSignedOut(false);
    } catch (err) {
      setResult(null); // never leave an old answer next to an error
      setError(err instanceof Error && err.name === "Error" ? err.message : "No connection. Please try again.");
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, [systemId]);

  // Automatic check while the camera is live and this page is open
  useEffect(() => {
    if (!live || !auto || signedOut) return;
    function look() {
      if (document.visibilityState !== "visible" || busyRef.current) return;
      if (last.systemId === systemId && Date.now() - last.sentAt < AUTO_EVERY_MIN * 60_000) return;
      const img = getFrame();
      if (!img?.naturalWidth) return;
      try {
        const leaf = leafInView(img);
        setNoLeaf(!leaf);
        if (leaf) check(img);
      } catch {
        // frame not readable yet
      }
    }
    const first = setTimeout(look, 2000);
    const timer = setInterval(look, LOOK_EVERY_MS);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [live, auto, signedOut, systemId, getFrame, check]);

  function toggleAuto(on: boolean) {
    setAuto(on);
    setNoLeaf(false);
    try {
      localStorage.setItem(AUTO_KEY, on ? "on" : "off");
    } catch {
      // storage unavailable: the choice lasts until reload
    }
  }

  const autoNote = !auto
    ? "Automatic check is off."
    : !live
      ? "Starts when the camera is live."
      : signedOut
        ? "Automatic check is paused until you sign in again."
        : noLeaf
          ? "Waiting for lettuce in view. Nothing is being sent."
          : `Checks every ${AUTO_EVERY_MIN} minutes while this page is open.`;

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

  const plant = result?.plant && result.plant.confidence >= PLANT_MIN_CONFIDENCE ? result.plant : null;
  // Both health models only know lettuce: on another plant their answer means nothing, so it is not shown
  const otherPlant = plant && plant.name !== "lettuce" ? PLANT_LABEL[plant.name] : null;
  const boxes = otherPlant ? [] : (result?.boxes ?? []);
  const verdict =
    result &&
    (otherPlant
      ? {
          title: "Health check not available yet",
          advice: `The health check was trained on lettuce only, so it can't judge ${otherPlant.toLowerCase()}. Look at the leaves yourself: yellowing, brown spots or wilting are the warning signs.`,
          icon: HelpCircle,
          cls: "border-stone-300 bg-stone-50 text-stone-800",
        }
      : VERDICT[verdictFor(result.boxes, result.health)]);

  return (
    <section className="p-4 rounded-2xl bg-white border border-[#a3c585]/20 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <ScanSearch className="w-4 h-4 text-[#4f7f25]" />
          <h3 className="text-xs font-bold text-[#1f3324] tracking-wide uppercase">AI Plant Check</h3>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="mr-1 inline-flex items-center gap-2 py-2 text-xs font-semibold text-[#1f3324] cursor-pointer">
            <input type="checkbox" checked={auto} onChange={(e) => toggleAuto(e.target.checked)} className="w-4 h-4 accent-[#4f7f25]" />
            Automatic
          </label>
          <button
            type="button"
            onClick={() => check(getFrame())}
            disabled={!live || busy}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#1f3324] px-3 py-2 text-xs font-semibold text-white hover:bg-[#2c4a33] disabled:opacity-50 transition"
          >
            {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ScanSearch className="w-3.5 h-3.5" />}
            {busy ? "Checking..." : "Check now"}
          </button>
          <label
            className={`inline-flex items-center gap-1.5 rounded-lg border border-stone-300 px-3 py-2 text-xs font-semibold text-[#1f3324] focus-within:ring-2 focus-within:ring-[#7cb342] transition ${busy ? "opacity-50" : "cursor-pointer hover:bg-stone-50"}`}
          >
            <Upload className="w-3.5 h-3.5" /> Upload photo
            <input type="file" accept="image/*" onChange={onUpload} disabled={busy} className="sr-only" />
          </label>
        </div>
      </div>

      <p className="text-xs text-stone-700">
        {autoNote}
        {result && ` Last checked ${new Date(result.at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}.`}
      </p>

      <div aria-live="polite">
        {error && <p className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">{error}</p>}
        {result && verdict && (
          <div className="grid gap-3 sm:grid-cols-2 items-start">
            <div className="relative w-fit mx-auto overflow-hidden rounded-xl border border-stone-200">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={result.image} alt="The picture that was checked" className="block max-h-72 max-w-full" />
              {boxes.map((b, i) => (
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
            <div className="space-y-2">
            <div className="flex items-center gap-2 rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-sm text-[#1f3324]">
              <Leaf className="w-4 h-4 shrink-0 text-[#4f7f25]" />
              <span>
                Plant type: <b>{plant ? PLANT_LABEL[plant.name] : "Not sure"}</b>
                {plant && <span className="text-stone-600"> · {plant.confidence}% sure</span>}
              </span>
            </div>
            <div className={`flex gap-3 rounded-xl border p-3 ${verdict.cls}`}>
              <verdict.icon className="w-5 h-5 shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-bold">{verdict.title}</p>
                {boxes.length > 1 && (
                  <p className="text-xs mt-0.5">
                    {boxes.filter((b) => !b.healthy).length} of {boxes.length} lettuce look unhealthy.
                  </p>
                )}
                <p className="text-xs mt-1 leading-relaxed">{verdict.advice}</p>
                {result.health && !otherPlant && (
                  <p className="text-[11px] mt-1.5 opacity-80">
                    Your trained model: {result.health.healthy ? "healthy" : "decaying"} · {result.health.confidence}% sure
                  </p>
                )}
              </div>
            </div>
            </div>
          </div>
        )}
      </div>

      <p className="text-[11px] text-stone-600 leading-relaxed">
        Health: two models, one trained on your farm&apos;s 832 lettuce photos. Plant type: your farm&apos;s model that knows lettuce, basil and water spinach (basil photos from plant-classification by workspacek on Roboflow Universe, CC BY 4.0). Each checked picture is sent to Roboflow, an outside AI service, so keep people out of view or turn off Automatic.
      </p>
    </section>
  );
}
