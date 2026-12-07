"use client";

import { useEffect, useRef, useState } from "react";
import jsQR from "jsqr";

type Status = "idle" | "decoding" | "notfound" | "starting" | "scanning" | "denied" | "unavailable" | "found";

const MESSAGES: Record<Status, string> = {
  idle: "Scan your QR badge or upload a photo of it",
  decoding: "Reading QR code...",
  notfound: "No QR code found in that image. Try another photo.",
  starting: "Starting camera...",
  scanning: "Hold your QR badge inside the frame",
  denied: "Camera access was blocked. Allow the camera in your browser and try again.",
  unavailable: "No camera found on this device.",
  found: "QR code detected! Signing you in...",
};

export default function QrScanner({ onScan }: { onScan: (text: string) => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const onScanRef = useRef(onScan);
  const [status, setStatus] = useState<Status>("idle");
  const [attempt, setAttempt] = useState(0);
  const [cameraOn, setCameraOn] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    onScanRef.current = onScan;
  }, [onScan]);

  useEffect(() => {
    if (!cameraOn) return;
    let stream: MediaStream | null = null;
    let frame = 0;
    let stopped = false;

    async function start() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setStatus("unavailable");
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "environment", width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        });
      } catch (err) {
        const name = err instanceof DOMException ? err.name : "";
        setStatus(name === "NotFoundError" || name === "OverconstrainedError" ? "unavailable" : "denied");
        return;
      }
      if (stopped) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      const video = videoRef.current;
      if (!video) return;
      video.srcObject = stream;
      await video.play().catch(() => {});
      setStatus("scanning");
      frame = requestAnimationFrame(tick);
    }

    function tick() {
      if (stopped) return;
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (video && canvas && video.readyState === video.HAVE_ENOUGH_DATA) {
        const w = video.videoWidth;
        const h = video.videoHeight;
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (ctx) {
          ctx.drawImage(video, 0, 0, w, h);
          const code = jsQR(ctx.getImageData(0, 0, w, h).data, w, h, {
            inversionAttempts: "dontInvert",
          });
          if (code?.data) {
            stopped = true;
            setStatus("found");
            stream?.getTracks().forEach((t) => t.stop());
            onScanRef.current(code.data);
            return;
          }
        }
      }
      frame = requestAnimationFrame(tick);
    }

    start();

    return () => {
      stopped = true;
      cancelAnimationFrame(frame);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [attempt, cameraOn]);

  const failed = status === "denied" || status === "unavailable";

  function handleUpload(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setCameraOn(false);
    setStatus("decoding");
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const canvas = canvasRef.current;
      const scale = Math.min(1, 1600 / Math.max(img.width, img.height));
      const w = Math.round(img.width * scale);
      const h = Math.round(img.height * scale);
      const ctx = canvas?.getContext("2d", { willReadFrequently: true });
      URL.revokeObjectURL(url);
      if (!canvas || !ctx) return setStatus("notfound");
      canvas.width = w;
      canvas.height = h;
      ctx.drawImage(img, 0, 0, w, h);
      const code = jsQR(ctx.getImageData(0, 0, w, h).data, w, h);
      if (code?.data) {
        setStatus("found");
        onScanRef.current(code.data);
      } else {
        setStatus("notfound");
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      setStatus("notfound");
    };
    img.src = url;
  }

  const btn =
    "flex-1 h-11 text-sm font-bold transition disabled:opacity-60 disabled:cursor-not-allowed";

  return (
    <div className="w-full">
    <div className="relative w-full aspect-square overflow-hidden bg-slate-100 border border-slate-200">
      <video
        ref={videoRef}
        className="absolute inset-0 w-full h-full object-cover -scale-x-100"
        playsInline
        muted
      />
      <canvas ref={canvasRef} className="hidden" />

      {/* Scan frame */}
      {!cameraOn && (
        <div className="absolute inset-0 flex items-center justify-center text-slate-400">
          <svg width="56" height="56" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
            <path d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2" />
            <rect x="7" y="7" width="4" height="4" /><rect x="13" y="7" width="4" height="4" /><rect x="7" y="13" width="4" height="4" /><path d="M13 13h4v4h-4z" />
          </svg>
        </div>
      )}
      {cameraOn && !failed && (
        <div className="absolute inset-[22%] border-2 border-dashed border-stone-200" />
      )}

      {/* Status bar */}
      <div className="absolute left-3 right-3 bottom-3 bg-black/55 backdrop-blur-md px-3 py-2.5 text-center text-xs text-white flex items-center justify-center gap-2">
        {(status === "starting" || status === "scanning" || status === "decoding") && (
          <span className="inline-block w-3.5 h-3.5 rounded-full border-2 border-stone-200 border-t-transparent animate-spin" />
        )}
        <span>{MESSAGES[status]}</span>
      </div>

    </div>

    <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={handleUpload} />
    <div className="mt-4 flex gap-3">
      <button
        type="button"
        disabled={cameraOn && !failed}
        onClick={() => {
          setStatus("starting");
          setCameraOn(true);
          setAttempt((n) => n + 1);
        }}
        className={`${btn} bg-[#7cb342] text-[#22392a] hover:bg-[#8bc34a]`}
      >
        {cameraOn && !failed ? "Scanning..." : "Scan"}
      </button>
      <button
        type="button"
        onClick={() => fileRef.current?.click()}
        className={`${btn} bg-white text-[#22392a] border border-[#7cb342] hover:bg-[#7cb342]/10`}
      >
        Upload
      </button>
    </div>
    </div>
  );
}
