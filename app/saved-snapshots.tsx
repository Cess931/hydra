"use client";

import { useCallback, useEffect, useState } from "react";
import { Camera, Download, X } from "lucide-react";
import { createPortal } from "react-dom";

type Snapshot = {
  id: string;
  t: number;
  image: string;
  overlay: string;
  analysis: { health: number; dryness: number; greenPct: number; yellowPct: number; brownPct: number; level: string };
};

const healthColor = (h: number) =>
  h >= 85 ? "text-[#4f7f25]" : h >= 65 ? "text-amber-600" : h >= 40 ? "text-orange-600" : "text-red-600";

// Snapshot AI pictures saved to this farmer's account (taken every 10 seconds on Plant Monitoring)
export default function SavedSnapshots({ systemId }: { systemId: string }) {
  const [snapshots, setSnapshots] = useState<Snapshot[]>([]);
  const [open, setOpen] = useState<Snapshot | null>(null);
  const [showOverlay, setShowOverlay] = useState(false);

  const load = useCallback(async () => {
    try {
      const d = await fetch(`/api/plant-data?systemId=${encodeURIComponent(systemId)}&snapshots=24`).then((r) => r.json());
      if (d.snapshots) setSnapshots(d.snapshots);
    } catch {
      // keep current
    }
  }, [systemId]);

  useEffect(() => {
    const first = setTimeout(load, 0);
    const timer = setInterval(load, 30000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [load]);

  return (
    <div className="p-4 rounded-2xl bg-white border border-[#a3c585]/25 backdrop-blur-md shadow-lg">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <Camera className="w-4 h-4 text-[#4f7f25]" />
          <h3 className="text-xs font-bold text-[#1f3324] tracking-wide">Saved Snapshots</h3>
        </div>
        <span className="text-[10px] text-stone-600/50">Snapshot AI every 10 seconds · this account</span>
      </div>

      {snapshots.length === 0 ? (
        <p className="text-xs text-stone-600/50 py-6 text-center">
          No snapshots yet. Open Plant Monitoring with the camera live — a picture is saved every 10 seconds.
        </p>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
          {snapshots.map((s) => (
            <button
              key={s.id}
              onClick={() => {
                setOpen(s);
                setShowOverlay(false);
              }}
              className="relative rounded-xl overflow-hidden border border-stone-200 bg-black text-left hover:border-[#7cb342]/50 transition"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={s.image} alt="Plant snapshot" className="w-full aspect-video object-cover" />
              <span
                className={`absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded bg-black/70 text-[10px] font-bold font-mono ${healthColor(s.analysis.health)}`}
              >
                {s.analysis.health}
              </span>
              <div className="absolute inset-x-0 bottom-0 p-1.5 bg-linear-to-t from-black/80 to-transparent text-[10px] text-[#1f3324]/80 flex justify-between">
                <span>{new Date(s.t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
                <span>{s.analysis.dryness}% dry</span>
              </div>
            </button>
          ))}
        </div>
      )}

      {/* Snapshot viewer */}
      {open && createPortal(
        <div className="fixed inset-0 z-200 flex items-center justify-center p-4" onClick={() => setOpen(null)}>
          <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" />
          <div
            className="relative w-full max-w-3xl max-h-[92vh] flex flex-col rounded-2xl overflow-hidden bg-[#f6f4ec] border border-[#a3c585]/25 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-stone-200">
              <div className="text-sm font-semibold text-[#1f3324]">
                Snapshot · {new Date(open.t).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}
              </div>
              <button onClick={() => setOpen(null)} className="text-stone-600/60 hover:text-stone-900" aria-label="Close">
                <X className="w-5 h-5" />
              </button>
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={showOverlay ? open.overlay : open.image}
              alt="Plant snapshot"
              className="w-full min-h-0 flex-1 max-h-[65vh] object-contain bg-black"
            />
            <div className="px-4 py-3 flex flex-wrap items-center gap-3 justify-between">
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-stone-800/80">
                <span>
                  Health <b className={healthColor(open.analysis.health)}>{open.analysis.health}</b>
                </span>
                <span>
                  Dry <b className="text-[#1f3324]">{open.analysis.dryness}%</b>
                </span>
                <span>
                  Green <b className="text-[#1f3324]">{open.analysis.greenPct}%</b>
                </span>
                <span>
                  Yellow <b className="text-[#1f3324]">{open.analysis.yellowPct}%</b>
                </span>
                <span>
                  Brown <b className="text-[#1f3324]">{open.analysis.brownPct}%</b>
                </span>
              </div>
              <div className="flex gap-2">
                <button
                  onClick={() => setShowOverlay((v) => !v)}
                  className="h-8 px-3 rounded-lg border border-stone-200 text-stone-800 text-[11px] font-semibold hover:bg-stone-500/5"
                >
                  {showOverlay ? "Show photo" : "Show highlights"}
                </button>
                <a
                  href={showOverlay ? open.overlay : open.image}
                  download={`hydra-snapshot-${open.t}.jpg`}
                  className="h-8 px-3 rounded-lg bg-[#7cb342] text-[#22392a] text-[11px] font-bold flex items-center gap-1.5 hover:bg-[#8bc34a]"
                >
                  <Download className="w-3.5 h-3.5" /> Download
                </a>
              </div>
            </div>
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}
