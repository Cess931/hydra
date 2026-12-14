"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowUp, Bell, Camera, CheckCircle2, ChevronRight, Droplets, Thermometer, Waves, WifiOff, X, Zap, type LucideIcon } from "lucide-react";
import type { AssistantEvent, HelperTarget } from "./lib/assistant";
import { tempGrade } from "./lib/temp-grade";
import { ecGrade } from "./lib/ec-grade";
import { MAX_TANK_CM, waterGrade } from "./lib/water-grade";

type Readings = { pH: number | null; temp: number | null; ec: number | null; waterDistance: number | null };
type Tip = { ok: boolean; icon: LucideIcon; title: string; status: string; advice: string };

// Simple care rules for leafy greens (lettuce) in hydroponics
function tipsFor({ pH, temp, ec, waterDistance }: Readings): Tip[] {
  const missing = (icon: LucideIcon, title: string, advice: string): Tip => ({ ok: false, icon, title, status: "No reading", advice });
  const tips: Tip[] = [];

  if (pH === null) tips.push(missing(Droplets, "pH", "Check the pH board's wires and probe."));
  else {
    const ok = pH >= 5.5 && pH <= 6.5;
    const low = pH < 5.5;
    tips.push({
      ok,
      icon: Droplets,
      title: "pH",
      status: ok ? String(pH) : `${low ? "Low" : "High"} · ${pH}`,
      // A wrong dose harms the plants, so confirm the sensor first
      advice: `Confirm with a test strip, then add a little pH ${low ? "Up" : "Down"}. Target 5.5–6.5.`,
    });
  }

  if (temp === null) tips.push(missing(Thermometer, "Temperature", "Check the temperature sensor's wires."));
  else {
    const g = tempGrade(temp);
    tips.push({ ok: g.ok, icon: Thermometer, title: "Temperature", status: g.ok ? `${temp} °C` : `${g.label} · ${temp} °C`, advice: g.action });
  }

  if (ec === null) tips.push(missing(Zap, "EC / TDS", "Check that the TDS probe is in the water and its wires are tight."));
  else {
    const g = ecGrade(ec);
    tips.push({ ok: g.ok, icon: Zap, title: "EC / TDS", status: g.ok ? `${ec} mS/cm` : `${g.label} · ${ec} mS/cm`, advice: g.message });
  }

  if (waterDistance === null) tips.push(missing(Waves, "Water level", "Check the ultrasonic sensor's wires."));
  else {
    const g = waterGrade(waterDistance);
    tips.push({
      ok: g.ok,
      icon: Waves,
      title: "Water level",
      status: g.ok || waterDistance > MAX_TANK_CM ? g.label : `${g.label} · ${waterDistance} cm`,
      advice: waterDistance > MAX_TANK_CM ? "Point the sensor straight down at the water." : g.message,
    });
  }
  return tips;
}

function Robot({ size = 64 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden="true">
      {/* antenna with a sprout */}
      <line x1="50" y1="22" x2="50" y2="10" stroke="#4f7f25" strokeWidth="4" strokeLinecap="round" />
      <path d="M50 11c-6-7-14-6-15-1 6 3 11 3 15 1z" fill="#a8d46f" />
      <path d="M50 11c6-7 14-6 15-1-6 3-11 3-15 1z" fill="#7cb342" />
      {/* ears */}
      <rect x="8" y="42" width="12" height="22" rx="5" fill="#4f7f25" />
      <rect x="80" y="42" width="12" height="22" rx="5" fill="#4f7f25" />
      {/* head */}
      <rect x="16" y="22" width="68" height="62" rx="22" fill="#7cb342" />
      <rect x="24" y="31" width="52" height="42" rx="15" fill="#1f3324" />
      {/* eyes */}
      <rect x="35" y="41" width="9" height="13" rx="4.5" fill="#f6f4ec" className="robot-eye" />
      <rect x="56" y="41" width="9" height="13" rx="4.5" fill="#f6f4ec" className="robot-eye" />
      {/* cheeks + smile */}
      <circle cx="31" cy="60" r="3.5" fill="#d98a7a" opacity="0.85" />
      <circle cx="69" cy="60" r="3.5" fill="#d98a7a" opacity="0.85" />
      <path d="M43 61q7 6 14 0" stroke="#a8d46f" strokeWidth="3" fill="none" strokeLinecap="round" />
      {/* water drop below */}
      <path d="M50 84c-4 6-5 8-5 10a5 5 0 0010 0c0-2-1-4-5-10z" fill="#3b82f6" />
    </svg>
  );
}

const PAGE_LABEL: Record<HelperTarget, string> = { water: "Open Water Quality", plant: "Open Plant Health", cameras: "Open camera", alerts: "Open alerts", reports: "Open reports" };
const SUGGESTIONS = ["What should I fix first?", "How was my water today?", "Are my plants healthy?"];
const HISTORY = 12; // messages sent along for context

type Message = { role: "user" | "assistant"; text: string; pages: HelperTarget[]; error?: string };

/** The chat with the Claude agent in /api/assistant */
function useAssistant(open: boolean) {
  const [access, setAccess] = useState<{ ready: boolean; signedIn: boolean } | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [status, setStatus] = useState<string | null>(null); // not null while answering
  const abort = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!open) return;
    fetch("/api/assistant", { cache: "no-store" })
      .then((r) => r.json())
      .then(setAccess)
      .catch(() => setAccess({ ready: false, signedIn: false }));
  }, [open]);
  useEffect(() => () => abort.current?.abort(), []);

  const ask = useCallback(
    async (text: string) => {
      const question = text.trim();
      if (!question || abort.current) return;
      const controller = (abort.current = new AbortController());
      const past = messages.filter((m) => m.text).map((m) => ({ role: m.role, content: m.text.slice(0, 4000) }));
      setMessages((all) => [...all, { role: "user", text: question, pages: [] }, { role: "assistant", text: "", pages: [] }]);
      setStatus("Thinking");
      const update = (change: (m: Message) => Message) => setMessages((all) => [...all.slice(0, -1), change(all[all.length - 1])]);
      const apply = (e: AssistantEvent) => {
        if (e.type === "status") setStatus(e.text);
        else if (e.type === "text") update((m) => ({ ...m, text: m.text + e.text }));
        else if (e.type === "open") update((m) => (m.pages.includes(e.page) ? m : { ...m, pages: [...m.pages, e.page] }));
        else update((m) => ({ ...m, error: e.text }));
      };
      try {
        const res = await fetch("/api/assistant", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ messages: [...past, { role: "user", content: question }].slice(-HISTORY) }),
          signal: controller.signal,
        });
        if (!res.ok || !res.body) {
          const data = await res.json().catch(() => ({}));
          if (res.status === 401) setAccess({ ready: true, signedIn: false });
          throw new Error(data.error || "I couldn't answer just now. Please try again.");
        }
        const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
        let rest = "";
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          const lines = (rest + value).split("\n");
          rest = lines.pop() ?? "";
          for (const line of lines) if (line) apply(JSON.parse(line));
        }
      } catch (err) {
        if (!controller.signal.aborted) apply({ type: "error", text: err instanceof Error && err.name === "Error" ? err.message : "The connection was lost. Please try again." });
      } finally {
        abort.current = null;
        setStatus(null);
      }
    },
    [messages],
  );
  return { access, messages, status, ask };
}

export default function RobotHelper({
  readings,
  live,
  name,
  onNavigate,
  onSignInAgain,
}: {
  readings: Readings;
  live: boolean;
  name: string;
  onNavigate: (target: HelperTarget) => void;
  onSignInAgain: () => void;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const [draft, setDraft] = useState("");
  const { access, messages, status, ask } = useAssistant(open);
  const chat = Boolean(access?.ready && access.signedIn);

  const tips = live ? tipsFor(readings) : [];
  const problems = tips.filter((t) => !t.ok);
  const good = tips.filter((t) => t.ok);
  const count = live ? problems.length : 1;
  const firstName = name.split(" ")[0] || name;

  // Close with Esc or a click outside
  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus();
    const toggle = toggleRef.current;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      setTimeout(() => toggle?.focus(), 0); // after the button is visible again on phones
    };
    const onPointer = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, [open]);

  // Keep the newest message in view
  useEffect(() => {
    if (messages.length) endRef.current?.scrollIntoView({ block: "end" });
  }, [messages, status, open]);

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (status !== null || !draft.trim()) return;
    ask(draft);
    setDraft("");
  }

  function go(target: HelperTarget) {
    onNavigate(target);
    setOpen(false);
  }

  return (
    <div ref={rootRef}>
      {open && (
        // Phone: full width above the menu. Larger screens: a card above the robot.
        <div
          role="dialog"
          aria-label="Sprout, your HydroSense helper"
          className="fixed z-60 inset-x-3 bottom-20 max-h-[calc(100dvh-6rem)] sm:inset-x-auto sm:right-6 sm:bottom-40 sm:w-96 sm:max-h-[calc(100dvh-11rem)] lg:right-8 lg:bottom-28 lg:max-h-[calc(100dvh-8rem)] flex flex-col rounded-2xl bg-white border border-stone-200 shadow-2xl overflow-hidden animate-fadeIn"
        >
          <div className="flex items-center gap-3 px-4 py-3 bg-[#1f3324] text-white shrink-0">
            <Robot size={36} />
            <div className="min-w-0 flex-1 leading-snug">
              <div className="text-sm font-semibold">Hi {firstName}, I&apos;m Sprout</div>
              <div className="text-xs text-[#c9d6b5]">
                {chat ? "AI assistant · powered by Claude" : !live ? "Your sensors are offline" : count ? `${count} thing${count > 1 ? "s need" : " needs"} your attention` : "Everything looks healthy"}
              </div>
            </div>
            <button ref={closeRef} type="button" onClick={() => setOpen(false)} className="p-2 -mr-2 rounded-lg hover:bg-white/10" aria-label="Close helper">
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain">
            {chat && (
              <p className="px-4 pt-3 pb-1 text-xs font-semibold text-stone-600">
                {!live ? "Right now" : count ? `${count} thing${count > 1 ? "s need" : " needs"} your attention` : "Everything looks healthy"}
              </p>
            )}
            {!live && (
              <div className="flex items-start gap-3 px-4 py-4">
                <WifiOff className="w-5 h-5 shrink-0 text-amber-700" />
                <p className="text-sm text-stone-700">I can&apos;t check your water right now. Check the ESP32&apos;s power and Wi-Fi.</p>
              </div>
            )}

            {problems.length > 0 && (
              <ul>
                {problems.map(({ icon: Icon, ...t }) => (
                  <li key={t.title} className="border-b border-stone-100 last:border-0">
                    <button type="button" onClick={() => go("water")} className="w-full flex items-center gap-3 px-4 py-3 text-left hover:bg-stone-50 transition">
                      <span className="w-9 h-9 rounded-lg bg-amber-100 text-amber-800 flex items-center justify-center shrink-0">
                        <Icon className="w-4.5 h-4.5" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-baseline justify-between gap-x-2">
                          <span className="text-sm font-semibold text-[#1f3324]">{t.title}</span>
                          <span className="text-xs font-semibold text-amber-800 tabular-nums">{t.status}</span>
                        </span>
                        <span className="block text-xs text-stone-600 leading-relaxed">{t.advice}</span>
                      </span>
                      <ChevronRight className="w-4 h-4 text-stone-400 shrink-0" />
                    </button>
                  </li>
                ))}
              </ul>
            )}

            {good.length > 0 && (
              <div className="px-4 py-3 bg-[#7cb342]/10 border-t border-[#7cb342]/20">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#3f6a1c]">
                  <CheckCircle2 className="w-4 h-4" /> Looking good
                </div>
                <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-stone-700">
                  {good.map((t) => (
                    <span key={t.title}>
                      {t.title} <span className="font-semibold tabular-nums">{t.status}</span>
                    </span>
                  ))}
                </div>
              </div>
            )}

            {chat && (
              <div className="px-4 py-3 space-y-3" aria-live="polite" aria-busy={status !== null}>
                {messages.length === 0 && (
                  <div className="flex flex-wrap gap-2">
                    {SUGGESTIONS.map((q) => (
                      <button key={q} type="button" onClick={() => ask(q)} className="rounded-full border border-[#7cb342]/50 px-3 py-1.5 text-xs font-medium text-[#3f6a1c] hover:bg-[#7cb342]/10 transition">
                        {q}
                      </button>
                    ))}
                  </div>
                )}
                {messages.map((m, i) =>
                  m.role === "user" ? (
                    <p key={i} className="w-fit max-w-[85%] ml-auto rounded-2xl rounded-br-md bg-[#1f3324] px-3.5 py-2 text-sm text-white whitespace-pre-wrap break-words">
                      {m.text}
                    </p>
                  ) : (
                    <div key={i} className="mr-6 space-y-2">
                      {m.text && <p className="w-fit max-w-full rounded-2xl rounded-bl-md bg-stone-100 px-3.5 py-2 text-sm leading-relaxed text-[#1f3324] whitespace-pre-wrap break-words">{m.text}</p>}
                      {m.error && <p className="rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-sm text-amber-900">{m.error}</p>}
                      {m.pages.map((page) => (
                        <button key={page} type="button" onClick={() => go(page)} className="mr-2 inline-flex items-center gap-1 rounded-lg border border-stone-300 px-3 py-1.5 text-xs font-semibold text-[#1f3324] hover:bg-stone-50 transition">
                          {PAGE_LABEL[page]} <ChevronRight className="w-3.5 h-3.5" />
                        </button>
                      ))}
                    </div>
                  ),
                )}
                {status !== null && <p className="text-xs text-stone-600 animate-pulse">{status}…</p>}
                <div ref={endRef} />
              </div>
            )}
          </div>

          {chat ? (
            <form onSubmit={submit} className="p-3 border-t border-stone-200 shrink-0">
              <div className="flex items-center gap-2">
                <input
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  maxLength={1000}
                  aria-label="Ask Sprout"
                  placeholder="Ask about your water or plants"
                  className="min-w-0 flex-1 rounded-xl border border-stone-300 px-3 py-2.5 text-base sm:text-sm text-[#1f3324] placeholder:text-stone-500 outline-none focus:border-[#7cb342] focus:ring-2 focus:ring-[#7cb342]/30"
                />
                <button type="submit" disabled={status !== null || !draft.trim()} aria-label="Send" className="w-11 h-11 shrink-0 rounded-xl bg-[#1f3324] text-white flex items-center justify-center hover:bg-[#2c4a33] disabled:opacity-40 transition">
                  <ArrowUp className="w-5 h-5" />
                </button>
              </div>
              <p className="mt-1.5 text-[10px] text-stone-500">Sprout can make mistakes. Test the water before adding anything.</p>
            </form>
          ) : (
            <>
              {access?.ready && (
                <button type="button" onClick={onSignInAgain} className="px-4 py-2.5 border-t border-stone-200 text-left text-xs font-semibold text-[#3f6a1c] hover:bg-stone-50">
                  Sign in again with your QR badge to chat with Sprout
                </button>
              )}
              <div className="grid grid-cols-2 gap-2 p-3 border-t border-stone-200 shrink-0">
                <button type="button" onClick={() => go("alerts")} className="inline-flex items-center justify-center gap-2 rounded-lg px-3 py-2.5 text-xs font-semibold bg-[#1f3324] text-white hover:bg-[#2c4a33] transition">
                  <Bell className="w-4 h-4" /> View alerts
                </button>
                <button type="button" onClick={() => go("cameras")} className="inline-flex items-center justify-center gap-2 rounded-lg px-3 py-2.5 text-xs font-semibold border border-stone-300 text-[#1f3324] hover:bg-stone-50 transition">
                  <Camera className="w-4 h-4" /> Check plants
                </button>
              </div>
            </>
          )}
        </div>
      )}

      <button
        ref={toggleRef}
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-label={`Sprout helper${count ? `, ${count} need${count > 1 ? "" : "s"} attention` : ""}`}
        className={`robot-float fixed z-60 right-3 bottom-20 sm:right-6 sm:bottom-24 lg:right-8 lg:bottom-8 drop-shadow-xl ${open ? "hidden sm:block" : ""}`}
      >
        <Robot size={56} />
        {count > 0 && !open && (
          <span className="absolute -top-0.5 -right-0.5 min-w-5 h-5 px-1 rounded-full bg-amber-400 text-[#1f3324] border-2 border-white text-[11px] font-bold leading-4 text-center">
            {live ? count : "!"}
          </span>
        )}
      </button>
    </div>
  );
}
