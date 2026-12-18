"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import QRCode from "qrcode";
import Logo from "../logo";
import { useFarmersOnline } from "../lib/presence";
import {
  Activity,
  ArrowLeft,
  Eye,
  CheckCircle2,
  Download,
  LayoutDashboard,
  Lock,
  LogOut,
  Pencil,
  Mail,
  Menu,
  Plus,
  QrCode,
  RefreshCw,
  Search,
  Send,
  Video,
  ShieldCheck,
  Trash2,
  Users,
  X,
} from "lucide-react";

type Client = {
  id: string;
  name: string;
  email: string;
  phone: string;
  farm: string;
  systemId: string;
  createdAt: number;
  qr: string; // text encoded in the farmer's QR badge
  cameraKey?: string;
};
type NewFarmer = { name: string; email: string; phone: string; farm: string };
type LogEntry = {
  id: string;
  sentAt: number;
  to: string;
  name?: string;
  subject: string;
  kind: "admin-alert" | "alert" | "plant-auto" | "plant-manual";
  status: "sent" | "failed";
  error?: string;
};

const KIND_LABEL: Record<LogEntry["kind"], { label: string; cls: string }> = {
  "admin-alert": { label: "Admin alert", cls: "bg-violet-50 text-violet-700" },
  alert: { label: "System alert", cls: "bg-sky-50 text-sky-700" },
  "plant-auto": { label: "Plant alert (auto)", cls: "bg-amber-50 text-amber-700" },
  "plant-manual": { label: "Plant report", cls: "bg-emerald-50 text-emerald-700" },
};
type Section = "overview" | "badges" | "cameras" | "alerts";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function load<T>(key: string, fallback: T): T {
  try {
    return JSON.parse(localStorage.getItem(key) || "null") ?? fallback;
  } catch {
    return fallback;
  }
}

function save(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage errors
  }
}

function timeAgo(ts?: number) {
  if (!ts) return "—";
  const s = Math.floor((Date.now() - ts) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} hr ago`;
  return new Date(ts).toLocaleDateString();
}

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");
}

// ---------- shared styles ----------
const field =
  "w-full h-11 px-3.5 rounded-lg border border-slate-200 bg-white text-sm text-slate-900 placeholder:text-slate-400 outline-none transition focus:border-[#7cb342] focus:ring-4 focus:ring-[#7cb342]/15";
const primaryBtn =
  "inline-flex items-center justify-center gap-2 h-11 px-5 rounded-lg bg-[#0fbf8c] text-white text-sm font-semibold shadow-sm hover:bg-[#0aa87a] disabled:opacity-60 disabled:cursor-not-allowed transition";
const ghostBtn =
  "inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 transition";
const card = "bg-white rounded-2xl border border-slate-200/80 shadow-[0_1px_2px_rgba(15,23,42,0.04)]";

// =====================================================================
export default function AdminPage() {
  const [auth, setAuth] = useState<"loading" | "out" | "in">("loading");
  const [configured, setConfigured] = useState(true);

  useEffect(() => {
    fetch("/api/admin/auth")
      .then((r) => r.json())
      .then((d) => {
        setConfigured(d.configured);
        setAuth(d.authed ? "in" : "out");
      })
      .catch(() => setAuth("out"));
  }, []);

  async function logout() {
    await fetch("/api/admin/auth", { method: "DELETE" });
    setAuth("out");
  }

  if (auth === "loading") return <div className="min-h-screen bg-slate-100" />;
  if (auth === "out") return <AdminLogin configured={configured} onSuccess={() => setAuth("in")} />;
  return <AdminConsole onLogout={logout} />;
}

// =====================================================================
// LOGIN
// =====================================================================
function AdminLogin({ configured, onSuccess }: { configured: boolean; onSuccess: () => void }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/admin/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Sign in failed.");
      onSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign in failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="min-h-screen grid lg:grid-cols-2 bg-white font-sans">
      {/* Brand panel */}
      <div className="hidden lg:flex flex-col justify-between p-12 bg-linear-to-br from-[#f7f5ee] via-white to-[#f6f4ec] text-[#1f3324] relative overflow-hidden">
        <div className="absolute -top-32 -right-32 w-96 h-96 rounded-full bg-[#7cb342]/10 blur-3xl" />
        <div className="absolute bottom-0 left-0 w-80 h-80 rounded-full bg-[#b5cf8a]/10 blur-3xl" />
        <div className="relative flex items-center gap-2.5 text-xl font-bold tracking-tight">
          <Logo size={46} />
          <span>
            Hydro<span className="text-[#5a8a2e]">Sense</span>
          </span>
        </div>
        <div className="relative">
          <h2 className="text-4xl font-bold leading-tight">
            Manage your growers
            <br />
            <span className="text-[#4f7f25]">from one place.</span>
          </h2>
          <p className="mt-4 text-stone-800/70 max-w-md">
            Issue QR sign-in badges and send system alerts to every HydroSense client.
          </p>
        </div>
        <p className="relative text-xs text-stone-800/40">HydroSense Admin Console</p>
      </div>

      {/* Form */}
      <div className="flex items-center justify-center p-6 bg-slate-50 lg:bg-white">
        <form onSubmit={submit} className="w-full max-w-sm">
          <div className="lg:hidden flex items-center gap-2.5 text-xl font-bold tracking-tight text-[#1f3324] mb-8">
            <Logo size={40} />
            <span>
              Hydro<span className="text-[#5a8a2e]">Sense</span>
            </span>
          </div>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#7cb342]/10 text-[#0a9f78] text-xs font-semibold mb-4">
            <ShieldCheck className="w-3.5 h-3.5" /> Admin access
          </div>
          <h1 className="text-3xl font-bold text-slate-900">Welcome back</h1>
          <p className="text-sm text-slate-500 mt-1 mb-8">Sign in to the admin console.</p>

          {!configured && (
            <div className="mb-4 p-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-xs">
              Admin login is not set up on this server. Add the Supabase keys (or ADMIN_PASSWORD) to the environment and restart.
            </div>
          )}
          {error && (
            <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm">{error}</div>
          )}

          <label className="block text-xs font-semibold text-slate-600 mb-1.5">Username</label>
          <input
            className={field}
            autoComplete="username"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            required
          />
          <label className="block text-xs font-semibold text-slate-600 mb-1.5 mt-4">Password</label>
          <input
            className={field}
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
          <button type="submit" disabled={busy} className={primaryBtn + " w-full mt-6"}>
            {busy ? "Signing in..." : "Sign in"}
          </button>
          <Link
            href="/"
            className="mt-6 flex items-center justify-center gap-1.5 text-sm text-slate-500 hover:text-slate-800"
          >
            <ArrowLeft className="w-4 h-4" /> Back to HydroSense
          </Link>
        </form>
      </div>
    </main>
  );
}

// =====================================================================
// CONSOLE SHELL
// =====================================================================
const NAV: { id: Section; label: string; icon: React.ReactNode }[] = [
  { id: "overview", label: "Overview", icon: <LayoutDashboard className="w-4.5 h-4.5" /> },
  { id: "badges", label: "Farmer Accounts", icon: <Users className="w-4.5 h-4.5" /> },
  { id: "cameras", label: "Cameras", icon: <Video className="w-4.5 h-4.5" /> },
  { id: "alerts", label: "Email Log", icon: <Mail className="w-4.5 h-4.5" /> },
];

const TITLES: Record<Section, { title: string; subtitle: string }> = {
  overview: { title: "Overview", subtitle: "A quick look at your HydroSense farmers and alerts." },
  badges: { title: "Farmer Accounts", subtitle: "Create farmer accounts and their QR sign-in badges." },
  cameras: { title: "Cameras", subtitle: "Bill's ESP32-CAM sends photos straight to HydroSense. No tunnel needed." },
  alerts: { title: "Email Log", subtitle: "Every email HydroSense has sent to your farmers." },
};

function AdminConsole({ onLogout }: { onLogout: () => void }) {
  const [section, setSection] = useState<Section>(() => load<Section>("hydra-admin-section", "overview"));
  const [menuOpen, setMenuOpen] = useState(false);
  const [clients, setClients] = useState<Client[]>([]);
  const [loadingFarmers, setLoadingFarmers] = useState(true);
  const [log, setLog] = useState<LogEntry[]>([]);
  const [logLoading, setLogLoading] = useState(true);
  const refreshLog = useCallback(async () => {
    try {
      const d = await fetch("/api/admin/email-log").then((r) => r.json());
      if (Array.isArray(d.log)) setLog(d.log); // a failed request keeps the current list (it refreshes every second)
    } catch {
      // keep current list
    } finally {
      setLogLoading(false);
    }
  }, []);

  useEffect(() => {
    fetch("/api/admin/farmers")
      .then((r) => r.json())
      .then((d) => setClients(d.farmers ?? []))
      .catch(() => setClients([]))
      .finally(() => setLoadingFarmers(false));
  }, []);
  useEffect(() => {
    const first = setTimeout(refreshLog, 0);
    // New emails show up live (only while this tab is on screen)
    const timer = setInterval(() => document.visibilityState === "visible" && refreshLog(), 1000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [refreshLog]);
  useEffect(() => save("hydra-admin-section", section), [section]);

  const addClient = useCallback(async (input: NewFarmer) => {
    const res = await fetch("/api/admin/farmers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "Could not create account.");
    setClients((prev) => [data.farmer, ...prev]);
    return data.farmer as Client;
  }, []);
  const removeClient = useCallback(async (id: string) => {
    const res = await fetch(`/api/admin/farmers?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    if (res.ok) setClients((prev) => prev.filter((c) => c.id !== id));
  }, []);
  const editClient = useCallback(async (id: string, input: NewFarmer, password: string) => {
    const res = await fetch("/api/admin/farmers", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, password, ...input }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "Could not save changes.");
    setClients((prev) => prev.map((c) => (c.id === id ? data.farmer : c)));
  }, []);
  const regenerateClient = useCallback(async (id: string) => {
    const res = await fetch("/api/admin/farmers", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) setClients((prev) => prev.map((c) => (c.id === id ? data.farmer : c)));
  }, []);

  function go(next: Section) {
    setSection(next);
    setMenuOpen(false);
  }

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900 font-sans lg:flex">
      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 bg-[#f6f4ec] text-stone-900 flex flex-col transition-transform lg:translate-x-0 lg:sticky lg:top-0 lg:h-screen ${
          menuOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="h-16 px-5 flex items-center justify-between border-b border-stone-200">
          <div className="flex items-center gap-2.5 text-lg font-bold tracking-tight text-[#1f3324]">
            <Logo size={36} />
            <span>
              Hydro<span className="text-[#5a8a2e]">Sense</span>
            </span>
          </div>
          <button className="lg:hidden text-stone-800/70" onClick={() => setMenuOpen(false)} aria-label="Close menu">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-4 pt-5 pb-2 text-[11px] font-semibold uppercase tracking-wider text-stone-800/40">
          Admin
        </div>
        <nav className="px-3 flex flex-col gap-1">
          {NAV.map((item) => (
            <button
              key={item.id}
              onClick={() => go(item.id)}
              className={`flex items-center gap-3 h-10 px-3 rounded-lg text-sm font-medium transition ${
                section === item.id
                  ? "bg-[#7cb342]/15 text-[#4f7f25]"
                  : "text-stone-800/70 hover:bg-stone-500/5 hover:text-stone-900"
              }`}
            >
              {item.icon}
              {item.label}
            </button>
          ))}
        </nav>

        <div className="mt-auto p-3 border-t border-stone-200 flex flex-col gap-1">
          <Link
            href="/admin/farm"
            className="flex items-center gap-3 h-10 px-3 rounded-lg text-sm font-semibold text-[#4f7f25] bg-[#7cb342]/10 hover:bg-[#7cb342]/20"
          >
            <Eye className="w-4.5 h-4.5" /> Farm View
          </Link>
          <button
            onClick={onLogout}
            className="flex items-center gap-3 h-10 px-3 rounded-lg text-sm font-medium text-stone-800/70 hover:bg-red-500/10 hover:text-red-600"
          >
            <LogOut className="w-4.5 h-4.5" /> Log out
          </button>
        </div>
      </aside>
      {menuOpen && (
        <div className="fixed inset-0 z-30 bg-black/40 lg:hidden" onClick={() => setMenuOpen(false)} />
      )}

      {/* Main */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-20 h-16 bg-white backdrop-blur border-b border-slate-200 px-4 lg:px-8 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <button className="lg:hidden text-slate-600" onClick={() => setMenuOpen(true)} aria-label="Open menu">
              <Menu className="w-5 h-5" />
            </button>
            <div className="text-sm text-slate-500">
              Admin <span className="mx-1.5 text-slate-300">/</span>
              <span className="font-semibold text-slate-900">{TITLES[section].title}</span>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <div className="hidden sm:block text-right leading-tight">
              <div className="text-sm font-semibold">Administrator</div>
              <div className="text-xs text-slate-500">HydroSense</div>
            </div>
            <div className="w-9 h-9 rounded-full bg-linear-to-br from-[#7cb342] to-[#d4a373] text-white text-sm font-bold flex items-center justify-center">
              A
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-8 max-w-7xl w-full mx-auto">
          <div className="mb-6">
            <h1 className="text-2xl font-bold tracking-tight">{TITLES[section].title}</h1>
            <p className="text-sm text-slate-500 mt-1">{TITLES[section].subtitle}</p>
          </div>

          {section === "overview" && <Overview clients={clients} log={log} go={go} />}
          {section === "badges" && (
            <QrBadges
              clients={clients}
              loading={loadingFarmers}
              onAdd={addClient}
              onRemove={removeClient}
              onRegenerate={regenerateClient}
              onEdit={editClient}
            />
          )}
          {section === "cameras" && (
            <CameraSetup
              clients={clients}
              loading={loadingFarmers}
              goCreate={() => go("badges")}
            />
          )}
          {section === "alerts" && (
            <EmailLog log={log} loading={logLoading} clients={clients} onRefresh={refreshLog} />
          )}
        </main>
      </div>
    </div>
  );
}

// =====================================================================
// OVERVIEW
// =====================================================================
function Overview({ clients, log, go }: { clients: Client[]; log: LogEntry[]; go: (s: Section) => void }) {
  const todayStr = new Date().toDateString();
  const delivered = log.filter((e) => e.status === "sent").length;
  const failed = log.length - delivered;
  const todayLog = log.filter((e) => new Date(e.sentAt).toDateString() === todayStr);
  const todayFailed = todayLog.filter((e) => e.status === "failed").length;
  const onlineIds = useFarmersOnline();
  const onlineNow = onlineIds ? clients.filter((c) => onlineIds.has(c.systemId)) : [];

  // ESP32 sensors: same 2-minute rule as the "Sensors offline" alert, refreshed every 30 s
  const [sensors, setSensors] = useState<{ systemId: string; lastSeen: number | null; online: boolean }[] | null>(null);
  useEffect(() => {
    const pull = () =>
      fetch("/api/admin/sensors-status")
        .then((r) => r.json())
        .then((d) => d.sensors && setSensors(d.sensors))
        .catch(() => {});
    pull();
    const timer = setInterval(pull, 1000); // live, like the farmer dashboard
    return () => clearInterval(timer);
  }, []);
  const nameOf = (id: string) => clients.find((c) => c.systemId === id)?.name.split(" ")[0] ?? id;
  const sensorsOffline = sensors?.filter((s) => !s.online) ?? [];
  const sensorsOnline = (sensors?.length ?? 0) - sensorsOffline.length;
  const lastFailure = log.find((e) => e.status === "failed");

  const stats: { label: string; value: string | number; hint: React.ReactNode; icon: React.ReactNode; tint: string; onClick: () => void }[] = [
    {
      label: "Farmer accounts",
      value: clients.length,
      hint: "Farmers who can log in with a QR badge",
      icon: <Users className="w-5 h-5" />,
      tint: "bg-sky-50 text-sky-600",
      onClick: () => go("badges"),
    },
    {
      label: "Farmers online",
      value: onlineIds ? `${onlineNow.length} / ${clients.length}` : "…",
      hint: !onlineIds
        ? "Checking who is online..."
        : onlineNow.length === 0
          ? "No farmer has the dashboard open"
          : `Now: ${onlineNow.map((c) => c.name.split(" ")[0]).join(", ")}`,
      icon: <span className={`w-2.5 h-2.5 rounded-full ${onlineNow.length ? "bg-emerald-500 animate-pulse" : "bg-slate-300"}`} />,
      tint: "bg-emerald-50 text-emerald-600",
      onClick: () => go("badges"),
    },
    {
      label: "Sensors online",
      value: sensors ? `${sensorsOnline} / ${sensors.length}` : "…",
      hint: !sensors ? (
        "Checking the sensors..."
      ) : sensors.length === 0 ? (
        "No farm has ESP32 sensors yet"
      ) : sensorsOffline.length === 0 ? (
        "Every farm's sensors are reporting"
      ) : (
        <span className="text-red-600 font-medium">
          Offline:{" "}
          {sensorsOffline
            .map((s) => `${nameOf(s.systemId)} (${s.lastSeen ? `last reading ${timeAgo(s.lastSeen)}` : "never sent"})`)
            .join(", ")}
        </span>
      ),
      icon: <Activity className="w-5 h-5" />,
      tint: sensorsOffline.length ? "bg-red-50 text-red-600" : "bg-violet-50 text-violet-600",
      onClick: () => go("cameras"),
    },
    {
      label: "Alerts today",
      value: todayLog.length,
      hint:
        todayLog.length === 0 ? "No alerts went out today" : todayFailed > 0 ? (
          <span className="text-red-600 font-medium">{todayLog.length - todayFailed} delivered · {todayFailed} failed</span>
        ) : (
          `All ${todayLog.length} delivered`
        ),
      icon: <Send className="w-5 h-5" />,
      tint: "bg-amber-50 text-amber-600",
      onClick: () => go("alerts"),
    },
  ];

  return (
    <div className="flex flex-col gap-6">
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
        {stats.map((s) => (
          <button
            key={s.label}
            onClick={s.onClick}
            className={card + " p-5 text-left transition hover:border-[#7cb342]/60 hover:shadow-md"}
          >
            <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${s.tint}`}>{s.icon}</div>
            <div className="mt-4 text-3xl font-bold tracking-tight">{s.value}</div>
            <div className="text-sm font-medium text-slate-700">{s.label}</div>
            <div className="mt-1 text-xs text-slate-500">{s.hint}</div>
          </button>
        ))}
      </div>

      {lastFailure && (
        <div className="rounded-2xl border border-red-200 bg-red-50 px-5 py-4 flex flex-wrap items-start gap-3">
          <Mail className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
          <div className="min-w-0 flex-1">
            <div className="text-sm font-semibold text-red-700">
              {failed} alert{failed === 1 ? "" : "s"} (email or SMS) could not be sent
            </div>
            <div className="text-xs text-red-700/80 mt-0.5 wrap-break-word">
              Latest reason: {lastFailure.error || "no reason was recorded"}
            </div>
          </div>
          <button onClick={() => go("alerts")} className="text-xs font-semibold text-red-700 hover:underline shrink-0">
            Open email log
          </button>
        </div>
      )}

      <div className="grid gap-6 xl:grid-cols-2">
        <div className={card}>
          <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
            <h3 className="font-semibold">Recent farmers</h3>
            <button onClick={() => go("badges")} className="text-xs font-semibold text-[#0a9f78] hover:underline">
              View all
            </button>
          </div>
          {clients.length === 0 ? (
            <Empty
              icon={<Users className="w-6 h-6" />}
              text="No farmer accounts yet"
              action={<button onClick={() => go("badges")} className={primaryBtn + " h-9 text-xs"}><Plus className="w-4 h-4" /> Create account</button>}
            />
          ) : (
            <ul className="divide-y divide-slate-100">
              {clients.slice(0, 5).map((c) => (
                <li key={c.id} className="px-5 py-3 flex items-center gap-3">
                  <Avatar name={c.name} />
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-medium truncate">{c.name}</div>
                    <div className="text-xs text-slate-500 truncate">{c.email}</div>
                  </div>
                  <span className="text-xs text-slate-400">{timeAgo(c.createdAt)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className={card}>
          <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
            <h3 className="font-semibold">Recent emails</h3>
            <button onClick={() => go("alerts")} className="text-xs font-semibold text-[#0a9f78] hover:underline">
              View log
            </button>
          </div>
          <AlertList entries={log.slice(0, 5)} />
        </div>
      </div>
    </div>
  );
}

// =====================================================================
// QR BADGES
// =====================================================================
function QrBadges({
  clients,
  loading,
  onAdd,
  onRemove,
  onRegenerate,
  onEdit,
}: {
  clients: Client[];
  loading: boolean;
  onAdd: (input: NewFarmer) => Promise<Client>;
  onRemove: (id: string) => Promise<void>;
  onRegenerate: (id: string) => Promise<void>;
  onEdit: (id: string, input: NewFarmer, password: string) => Promise<void>;
}) {
  const [query, setQuery] = useState("");
  const [creating, setCreating] = useState(false);
  const [qrFor, setQrFor] = useState<string | null>(null);
  const [editFor, setEditFor] = useState<string | null>(null);
  const editClient = clients.find((c) => c.id === editFor) ?? null;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q
      ? clients.filter((c) => `${c.name} ${c.email} ${c.farm} ${c.phone} ${c.systemId}`.toLowerCase().includes(q))
      : clients;
  }, [clients, query]);

  const qrClient = clients.find((c) => c.id === qrFor) ?? null;

  return (
    <div className={card}>
      {/* Toolbar */}
      <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap gap-3 items-center justify-between">
        <h3 className="font-semibold">
          All farmers <span className="ml-1 text-xs font-medium text-slate-400">{clients.length}</span>
        </h3>
        <div className="flex w-full sm:w-auto gap-2">
          <div className="relative flex-1 sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              className={field + " h-10 pl-9"}
              placeholder="Search farmers"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <button onClick={() => setCreating(true)} className={primaryBtn + " h-10 shrink-0"}>
            <Plus className="w-4 h-4" /> Create account
          </button>
        </div>
      </div>

      {/* List */}
      {loading ? (
        <Empty icon={<Users className="w-6 h-6" />} text="Loading farmers..." />
      ) : filtered.length === 0 ? (
        <Empty
          icon={<Users className="w-6 h-6" />}
          text={clients.length ? "No matching farmers" : "No farmer accounts yet"}
          action={
            !clients.length && (
              <button onClick={() => setCreating(true)} className={primaryBtn + " h-9 text-xs"}>
                <Plus className="w-4 h-4" /> Create account
              </button>
            )
          }
        />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs font-semibold uppercase tracking-wider text-slate-500 bg-slate-50/70">
                <th className="px-5 py-3">Farmer</th>
                <th className="px-5 py-3 hidden md:table-cell">Phone</th>
                <th className="px-5 py-3 hidden lg:table-cell">Farm / location</th>
                <th className="px-5 py-3 hidden sm:table-cell">System ID</th>
                <th className="px-5 py-3 hidden xl:table-cell">Created</th>
                <th className="px-5 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((c) => (
                <tr key={c.id} className="hover:bg-slate-50/60">
                  <td className="px-5 py-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <Avatar name={c.name} />
                      <div className="min-w-0">
                        <div className="font-medium truncate">{c.name}</div>
                        <div className="text-xs text-slate-500 truncate">{c.email}</div>
                      </div>
                    </div>
                  </td>
                  <td className="px-5 py-3 hidden md:table-cell text-slate-600">{c.phone || "—"}</td>
                  <td className="px-5 py-3 hidden lg:table-cell text-slate-600">{c.farm || "—"}</td>
                  <td className="px-5 py-3 hidden sm:table-cell">
                    <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 font-mono text-xs">{c.systemId}</span>
                  </td>
                  <td className="px-5 py-3 hidden xl:table-cell text-slate-500 text-xs">{timeAgo(c.createdAt)}</td>
                  <td className="px-5 py-3">
                    <div className="flex justify-end gap-1.5">
                      <Link href={`/admin/farm?systemId=${encodeURIComponent(c.systemId)}`} className={ghostBtn} title="Open this farmer's dashboard">
                        <Eye className="w-3.5 h-3.5" /> View farm
                      </Link>
                      <button onClick={() => setEditFor(c.id)} className={ghostBtn} title="Edit details (needs the admin password)">
                        <Pencil className="w-3.5 h-3.5" /> Edit
                      </button>
                      <button onClick={() => setQrFor(c.id)} className={ghostBtn}>
                        <QrCode className="w-3.5 h-3.5" /> QR badge
                      </button>
                      <button
                        onClick={() => {
                          if (window.confirm(`Delete ${c.name}'s account? Their QR badge will stop working.`)) onRemove(c.id);
                        }}
                        className={ghostBtn + " text-red-600 hover:bg-red-50"}
                        aria-label={`Delete ${c.name}`}
                        title="Delete account"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {creating && (
        <CreateFarmerModal
          onClose={() => setCreating(false)}
          onCreate={async (input) => {
            const farmer = await onAdd(input);
            setCreating(false);
            setQrFor(farmer.id); // show the new badge right away
          }}
        />
      )}

      {editClient && (
        <EditFarmerModal
          client={editClient}
          onClose={() => setEditFor(null)}
          onSave={async (input, password) => {
            await onEdit(editClient.id, input, password);
            setEditFor(null);
          }}
        />
      )}

      {qrClient && (
        <QrModal
          client={qrClient}
          onClose={() => setQrFor(null)}
          onRegenerate={() => {
            // The camera/sensor key is derived from the badge's secret, so a new badge changes it too
            const warning =
              `Replace ${qrClient.name}'s badge? Use this only if the badge was lost or shared.\n\n` +
              `• The old QR badge stops working right away.\n` +
              `• ${qrClient.name} is signed out everywhere and must scan the new badge.` +
              (qrClient.cameraKey
                ? `\n• This farm has an ESP32 camera and sensors: their key changes too, so they STOP SENDING until they are reflashed with the new key (Cameras page).`
                : "");
            if (window.confirm(warning)) {
              onRegenerate(qrClient.id);
            }
          }}
        />
      )}
    </div>
  );
}

function Modal({ title, subtitle, onClose, children }: {
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-slate-900/50 backdrop-blur-sm" onClick={onClose} />
      <div role="dialog" aria-modal="true" className="relative w-full max-w-lg bg-white rounded-2xl shadow-2xl max-h-[90vh] overflow-y-auto">
        <div className="px-6 pt-5 pb-4 border-b border-slate-100 flex items-start justify-between gap-4">
          <div>
            <h3 className="text-lg font-semibold">{title}</h3>
            {subtitle && <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>}
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-700" aria-label="Close">
            <X className="w-5 h-5" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

function CreateFarmerModal({
  onClose,
  onCreate,
}: {
  onClose: () => void;
  onCreate: (input: NewFarmer) => Promise<void>;
}) {
  const [form, setForm] = useState<NewFarmer>({ name: "", email: "", phone: "", farm: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const set = (key: keyof NewFarmer) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!form.name.trim()) return setError("Enter the farmer's name.");
    if (!EMAIL_RE.test(form.email.trim())) return setError("Enter a valid email address.");
    setBusy(true);
    setError("");
    try {
      await onCreate({
        name: form.name.trim(),
        email: form.email.trim(),
        phone: form.phone.trim(),
        farm: form.farm.trim(),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create account.");
      setBusy(false);
    }
  }

  return (
    <Modal
      title="Create farmer account"
      subtitle="A QR badge is generated for the farmer to sign in with."
      onClose={onClose}
    >
      <form onSubmit={submit} className="p-6 flex flex-col gap-4">
        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1.5">Full name *</label>
          <input className={field} autoFocus placeholder="Juan Dela Cruz" value={form.name} onChange={set("name")} />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1.5">Email *</label>
          <input className={field} type="email" placeholder="farmer@email.com" value={form.email} onChange={set("email")} />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1.5">Phone</label>
            <input className={field} placeholder="09XX XXX XXXX" value={form.phone} onChange={set("phone")} />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1.5">Farm / location</label>
            <input className={field} placeholder="Greenhouse A, Batangas" value={form.farm} onChange={set("farm")} />
          </div>
        </div>
        {error && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm">{error}</div>
        )}
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className={ghostBtn + " h-11 px-4 text-sm"}>
            Cancel
          </button>
          <button type="submit" disabled={busy} className={primaryBtn}>
            <Plus className="w-4 h-4" /> {busy ? "Creating..." : "Create account"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

/** Step 1: the admin password. Step 2: the farmer's details. The server checks the password again on save. */
function EditFarmerModal({
  client,
  onClose,
  onSave,
}: {
  client: Client;
  onClose: () => void;
  onSave: (input: NewFarmer, password: string) => Promise<void>;
}) {
  const [password, setPassword] = useState("");
  const [unlocked, setUnlocked] = useState(false);
  const [form, setForm] = useState<NewFarmer>({
    name: client.name,
    email: client.email,
    phone: client.phone,
    farm: client.farm,
  });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const set = (key: keyof NewFarmer) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  async function unlock(event: React.FormEvent) {
    event.preventDefault();
    if (!password) return setError("Enter the admin password.");
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/admin/confirm-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Incorrect admin password.");
      setUnlocked(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Incorrect admin password.");
    } finally {
      setBusy(false);
    }
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!form.name.trim()) return setError("Enter the farmer's name.");
    if (!EMAIL_RE.test(form.email.trim())) return setError("Enter a valid email address.");
    setBusy(true);
    setError("");
    try {
      await onSave(
        { name: form.name.trim(), email: form.email.trim(), phone: form.phone.trim(), farm: form.farm.trim() },
        password,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save changes.");
      setBusy(false);
    }
  }

  const errorBox = error && (
    <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm">{error}</div>
  );

  if (!unlocked) {
    return (
      <Modal title={`Edit ${client.name}`} subtitle="Enter the admin password to edit this account." onClose={onClose}>
        <form onSubmit={unlock} className="p-6 flex flex-col gap-4">
          <div className="flex items-center gap-3 p-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-xs">
            <Lock className="w-4 h-4 shrink-0" />
            Changing a farmer&apos;s email or phone changes where their alerts go, so this needs the admin password.
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1.5">Admin password</label>
            <input
              className={field}
              type="password"
              autoFocus
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>
          {errorBox}
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={onClose} className={ghostBtn + " h-11 px-4 text-sm"}>
              Cancel
            </button>
            <button type="submit" disabled={busy} className={primaryBtn}>
              <Lock className="w-4 h-4" /> {busy ? "Checking..." : "Continue"}
            </button>
          </div>
        </form>
      </Modal>
    );
  }

  return (
    <Modal title={`Edit ${client.name}`} subtitle={`System ID ${client.systemId}. The QR badge stays the same.`} onClose={onClose}>
      <form onSubmit={save} className="p-6 flex flex-col gap-4">
        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1.5">Full name *</label>
          <input className={field} autoFocus value={form.name} onChange={set("name")} />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1.5">Email *</label>
          <input className={field} type="email" value={form.email} onChange={set("email")} />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1.5">Phone</label>
            <input className={field} placeholder="09XX XXX XXXX" value={form.phone} onChange={set("phone")} />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1.5">Farm / location</label>
            <input className={field} value={form.farm} onChange={set("farm")} />
          </div>
        </div>
        {errorBox}
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className={ghostBtn + " h-11 px-4 text-sm"}>
            Cancel
          </button>
          <button type="submit" disabled={busy} className={primaryBtn}>
            <CheckCircle2 className="w-4 h-4" /> {busy ? "Saving..." : "Save changes"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function QrModal({
  client,
  onClose,
  onRegenerate,
}: {
  client: Client;
  onClose: () => void;
  onRegenerate: () => void;
}) {
  const [dataUrl, setDataUrl] = useState("");

  useEffect(() => {
    let cancelled = false;
    QRCode.toDataURL(client.qr, { width: 640, margin: 2, errorCorrectionLevel: "M" }).then((url) => {
      if (!cancelled) setDataUrl(url);
    });
    return () => {
      cancelled = true;
    };
  }, [client.qr]);

  const fileName = `hydra-badge-${client.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.png`;

  return (
    <Modal title="QR sign-in badge" subtitle="The farmer scans or uploads this on the sign-in page." onClose={onClose}>
      <div className="p-6 flex flex-col items-center text-center">
        <div className="p-3 rounded-xl border border-slate-200 bg-white">
          {dataUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={dataUrl} alt={`QR badge for ${client.name}`} className="w-56 h-56" />
          ) : (
            <div className="w-56 h-56 rounded-md bg-slate-100 animate-pulse" />
          )}
        </div>
        <div className="mt-4 font-semibold">{client.name}</div>
        <div className="text-sm text-slate-500">{client.email}</div>
        <div className="mt-2 flex flex-wrap justify-center gap-1.5 text-[11px]">
          <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 font-mono">{client.systemId}</span>
          {client.farm && <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700">{client.farm}</span>}
        </div>
        <div className="mt-6 w-full grid grid-cols-2 gap-2">
          <button onClick={onRegenerate} className={ghostBtn + " h-11 text-sm"} title="Only if the badge was lost or shared: the old one stops working">
            <RefreshCw className="w-4 h-4" /> Replace lost badge
          </button>
          <a href={dataUrl || undefined} download={fileName} className={primaryBtn}>
            <Download className="w-4 h-4" /> Download
          </a>
        </div>
      </div>
    </Modal>
  );
}

// =====================================================================
// ESP32-CAM SETUP
// =====================================================================
function CameraSetup({
  clients,
  loading,
  goCreate,
}: {
  clients: Client[];
  loading: boolean;
  goCreate: () => void;
}) {
  const cams = clients.filter((c) => c.cameraKey);

  return (
    <div className="flex flex-col gap-6">
      {/* How to */}
      <div className={card + " p-5 grid gap-4 md:grid-cols-3"}>
        {[
          { n: 1, t: "Open the sketch", d: "In the HydroSense repo open esp32/hydra_cam/hydra_cam.ino in the Arduino IDE (board: AI Thinker ESP32-CAM)." },
          { n: 2, t: "Fill in 3 settings", d: "Wi-Fi name, Wi-Fi password and the camera key below. Bill's System ID is already set." },
          { n: 3, t: "Upload and power on", d: "The camera sends a photo every second. It appears in the farmer's Plant Monitoring." },
        ].map((step) => (
          <div key={step.n} className="flex gap-3">
            <div className="w-8 h-8 rounded-full bg-[#7cb342]/15 text-[#0a9f78] text-sm font-bold flex items-center justify-center shrink-0">
              {step.n}
            </div>
            <div>
              <div className="text-sm font-semibold">{step.t}</div>
              <div className="text-xs text-slate-500 mt-0.5">{step.d}</div>
            </div>
          </div>
        ))}
      </div>

      <div className={card}>
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
          <h3 className="font-semibold">ESP32-CAM</h3>
          <span className="text-xs text-slate-500">Enabled for Bill&apos;s system only</span>
        </div>

        {loading ? (
          <Empty icon={<Video className="w-6 h-6" />} text="Loading farmers..." />
        ) : cams.length === 0 ? (
          <Empty
            icon={<Users className="w-6 h-6" />}
            text="Bill's account (HS-4FBDF4) was not found"
            action={
              <button onClick={goCreate} className={primaryBtn + " h-9 text-xs"}>
                <Plus className="w-4 h-4" /> Farmer accounts
              </button>
            }
          />
        ) : (
          <ul className="divide-y divide-slate-100">
            {cams.map((c) => (
              <CameraRow key={c.id} client={c} />
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function CameraRow({ client }: { client: Client }) {
  const [copied, setCopied] = useState("");
  const [preview, setPreview] = useState(0);

  async function copy(label: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(label);
      setTimeout(() => setCopied(""), 1500);
    } catch {
      // clipboard not available
    }
  }

  const field = (label: string, value: string) => (
    <div className="min-w-0">
      <div className="text-[11px] font-semibold text-slate-500 mb-1">{label}</div>
      <button
        onClick={() => copy(label, value)}
        className="w-full h-10 px-3 rounded-lg border border-slate-200 bg-slate-50 font-mono text-sm text-slate-900 text-left truncate hover:border-[#7cb342]"
        title="Click to copy"
      >
        {copied === label ? "Copied!" : value}
      </button>
    </div>
  );

  return (
    <li className="px-5 py-4 flex flex-col gap-4">
      <div className="flex items-center gap-3">
        <Avatar name={client.name} />
        <div className="min-w-0">
          <div className="text-sm font-medium truncate">{client.name}</div>
          <div className="text-xs text-slate-500 truncate">{client.farm || client.email}</div>
        </div>
        <button onClick={() => setPreview(Date.now())} className={ghostBtn + " h-9 ml-auto"}>
          <Video className="w-3.5 h-3.5" /> Latest photo
        </button>
      </div>
      <div className="grid gap-3 sm:grid-cols-[180px_1fr]">
        {field("System ID", client.systemId)}
        {field("Camera key", client.cameraKey ?? "")}
      </div>
      {preview > 0 && (
        <div className="relative aspect-video rounded-xl overflow-hidden bg-slate-900 flex items-center justify-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={`/api/camera-frame?systemId=${encodeURIComponent(client.systemId)}&t=${preview}`}
            alt="Latest ESP32-CAM photo"
            className="absolute inset-0 w-full h-full object-contain"
            onError={(e) => (e.currentTarget.style.display = "none")}
          />
          <span className="text-sm text-slate-400">No photo received yet. Power on the ESP32-CAM.</span>
        </div>
      )}
    </li>
  );
}

// =====================================================================
// SEND ALERT
// =====================================================================
function ComposeForm({ clients, onSent }: { clients: Client[]; onSent: () => void }) {
  const [to, setTo] = useState("");
  const [title, setTitle] = useState("");
  const [desc, setDesc] = useState("");
  const [type, setType] = useState("warning");
  const [status, setStatus] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setStatus(null);
    const email = to.trim();
    const client = clients.find((c) => c.email === email);
    if (!EMAIL_RE.test(email)) return setStatus({ kind: "error", text: "Enter a valid farmer email." });
    if (!title.trim()) return setStatus({ kind: "error", text: "Enter an alert title." });

    setBusy(true);
    try {
      const res = await fetch("/api/admin/send-alert", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ to: email, name: client?.name, title, desc, type }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to send email.");
      onSent();
      setStatus({ kind: "ok", text: `Alert sent to ${email}.` });
      setTitle("");
      setDesc("");
    } catch (err) {
      setStatus({ kind: "error", text: err instanceof Error ? err.message : "Failed to send email." });
    } finally {
      setBusy(false);
    }
  }

  return (
      <form onSubmit={submit} className="p-6 flex flex-col gap-4">
        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1.5">Recipient</label>
          <input
            className={field}
            list="hydra-client-emails"
            placeholder="farmer@email.com"
            value={to}
            onChange={(e) => setTo(e.target.value)}
          />
          <datalist id="hydra-client-emails">
            {clients.map((c) => (
              <option key={c.id} value={c.email}>
                {c.name}
              </option>
            ))}
          </datalist>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1.5">Type</label>
          <div className="grid grid-cols-2 gap-2">
            {[
              { v: "warning", label: "Action needed", cls: "border-amber-400 bg-amber-50 text-amber-700" },
              { v: "info", label: "Update", cls: "border-[#7cb342] bg-emerald-50 text-emerald-700" },
            ].map((o) => (
              <button
                key={o.v}
                type="button"
                onClick={() => setType(o.v)}
                className={`h-10 rounded-lg border text-sm font-semibold transition ${
                  type === o.v ? o.cls : "border-slate-200 text-slate-500 hover:bg-slate-50"
                }`}
              >
                {o.label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1.5">Title</label>
          <input className={field} placeholder="e.g. Water reservoir refill needed" value={title} onChange={(e) => setTitle(e.target.value)} />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1.5">Message</label>
          <textarea
            className={field + " h-32 py-2.5 resize-y"}
            placeholder="Details for the farmer"
            value={desc}
            onChange={(e) => setDesc(e.target.value)}
          />
        </div>

        {status && (
          <div
            className={`p-3 rounded-lg text-sm flex items-center gap-2 ${
              status.kind === "ok" ? "bg-emerald-50 text-emerald-700 border border-emerald-200" : "bg-red-50 text-red-700 border border-red-200"
            }`}
          >
            {status.kind === "ok" && <CheckCircle2 className="w-4 h-4 shrink-0" />}
            {status.text}
          </div>
        )}

        <button type="submit" disabled={busy} className={primaryBtn + " self-end"}>
          <Send className="w-4 h-4" /> {busy ? "Sending..." : "Send alert"}
        </button>
      </form>
  );
}

function EmailLog({
  log,
  loading,
  clients,
  onRefresh,
}: {
  log: LogEntry[];
  loading: boolean;
  clients: Client[];
  onRefresh: () => Promise<void>;
}) {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<"all" | "sent" | "failed">("all");
  const [composing, setComposing] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return log.filter(
      (e) =>
        (status === "all" || e.status === status) &&
        (!q || `${e.to} ${e.name ?? ""} ${e.subject}`.toLowerCase().includes(q)),
    );
  }, [log, query, status]);

  const sentCount = log.filter((e) => e.status === "sent").length;
  const failedCount = log.length - sentCount;

  async function refresh() {
    setRefreshing(true);
    await onRefresh();
    setRefreshing(false);
  }

  async function clearAll() {
    if (!window.confirm("Clear the whole email log? This can't be undone.")) return;
    await fetch("/api/admin/email-log", { method: "DELETE" });
    await onRefresh();
  }

  async function clearFailed() {
    if (!window.confirm(`Delete the ${failedCount} failed email${failedCount === 1 ? "" : "s"} from the log? Sent ones stay.`)) return;
    await fetch("/api/admin/email-log?status=failed", { method: "DELETE" });
    await onRefresh();
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="grid grid-cols-3 gap-4">
        {[
          { label: "Total emails", value: log.length, tint: "bg-sky-50 text-sky-600" },
          { label: "Sent", value: sentCount, tint: "bg-emerald-50 text-emerald-600" },
          { label: "Failed", value: failedCount, tint: "bg-red-50 text-red-600" },
        ].map((c) => (
          <div key={c.label} className={card + " p-4 flex items-center gap-3"}>
            <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${c.tint}`}>
              <Mail className="w-5 h-5" />
            </div>
            <div>
              <div className="text-2xl font-bold leading-none">{c.value}</div>
              <div className="text-xs text-slate-500 mt-1">{c.label}</div>
            </div>
          </div>
        ))}
      </div>

      <div className={card}>
        <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap gap-3 items-center justify-between">
          <div className="flex rounded-lg border border-slate-200 overflow-hidden text-xs font-semibold">
            {(["all", "sent", "failed"] as const).map((s) => (
              <button
                key={s}
                onClick={() => setStatus(s)}
                className={`px-3 h-9 capitalize transition ${
                  status === s ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-50"
                }`}
              >
                {s}
              </button>
            ))}
          </div>
          <div className="flex flex-1 sm:flex-none gap-2 min-w-0">
            <div className="relative flex-1 sm:w-64">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                className={field + " h-9 pl-9"}
                placeholder="Search email or subject"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
            <button onClick={refresh} className={ghostBtn} title="Refresh" aria-label="Refresh">
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? "animate-spin" : ""}`} />
            </button>
            <button onClick={() => setComposing(true)} className={primaryBtn + " h-9 text-xs"}>
              <Send className="w-3.5 h-3.5" /> Compose
            </button>
          </div>
        </div>

        {loading ? (
          <Empty icon={<Mail className="w-6 h-6" />} text="Loading email log..." />
        ) : filtered.length === 0 ? (
          <Empty icon={<Mail className="w-6 h-6" />} text={log.length ? "No matching emails" : "No emails sent yet"} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs font-semibold uppercase tracking-wider text-slate-500 bg-slate-50/70">
                  <th className="px-5 py-3">Recipient</th>
                  <th className="px-5 py-3">Subject</th>
                  <th className="px-5 py-3 hidden lg:table-cell">Type</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3 hidden md:table-cell text-right">Sent</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((e) => (
                  <tr key={e.id} className="hover:bg-slate-50/60 align-top">
                    <td className="px-5 py-3">
                      <div className="font-medium truncate max-w-[14rem]">{e.name || e.to}</div>
                      {e.name && <div className="text-xs text-slate-500 truncate max-w-[14rem]">{e.to}</div>}
                    </td>
                    <td className="px-5 py-3">
                      <div className="text-slate-700 max-w-md">{e.subject}</div>
                      {e.error && <div className="text-xs text-red-600 mt-0.5">{e.error}</div>}
                    </td>
                    <td className="px-5 py-3 hidden lg:table-cell">
                      <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold whitespace-nowrap ${KIND_LABEL[e.kind].cls}`}>
                        {KIND_LABEL[e.kind].label}
                      </span>
                    </td>
                    <td className="px-5 py-3">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                          e.status === "sent" ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"
                        }`}
                      >
                        <span className={`w-1.5 h-1.5 rounded-full ${e.status === "sent" ? "bg-emerald-500" : "bg-red-500"}`} />
                        {e.status === "sent" ? "Sent" : "Failed"}
                      </span>
                    </td>
                    <td className="px-5 py-3 hidden md:table-cell text-right text-xs text-slate-500 whitespace-nowrap">
                      <div>{new Date(e.sentAt).toLocaleDateString()}</div>
                      <div>{new Date(e.sentAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {log.length > 0 && (
          <div className="px-5 py-3 border-t border-slate-100 flex justify-between items-center text-xs text-slate-500">
            <span>
              Showing {filtered.length} of {log.length}
            </span>
            <div className="flex items-center gap-4">
              {failedCount > 0 && (
                <button onClick={clearFailed} className="font-semibold text-red-600 hover:underline">
                  Clear failed ({failedCount})
                </button>
              )}
              <button onClick={clearAll} className="font-semibold text-red-600 hover:underline">
                Clear log
              </button>
            </div>
          </div>
        )}
      </div>

      {composing && (
        <Modal title="Compose alert" subtitle="Email an alert to a farmer." onClose={() => setComposing(false)}>
          <ComposeForm
            clients={clients}
            onSent={() => {
              onRefresh();
            }}
          />
        </Modal>
      )}
    </div>
  );
}

// =====================================================================
// SMALL PIECES
// =====================================================================
function AlertList({ entries }: { entries: LogEntry[] }) {
  if (entries.length === 0) return <Empty icon={<Mail className="w-6 h-6" />} text="No emails sent yet" />;
  return (
    <ul className="divide-y divide-slate-100">
      {entries.map((a) => (
        <li key={a.id} className="px-5 py-3 flex items-center gap-3" title={a.status === "failed" ? a.error : undefined}>
          <span
            className={`w-2 h-2 rounded-full shrink-0 ${a.status === "failed" ? "bg-red-500" : "bg-[#7cb342]"}`}
          />
          <div className="min-w-0 flex-1">
            <div className="text-sm font-medium truncate">{a.subject}</div>
            <div className="text-xs text-slate-500 truncate">
              {a.to}
              {a.status === "failed" ? <span className="text-red-600 font-medium"> · Not sent</span> : " · Delivered"}
            </div>
          </div>
          <span className="text-xs text-slate-400 shrink-0">{timeAgo(a.sentAt)}</span>
        </li>
      ))}
    </ul>
  );
}

function Avatar({ name }: { name: string }) {
  return (
    <div className="w-9 h-9 rounded-full bg-[#7cb342]/15 text-[#0a9f78] text-xs font-bold flex items-center justify-center shrink-0">
      {initials(name) || "?"}
    </div>
  );
}

function Empty({ icon, text, action }: { icon: React.ReactNode; text: string; action?: React.ReactNode }) {
  return (
    <div className="py-12 flex flex-col items-center gap-3 text-slate-400">
      <div className="w-12 h-12 rounded-full bg-slate-100 flex items-center justify-center">{icon}</div>
      <p className="text-sm">{text}</p>
      {action}
    </div>
  );
}
