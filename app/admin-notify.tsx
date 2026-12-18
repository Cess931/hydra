"use client";

// Admin only (Farm View): send the farmer a message by email and/or SMS.
// Opens with a message written from what the admin is looking at; the admin can edit it.
import { useState } from "react";
import { CheckCircle2, Clock, Loader2, Mail, MessageSquare, Send, X } from "lucide-react";

export type NotifyDraft = { title: string; desc: string; type: "warning" | "info" };
type Farmer = { systemId: string; name: string; email: string; phone?: string };
type Outcome = { ok: boolean; error?: string; pending?: string };

const SMS_LIMIT = 300; // keeps a text to 2 SMS parts

export function NotifyButton({
  farmer,
  draft,
  label = "Notify farmer",
  size = "md",
}: {
  farmer: Farmer;
  draft: () => NotifyDraft;
  label?: string;
  size?: "sm" | "md";
}) {
  const [open, setOpen] = useState<NotifyDraft | null>(null);
  return (
    <>
      <button
        onClick={() => setOpen(draft())}
        className={`inline-flex items-center gap-1.5 rounded-lg bg-[#1f3324] text-white font-semibold hover:bg-[#2c4a33] transition shrink-0 ${
          size === "sm" ? "h-8 px-3 text-[11px]" : "h-9 px-3.5 text-xs"
        }`}
      >
        <Send className={size === "sm" ? "w-3.5 h-3.5" : "w-4 h-4"} /> {label}
      </button>
      {open && <NotifyModal farmer={farmer} initial={open} onClose={() => setOpen(null)} />}
    </>
  );
}

function NotifyModal({ farmer, initial, onClose }: { farmer: Farmer; initial: NotifyDraft; onClose: () => void }) {
  const [title, setTitle] = useState(initial.title);
  const [desc, setDesc] = useState(initial.desc);
  const [type, setType] = useState(initial.type);
  const [email, setEmail] = useState(true);
  const [sms, setSms] = useState(Boolean(farmer.phone));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState<{ email?: Outcome; sms?: Outcome } | null>(null);

  const smsText = `HydroSense: ${title.trim()}${desc.trim() ? ` - ${desc.trim()}` : ""}`;

  async function send() {
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/admin/send-alert", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ systemId: farmer.systemId, title, desc, type, email, sms }),
      });
      const data = await res.json().catch(() => ({}));
      if (data.results) setDone(data.results);
      else throw new Error(data.error || "Could not send.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send.");
    } finally {
      setBusy(false);
    }
  }

  const input =
    "w-full rounded-lg border border-stone-200 bg-white px-3 text-sm text-stone-900 outline-none focus:border-[#7cb342] focus:ring-4 focus:ring-[#7cb342]/15";

  return (
    <div className="fixed inset-0 z-[200] bg-black/50 flex items-center justify-center p-4" onClick={onClose}>
      <div className="w-full max-w-lg bg-white rounded-2xl shadow-2xl overflow-hidden" onClick={(e) => e.stopPropagation()}>
        <div className="px-5 py-4 bg-[#1f3324] text-white flex items-center justify-between">
          <div>
            <div className="text-[10px] uppercase tracking-[0.18em] text-[#c9d6b5]/70">Admin · manual message</div>
            <div className="font-semibold">Notify {farmer.name}</div>
          </div>
          <button onClick={onClose} aria-label="Close" className="p-1.5 rounded-lg hover:bg-white/10">
            <X className="w-5 h-5" />
          </button>
        </div>

        {done ? (
          <div className="p-5 flex flex-col gap-3">
            {done.email && <Result icon={<Mail className="w-4 h-4" />} label={`Email to ${farmer.email}`} r={done.email} />}
            {done.sms && <Result icon={<MessageSquare className="w-4 h-4" />} label={`SMS to ${farmer.phone || "—"}`} r={done.sms} />}
            <button onClick={onClose} className="mt-2 h-10 rounded-lg bg-[#1f3324] text-white text-sm font-semibold hover:bg-[#2c4a33]">
              Done
            </button>
          </div>
        ) : (
          <div className="p-5 flex flex-col gap-3.5">
            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-semibold text-stone-600">Title</span>
              <input className={input + " h-10"} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-semibold text-stone-600">Message</span>
              <textarea className={input + " py-2 min-h-28 resize-y"} value={desc} onChange={(e) => setDesc(e.target.value)} maxLength={1000} />
            </label>

            <div className="flex flex-wrap items-center gap-2">
              {(["warning", "info"] as const).map((t) => (
                <button
                  key={t}
                  onClick={() => setType(t)}
                  className={`h-8 px-3 rounded-full text-xs font-semibold border transition ${
                    type === t
                      ? t === "warning" ? "bg-amber-50 border-amber-300 text-amber-700" : "bg-[#7cb342]/15 border-[#7cb342]/50 text-[#4f7f25]"
                      : "border-stone-200 text-stone-500 hover:bg-stone-50"
                  }`}
                >
                  {t === "warning" ? "Needs attention" : "Update"}
                </button>
              ))}
            </div>

            <div className="rounded-xl border border-stone-200 divide-y divide-stone-100">
              <Channel icon={<Mail className="w-4 h-4" />} label="Email" detail={farmer.email} checked={email} onChange={setEmail} />
              <Channel
                icon={<MessageSquare className="w-4 h-4" />}
                label="SMS"
                detail={farmer.phone ? farmer.phone : "No phone number saved for this farmer"}
                checked={sms}
                disabled={!farmer.phone}
                onChange={setSms}
              />
            </div>
            {sms && (
              <p className={`text-[11px] ${smsText.length > SMS_LIMIT ? "text-amber-700" : "text-stone-500"}`}>
                SMS: {smsText.length} characters{smsText.length > SMS_LIMIT ? " · long texts cost more than one SMS, consider shortening" : ""}
              </p>
            )}

            {error && <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs">{error}</div>}

            <button
              onClick={send}
              disabled={busy || !title.trim() || (!email && !sms)}
              className="h-11 rounded-lg bg-[#7cb342] text-[#132118] text-sm font-bold flex items-center justify-center gap-2 hover:bg-[#8bc34a] disabled:opacity-50 disabled:cursor-not-allowed transition"
            >
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              {busy ? "Sending..." : `Send ${email && sms ? "email + SMS" : email ? "email" : "SMS"}`}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function Channel({
  icon, label, detail, checked, disabled, onChange,
}: { icon: React.ReactNode; label: string; detail: string; checked: boolean; disabled?: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className={`flex items-center gap-3 px-3.5 py-2.5 ${disabled ? "opacity-50" : "cursor-pointer"}`}>
      <input type="checkbox" className="w-4 h-4 accent-[#4f7f25]" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span className="text-stone-500">{icon}</span>
      <span className="text-sm font-medium text-stone-800">{label}</span>
      <span className="ml-auto text-xs text-stone-500 truncate">{detail}</span>
    </label>
  );
}

function Result({ icon, label, r }: { icon: React.ReactNode; label: string; r: Outcome }) {
  const tone = !r.ok
    ? "bg-red-50 border-red-200 text-red-700"
    : r.pending
      ? "bg-amber-50 border-amber-200 text-amber-800"
      : "bg-[#7cb342]/10 border-[#7cb342]/30 text-[#2f4a22]";
  return (
    <div className={`p-3 rounded-xl border text-sm flex items-start gap-2.5 ${tone}`}>
      <span className="mt-0.5">{r.ok && !r.pending ? <CheckCircle2 className="w-4 h-4" /> : r.pending ? <Clock className="w-4 h-4" /> : icon}</span>
      <div className="min-w-0">
        <div className="font-semibold">{label}: {!r.ok ? "not sent" : r.pending ? "waiting for the gateway phone" : "sent"}</div>
        {(r.error || r.pending) && <div className="text-xs mt-0.5 break-words">{r.error || r.pending}</div>}
      </div>
    </div>
  );
}
