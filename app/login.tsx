import React, { useState, useEffect } from "react";
import Image from "next/image";
import Link from "next/link";
import Logo from "./logo";
import KpiCard, { type Scale } from "./kpi-card";
import { DemoBanner, setDemoMode, useDemoMode } from "./demo-mode";
import { demoReading, demoSeries } from "./lib/demo-data";
import PumpCard from "./pump-card";
import QrScanner from "./qr-scanner";
import RobotHelper from "./robot-helper";
import { TEMP_GRADES, tempGrade } from "./lib/temp-grade";
import { EC_OPTIMAL, ecGrade, ecToPpm } from "./lib/ec-grade";
import { MAX_TANK_CM, waterGrade } from "./lib/water-grade";
import PlantCamera from "./plant-camera";
import LeafHealth from "./leaf-health";
import { AnalyticsOverview, ReadingsTable, WaterLevelTrend, type SystemCheck } from "./analytics-overview";
import { LEVELS, type LeafLevel } from "./lib/leaf-analysis";
import SavedSnapshots from "./saved-snapshots";
import ReportsView from "./reports-view";
import { NotifyButton, type NotifyDraft } from "./admin-notify";
import { useAnnounceOnline } from "./lib/presence";
import { liveSystemFor } from "./lib/shared-kit";
import hydroponicBackground from "../Hydroponic.png";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from "recharts";
import {
  Home,
  BarChart2,
  Camera,
  Bell,
  User,
  LogOut,
  Wifi,
  Droplets,
  Waves,
  Thermometer,
  Zap,
  CheckCircle2,
  AlertTriangle,
  ChevronRight,
  RefreshCw,
  Sliders,
  Power,
  ShieldCheck,
  ArrowLeft,
  Eye,
  EyeOff,
  Search,
  Sparkles,
  Mail,
  Settings,
  FileText,
  X,
  Pencil,
  Check,
  Cpu,
  Calendar,
} from "lucide-react";

type DashboardTab = "home" | "analytics" | "cameras" | "alerts" | "reports" | "profile" | "settings";
type AnalyticsSubTab = "overview" | "plant" | "water";
type Language = "en" | "tl";

function getTimeBasedGreeting(language: Language) {
  const hour = Number(
    new Intl.DateTimeFormat("en-US", {
      timeZone: "Asia/Manila",
      hour: "numeric",
      hourCycle: "h23",
    }).format(new Date()),
  );
  const period = hour < 12 ? "morning" : hour < 18 ? "afternoon" : "evening";

  if (language === "tl") {
    return period === "morning"
      ? "Magandang umaga"
      : period === "afternoon"
        ? "Magandang hapon"
        : "Magandang gabi";
  }

  return `Good ${period}`;
}

export const SESSION_KEY = "hydra-session";

type UserData = {
  name: string;
  email: string;
  phone?: string; // SMS alerts go here (missing for sessions saved before SMS was added)
  role: string;
  systemId: string;
};

// Real ESP32 readings only. null = no reading (sensor missing, or the ESP32 is offline)
type Telemetry = {
  pH: number | null;
  temp: number | null;
  ec: number | null;
  waterDistance: number | null; // whole cm from the ultrasonic sensor down to the water
  phVoltage: number | null; // raw sensor signals, shown even when they are not a valid reading
  ecVoltage: number | null;
  pump: boolean | null; // refill pump running (null = no pump reported)
  pumpNote: string | null; // what the pump is doing, from the ESP32
};

const NO_READINGS: Telemetry = { pH: null, temp: null, ec: null, waterDistance: null, phVoltage: null, ecVoltage: null, pump: null, pumpNote: null };
const pumpLocked = (t: Telemetry) => Boolean(t.pumpNote?.startsWith("LOCKED"));
const OFFLINE_AFTER_MS = 60_000;

/** Why there is no reading, from the raw voltage. The ESP32 reads ~0.14 V on a pin without a signal and ~3.1 V at its maximum. */
function noReadingReason(volts: number | null, pin: string): string {
  if (volts === null) return "No reading";
  if (volts < 0.17) return `No signal on ${pin}`;
  return "Signal too high · check wiring";
}

// Target ranges for leafy greens; shared by the cards, anomaly check and alerts
type Tone = "good" | "warn";
function readingStatus(kind: "pH" | "temp" | "ec", v: number): { label: string; tone: Tone; tip: string } {
  if (kind === "temp") {
    const g = tempGrade(v);
    return { label: g.label, tone: g.ok ? "good" : "warn", tip: `Water ${v}°C is ${g.label.toLowerCase()} (${g.range}). ${g.meaning} ${g.action}` };
  }
  if (kind === "ec") {
    const g = ecGrade(v);
    return { label: g.label, tone: g.ok ? "good" : "warn", tip: `EC ${v} mS/cm is ${g.label.toLowerCase()} (${g.range}). ${g.message}` };
  }
  const r = [5.5, 6.5];
  const name = "pH";
  if (v < r[0]) return { label: "Low", tone: "warn", tip: `${name} ${v} is below ${r[0]}–${r[1]}.` };
  if (v > r[1]) return { label: "High", tone: "warn", tip: `${name} ${v} is above ${r[0]}–${r[1]}.` };
  return { label: "Normal", tone: "good", tip: `${name} ${v} is within ${r[0]}–${r[1]}.` };
}
/** Short badge for a card without a reading; the full reason is in its tooltip */
const noSignal = (volts: number | null, pin: string) => ({
  label: volts === null ? "No reading" : volts < 0.17 ? "No signal" : "Check wiring",
  tip: noReadingReason(volts, pin),
  badge: "bg-stone-100 text-stone-600 border-stone-200",
});

// Card colour scales; the band edges match the grades in app/lib
const PH_SCALE: Scale = { min: 3, bands: [{ to: 5.5, color: "orange" }, { to: 6.5, color: "green" }, { to: 10, color: "orange" }] };
const TEMP_SCALE: Scale = { min: 10, bands: [{ to: 15, color: "blue" }, { to: 18, color: "yellow" }, { to: 22, color: "green" }, { to: 24, color: "yellow" }, { to: 26, color: "orange" }, { to: 30, color: "red" }] };
const EC_SCALE: Scale = { min: 0, bands: [{ to: 0.5, color: "orange" }, { to: 0.8, color: "yellow" }, { to: 1.2, color: "green" }, { to: 1.8, color: "orange" }, { to: 2.5, color: "red" }] };
const WATER_SCALE: Scale = { min: 0, bands: [{ to: 3.5, color: "orange" }, { to: 7.5, color: "green" }, { to: 10.5, color: "orange" }, { to: 21, color: "red" }] };

type SystemAlert = { id: number; title: string; desc: string; time: string; type: "success" | "warning" };
/** Alerts from real readings only: nothing is said about a sensor without a reading */
function buildAlerts(telemetry: Telemetry, liveSensors: boolean, lastUpdated: string): SystemAlert[] {
  const when = liveSensors ? `Live · ${lastUpdated}` : "Now";
  if (!liveSensors) {
    return [{ id: 1, title: "Sensors offline", desc: "No reading from the ESP32 in the last minute. Check its power and Wi-Fi.", time: when, type: "warning" }];
  }
  const alerts: SystemAlert[] = [];
  const missing = [telemetry.pH === null && "pH", telemetry.temp === null && "water temperature", telemetry.ec === null && "EC", telemetry.waterDistance === null && "water level"].filter(Boolean);
  if (missing.length) {
    alerts.push({ id: 6, title: `No reading: ${missing.join(", ")}`, desc: "The ESP32 is online but gets no valid signal from this sensor. Check its wires and position.", time: when, type: "warning" });
  }
  if (telemetry.pH !== null) {
    const ph = readingStatus("pH", telemetry.pH);
    alerts.push({
      id: 2,
      title: ph.tone === "good" ? "pH is in range" : `pH is ${ph.label.toLowerCase()}`,
      desc: ph.tone === "good" ? ph.tip : `${ph.tip} ${ph.label === "Low" ? "Add a little pH Up." : "Add a little pH Down."}`,
      time: when,
      type: ph.tone === "good" ? "success" : "warning",
    });
  }
  if (telemetry.temp !== null) {
    const t = readingStatus("temp", telemetry.temp);
    alerts.push({ id: 3, title: `Water temperature: ${t.label} (${telemetry.temp}°C)`, desc: t.tip, time: when, type: t.tone === "good" ? "success" : "warning" });
  }
  if (telemetry.ec !== null) {
    const ec = readingStatus("ec", telemetry.ec);
    alerts.push({ id: 4, title: ec.tone === "good" ? "EC is in range" : `EC is ${ec.label.toLowerCase()}`, desc: ec.tip, time: when, type: ec.tone === "good" ? "success" : "warning" });
  }
  if (telemetry.waterDistance !== null) {
    const w = waterGrade(telemetry.waterDistance);
    alerts.push({ id: 5, title: `Water level: ${w.label} (${telemetry.waterDistance} cm)`, desc: w.message, time: when, type: w.ok ? "success" : "warning" });
  }
  if (pumpLocked(telemetry)) {
    alerts.push({
      id: 6,
      title: "Refill pump stopped for safety",
      desc: "It ran 3 times without filling the tank. Check the water supply, hose and pump, then send 'pump auto' to the ESP32.",
      time: when,
      type: "warning",
    });
  } else if (telemetry.pump) {
    alerts.push({ id: 6, title: "Refill pump is running", desc: "The water was low, so the pump is filling the tank back to the optimal level.", time: when, type: "success" });
  }
  return alerts;
}
const badgeClass = (tone: Tone) =>
  tone === "good"
    ? "bg-[#7cb342]/20 text-[#4f7f25] border-[#7cb342]/30"
    : "bg-amber-100 text-amber-800 border-amber-300";

type HistoricalDataPoint = {
  time: string;
  pH: number;
  temp: number;
  EC: number;
  water: number; // cm from the sensor down to the water
};

// --- SVG ICONS FROM AUTH SCREEN ---
function UserIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" aria-hidden="true">
      <circle cx="12" cy="8" r="4" stroke="currentColor" strokeWidth="2" />
      <path d="M4 20C4 16 7 14 12 14C17 14 20 16 20 20" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function MailIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" aria-hidden="true">
      <rect x="3" y="5" width="18" height="14" rx="2" stroke="currentColor" strokeWidth="2" />
      <path d="M4 7L12 13L20 7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function LockIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" aria-hidden="true">
      <rect x="4" y="10" width="16" height="11" rx="2" stroke="currentColor" strokeWidth="2" />
      <path d="M8 10V7C8 4.8 9.8 3 12 3C14.2 3 16 4.8 16 7V10" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      <circle cx="12" cy="15" r="1.5" fill="currentColor" />
    </svg>
  );
}

function EyeIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" aria-hidden="true">
      <path d="M2.5 12C4.5 8.5 8 6 12 6C16 6 19.5 8.5 21.5 12C19.5 15.5 16 18 12 18C8 18 4.5 15.5 2.5 12Z" stroke="currentColor" strokeWidth="2" />
      <circle cx="12" cy="12" r="3" stroke="currentColor" strokeWidth="2" />
    </svg>
  );
}

function PasswordRule({
  valid,
  children,
}: {
  valid: boolean;
  children: React.ReactNode;
}) {
  return (
    <p className={`flex items-center gap-2 text-xs transition-colors duration-200 ${valid ? "text-[#4a6b2a]" : "text-[#ff7f8e]"}`}>
      <span className={`flex items-center justify-center w-3.5 h-3.5 rounded-full text-[10px] font-bold ${valid ? "bg-[#8bc34a] text-[#2a4430]" : "bg-[#ff5969] text-[#1f3324]"}`}>
        {valid ? "✓" : "×"}
      </span>
      {children}
    </p>
  );
}

function loadSession(): {
  user?: UserData;
  tab?: DashboardTab;
  subTab?: AnalyticsSubTab;
} | null {
  try {
    return JSON.parse(localStorage.getItem(SESSION_KEY) || "null");
  } catch {
    return null;
  }
}

/** Admin Farm View: the farmer's own dashboard, opened by the admin (no QR), with manual email/SMS buttons */
export type AdminView = { user: UserData; switcher?: React.ReactNode };

export default function App({
  language,
  initialName,
  adminView,
}: {
  language: Language;
  initialName: string;
  adminView?: AdminView;
}) {
  // Restore the signed-in user and the screen they were on after a reload
  const [saved] = useState(() => (adminView ? null : loadSession()));
  const [currentUser, setCurrentUser] = useState<UserData | null>(adminView?.user ?? saved?.user ?? null);
  const [activeTab, setActiveTab] = useState<DashboardTab>(
    saved?.tab && saved.tab !== "profile" && saved.tab !== "settings" ? saved.tab : "home",
  );
  const [profileOpen, setProfileOpen] = useState(false);
  const [analyticsSubTab, setAnalyticsSubTab] = useState<AnalyticsSubTab>(
    saved?.subTab ?? "overview",
  );

  // Shows this farmer as online on the admin Overview (never from the admin's Farm View)
  useAnnounceOnline(adminView ? null : currentUser?.systemId ?? null);

  // Real-time telemetry state
  const [telemetry, setTelemetry] = useState<Telemetry>(NO_READINGS);
  // Demo mode: sample readings, labelled "Demo data" on screen (never saved, never sent, no alerts by email/SMS)
  const demo = useDemoMode();

  // Remember where the user is (never in Farm View: it would replace a farmer's session in this browser)
  useEffect(() => {
    if (adminView) return;
    try {
      if (currentUser) {
        localStorage.setItem(
          SESSION_KEY,
          JSON.stringify({ user: currentUser, tab: activeTab, subTab: analyticsSubTab }),
        );
      } else {
        localStorage.removeItem(SESSION_KEY);
      }
    } catch {
      // ignore storage errors
    }
  }, [currentUser, activeTab, analyticsSubTab, adminView]);

  const [chartData, setChartData] = useState<HistoricalDataPoint[]>([]);
  // The newest reading, added to the end of the charts every second (the 24 h history itself reloads every 5 min)
  const [livePoint, setLivePoint] = useState<HistoricalDataPoint | null>(null);
  const chartLive = livePoint ? [...chartData, livePoint] : chartData;
  const [lastUpdated, setLastUpdated] = useState("No data yet"); // time of the last real reading

  // Sensor Trends chart: last 24 h of real readings (15-min averages). Refreshed every 5 min: at 1 reading/s each refresh reads ~86,400 rows
  const [trendsLive, setTrendsLive] = useState(false);
  useEffect(() => {
    if (!currentUser) return;
    let stop = false;
    const pull = async () => {
      try {
        const res = await fetch(`/api/sensor-data?systemId=${encodeURIComponent(liveSystemFor(currentUser.systemId))}&hours=24`, { cache: "no-store" });
        let { series } = (await res.json()) as { series?: { t: string; ph: number | null; temp: number | null; ec?: number | null; water?: number | null }[] };
        if (stop) return;
        // Demo mode: pH and EC come from sample data; temperature and water level stay real
        if (demo) {
          const base = series?.length ? series : demoSeries().map((p) => ({ ...p, temp: null, water: null }));
          series = base.map((p) => {
            const d = demoReading(Date.parse(p.t));
            return { ...p, ph: d.pH, ec: d.ec };
          });
        }
        if (!series) return;
        setTrendsLive(series.length > 0);
        setChartData(
          series.map((p) => ({
            time: new Date(p.t).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }),
            pH: p.ph ?? NaN,
            temp: p.temp ?? NaN,
            EC: p.ec ?? NaN,
            water: p.water ?? NaN,
          })),
        );
      } catch {
        // keep the last chart
      }
    };
    pull();
    const timer = setInterval(pull, 5 * 60_000);
    return () => {
      stop = true;
      clearInterval(timer);
      setChartData([]); // never show one farmer's history to the next
      setTrendsLive(false);
    };
  }, [currentUser, demo]);

  // Real sensors (ESP32 dev kit). Offline, or a sensor without a signal = null, shown as "--"
  const [liveSensors, setLiveSensors] = useState(false);
  useEffect(() => {
    if (!currentUser) return;
    let stop = false;
    let lastFresh = 0;
    const goOffline = () => {
      setLiveSensors(false);
      setTelemetry(NO_READINGS);
      setLivePoint(null);
    };
    const pull = async () => {
      try {
        // Every account shows the shared kit's live sensors (lib/shared-kit.ts)
        const res = await fetch(`/api/sensor-data?systemId=${encodeURIComponent(liveSystemFor(currentUser.systemId))}&limit=1`, { cache: "no-store" });
        const { latest, ageMs } = await res.json();
        if (stop) return;
        const at = latest ? new Date(latest.created_at).getTime() : 0;
        if (at) setLastUpdated(new Date(at).toLocaleTimeString());
        // How old the reading is comes from the server: this device's own clock may be wrong
        const age = typeof ageMs === "number" ? ageMs : Date.now() - at;
        if (!latest || age >= OFFLINE_AFTER_MS) return goOffline();
        lastFresh = Date.now(); // this device's clock, only compared with itself
        setLiveSensors(true);
        // Demo mode: pH and EC are sample readings (badged "Demo data"); temperature, water level and pump stay real
        const sample = demo ? demoReading() : null;
        const ph: number | null = sample ? sample.pH : latest.ph ?? null;
        const ec: number | null = sample ? sample.ec : latest.ec ?? null;
        setTelemetry({
          pH: ph,
          temp: latest.temp ?? null,
          ec,
          waterDistance: latest.water_distance == null ? null : Math.round(latest.water_distance),
          phVoltage: sample ? null : latest.ph_voltage ?? null,
          ecVoltage: sample ? null : latest.ec_voltage ?? null,
          pump: typeof latest.pump === "boolean" ? latest.pump : null,
          pumpNote: latest.pump_note ?? null,
        });
        setLivePoint({
          time: "Now",
          pH: ph ?? NaN,
          temp: latest.temp ?? NaN,
          EC: ec ?? NaN,
          water: latest.water_distance ?? NaN,
        });
      } catch {
        // a short network problem keeps the last reading, but never for longer than a minute
        if (!stop && Date.now() - lastFresh >= OFFLINE_AFTER_MS) goOffline();
      }
    };
    pull();
    const timer = setInterval(pull, 1000); // the ESP32 uploads pH, temperature and EC every second
    return () => {
      stop = true;
      clearInterval(timer);
      goOffline();
      setLastUpdated("No data yet");
    };
  }, [currentUser, demo]);

  // Auth Submit Handlers
  const handleLoginSuccess = (userData: UserData, startTab: DashboardTab = "home") => {
    setCurrentUser(userData);
    setActiveTab(startTab);
  };

  const handleLogout = () => {
    fetch("/api/qr-login", { method: "DELETE" }).catch(() => {});
    setCurrentUser(null);
    setActiveTab("home");
  };

  if (!currentUser) {
    return (
      <AuthScreen
        language={language}
        initialName={initialName}
        onLogin={handleLoginSuccess}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#f6f4ec] text-slate-800 flex justify-center selection:bg-[#b5cf8a] selection:text-black font-sans">
      {/* Mobile Shell Frame */}
      <div className="w-full max-w-md md:max-w-3xl lg:max-w-none bg-linear-to-b from-[#f7f5ee] via-[#f3f1e7] to-[#efede2] flex flex-col lg:flex-row min-h-screen relative shadow-2xl border-x lg:border-x-0 border-[#a3c585]/15 pb-20 lg:pb-0">
        <div className="flex-1 flex flex-col min-w-0 lg:order-2">
        {adminView && (
          <div className="sticky top-0 z-40 px-4 lg:px-8 py-2 bg-amber-50 border-b border-amber-200 text-amber-900 flex flex-wrap items-center gap-x-3 gap-y-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider">
              <ShieldCheck className="w-4 h-4" /> Admin view
            </span>
            <span className="text-xs">
              Viewing <b>{currentUser?.name}</b>&apos;s farm · {currentUser?.systemId}
            </span>
            <span className="ml-auto flex items-center gap-2">
              {adminView.switcher}
              <Link href="/admin" className="h-8 px-3 rounded-lg border border-amber-300 bg-white text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-amber-100">
                <ArrowLeft className="w-3.5 h-3.5" /> Back to admin
              </Link>
            </span>
          </div>
        )}

        {/* Status Bar Header */}
        <div className="px-4 lg:px-8 py-2 lg:py-0 lg:h-[89px] grid grid-cols-[1fr_auto_1fr] items-center gap-3 text-xs lg:text-base font-semibold text-[#e8f0d8] tracking-wider bg-[#1f3324] border-b border-white/10 lg:bg-white lg:text-[#1f3324] lg:border-[#a3c585]/40 lg:shadow-sm">
          <span className="justify-self-start">
            {new Date().toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })}
          </span>
          <div className="flex items-center gap-2.5">
            <span className="lg:hidden"><Logo size={32} /></span>
            <span className="hidden lg:inline"><Logo size={46} /></span>
            <div className="leading-tight tracking-normal">
              <div className="text-base lg:text-lg font-bold tracking-tight text-white lg:text-[#1f3324]">
                Hydro<span className="text-[#a8d46f] lg:text-[#5a8a2e]">Sense</span>
              </div>
              <div className="hidden sm:block text-[10px] font-normal uppercase tracking-[0.18em] text-[#c9d6b5]/70 lg:text-stone-500">Smart Hydroponics</div>
            </div>
          </div>
          <span className="justify-self-end flex items-center gap-2">
            {demo && (
            <span
              title="Demo mode: pH and EC are sample readings; temperature and water level are live"
              className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-900"
            >
              <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
              pH &amp; EC: demo
            </span>
            )}
            <span
              title={liveSensors ? "Live readings from your ESP32 sensors" : "Sensors offline - no readings"}
              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${liveSensors ? "bg-[#a8d46f]/20 text-[#a8d46f] lg:bg-[#7cb342]/15 lg:text-[#4f7f25]" : "bg-white/10 text-white/60 lg:bg-stone-100 lg:text-stone-500"}`}
            >
              <span className={`w-1.5 h-1.5 rounded-full ${liveSensors ? "bg-[#a8d46f] lg:bg-[#7cb342] animate-pulse" : "bg-white/40 lg:bg-stone-400"}`} />
              <span><span className="hidden sm:inline">Sensors </span><span className="capitalize sm:normal-case">{liveSensors ? "live" : "offline"}</span></span>
            </span>
            <span className="hidden sm:inline">{new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
          </span>
        </div>

        {/* Content Views */}
        <main className="flex-1 px-4 py-3 lg:px-10 lg:py-8 w-full lg:max-w-6xl lg:mx-auto overflow-y-auto">
          <DemoBanner />
          {adminView && activeTab !== "reports" && (
            <AdminTabBar tab={activeTab} user={currentUser} telemetry={telemetry} liveSensors={liveSensors} lastUpdated={lastUpdated} />
          )}
          {activeTab === "home" && (
            <HomeView
              user={currentUser}
              telemetry={telemetry}
              liveSensors={liveSensors}
              lastUpdated={lastUpdated}
              language={language}
              onNavigateAnalytics={() => {
                setAnalyticsSubTab("plant"); // opened from the leaf card
                setActiveTab("analytics");
              }}
              onOpenSettings={() => !adminView && setProfileOpen(true)}
              onOpenAlerts={() => setActiveTab("alerts")}
            />
          )}

          {activeTab === "analytics" && (
            <AnalyticsView
              telemetry={telemetry}
              chartData={chartLive}
              trendsLive={trendsLive}
              subTab={analyticsSubTab}
              setSubTab={setAnalyticsSubTab}
              user={currentUser}
            />
          )}

          {activeTab === "cameras" && <CameraView systemId={currentUser.systemId} />}

          {activeTab === "alerts" && (
            <AlertsView user={currentUser} telemetry={telemetry} liveSensors={liveSensors} lastUpdated={lastUpdated} admin={Boolean(adminView)} />
          )}

          {activeTab === "reports" && (
            <ReportsView
              user={currentUser}
              sensors={telemetry}
              sensorHistory={chartLive
                .map((p) => ({
                  time: p.time,
                  pH: Number.isNaN(p.pH) ? null : p.pH,
                  temp: Number.isNaN(p.temp) ? null : p.temp,
                  ec: Number.isNaN(p.EC) ? null : p.EC,
                }))}
            />
          )}


        </main>
        </div>

        {/* Bottom Navigation Bar (left sidebar on desktop) */}
        <nav className="fixed bottom-0 max-w-md md:max-w-3xl w-full bg-[#1f3324] backdrop-blur-xl border-t border-[#2c4a33] px-3 py-2 flex justify-around items-center z-50 lg:order-1 lg:sticky lg:top-0 lg:h-screen lg:w-68 lg:max-w-none lg:shrink-0 lg:flex-col lg:justify-start lg:items-stretch lg:gap-1 lg:px-4 lg:py-5 lg:border-t-0 lg:bg-[#1f3324]">
          <div className="hidden lg:block px-3 pt-2 pb-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-[#c9d6b5]/60">
            Menu
          </div>
          <NavItem
            icon={<Home className="w-5 h-5" />}
            label="Dashboard"
            active={activeTab === "home"}
            onClick={() => setActiveTab("home")}
          />
          <NavItem
            icon={<BarChart2 className="w-5 h-5" />}
            label="Analytics"
            active={activeTab === "analytics"}
            onClick={() => setActiveTab("analytics")}
          />
          <NavItem
            icon={<Camera className="w-5 h-5" />}
            label="Plant Monitoring"
            active={activeTab === "cameras"}
            onClick={() => setActiveTab("cameras")}
          />
          <NavItem
            icon={<Bell className="w-5 h-5" />}
            label="Alerts"
            active={activeTab === "alerts"}
            onClick={() => setActiveTab("alerts")}
            badge={
              buildAlerts(telemetry, liveSensors, lastUpdated).filter((a) => a.type === "warning").length || undefined
            }
          />
          <div className="hidden lg:block">
            <NavItem
              icon={<FileText className="w-5 h-5" />}
              label="Reports"
              active={activeTab === "reports"}
              onClick={() => setActiveTab("reports")}
            />
          </div>

          {adminView ? (
            <div className="hidden lg:flex flex-col gap-3 mt-auto pt-4">
              <Link
                href="/admin"
                className="flex items-center gap-3 p-3 rounded-xl border border-white/10 bg-white/5 text-sm font-semibold text-white hover:bg-white/10 transition"
              >
                <ArrowLeft className="w-4 h-4" /> Back to admin
              </Link>
            </div>
          ) : (
            <>
          <div className="hidden lg:block px-3 pt-5 pb-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-[#c9d6b5]/60">
            Account
          </div>
          <NavItem
            icon={<Settings className="w-5 h-5" />}
            label="Settings"
            active={profileOpen}
            onClick={() => setProfileOpen(true)}
          />

          {/* System status + user card (desktop) */}
          <div className="hidden lg:flex flex-col gap-3 mt-auto pt-4">
            <div className="flex items-center gap-3 p-2 rounded-xl border border-white/10 bg-white/5">
              <button
                onClick={() => setProfileOpen(true)}
                className="flex items-center gap-3 min-w-0 flex-1 text-left rounded-lg hover:bg-white/5 transition"
                title="Open profile"
              >
              <div className="w-9 h-9 rounded-full bg-linear-to-br from-[#7cb342] to-[#d4a373] text-[#132118] text-sm font-bold flex items-center justify-center shrink-0">
                {currentUser.name.charAt(0).toUpperCase()}
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-sm font-semibold text-white truncate">{currentUser.name}</div>
                <div className="text-[11px] text-[#c9d6b5]/70 truncate">{currentUser.systemId}</div>
              </div>
              </button>
              <button
                onClick={handleLogout}
                className="p-2 rounded-lg text-[#c9d6b5]/70 hover:text-red-300 hover:bg-red-500/10 transition"
                aria-label="Log out"
                title="Log out"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </div>
            </>
          )}
        </nav>
      </div>

      {!adminView && <RobotHelper readings={{ pH: telemetry.pH, temp: telemetry.temp, ec: telemetry.ec, waterDistance: telemetry.waterDistance }} live={liveSensors} name={currentUser.name} onNavigate={(target) => {
        if (target === "water") setAnalyticsSubTab("water");
        if (target === "plant") setAnalyticsSubTab("plant");
        setActiveTab(target === "water" || target === "plant" ? "analytics" : target);
      }} onSignInAgain={handleLogout} />}

      {profileOpen && (
        <ProfileModal
          user={currentUser}
          lastUpdated={lastUpdated}
          onClose={() => setProfileOpen(false)}
          onSave={(name) => setCurrentUser({ ...currentUser, name })}
          onNavigate={(tab) => {
            setActiveTab(tab);
            setProfileOpen(false);
          }}
          onLogout={() => {
            setProfileOpen(false);
            handleLogout();
          }}
        />
      )}
    </div>
  );
}

// ============================================================================
// AUTHENTICATION SCREEN (SIGN IN / SIGN UP)
// ============================================================================
function AuthScreen({
  language,
  initialName,
  onLogin,
}: {
  language: Language;
  initialName: string;
  onLogin: (user: UserData, startTab?: DashboardTab) => void;
}) {
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [name, setName] = useState(initialName);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [errorMessage, setErrorMessage] = useState("");

  const hasMinLength = password.length >= 8;
  const hasNumber = /\d/.test(password);
  const hasUppercase = /[A-Z]/.test(password);
  const passwordIsValid = hasMinLength && hasNumber && hasUppercase;
  const copy =
    language === "tl"
      ? {
          subtitle: "IoT-Based Hydroponics Monitoring Using Multimodal Plant Health Analytics and Water Quality Anomaly Detection",
          welcomeBack: "Maligayang pagbabalik",
          createAccount: "Gumawa ng account",
          signInDescription: "Mag-sign in para subaybayan ang iyong hydroponic system",
          signUpDescription: "Simulan ang pamamahala sa iyong hydroponic system",
          fullName: "Buong pangalan",
          email: "Email address",
          password: "Password",
          confirmPassword: "Kumpirmahin ang password",
          hidePassword: "Itago ang password",
          showPassword: "Ipakita ang password",
          hideConfirmPassword: "Itago ang kumpirmasyon ng password",
          showConfirmPassword: "Ipakita ang kumpirmasyon ng password",
          passwordRequirements: "Kumpletuhin ang lahat ng kailangan sa password.",
          passwordsMismatch: "Hindi magkatugma ang mga password.",
          forgotPassword: "Nakalimutan ang password?",
          resetPasswordAlert: "Naipadala na ang mga tagubilin sa pag-reset ng password sa iyong email.",
          signIn: "Mag-sign in",
          signUp: "Gumawa ng account",
          newToApp: "Bago ka sa HydroSense?",
          existingAccount: "May account ka na ba?",
          switchToSignUp: "Gumawa ng account",
          switchToSignIn: "Mag-sign in",
          minLength: "Hindi bababa sa 8 character",
          includesNumber: "May kasamang numero",
          includesUppercase: "May malaking titik",
        }
      : {
          subtitle: "IoT-Based Hydroponics Monitoring Using Multimodal Plant Health Analytics and Water Quality Anomaly Detection",
          welcomeBack: "Welcome Back",
          createAccount: "Create Account",
          signInDescription: "Sign in to monitor your hydroponic system",
          signUpDescription: "Start managing your hydroponic system",
          fullName: "Full Name",
          email: "Email Address",
          password: "Password",
          confirmPassword: "Confirm Password",
          hidePassword: "Hide password",
          showPassword: "Show password",
          hideConfirmPassword: "Hide confirm password",
          showConfirmPassword: "Show confirm password",
          passwordRequirements: "Please fulfill all password requirements.",
          passwordsMismatch: "Passwords do not match.",
          forgotPassword: "Forgot Password?",
          resetPasswordAlert: "Password reset instructions have been dispatched to your email.",
          signIn: "Sign In",
          signUp: "Create Account",
          newToApp: "New to HydroSense?",
          existingAccount: "Already have an account?",
          switchToSignUp: "Create an Account",
          switchToSignIn: "Sign In",
          minLength: "At least 8 characters",
          includesNumber: "Includes a number",
          includesUppercase: "Includes an uppercase letter",
        };

  const [useEmailLogin, setUseEmailLogin] = useState(false);

  const [qrError, setQrError] = useState("");
  const [scannerKey, setScannerKey] = useState(0);

  // Verify the scanned QR badge against the farmer accounts
  async function handleQrScan(text: string) {
    setQrError("");
    try {
      const res = await fetch("/api/qr-login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: text }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.user) throw new Error(data.error || "Sign in failed.");
      onLogin(data.user, "cameras"); // QR badge opens Plant Monitoring
    } catch (err) {
      setQrError(err instanceof Error ? err.message : "Sign in failed.");
      setScannerKey((k) => k + 1); // reset the scanner so they can try again
    }
  }

  function changeMode(newMode: "signin" | "signup") {
    setMode(newMode);
    setPassword("");
    setConfirmPassword("");
    setShowPassword(false);
    setShowConfirmPassword(false);
    setErrorMessage("");
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage("");

    if (mode === "signup") {
      if (!passwordIsValid) {
        setErrorMessage(copy.passwordRequirements);
        return;
      }
      if (password !== confirmPassword) {
        setErrorMessage(copy.passwordsMismatch);
        return;
      }
    }

    // Success login transition
    const formattedName = name.trim() || (email ? email.split("@")[0] : "Princess");
    onLogin({
      name: formattedName.charAt(0).toUpperCase() + formattedName.slice(1),
      email: email || "user@hydrosense.io",
      role: "System Admin",
      systemId: "HS-IOT-9982",
    });
  }

  return (
    <main className="auth-screen h-dvh w-full flex items-center justify-center p-4 relative overflow-hidden overscroll-none bg-white text-[#132118] font-sans">
      <Image
        src={hydroponicBackground}
        alt=""
        fill
        priority
        sizes="100vw"
        className="object-cover"
      />
      <div className="absolute inset-0 bg-white" aria-hidden="true" />

      <div className="auth-content relative z-10 w-full max-w-105 flex flex-col items-center">
        {/* Brand */}
        <div className="auth-brand flex flex-col items-center text-center mb-6">
          <Logo size={72} className="auth-brand-image" />
          <h1 className="m-0 text-3xl font-bold tracking-tight text-[#132118] mt-2">
            {initialName.trim()
              ? `${language === "tl" ? "Kumusta" : "Hello"}, ${initialName.trim()}!`
              : language === "tl" ? "Maligayang pagdating!" : "Welcome!"}
          </h1>
          <p className="auth-brand-subtitle mt-1 text-xs text-balance text-slate-600">
            {copy.subtitle}
          </p>
        </div>

        {/* Card */}
        {!useEmailLogin ? (
        <section className="qr-card w-full p-6 bg-white border border-slate-200 shadow-xl">
          <h2 className="m-0 text-center text-2xl font-bold text-[#132118] mb-1">Scan to Sign In</h2>
          <p className="m-0 text-center text-xs text-slate-600 mb-5">
            Scan your HydroSense QR badge or upload a photo of it
          </p>
          {qrError && (
            <div className="mb-4 p-2.5 bg-red-50 border border-red-200 text-red-700 text-xs text-center">
              {qrError}
            </div>
          )}
          <QrScanner key={scannerKey} onScan={handleQrScan} />
        </section>
        ) : (
        <section className="auth-card w-full p-6 rounded-3xl border border-[#cfe3a8]/55 bg-linear-to-br from-[#6fff55]/25 via-[#3d5a3a]/75 to-white/90 backdrop-blur-xl shadow-[0_0_25px_rgba(0,255,213,0.12)]">
          <h2 className="m-0 text-center text-2xl font-bold text-[#1f3324] mb-1">
            {mode === "signin" ? copy.welcomeBack : copy.createAccount}
          </h2>
          <p className="m-0 text-center text-xs text-[#2c3e2f] mb-6">
            {mode === "signin"
              ? copy.signInDescription
              : copy.signUpDescription}
          </p>

          {errorMessage && (
            <div className="mb-4 p-2.5 rounded-xl bg-red-500/20 border border-red-400/40 text-red-700 text-xs text-center font-medium">
              {errorMessage}
            </div>
          )}

          <form onSubmit={handleSubmit} className="flex flex-col gap-3">
            {mode === "signup" && (
              <div className="flex items-center gap-3 h-12 px-3.5 rounded-xl border border-[#dce8c8]/50 bg-stone-500/10 text-[#1f3324] focus-within:border-[#b5cf8a] focus-within:bg-stone-500/15 focus-within:shadow-[0_0_12px_rgba(0,255,213,0.2)] transition">
                <UserIcon />
                <input
                  type="text"
                  name="name"
                  placeholder={copy.fullName}
                  autoComplete="name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full h-full bg-transparent border-none outline-none text-[#1f3324] text-xs placeholder-[#2c3e2f]"
                  required
                />
              </div>
            )}

            <div className="flex items-center gap-3 h-12 px-3.5 rounded-xl border border-[#dce8c8]/50 bg-stone-500/10 text-[#1f3324] focus-within:border-[#b5cf8a] focus-within:bg-stone-500/15 focus-within:shadow-[0_0_12px_rgba(0,255,213,0.2)] transition">
              <MailIcon />
              <input
                type="email"
                name="email"
                placeholder={copy.email}
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full h-full bg-transparent border-none outline-none text-[#1f3324] text-xs placeholder-[#2c3e2f]"
                required
              />
            </div>

            <div className="flex items-center gap-3 h-12 px-3.5 rounded-xl border border-[#dce8c8]/50 bg-stone-500/10 text-[#1f3324] focus-within:border-[#b5cf8a] focus-within:bg-stone-500/15 focus-within:shadow-[0_0_12px_rgba(0,255,213,0.2)] transition">
              <LockIcon />
              <input
                type={showPassword ? "text" : "password"}
                name="password"
                placeholder={copy.password}
                autoComplete={mode === "signin" ? "current-password" : "new-password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full h-full bg-transparent border-none outline-none text-[#1f3324] text-xs placeholder-[#2c3e2f]"
                required
              />
              <button
                type="button"
                className="p-0 border-none bg-transparent text-[#1f3324] cursor-pointer hover:text-[#5a8a2e]"
                onClick={() => setShowPassword(!showPassword)}
                aria-label={showPassword ? copy.hidePassword : copy.showPassword}
              >
                <EyeIcon />
              </button>
            </div>

            {mode === "signup" && (
              <>
                <div className="flex items-center gap-3 h-12 px-3.5 rounded-xl border border-[#dce8c8]/50 bg-stone-500/10 text-[#1f3324] focus-within:border-[#b5cf8a] focus-within:bg-stone-500/15 focus-within:shadow-[0_0_12px_rgba(0,255,213,0.2)] transition">
                  <LockIcon />
                  <input
                    type={showConfirmPassword ? "text" : "password"}
                    name="confirmPassword"
                    placeholder={copy.confirmPassword}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="w-full h-full bg-transparent border-none outline-none text-[#1f3324] text-xs placeholder-[#2c3e2f]"
                    required
                  />
                  <button
                    type="button"
                    className="p-0 border-none bg-transparent text-[#1f3324] cursor-pointer hover:text-[#5a8a2e]"
                    onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                    aria-label={
                      showConfirmPassword
                        ? copy.hideConfirmPassword
                        : copy.showConfirmPassword
                    }
                  >
                    <EyeIcon />
                  </button>
                </div>

                {password.length > 0 && (
                  <div className="flex flex-col gap-1.5 pl-4 py-1 animate-fadeIn">
                    <PasswordRule valid={hasMinLength}>{copy.minLength}</PasswordRule>
                    <PasswordRule valid={hasNumber}>{copy.includesNumber}</PasswordRule>
                    <PasswordRule valid={hasUppercase}>{copy.includesUppercase}</PasswordRule>
                  </div>
                )}
              </>
            )}

            {mode === "signin" && (
              <div className="flex justify-end mb-1">
                <button
                  type="button"
                  className="border-none bg-transparent text-[#2c3e2f] text-xs cursor-pointer hover:underline"
                  onClick={() => alert(copy.resetPasswordAlert)}
                >
                  {copy.forgotPassword}
                </button>
              </div>
            )}

            <button
              type="submit"
              className="w-full h-12 mt-2 rounded-full border border-stone-200 bg-linear-to-r from-[#8bc34a] to-[#8bc34a] text-[#22392a] text-sm font-bold cursor-pointer shadow-[0_0_16px_rgba(0,255,183,0.55)] hover:scale-[1.01] active:scale-[0.99] transition duration-200"
            >
              {mode === "signin" ? copy.signIn : copy.signUp}
            </button>
          </form>

          <p className="mt-5 text-center text-xs text-[#2c3e2f]">
            {mode === "signin" ? copy.newToApp : copy.existingAccount}
            <button
              type="button"
              className="ml-2 border-none bg-transparent text-[#5a8a2e] font-bold cursor-pointer hover:underline"
              onClick={() => changeMode(mode === "signin" ? "signup" : "signin")}
            >
              {mode === "signin" ? copy.switchToSignUp : copy.switchToSignIn}
            </button>
          </p>
          <p className="mt-3 text-center text-xs">
            <button
              type="button"
              className="border-none bg-transparent text-[#5a8a2e] font-bold cursor-pointer hover:underline"
              onClick={() => setUseEmailLogin(false)}
            >
              Scan QR badge instead
            </button>
          </p>
        </section>
        )}
      </div>
      <style jsx global>{`
        .auth-screen {
          max-height: 100dvh;
        }

        .auth-content {
          max-height: 100%;
        }

        @media (max-height: 700px) {
          .auth-screen {
            padding: 8px;
          }

          .auth-brand {
            margin-bottom: 8px;
          }

          .auth-brand-image {
            width: 56px;
            height: 56px;
          }

          .auth-brand h1 {
            margin-top: 0;
            font-size: 1.5rem;
            line-height: 1.8rem;
          }

          .auth-brand-subtitle {
            display: none;
          }

          .auth-card {
            padding: 12px;
          }

          .auth-card > p {
            margin-bottom: 12px;
          }

          .auth-card form {
            gap: 8px;
          }

          .auth-card form > div:not(.animate-fadeIn) {
            height: 42px;
          }

          .auth-card form > button[type="submit"] {
            height: 42px;
            margin-top: 4px;
          }

          .auth-card > p:last-child {
            margin-top: 12px;
          }
        }
      `}</style>
    </main>
  );
}

type LatestLeaf = { t: number; level: LeafLevel; health: number; image: string };

/** Latest real Snapshot AI result saved to this account */
function useLatestLeaf(systemId: string): LatestLeaf | null {
  const [leaf, setLeaf] = useState<LatestLeaf | null>(null);
  useEffect(() => {
    let stop = false;
    const load = async () => {
      try {
        const res = await fetch(`/api/plant-data?systemId=${encodeURIComponent(systemId)}&snapshots=1`);
        const snap = (await res.json()).snapshots?.[0];
        if (!stop && snap) setLeaf({ t: snap.t, level: snap.analysis.level, health: snap.analysis.health, image: snap.overlay });
      } catch {
        // keep the last result
      }
    };
    load();
    const timer = setInterval(load, 60_000);
    return () => {
      stop = true;
      clearInterval(timer);
    };
  }, [systemId]);
  return leaf;
}

const SCAN_MAX_AGE_MS = 24 * 60 * 60_000; // an older scan says nothing about the plant now

/** Everything the Analytics page checks: water sensors + leaf scan */
function buildChecks(t: Telemetry, leaf: LatestLeaf | null): SystemCheck[] {
  const offline = Object.values(t).every((v) => v === null);
  const sensor = (name: string, target: string, value: string | null, status: { label: string; tone: Tone; tip: string } | null, missing: string): SystemCheck =>
    value !== null && status
      ? { area: "water", name, target, value, state: status.tone, label: status.label, tip: status.tip }
      : {
          area: "water", name, target, value: "--", state: "none", label: offline ? "Sensors offline" : missing,
          tip: offline ? "No data from the ESP32. Check its power and Wi-Fi." : "No valid reading, so this could not be checked. Check the sensor's wires and probe.",
        };
  const water = t.waterDistance === null ? null : waterGrade(t.waterDistance);
  const checks = [
    sensor("pH", "5.5–6.5", t.pH === null ? null : String(t.pH), t.pH === null ? null : readingStatus("pH", t.pH), noReadingReason(t.phVoltage, "D35")),
    sensor("Temperature", "18–22 °C", t.temp === null ? null : `${t.temp} °C`, t.temp === null ? null : readingStatus("temp", t.temp), "No reading"),
    sensor("EC / TDS", EC_OPTIMAL, t.ec === null ? null : `${t.ec} mS/cm`, t.ec === null ? null : readingStatus("ec", t.ec), noReadingReason(t.ecVoltage, "D32")),
    sensor("Water distance", "4–7 cm", t.waterDistance === null ? null : `${t.waterDistance} cm`, water && { label: water.label, tone: water.ok ? "good" : "warn", tip: water.message }, "No reading"),
  ];

  const plant = { area: "plant" as const, name: "Leaf condition", target: "Healthy" };
  if (!leaf) return [...checks, { ...plant, value: "--", state: "none", label: "No scan yet", tip: "Open Plant Monitoring with the camera live to scan the leaves." }];
  const when = new Date(leaf.t).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
  if (Date.now() - leaf.t > SCAN_MAX_AGE_MS) return [...checks, { ...plant, value: "--", state: "none", label: "Scan is old", tip: `The last scan was ${when}. Open Plant Monitoring to scan again.` }];
  if (leaf.level === "none") return [...checks, { ...plant, value: "--", state: "none", label: "No plant in picture", tip: `The scan on ${when} found no plant. Point the camera at the leaves.` }];
  return [...checks, { ...plant, value: `${Math.round(leaf.health)}%`, state: leaf.level === "healthy" ? "good" : "warn", label: LEVELS[leaf.level].label, tip: `${LEVELS[leaf.level].advice} Last scan: ${when}.` }];
}

// ============================================================================
// HOME / DASHBOARD VIEW (MATCHES IMAGE 1 PREVIEW)
// ============================================================================
function HomeView({
  user,
  telemetry,
  liveSensors,
  lastUpdated,
  language,
  onNavigateAnalytics,
  onOpenSettings,
  onOpenAlerts,
}: {
  user: UserData;
  telemetry: Telemetry;
  liveSensors: boolean;
  lastUpdated: string;
  language: Language;
  onNavigateAnalytics: () => void;
  onOpenSettings: () => void;
  onOpenAlerts: () => void;
}) {
  const demo = useDemoMode(); // pH and EC cards show the "Demo data" badge
  const phStatus = telemetry.pH === null ? null : readingStatus("pH", telemetry.pH);
  const tempStatus = telemetry.temp === null ? null : readingStatus("temp", telemetry.temp);
  const ec = telemetry.ec === null ? null : ecGrade(telemetry.ec);
  const water = telemetry.waterDistance === null ? null : waterGrade(telemetry.waterDistance);

  const leaf = useLatestLeaf(user.systemId);

  return (
    <div className="space-y-4 animate-fadeIn">
      {/* Greeting Banner */}
      <div className="rounded-2xl p-4 bg-linear-to-r from-white/80 to-white/90 border border-[#a3c585]/20 flex items-center gap-3 backdrop-blur-md shadow-lg">
        <div className="w-12 h-12 rounded-xl bg-[#7cb342]/20 border border-[#7cb342]/40 flex items-center justify-center text-[#4f7f25] shrink-0">
          <User className="w-6 h-6" />
        </div>
        <div className="min-w-0 flex-1">
          <h1 className="text-base font-bold text-[#1f3324] leading-snug">
            {getTimeBasedGreeting(language)}, {user.name}!
          </h1>
          <p className="text-xs text-stone-800/80">{liveSensors ? "Here is your hydroponic system at a glance." : "No sensor readings. Check the ESP32's power and Wi-Fi."}</p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenAlerts}
            aria-label="Alerts"
            title="Alerts"
            className="p-2.5 rounded-xl bg-white border border-[#a3c585]/40 text-[#4f7f25] hover:bg-[#7cb342]/10 hover:border-[#7cb342]/60 transition"
          >
            <Bell className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Settings"
            title="Settings"
            className="p-2.5 rounded-xl bg-white border border-[#a3c585]/40 text-[#4f7f25] hover:bg-[#7cb342]/10 hover:border-[#7cb342]/60 transition"
          >
            <Sliders className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Hydroponic Plant Banner Image */}
      <div className="relative rounded-2xl overflow-hidden border border-[#a3c585]/20 shadow-lg group">
        <img
          src="/farm-banner.jpg"
          alt="Lettuce growing at Greentop Hydroponic Farm"
          className="w-full h-32 lg:h-56 object-cover object-[50%_12%] transition-transform duration-500 group-hover:scale-105"
        />
        <div className="absolute inset-0 bg-linear-to-t from-[#f6f4ec] via-transparent to-transparent" />
      </div>

      {/* Water Quality: pH, Temperature, EC/TDS, Water level */}
      <div className="p-4 rounded-2xl bg-white border border-[#a3c585]/20 backdrop-blur-md">
      <div className="flex items-center gap-2 mb-3">
        <Droplets className="w-4 h-4 text-[#6b9a3d]" />
        <h3 className="text-xs font-semibold text-stone-800 tracking-wider uppercase">Water Quality</h3>
        <span className="ml-auto text-[10px] text-stone-500 tabular-nums">{liveSensors ? `Updated ${lastUpdated}` : "No readings"}</span>
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 lg:gap-4">
        <KpiCard
          icon={Droplets}
          label="pH"
          value={telemetry.pH}
          status={phStatus ? { label: phStatus.label, tip: phStatus.tip, badge: badgeClass(phStatus.tone) } : noSignal(telemetry.phVoltage, "D35")}
          scale={PH_SCALE}
          target="5.5–6.5"
          demo={demo}
        />
        <KpiCard
          icon={Thermometer}
          label="Temperature"
          value={telemetry.temp}
          unit="°C"
          status={tempStatus && telemetry.temp !== null ? { label: tempStatus.label, tip: tempStatus.tip, badge: tempGrade(telemetry.temp).badge } : noSignal(null, "D4")}
          scale={TEMP_SCALE}
          target="18–22 °C"
        />
        <KpiCard
          icon={Zap}
          label="EC / TDS"
          value={telemetry.ec}
          unit="mS/cm"
          status={ec ? { label: ec.label, tip: ec.message, badge: ec.badge } : noSignal(telemetry.ecVoltage, "D32")}
          scale={EC_SCALE}
          target="0.8–1.2"
          demo={demo}
          detail={telemetry.ec === null ? undefined : `≈ ${ecToPpm(telemetry.ec)} ppm`}
        />
        <KpiCard
          icon={Waves}
          label="Water Level"
          value={telemetry.waterDistance}
          unit="cm"
          status={water ? { label: water.label, tip: water.message, badge: water.badge } : noSignal(null, "D18")}
          scale={WATER_SCALE}
          marker={telemetry.waterDistance !== null && telemetry.waterDistance <= MAX_TANK_CM ? telemetry.waterDistance : null}
          target="4–7 cm to water"
        />
      </div>
      </div>

      {/* Refill pump (XY-MOS): live state from the ESP32 */}
      <PumpCard live={liveSensors} pump={telemetry.pump} note={telemetry.pumpNote} distance={telemetry.waterDistance} />

      {/* Leaf Status (AI Analysis) Card */}
      <div
        onClick={onNavigateAnalytics}
        className="cursor-pointer p-4 rounded-2xl bg-linear-to-r from-white/90 to-white/90 border border-[#a3c585]/30 backdrop-blur-md shadow-lg hover:border-[#7cb342]/60 transition group"
      >
        <div className="flex justify-between items-center mb-2">
          <h3 className="text-xs font-semibold text-stone-800 tracking-wider uppercase">
            Leaf Status (AI Analysis)
          </h3>
          <ChevronRight className="w-4 h-4 text-stone-500 group-hover:translate-x-1 transition" />
        </div>

        <div className="flex items-center justify-between mt-3">
          <div className="flex items-center gap-3">
            {leaf ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={leaf.image} alt="Latest leaf scan" className="w-12 h-12 rounded-xl object-cover border border-[#7cb342]/40" />
            ) : (
              <div className="w-12 h-12 rounded-xl bg-stone-100 border border-stone-200 flex items-center justify-center text-stone-400">
                <Camera className="w-5 h-5" />
              </div>
            )}
            <div>
              <div className="text-base font-bold text-[#1f3324]">{leaf ? LEVELS[leaf.level].label : "No scan yet"}</div>
              <div className="text-xs text-stone-600">
                {!leaf ? "Open Plant Monitoring with the camera live" : leaf.level === "none" ? "No plant found in the picture" : `Plant health ${Math.round(leaf.health)}%`}
              </div>
            </div>
          </div>
          {leaf && (
            <span className="text-[10px] text-stone-600/60 bg-stone-500/5 px-2 py-1 rounded-md border border-stone-200">
              Last scan: {new Date(leaf.t).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// ANALYTICS & INSIGHTS VIEW (MATCHES IMAGE 2 PREVIEW)
// ============================================================================
function AnalyticsView({
  telemetry,
  chartData,
  trendsLive,
  subTab,
  setSubTab,
  user,
}: {
  user: UserData;
  telemetry: Telemetry;
  chartData: HistoricalDataPoint[];
  trendsLive?: boolean;
  subTab: AnalyticsSubTab;
  setSubTab: React.Dispatch<React.SetStateAction<AnalyticsSubTab>>;
}) {
  const grade = telemetry.temp === null ? null : tempGrade(telemetry.temp);
  const checks = buildChecks(telemetry, useLatestLeaf(user.systemId));
  return (
    <div className="space-y-4 animate-fadeIn">
      {/* View Header */}
      <div className="flex items-center justify-between py-2">
        <h2 className="text-lg font-bold text-[#1f3324]">Analytics & Insights</h2>
      </div>

      {/* Sub-tab Switcher: Overview | Plant Health | Water Quality */}
      <div className="grid grid-cols-3 p-1 rounded-xl bg-white border border-stone-200 text-xs">
        {([["overview", "Overview"], ["plant", "Plant Health"], ["water", "Water Quality"]] as const).map(([tab, label]) => (
          <button
            key={tab}
            type="button"
            aria-pressed={subTab === tab}
            onClick={() => setSubTab(tab)}
            className={`py-2 rounded-lg transition ${
              subTab === tab ? "bg-[#7cb342] text-[#1e3324] font-bold" : "font-medium text-stone-600 hover:bg-[#7cb342]/10 hover:text-stone-900"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {subTab === "overview" && <AnalyticsOverview checks={checks} onOpen={setSubTab} />}

      {subTab === "water" && (
      <>
      <ReadingsTable checks={checks.filter((c) => c.area === "water")} />

      {/* Sensor Trends (Last 24 Hours) - Interactive Chart */}
      <div className="p-4 rounded-2xl bg-white border border-[#a3c585]/25 backdrop-blur-md shadow-lg">
        <div className="flex justify-between items-center mb-3">
          <h3 className="text-xs font-bold text-[#1f3324] tracking-wide">
            Sensor Trends <span className="text-stone-600/60 font-normal">(Last 24 Hours)</span>
          </h3>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[10px] font-semibold border ${
              trendsLive ? "bg-[#7cb342]/10 border-[#7cb342]/30 text-[#4f7f25]" : "bg-stone-100 border-stone-200 text-stone-500"
            }`}
          >
            <span className={`w-1.5 h-1.5 rounded-full ${trendsLive ? "bg-[#7cb342] animate-pulse" : "bg-stone-400"}`} />
            {trendsLive ? "From ESP32 sensors" : "No data"}
          </span>
        </div>

        {/* Legend */}
        <div className="flex items-center gap-4 text-[11px] mb-3 text-stone-800">
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#a3c585]" />
            <span>pH{chartData.every((p) => Number.isNaN(p.pH)) && <span className="text-stone-500"> · no readings yet</span>}</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#FFB800]" />
            <span>Temp (°C)</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#A855F7]" />
            <span>EC (mS/cm){chartData.every((p) => Number.isNaN(p.EC)) && <span className="text-stone-400"> · no readings yet</span>}</span>
          </div>
        </div>

        {/* Recharts Area Chart */}
        <div className="relative h-56 w-full">
          {chartData.length === 0 && (
            <div className="absolute inset-0 z-10 flex items-center justify-center text-xs text-stone-500">No sensor readings in the last 24 hours</div>
          )}
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={chartData} margin={{ top: 5, right: 10, left: 0, bottom: 0 }}>
              <defs>
                <linearGradient id="colorPH" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#a3c585" stopOpacity={0.4} />
                  <stop offset="95%" stopColor="#a3c585" stopOpacity={0} />
                </linearGradient>
                <linearGradient id="colorTemp" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#FFB800" stopOpacity={0.4} />
                  <stop offset="95%" stopColor="#FFB800" stopOpacity={0} />
                </linearGradient>
                <linearGradient id="colorEC" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#A855F7" stopOpacity={0.4} />
                  <stop offset="95%" stopColor="#A855F7" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#a3c585" strokeOpacity={0.35} />
              <XAxis dataKey="time" stroke="#6b7a5e" fontSize={10} tickLine={false} />
              <YAxis yAxisId="ph" stroke="#6b7a5e" fontSize={10} tickLine={false} domain={[0, 14]} ticks={[0, 3.5, 7, 10.5, 14]} width={34} />
              <YAxis yAxisId="temp" orientation="right" stroke="#d99a00" fontSize={10} tickLine={false} domain={[0, 40]} unit="°" width={34} />
              <Tooltip
                contentStyle={{
                  backgroundColor: "#ffffff",
                  borderColor: "#a3c585",
                  borderRadius: "8px",
                  fontSize: "11px",
                  color: "#1f3324",
                }}
              />
              <Area yAxisId="temp" type="monotone" dataKey="temp" name="Temp (°C)" stroke="#FFB800" strokeWidth={2} fillOpacity={1} fill="url(#colorTemp)" connectNulls />
              <Area yAxisId="ph" type="monotone" dataKey="EC" name="EC (mS/cm)" stroke="#A855F7" strokeWidth={2} fillOpacity={1} fill="url(#colorEC)" dot={{ r: 2 }} />
              <Area yAxisId="ph" type="monotone" dataKey="pH" name="pH" stroke="#7cb342" strokeWidth={2} fillOpacity={1} fill="url(#colorPH)" dot={{ r: 2 }} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      <WaterLevelTrend points={chartData} />

      {/* Water temperature grading */}
      <div className="p-4 rounded-2xl bg-white border border-[#a3c585]/25 shadow-lg">
        <div className="flex items-center justify-between gap-2 mb-1">
          <h3 className="text-xs font-bold text-[#1f3324] tracking-wide flex items-center gap-2">
            <Thermometer className="w-4 h-4 text-[#4f7f25]" /> Water Temperature Grading
          </h3>
          <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-semibold border ${grade ? grade.badge : "bg-stone-100 text-stone-500 border-stone-200"}`}>
            {grade ? `Now ${telemetry.temp}°C · ${grade.label}` : "No reading"}
          </span>
        </div>
        <p className="text-[11px] text-stone-600 mb-3">
          Ideal nutrient solution is 18–22°C. Warm water holds less oxygen and encourages root rot, so too hot is the bigger risk.
        </p>
        <div className="overflow-x-auto">
          <table className="w-full text-[11px]">
            <thead>
              <tr className="text-left text-stone-500 border-b border-stone-200">
                <th className="py-1.5 pr-3 font-semibold">Grade</th>
                <th className="py-1.5 pr-3 font-semibold">Temperature</th>
                <th className="py-1.5 pr-3 font-semibold">What it means</th>
                <th className="py-1.5 font-semibold">Action</th>
              </tr>
            </thead>
            <tbody>
              {TEMP_GRADES.map((g) => {
                const now = grade === g;
                return (
                  <tr key={g.range} className={`border-b border-stone-100 last:border-0 ${now ? "bg-[#7cb342]/10 font-semibold" : ""}`}>
                    <td className="py-2 pr-3 whitespace-nowrap">
                      <span className="inline-flex items-center gap-1.5">
                        <span className={`w-2.5 h-2.5 rounded-full ${g.dot}`} />
                        {g.label}
                        {now && <span className="text-[9px] text-[#4f7f25]">◀ now</span>}
                      </span>
                    </td>
                    <td className="py-2 pr-3 whitespace-nowrap text-stone-700">{g.range}</td>
                    <td className="py-2 pr-3 text-stone-700">{g.meaning}</td>
                    <td className="py-2 text-stone-700">{g.action}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-[10px] text-stone-500">Leafy greens like lettuce prefer the cooler end (18–20°C) and bolt or turn bitter when warm.</p>
      </div>

      </>
      )}

      {/* Hidden, not removed, on the other tabs: it also sends the automatic leaf alert emails */}
      <div className={subTab === "plant" ? "" : "hidden"}>
        <LeafHealth user={user} sensors={telemetry} />
      </div>
      {subTab === "plant" && <SavedSnapshots systemId={user.systemId} />}
    </div>
  );
}

// ============================================================================
// CAMERA STREAM VIEW
// ============================================================================
function CameraView({ systemId }: { systemId: string }) {
  return (
    <div className="space-y-4 animate-fadeIn">
      <div className="flex justify-between items-center py-2">
        <h2 className="text-lg font-bold text-[#1f3324]">Plant Monitoring</h2>
        <span className="text-[11px] text-stone-600/60">Live camera</span>
      </div>
      <PlantCamera systemId={systemId} liveId={liveSystemFor(systemId)} />
    </div>
  );
}

// ============================================================================
// ALERTS & NOTIFICATIONS VIEW
// ============================================================================
function AlertsView({
  user,
  telemetry,
  liveSensors,
  lastUpdated,
  admin = false,
}: {
  user: UserData;
  telemetry: Telemetry;
  liveSensors: boolean;
  lastUpdated: string;
  admin?: boolean; // Farm View: a Notify button on every alert
}) {
  // Built from the live ESP32 readings
  const alerts = buildAlerts(telemetry, liveSensors, lastUpdated);

  return (
    <div className="space-y-4 animate-fadeIn">
      <div className="flex justify-between items-center py-2">
        <h2 className="text-lg font-bold text-[#1f3324]">System Alerts</h2>
        <span className="text-xs text-stone-600/70">
          {alerts.filter((a) => a.type === "warning").length} need attention · {alerts.length} total
        </span>
      </div>

      <div className="px-3.5 py-2.5 rounded-xl bg-[#7cb342]/10 border border-[#7cb342]/30 text-[11px] text-[#2f4a22] flex items-center gap-2">
        <Mail className="w-3.5 h-3.5 shrink-0" />
        <span>
          Alerts are sent automatically to <b>{user.email}</b>{user.phone ? <> and by SMS to <b>{user.phone}</b></> : null} when your sensors go offline or your plant shows signs of drying.
        </span>
      </div>

      <div className="space-y-2.5">
        {alerts.map((item) => (
          <div
            key={item.id}
            className="p-3.5 rounded-2xl bg-white border border-[#a3c585]/20 backdrop-blur-md flex items-start gap-3"
          >
            <div
              className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${
                item.type === "warning"
                  ? "bg-amber-500/20 text-amber-400 border border-amber-500/40"
                  : "bg-[#7cb342]/20 text-[#4f7f25] border border-[#7cb342]/40"
              }`}
            >
              {item.type === "warning" ? (
                <AlertTriangle className="w-5 h-5" />
              ) : (
                <CheckCircle2 className="w-5 h-5" />
              )}
            </div>
            <div className="flex-1">
              <div className="flex justify-between items-start">
                <h4 className="text-xs font-bold text-[#1f3324]">{item.title}</h4>
                <span className="text-[10px] text-stone-600/50">{item.time}</span>
              </div>
              <p className="text-xs text-stone-800/80 mt-1 leading-relaxed">{item.desc}</p>
              {admin && (
                <div className="mt-2.5">
                  <NotifyButton
                    farmer={user}
                    size="sm"
                    label="Notify about this"
                    draft={() => ({ title: item.title, desc: item.desc, type: item.type === "warning" ? "warning" : "info" })}
                  />
                </div>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ============================================================================
// ADMIN FARM VIEW: "Notify farmer" bar at the top of every tab
// ============================================================================
const TAB_LABEL: Partial<Record<DashboardTab, string>> = {
  home: "Dashboard",
  analytics: "Analytics",
  cameras: "Plant Monitoring",
  alerts: "Alerts",
  reports: "Reports",
};

/** Plain-language readings for a message, plus the ones that need attention */
function describeReadings(t: Telemetry, live: boolean, lastUpdated: string) {
  if (!live) {
    const since = lastUpdated === "No data yet" ? "" : ` (last reading ${lastUpdated})`;
    return { text: `Your sensors are offline${since}. Please check the ESP32's power, wires and Wi-Fi.`, issues: ["Sensors offline"] };
  }
  const parts: string[] = [];
  const issues: string[] = [];
  if (t.pH !== null) {
    const r = readingStatus("pH", t.pH);
    parts.push(`pH ${t.pH} (${r.label})`);
    if (r.tone === "warn") issues.push(r.tip);
  }
  if (t.temp !== null) {
    const r = readingStatus("temp", t.temp);
    parts.push(`water ${t.temp}°C (${r.label})`);
    if (r.tone === "warn") issues.push(r.tip);
  }
  if (t.ec !== null) {
    const r = readingStatus("ec", t.ec);
    parts.push(`EC ${t.ec} mS/cm (${r.label})`);
    if (r.tone === "warn") issues.push(r.tip);
  }
  if (t.waterDistance !== null) {
    const w = waterGrade(t.waterDistance);
    parts.push(`water level ${w.label.toLowerCase()}`);
    if (!w.ok) issues.push(`Water level: ${w.message}`);
  }
  return { text: parts.length ? `Current readings: ${parts.join(", ")}.` : "No sensor readings right now.", issues };
}

function AdminTabBar({
  tab,
  user,
  telemetry,
  liveSensors,
  lastUpdated,
}: {
  tab: DashboardTab;
  user: UserData;
  telemetry: Telemetry;
  liveSensors: boolean;
  lastUpdated: string;
}) {
  const leaf = useLatestLeaf(user.systemId);
  const first = user.name.split(" ")[0];

  const draft = (): NotifyDraft => {
    const { text, issues } = describeReadings(telemetry, liveSensors, lastUpdated);
    const leafBad = leaf && leaf.level !== "healthy" && leaf.level !== "none" && Date.now() - leaf.t < SCAN_MAX_AGE_MS;
    switch (tab) {
      case "analytics":
        return issues.length
          ? { title: "Water quality needs attention", desc: `Hi ${first}, ${issues.join(" ")} ${text}`, type: "warning" }
          : { title: "Water quality update", desc: `Hi ${first}, your water quality looks good. ${text}`, type: "info" };
      case "cameras":
        return leafBad
          ? { title: "Your plants need attention", desc: `Hi ${first}, the latest plant check shows ${LEVELS[leaf.level].label.toLowerCase()}. ${LEVELS[leaf.level].advice}`, type: "warning" }
          : { title: "Plant check", desc: `Hi ${first}, I looked at your plants on the camera. Please check them and remove any yellow or brown leaves.`, type: "info" };
      case "alerts": {
        const warnings = buildAlerts(telemetry, liveSensors, lastUpdated).filter((a) => a.type === "warning");
        return warnings.length
          ? { title: `${warnings.length} alert${warnings.length > 1 ? "s" : ""} need attention`, desc: `Hi ${first}, ${warnings.map((a) => `${a.title}: ${a.desc}`).join(" ")}`, type: "warning" }
          : { title: "All clear", desc: `Hi ${first}, there are no active alerts on your farm. ${text}`, type: "info" };
      }
      default:
        return issues.length || leafBad
          ? { title: "Your farm needs attention", desc: `Hi ${first}, ${issues.join(" ")}${leafBad ? ` Plant check: ${LEVELS[leaf.level].label}.` : ""} ${text}`.trim(), type: "warning" }
          : { title: "Farm check-in", desc: `Hi ${first}, I checked your farm and everything looks fine. ${text}`, type: "info" };
    }
  };

  return (
    <div className="mb-4 p-3 rounded-2xl bg-white border border-amber-200 shadow-sm flex flex-wrap items-center gap-3">
      <div className="min-w-0 flex-1">
        <div className="text-[10px] font-bold uppercase tracking-wider text-amber-700">Admin · {TAB_LABEL[tab] ?? "Farm"}</div>
        <div className="text-xs text-stone-600">
          See something that needs attention? Send {first} a message by email{user.phone ? " or SMS" : ""}.
        </div>
      </div>
      <NotifyButton farmer={user} draft={draft} />
    </div>
  );
}

// ============================================================================
// SETTINGS VIEW
// ============================================================================
const SETTINGS_KEY = "hydra-settings";

type AppSettings = {
  warningsOnly: boolean;
  alertSound: boolean;
  tempUnit: "C" | "F";
  refreshSeconds: number;
};

const DEFAULT_SETTINGS: AppSettings = {
  warningsOnly: false,
  alertSound: true,
  tempUnit: "C",
  refreshSeconds: 3,
};

function loadSettings(): AppSettings {
  try {
    return { ...DEFAULT_SETTINGS, ...JSON.parse(localStorage.getItem(SETTINGS_KEY) || "{}") };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

function SettingsView({
  user,
  onLogout,
  embedded = false,
}: {
  user: UserData;
  onLogout: () => void;
  embedded?: boolean;
}) {
  const demoOn = useDemoMode();
  const [settings, setSettings] = useState<AppSettings>(loadSettings);
  const [saved, setSaved] = useState(false);

  function update<K extends keyof AppSettings>(key: K, value: AppSettings[K]) {
    setSettings((prev) => {
      const next = { ...prev, [key]: value };
      try {
        localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
    setSaved(true);
    setTimeout(() => setSaved(false), 1500);
  }

  const section = "rounded-2xl bg-white/90 border border-[#a3c585]/20 backdrop-blur-md overflow-hidden";
  const row = "flex items-center justify-between gap-4 px-4 py-3.5";

  return (
    <div className="space-y-4 animate-fadeIn max-w-3xl">
      {embedded ? (
        <div className={`-mb-2 text-right text-[11px] text-[#4f7f25] transition-opacity ${saved ? "opacity-100" : "opacity-0"}`}>
          Saved
        </div>
      ) : (
      <div className="flex justify-between items-center py-2">
        <div>
          <h2 className="text-lg font-bold text-[#1f3324]">Settings</h2>
          <p className="text-xs text-stone-600/60">Manage your account and app preferences.</p>
        </div>
        <span className={`text-[11px] text-[#4f7f25] transition-opacity ${saved ? "opacity-100" : "opacity-0"}`}>
          Saved
        </span>
      </div>
      )}

      {/* Account */}
      {!embedded && (
      <div className={section}>
        <div className="px-4 pt-4 pb-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-stone-600/40">Account</div>
        <div className="px-4 pb-4 flex items-center gap-4">
          <div className="w-14 h-14 rounded-2xl bg-linear-to-br from-[#7cb342] to-[#d4a373] text-[#132118] text-xl font-bold flex items-center justify-center">
            {user.name.charAt(0).toUpperCase()}
          </div>
          <div className="min-w-0">
            <div className="text-base font-bold text-[#1f3324] truncate">{user.name}</div>
            <div className="text-xs text-stone-800/70 truncate">{user.email}</div>
            <div className="mt-1 flex gap-1.5">
              <span className="px-2 py-0.5 rounded-full bg-stone-500/5 border border-stone-200 text-[10px] text-stone-800/70">{user.role}</span>
              <span className="px-2 py-0.5 rounded-full bg-stone-500/5 border border-stone-200 text-[10px] font-mono text-stone-800/70">{user.systemId}</span>
            </div>
          </div>
        </div>
      </div>

      )}

      {/* Notifications */}
      <div className={section}>
        <div className="px-4 pt-4 pb-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-stone-600/40">Notifications</div>
        <div className="divide-y divide-stone-200">
          <div className={row}>
            <div className="min-w-0">
              <div className="text-sm font-medium text-[#1f3324]">Email &amp; SMS alerts</div>
              <div className="text-xs text-stone-600/70">
                Sent automatically to {user.email}{user.phone ? ` and by SMS to ${user.phone}` : ""} when sensors go offline or the plant is at risk
              </div>
            </div>
            <span className="text-[11px] font-semibold text-[#4f7f25] shrink-0">Automatic</span>
          </div>
          <SettingToggle
            className={row}
            title="Warnings only"
            desc="Only notify me when action is needed"
            checked={settings.warningsOnly}
            onChange={(v) => update("warningsOnly", v)}
          />
          <SettingToggle
            className={row}
            title="Alert sound"
            desc="Play a sound for new alerts"
            checked={settings.alertSound}
            onChange={(v) => update("alertSound", v)}
          />
        </div>
      </div>

      {/* Presentation */}
      <div className={section}>
        <div className="px-4 pt-4 pb-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-stone-600/40">Presentation</div>
        <SettingToggle
          className={row}
          title="Demo mode"
          desc="pH and EC show sample readings, labelled “Demo data”; temperature and water level stay live"
          checked={demoOn}
          onChange={setDemoMode}
        />
      </div>

      {/* Display */}
      <div className={section}>
        <div className="px-4 pt-4 pb-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-stone-600/40">Display</div>
        <div className="divide-y divide-stone-200">
          <div className={row}>
            <div>
              <div className="text-sm font-medium text-[#1f3324]">Temperature unit</div>
              <div className="text-xs text-stone-600/50">Used on the dashboard and reports</div>
            </div>
            <div className="flex rounded-lg border border-stone-200 overflow-hidden">
              {(["C", "F"] as const).map((u) => (
                <button
                  key={u}
                  onClick={() => update("tempUnit", u)}
                  className={`w-12 h-9 text-sm font-semibold transition ${
                    settings.tempUnit === u ? "bg-[#7cb342] text-[#22392a]" : "text-stone-600/70 hover:bg-stone-500/5"
                  }`}
                >
                  °{u}
                </button>
              ))}
            </div>
          </div>
          <div className={row}>
            <div>
              <div className="text-sm font-medium text-[#1f3324]">Sensor refresh</div>
              <div className="text-xs text-stone-600/50">How often live readings update</div>
            </div>
            <select
              value={settings.refreshSeconds}
              onChange={(e) => update("refreshSeconds", Number(e.target.value))}
              className="h-9 px-3 rounded-lg bg-[#f6f4ec] border border-stone-200 text-sm text-stone-900 outline-none focus:border-[#7cb342]"
            >
              {[1, 3, 5, 10, 30].map((n) => (
                <option key={n} value={n}>
                  Every {n}s
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Session */}
      {!embedded && (
      <div className={section}>
        <div className={row}>
          <div>
            <div className="text-sm font-medium text-[#1f3324]">Sign out</div>
            <div className="text-xs text-stone-600/50">Sign out of HydroSense on this device</div>
          </div>
          <button
            onClick={onLogout}
            className="h-9 px-4 rounded-lg border border-red-400/40 text-red-600 text-sm font-semibold flex items-center gap-2 hover:bg-red-500/10"
          >
            <LogOut className="w-4 h-4" /> Log out
          </button>
        </div>
      </div>
      )}
    </div>
  );
}

function SettingToggle({
  className,
  title,
  desc,
  checked,
  onChange,
}: {
  className: string;
  title: string;
  desc: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <div className={className}>
      <div className="min-w-0">
        <div className="text-sm font-medium text-[#1f3324]">{title}</div>
        <div className="text-xs text-stone-600/50 truncate">{desc}</div>
      </div>
      <button
        role="switch"
        aria-checked={checked}
        aria-label={title}
        onClick={() => onChange(!checked)}
        className={`relative w-11 h-6 rounded-full shrink-0 transition ${checked ? "bg-[#7cb342]" : "bg-stone-500/15"}`}
      >
        <span
          className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${
            checked ? "translate-x-5" : ""
          }`}
        />
      </button>
    </div>
  );
}

// ============================================================================
// PROFILE POP-UP MODAL
// ============================================================================
function ProfileModal({
  user,
  lastUpdated,
  onClose,
  onSave,
  onNavigate,
  onLogout,
}: {
  user: UserData;
  lastUpdated: string;
  onClose: () => void;
  onSave: (name: string) => void;
  onNavigate: (tab: DashboardTab) => void;
  onLogout: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(user.name);
  const [section, setSection] = useState<"profile" | "preferences">("profile");

  // Close with the Escape key
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  function saveName() {
    const trimmed = name.trim();
    if (trimmed) onSave(trimmed);
    else setName(user.name);
    setEditing(false);
  }



  const details: { icon: React.ReactNode; label: string; value: string }[] = [
    { icon: <Mail className="w-4 h-4" />, label: "Email", value: user.email },
    { icon: <ShieldCheck className="w-4 h-4" />, label: "Role", value: user.role },
    { icon: <Cpu className="w-4 h-4" />, label: "Device", value: "HydroSense IoT Gateway" },
    { icon: <Calendar className="w-4 h-4" />, label: "Last sync", value: lastUpdated },
  ];

  const links: { icon: React.ReactNode; label: string; desc: string; tab: DashboardTab }[] = [
    { icon: <Bell className="w-4 h-4" />, label: "Alerts", desc: "Thresholds & notifications", tab: "alerts" },
    { icon: <FileText className="w-4 h-4" />, label: "Reports", desc: "Download sensor reports", tab: "reports" },
  ];

  return (
    <div
      className="fixed inset-0 z-100 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm p-0 sm:p-4 animate-fadeIn"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Settings"
    >
      <div
        className="w-full sm:max-w-2xl max-h-[90vh] overflow-y-auto rounded-none bg-[#f6f4ec] border border-[#2c4a33] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Banner */}
        <div className="relative h-28 bg-linear-to-br from-[#1f3324] via-[#2c4a33] to-[#4f7f25]">
          <div className="absolute top-4 left-6 flex items-center gap-2 text-white">
            <Settings className="w-4 h-4 text-[#a8d46f]" />
            <span className="text-sm font-semibold tracking-wide">Settings</span>
          </div>
          <button
            onClick={onClose}
            className="absolute top-3 right-3 p-1.5 rounded-lg bg-white/10 text-white hover:bg-white/20 transition"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Identity */}
        <div className="relative z-10 px-6 -mt-10 pb-1">
          <div className="w-20 h-20 rounded-2xl bg-linear-to-br from-[#7cb342] to-[#4f7f25] text-white text-3xl font-bold flex items-center justify-center border-4 border-[#f6f4ec] shadow-lg">
            {(name || user.name).charAt(0).toUpperCase()}
          </div>

          <div className="mt-3 flex items-center gap-2">
            {editing ? (
              <>
                <input
                  autoFocus
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") saveName();
                    if (e.key === "Escape") {
                      e.stopPropagation();
                      setName(user.name);
                      setEditing(false);
                    }
                  }}
                  className="flex-1 min-w-0 px-3 py-1.5 rounded-lg bg-white border border-[#b5cf8a] text-[#1f3324] text-base font-bold outline-none focus:border-[#7cb342]"
                />
                <button
                  onClick={saveName}
                  className="p-2 rounded-lg bg-[#7cb342]/20 text-[#4f7f25] hover:bg-[#7cb342]/30 transition"
                  aria-label="Save name"
                >
                  <Check className="w-4 h-4" />
                </button>
              </>
            ) : (
              <>
                <h3 className="text-xl font-bold text-[#1f3324] truncate">{user.name}</h3>
                <button
                  onClick={() => setEditing(true)}
                  className="p-1.5 rounded-lg text-stone-600/60 hover:text-[#4f7f25] hover:bg-stone-500/5 transition"
                  aria-label="Edit name"
                  title="Edit name"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
              </>
            )}
          </div>
          <p className="text-sm text-stone-600">{user.email}</p>

        </div>

        {/* Section tabs */}
        <div className="px-6 mt-5">
          <div className="grid grid-cols-2 p-1 rounded-xl bg-white border border-stone-200">
            {([
              ["profile", "Profile", <User key="u" className="w-4 h-4" />],
              ["preferences", "Preferences", <Sliders key="s" className="w-4 h-4" />],
            ] as const).map(([key, label, icon]) => (
              <button
                key={key}
                onClick={() => setSection(key)}
                className={`h-9 rounded-lg text-sm font-semibold flex items-center justify-center gap-2 transition ${
                  section === key ? "bg-[#1f3324] text-white shadow-sm" : "text-stone-500 hover:text-[#1f3324]"
                }`}
              >
                {icon}
                {label}
              </button>
            ))}
          </div>
        </div>

        {section === "preferences" ? (
          <div className="px-6 mt-5">
            <SettingsView user={user} onLogout={onLogout} embedded />
          </div>
        ) : (
        <>
        {/* Account details */}
        <div className="px-6 mt-5">
          <div className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#4f7f25] mb-2">Account details</div>
          <div className="rounded-2xl bg-white border border-stone-200 shadow-sm divide-y divide-stone-100">
            {details.map((d) => (
              <div key={d.label} className="flex items-center justify-between gap-3 px-4 py-3 text-xs">
                <div className="flex items-center gap-2.5 text-stone-500 shrink-0">
                  <span className="text-[#5a8a2e]">{d.icon}</span>
                  {d.label}
                </div>
                <span className="text-[#1f3324] font-medium truncate text-right">{d.value}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Quick links */}
        <div className="px-6 mt-5">
          <div className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#4f7f25] mb-2">Quick links</div>
          <div className="rounded-2xl bg-white border border-stone-200 shadow-sm p-1.5 space-y-0.5">
            {links.map((l) => (
              <button
                key={l.label}
                onClick={() => onNavigate(l.tab)}
                className="w-full p-3 rounded-xl hover:bg-[#7cb342]/10 flex items-center justify-between text-left transition"
              >
                <div className="flex items-center gap-3">
                  <span className="w-9 h-9 rounded-xl bg-[#7cb342]/15 text-[#4f7f25] flex items-center justify-center">{l.icon}</span>
                  <div>
                    <div className="text-sm font-semibold text-[#1f3324]">{l.label}</div>
                    <div className="text-[11px] text-stone-500">{l.desc}</div>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-stone-500" />
              </button>
            ))}
          </div>
        </div>

        </>
        )}

        {/* Logout */}
        <div className="px-6 pt-5 pb-6">
          <button
            onClick={onLogout}
            className="w-full py-3 rounded-2xl bg-white border border-red-200 text-red-600 text-sm font-semibold flex items-center justify-center gap-2 hover:bg-red-50 transition active:scale-[0.99]"
          >
            <LogOut className="w-4 h-4" />
            Log Out of HydroSense
          </button>
        </div>
      </div>
    </div>
  );
}

// Helper Bottom Nav Item Component
function NavItem({
  icon,
  label,
  active,
  onClick,
  badge,
}: {
  icon: React.ReactNode;
  label: string;
  active: boolean;
  onClick: () => void;
  badge?: number;
}) {
  return (
    <button
      onClick={onClick}
      className={`relative flex flex-col items-center gap-1 transition lg:w-full lg:flex-row lg:gap-3 lg:pl-5 lg:pr-3 lg:h-11 lg:rounded-xl ${
        active
          ? "text-[#a8d46f] lg:text-white lg:bg-white/10"
          : "text-[#c9d6b5]/80 hover:text-white lg:hover:bg-white/5"
      }`}
    >
      {active && (
        <span className="hidden lg:block absolute left-1.5 top-2 bottom-2 w-1 rounded-full bg-[#a8d46f]" />
      )}
      <div className="relative">
        {icon}
        {badge && (
          <span className="absolute -top-1 -right-1 w-3.5 h-3.5 rounded-full bg-[#7cb342] text-[#1c2e22] text-[9px] font-bold flex items-center justify-center">
            {badge}
          </span>
        )}
      </div>
      <span className="text-[10px] lg:text-sm font-medium">{label}</span>
      {active && (
        <span className="w-1 h-1 rounded-full bg-[#7cb342] absolute -bottom-1 lg:hidden" />
      )}
    </button>
  );
}