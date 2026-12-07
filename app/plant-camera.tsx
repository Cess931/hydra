"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Camera, Loader2, Smartphone, Video } from "lucide-react";
import { cameraStreamUrl, isCameraUrl } from "./lib/camera-url";
import PlantInsights from "./plant-insights";
import { analyzeLeaves, healthScore } from "./lib/leaf-analysis";

type Status = "loading" | "unassigned" | "idle" | "connecting" | "live" | "error";
type Assigned = { host: string; port: number };
export type SavedSnapshot = {
  id: string;
  t: number;
  image: string;
  overlay: string;
  analysis: {
    health: number;
    dryness: number;
    exactDryness: number;
    greenPct: number;
    yellowPct: number;
    brownPct: number;
    coverage: number;
    level: string;
  };
};
export type SavedReading = { t: number; health: number; exactDryness: number };

const SNAPSHOT_EVERY_S = 60;

/** Scale an image element into a small JPEG data URL */
function toJpeg(img: HTMLImageElement, maxSide: number) {
  const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement("canvas");
  c.width = Math.round(img.naturalWidth * scale);
  c.height = Math.round(img.naturalHeight * scale);
  c.getContext("2d")?.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", 0.8);
}

// Farmer view: uses only the DroidCam phone the admin assigned to this system
export default function PlantCamera({ systemId }: { systemId?: string }) {
  const [assigned, setAssigned] = useState<Assigned | null>(null);
  const [status, setStatus] = useState<Status>("loading");
  const [size, setSize] = useState({ w: 16, h: 9 });
  const [streamUrl, setStreamUrl] = useState("");
  const [reload, setReload] = useState(0);
  const [flash, setFlash] = useState(false);
  const [saving, setSaving] = useState(false);
  const [countdown, setCountdown] = useState(SNAPSHOT_EVERY_S);
  const [readings, setReadings] = useState<SavedReading[]>([]);
  const [saveError, setSaveError] = useState("");
  const imgRef = useRef<HTMLImageElement>(null);

  const getFrame = useCallback(() => imgRef.current, []);

  const connect = useCallback((cam: Assigned) => {
    setStatus("connecting");
    setStreamUrl(cameraStreamUrl(cam.host, cam.port));
  }, []);

  // This account's saved snapshots + history
  const loadSaved = useCallback(async () => {
    if (!systemId) return;
    try {
      const d = await fetch(`/api/plant-data?systemId=${encodeURIComponent(systemId)}&snapshots=0`).then((r) => r.json());
      if (d.readings) setReadings(d.readings);
    } catch {
      // keep current
    }
  }, [systemId]);

  useEffect(() => {
    const t = setTimeout(loadSaved, 0);
    return () => clearTimeout(t);
  }, [loadSaved]);

  // Auto-reconnect when the phone isn't reachable
  useEffect(() => {
    if (status !== "error" || !assigned) return;
    const timer = setTimeout(() => connect(assigned), 4000);
    return () => clearTimeout(timer);
  }, [status, assigned, connect]);

  // No camera yet: keep checking until the admin assigns one
  useEffect(() => {
    if (status !== "unassigned") return;
    const timer = setTimeout(() => setReload((n) => n + 1), 10000);
    return () => clearTimeout(timer);
  }, [status]);

  // Load the camera assigned by the admin, then connect automatically
  useEffect(() => {
    let cancelled = false;
    const url = systemId ? `/api/camera?systemId=${encodeURIComponent(systemId)}` : "";
    (url ? fetch(url).then((r) => r.json()) : Promise.resolve({ camera: null }))
      .then((d) => {
        if (cancelled) return;
        if (!d.camera) {
          setAssigned(null);
          setStreamUrl("");
          setStatus("unassigned");
          return;
        }
        const cam = { host: String(d.camera.host), port: Number(d.camera.port) || 4747 };
        setAssigned(cam);
        connect(cam);
      })
      .catch(() => {
        if (!cancelled) setStatus("error");
      });
    return () => {
      cancelled = true;
    };
  }, [systemId, reload, connect]);

  // Snapshot AI: take a picture, analyze it, save to this account
  const snapshotAI = useCallback(async () => {
    const img = imgRef.current;
    if (!systemId || !img?.naturalWidth) return;
    setSaving(true);
    setSaveError("");
    setFlash(true);
    setTimeout(() => setFlash(false), 180);
    try {
      const r = analyzeLeaves(img, img.naturalWidth, img.naturalHeight);
      const health = healthScore(r) ?? 0;
      const res = await fetch("/api/plant-data", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          systemId,
          image: toJpeg(img, 640),
          overlay: r.overlay,
          analysis: {
            health,
            dryness: r.dryness,
            exactDryness: r.exactDryness,
            greenPct: r.greenPct,
            yellowPct: r.yellowPct,
            brownPct: r.brownPct,
            coverage: r.coverage,
            level: r.level,
          },
        }),
      });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "Could not save snapshot.");
      await loadSaved();
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "Could not save snapshot.");
    } finally {
      setSaving(false);
      setCountdown(SNAPSHOT_EVERY_S);
    }
  }, [systemId, loadSaved]);

  // Every minute while live
  useEffect(() => {
    if (status !== "live") return;
    const timer = setInterval(() => {
      setCountdown((c) => {
        if (c <= 1) {
          if (document.visibilityState === "visible") snapshotAI();
          return SNAPSHOT_EVERY_S;
        }
        return c - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [status, snapshotAI]);

  // Keep the frame matched to the video shape (phone turned while streaming)
  useEffect(() => {
    if (status !== "live") return;
    const timer = setInterval(() => {
      const img = imgRef.current;
      if (!img?.naturalWidth) return;
      setSize((prev) =>
        prev.w === img.naturalWidth && prev.h === img.naturalHeight ? prev : { w: img.naturalWidth, h: img.naturalHeight },
      );
    }, 1000);
    return () => clearInterval(timer);
  }, [status]);

  const live = status === "live";
  const ratio = size.w / size.h;

  const message: Record<Status, string> = {
    loading: "Loading your camera...",
    unassigned: "No camera is connected to your system yet. Ask your admin to connect your ESP32-CAM or DroidCam phone.",
    idle: "Starting camera...",
    connecting: "Connecting to your camera...",
    live: "",
    error: "Waiting for your phone... Open DroidCam on the phone and it will connect automatically.",
  };

  return (
    <div className="space-y-4">
      {/* Viewport: full width, shaped like the real video */}
      <div
        className="relative w-full mx-auto rounded-2xl overflow-hidden border border-[#a3c585]/30 shadow-xl bg-black"
        style={{ aspectRatio: String(ratio), maxHeight: "78vh", maxWidth: `calc(78vh * ${ratio})` }}
      >
        {streamUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            ref={imgRef}
            src={streamUrl}
            crossOrigin={isCameraUrl(streamUrl) ? "anonymous" : undefined}
            alt="Live plant camera"
            className={`absolute inset-0 w-full h-full object-contain ${live ? "" : "opacity-0"}`}
            onLoad={(e) => {
              setStatus("live");
              setSize({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight });
            }}
            onError={() => {
              setStreamUrl("");
              setStatus("error");
            }}
          />
        )}

        {!live && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-center px-6">
            <div className="w-14 h-14 rounded-2xl bg-[#7cb342]/10 border border-[#7cb342]/30 flex items-center justify-center text-[#4f7f25]">
              {status === "loading" || status === "connecting" || status === "error" ? (
                <span className="w-6 h-6 rounded-full border-2 border-[#7cb342] border-t-transparent animate-spin" />
              ) : status === "unassigned" ? (
                <Smartphone className="w-7 h-7" />
              ) : (
                <Video className="w-7 h-7" />
              )}
            </div>
            <p className="text-sm text-stone-800/80 max-w-sm">{message[status]}</p>
          </div>
        )}

        {flash && <div className="absolute inset-0 bg-white pointer-events-none" />}

        <div className="absolute top-3 left-3 bg-black/60 backdrop-blur-md px-2.5 py-1 rounded-lg border border-stone-200 text-[10px] font-mono text-stone-600">
          CAM 01{assigned ? (isCameraUrl(assigned.host) ? " · ESP32-CAM" : ` · ${assigned.host}`) : ""}
        </div>
        {live && (
          <div className="absolute top-3 right-3 bg-red-600/80 text-[#1f3324] text-[10px] font-bold px-2 py-0.5 rounded animate-pulse">
            LIVE
          </div>
        )}
        <div className="absolute bottom-3 left-3 right-3 flex justify-between items-center gap-2 text-xs text-slate-300">
          <span className="bg-black/60 px-2 py-1 rounded backdrop-blur-sm">
            {live ? `${size.w}×${size.h}` : "Offline"}
          </span>
          <button
            onClick={snapshotAI}
            disabled={!live || saving}
            className="inline-flex items-center gap-1.5 bg-[#7cb342] text-[#22392a] font-bold px-3 py-1.5 rounded-lg text-xs hover:bg-[#8bc34a] disabled:opacity-60 disabled:cursor-not-allowed whitespace-nowrap"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Camera className="w-3.5 h-3.5" />}
            {saving ? "Saving..." : live ? `Snapshot AI · ${countdown}s` : "Snapshot AI"}
          </button>
        </div>
      </div>

      {saveError && (
        <div className="p-2.5 rounded-xl bg-red-500/10 border border-red-400/30 text-red-700 text-xs">{saveError}</div>
      )}

      {/* Live plant analysis + this account's history */}
      {systemId && <PlantInsights live={live} getFrame={getFrame} readings={readings} />}

    </div>
  );
}
