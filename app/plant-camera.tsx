"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Camera, Loader2, Video } from "lucide-react";
import { createClient } from "@supabase/supabase-js";
import LettuceCheck from "./lettuce-check";
import PlantInsights from "./plant-insights";
import { analyzeLeaves, healthScore } from "./lib/leaf-analysis";
import { toJpeg } from "./lib/to-jpeg";
import { FRAME_EVENT, INFO_EVENT, SUPABASE_PUBLIC_URL, SUPABASE_PUBLISHABLE_KEY, cameraChannel, type CameraInfo } from "./lib/camera-live";

type Status = "loading" | "unassigned" | "idle" | "connecting" | "live" | "error";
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


// Farmer view: uses only the ESP32-CAM the admin assigned to this system
const SNAPSHOT_EVERY_S = 10;

const POLL_MS = 300;
const STALE_MS = 20000; // no new frame for 20s = camera offline

/** systemId: the signed-in account (saved scans). liveId: whose camera feed to show (the shared kit). */
export default function PlantCamera({ systemId, liveId = systemId }: { systemId?: string; liveId?: string }) {
  const [status, setStatus] = useState<Status>("loading");
  const [size, setSize] = useState({ w: 16, h: 9 });
  const [streamUrl, setStreamUrl] = useState("");
  const [flash, setFlash] = useState(false);
  const [saving, setSaving] = useState(false);
  const [countdown, setCountdown] = useState(SNAPSHOT_EVERY_S);
  const [readings, setReadings] = useState<SavedReading[]>([]);
  const [saveError, setSaveError] = useState("");
  const [info, setInfo] = useState<CameraInfo | null>(null);
  const imgRef = useRef<HTMLImageElement>(null);

  const getFrame = useCallback(() => imgRef.current, []);

  // Pull the newest frame the ESP32-CAM uploaded, about once a second
  useEffect(() => {
    if (!liveId) return;
    let stopped = false;
    let lastUrl = "";
    let newest = 0; // frame time of the picture on screen
    let inFlight = 0;
    let lastOk = Date.now();
    let lastLive = 0; // last frame from the live channel

    // Live channel: frames arrive as soon as the relay sends them
    const sb = createClient(SUPABASE_PUBLIC_URL, SUPABASE_PUBLISHABLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const channel = sb
      .channel(cameraChannel(liveId))
      .on("broadcast", { event: FRAME_EVENT }, ({ payload }) => {
        const t = Number(payload?.t) || 0;
        if (stopped || !payload?.jpg || t <= newest) return;
        newest = t;
        lastOk = lastLive = Date.now();
        setStreamUrl(`data:image/jpeg;base64,${payload.jpg}`);
      })
      .on("broadcast", { event: INFO_EVENT }, ({ payload }) => {
        if (!stopped && payload?.cameraIp) setInfo(payload as CameraInfo);
      })
      .subscribe();

    // Ask for a new picture every POLL_MS, a few requests at once, and only show newer frames
    const tick = async () => {
      // Fallback polling only when the live channel is quiet
      if (Date.now() - lastLive < 3000) return;
      if (inFlight >= 3 || document.visibilityState !== "visible") return;
      inFlight++;
      try {
        const res = await fetch(`/api/camera-frame?systemId=${encodeURIComponent(liveId)}&t=${Date.now()}`, {
          cache: "no-store",
        });
        if (stopped) return;
        if (res.status === 404) {
          setStatus((s) => (s === "loading" ? "unassigned" : s));
          return;
        }
        if (!res.ok) return;
        const t = Number(res.headers.get("X-Frame-Time") || Date.now());
        const ageHeader = res.headers.get("X-Frame-Age");
        const age = ageHeader === null ? Date.now() - t : Number(ageHeader); // server-measured, so a wrong device clock doesn't matter
        if (age > STALE_MS) {
          setStatus("error");
          return;
        }
        if (t <= newest) return;
        newest = t;
        lastOk = Date.now();
        const url = URL.createObjectURL(await res.blob());
        if (stopped) return URL.revokeObjectURL(url);
        setStreamUrl(url);
        if (lastUrl) setTimeout(((u) => () => URL.revokeObjectURL(u))(lastUrl), 3000);
        lastUrl = url;
      } catch {
        if (!stopped && Date.now() - lastOk > STALE_MS) setStatus("error");
      } finally {
        inFlight--;
      }
    };
    tick();
    const timer = setInterval(tick, POLL_MS);
    return () => {
      stopped = true;
      clearInterval(timer);
      sb.removeChannel(channel);
      if (lastUrl) URL.revokeObjectURL(lastUrl);
    };
  }, [liveId]);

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

  // Every 10 seconds while live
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
    unassigned: "No camera is connected to your system yet. Turn on your ESP32-CAM and it will appear here.",
    idle: "Starting camera...",
    connecting: "Connecting to your camera...",
    live: "",
    error: "Your ESP32-CAM is offline. Make sure it is powered on and connected to Wi-Fi. It will reconnect automatically.",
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
            alt="Live plant camera"
            className={`absolute inset-0 w-full h-full object-contain ${live ? "" : "opacity-0"}`}
            onLoad={(e) => {
              setStatus("live");
              setSize({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight });
            }}
            onError={() => setStatus("error")}
          />
        )}

        {!live && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-center px-6">
            <div className="w-14 h-14 rounded-2xl bg-[#7cb342]/10 border border-[#7cb342]/30 flex items-center justify-center text-[#4f7f25]">
              {status === "loading" || status === "connecting" || status === "error" ? (
                <span className="w-6 h-6 rounded-full border-2 border-[#7cb342] border-t-transparent animate-spin" />
              ) : status === "unassigned" ? (
                <Video className="w-7 h-7" />
              ) : (
                <Video className="w-7 h-7" />
              )}
            </div>
            <p className="text-sm text-stone-200 max-w-sm">{message[status]}</p>
          </div>
        )}

        
        {flash && <div className="absolute inset-0 bg-white pointer-events-none" />}

        <div className="absolute top-3 left-3 bg-black/60 backdrop-blur-md px-2.5 py-1 rounded-lg border border-stone-200 text-[10px] font-mono text-stone-600">
          CAM 01 · ESP32-CAM
        </div>
        {live && (
          <div className="absolute top-3 right-3 bg-red-600/80 text-[#1f3324] text-[10px] font-bold px-2 py-0.5 rounded animate-pulse">
            LIVE
          </div>
        )}
        <div className="absolute bottom-3 left-3 right-3 flex justify-between items-center gap-2 text-xs text-slate-300">
          <span className="bg-black/60 px-2 py-1 rounded backdrop-blur-sm">
            {live ? `${size.w}×${size.h}` : status === "error" ? "Offline" : "Waiting"}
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


      {/* Where the camera is right now (sent by the relay; follows IP / Wi-Fi changes) */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 px-3 py-2 rounded-xl bg-white border border-stone-200 shadow-sm text-[11px] text-stone-700">
        <span className="inline-flex items-center gap-1.5 font-semibold text-[#1f3324]">
          <span className={`w-2 h-2 rounded-full ${info && live ? "bg-[#7cb342] animate-pulse" : "bg-stone-300"}`} />
          {info ? "Camera connected" : "Waiting for the camera relay"}
        </span>
        {info && (
          <>
            <span>
              Camera IP <span className="font-mono text-[#1f3324]">{info.cameraIp}</span>
            </span>
            {info.laptopIp && (
              <span>
                Relay laptop <span className="font-mono text-[#1f3324]">{info.laptopIp}</span>
              </span>
            )}
            {info.fps > 0 && <span>{info.fps} photos/s</span>}
            <a
              href={`http://${info.cameraIp}/`}
              target="_blank"
              rel="noreferrer"
              title="Opens the camera's own page - works only on the same Wi-Fi"
              className="ml-auto font-semibold text-[#4f7f25] hover:underline"
            >
              Camera settings page ↗
            </a>
          </>
        )}
      </div>

      {saveError && (
        <div className="p-2.5 rounded-xl bg-red-500/10 border border-red-400/30 text-red-700 text-xs">{saveError}</div>
      )}

      {systemId && <LettuceCheck systemId={systemId} live={live} getFrame={getFrame} />}

      {/* Live plant analysis + this account's history */}
      {systemId && <PlantInsights live={live} getFrame={getFrame} readings={readings} />}

    </div>
  );
}
