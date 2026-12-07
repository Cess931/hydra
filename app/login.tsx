import React, { useState, useEffect } from "react";
import Image from "next/image";
import Link from "next/link";
import hydraLogo from "../hydralogo.png";
import QrScanner from "./qr-scanner";
import PlantCamera from "./plant-camera";
import LeafHealth from "./leaf-health";
import SavedSnapshots from "./saved-snapshots";
import ReportsView from "./reports-view";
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
  Thermometer,
  Zap,
  CheckCircle2,
  AlertTriangle,
  ChevronRight,
  RefreshCw,
  Sliders,
  Power,
  ShieldCheck,
  Eye,
  EyeOff,
  Search,
  Sparkles,
  Mail,
  Settings,
  FileText,
  X,
  Pencil,
  Copy,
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
  role: string;
  systemId: string;
};

type Telemetry = {
  pH: number;
  temp: number;
  ec: number;
  waterLevel: number;
};

type HistoricalDataPoint = {
  time: string;
  pH: number;
  temp: number;
  EC: number;
};

// --- LOGO & SVG ICONS FROM AUTH SCREEN ---
function HydroLogo({ size = 90 }) {
  return (
    <svg
      viewBox="0 0 100 100"
      width={size}
      height={size}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
    >
      <path
        d="M50 5C50 5 23 39 23 55"
        stroke="#00E5F0"
        strokeWidth="4"
        strokeLinecap="round"
      />
      <path
        d="M50 5C50 5 77 39 77 55"
        stroke="#00E5F0"
        strokeWidth="4"
        strokeLinecap="round"
      />
      <path
        d="M50 40C36 28 17 38 12 53C28 55 40 64 50 77C60 64 72 55 88 53C83 38 64 28 50 40Z"
        fill="#10DDA0"
      />
      <path
        d="M50 40V77M50 77C40 60 28 53 12 53M50 77C60 60 72 53 88 53"
        stroke="#00F5B5"
        strokeWidth="3"
        strokeLinecap="round"
      />
    </svg>
  );
}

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
    <p className={`flex items-center gap-2 text-xs transition-colors duration-200 ${valid ? "text-[#b8ffe0]" : "text-[#ff7f8e]"}`}>
      <span className={`flex items-center justify-center w-3.5 h-3.5 rounded-full text-[10px] font-bold ${valid ? "bg-[#00e676] text-[#00432e]" : "bg-[#ff5969] text-white"}`}>
        {valid ? "✓" : "×"}
      </span>
      {children}
    </p>
  );
}

// Initial Telemetry Mock Data
const INITIAL_HISTORICAL: HistoricalDataPoint[] = [
  { time: "12 AM", pH: 5.7, temp: 23.8, EC: 1.1 },
  { time: "4 AM", pH: 5.8, temp: 24.1, EC: 1.2 },
  { time: "8 AM", pH: 5.9, temp: 24.8, EC: 1.2 },
  { time: "12 PM", pH: 5.8, temp: 25.2, EC: 1.3 },
  { time: "4 PM", pH: 5.7, temp: 24.9, EC: 1.2 },
  { time: "8 PM", pH: 5.8, temp: 24.5, EC: 1.2 },
];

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

export default function App({
  language,
  initialName,
}: {
  language: Language;
  initialName: string;
}) {
  // Restore the signed-in user and the screen they were on after a reload
  const [saved] = useState(loadSession);
  const [currentUser, setCurrentUser] = useState<UserData | null>(saved?.user ?? null);
  const [activeTab, setActiveTab] = useState<DashboardTab>(
    saved?.tab && saved.tab !== "profile" ? saved.tab : "home",
  );
  const [profileOpen, setProfileOpen] = useState(false);
  const [analyticsSubTab, setAnalyticsSubTab] = useState<AnalyticsSubTab>(
    saved?.subTab ?? "overview",
  );

  // Real-time telemetry state
  const [telemetry, setTelemetry] = useState<Telemetry>({
    pH: 5.8,
    temp: 24.5,
    ec: 1.2,
    waterLevel: 78,
  });

  // Remember where the user is
  useEffect(() => {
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
  }, [currentUser, activeTab, analyticsSubTab]);

  const [chartData, setChartData] = useState(INITIAL_HISTORICAL);
  const [lastUpdated, setLastUpdated] = useState(new Date().toLocaleTimeString());

  // Simulation loop for live sensor updates
  useEffect(() => {
    if (!currentUser) return;

    const interval = setInterval(() => {
      setTelemetry((prev) => {
        // Small realistic fluctuations
        const deltaPH = (Math.random() - 0.5) * 0.08;
        const deltaTemp = (Math.random() - 0.5) * 0.15;
        const deltaEC = (Math.random() - 0.5) * 0.04;
        const deltaWater = (Math.random() - 0.5) * 0.2;

        const newPH = Math.max(5.2, Math.min(6.5, parseFloat((prev.pH + deltaPH).toFixed(2))));
        const newTemp = Math.max(20.0, Math.min(28.0, parseFloat((prev.temp + deltaTemp).toFixed(1))));
        const newEC = Math.max(0.8, Math.min(1.8, parseFloat((prev.ec + deltaEC).toFixed(2))));
        const newWater = Math.max(50, Math.min(100, Math.round(prev.waterLevel + deltaWater)));

        return {
          pH: newPH,
          temp: newTemp,
          ec: newEC,
          waterLevel: newWater,
        };
      });

      setLastUpdated(new Date().toLocaleTimeString());
    }, 2500);

    return () => clearInterval(interval);
  }, [currentUser]);

  // Auth Submit Handlers
  const handleLoginSuccess = (userData: UserData, startTab: DashboardTab = "home") => {
    setCurrentUser(userData);
    setActiveTab(startTab);
  };

  const handleLogout = () => {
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
    <div className="min-h-screen bg-[#00171f] text-slate-100 flex justify-center selection:bg-[#20e5dc] selection:text-black font-sans">
      {/* Mobile Shell Frame */}
      <div className="w-full max-w-md lg:max-w-none bg-linear-to-b from-[#00212b] via-[#001b24] to-[#001219] flex flex-col lg:flex-row min-h-screen relative shadow-2xl border-x lg:border-x-0 border-[#00e5f0]/15 pb-20 lg:pb-0">
        <div className="flex-1 flex flex-col min-w-0 lg:order-2">
        
        {/* Status Bar Header */}
        <div className="px-6 pt-3 pb-1 flex justify-between items-center text-xs font-semibold text-[#82b8c2] tracking-wider border-b border-white/5">
          <span>{new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
          <div className="flex items-center gap-2">
            <span className="flex h-2 w-2 relative">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#10DDA0] opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2 w-2 bg-[#10DDA0]"></span>
            </span>
            <span className="text-[10px] text-[#20e5dc] uppercase font-mono tracking-widest">IoT Connected</span>
            <Wifi className="w-3.5 h-3.5 text-[#10DDA0]" />
          </div>
        </div>

        {/* Content Views */}
        <main className="flex-1 px-4 py-3 lg:px-10 lg:py-8 w-full lg:max-w-6xl lg:mx-auto overflow-y-auto">
          {activeTab === "home" && (
            <HomeView
              user={currentUser}
              telemetry={telemetry}
              language={language}
              onNavigateAnalytics={() => setActiveTab("analytics")}
              onOpenSettings={() => setActiveTab("settings")}
            />
          )}

          {activeTab === "analytics" && (
            <AnalyticsView
              telemetry={telemetry}
              chartData={chartData}
              subTab={analyticsSubTab}
              setSubTab={setAnalyticsSubTab}
              user={currentUser}
            />
          )}

          {activeTab === "cameras" && <CameraView systemId={currentUser.systemId} />}

          {activeTab === "alerts" && <AlertsView user={currentUser} />}

          {activeTab === "reports" && (
            <ReportsView
              user={currentUser}
              sensors={telemetry}
              sensorHistory={chartData.map((p) => ({ time: p.time, pH: p.pH, temp: p.temp, ec: p.EC }))}
            />
          )}

          {activeTab === "settings" && <SettingsView user={currentUser} onLogout={handleLogout} />}

        </main>
        </div>

        {/* Bottom Navigation Bar (left sidebar on desktop) */}
        <nav className="fixed bottom-0 max-w-md w-full bg-[#001f28]/95 backdrop-blur-xl border-t border-[#00e5f0]/20 px-3 py-2 flex justify-around items-center z-50 lg:order-1 lg:sticky lg:top-0 lg:h-screen lg:w-68 lg:max-w-none lg:shrink-0 lg:flex-col lg:justify-start lg:items-stretch lg:gap-1 lg:px-4 lg:py-5 lg:border-t-0 lg:border-r lg:border-[#00e5f0]/10 lg:bg-[#001a22]">
          {/* Brand */}
          <div className="hidden lg:flex items-center gap-2.5 px-2 pb-5 mb-3 border-b border-white/5">
            <HydroLogo size={30} />
            <div className="leading-tight">
              <div className="text-lg font-bold tracking-tight text-white">
                Hydro<span className="text-[#20e5dc]">Sense</span>
              </div>
              <div className="text-[10px] uppercase tracking-[0.18em] text-teal-200/40">Smart Hydroponics</div>
            </div>
          </div>

          <div className="hidden lg:block px-3 pt-1 pb-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-teal-200/35">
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
            badge={2}
          />
          <div className="hidden lg:block">
            <NavItem
              icon={<FileText className="w-5 h-5" />}
              label="Reports"
              active={activeTab === "reports"}
              onClick={() => setActiveTab("reports")}
            />
          </div>

          <div className="hidden lg:block px-3 pt-5 pb-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-teal-200/35">
            Account
          </div>
          <NavItem
            icon={<User className="w-5 h-5" />}
            label="Profile"
            active={profileOpen}
            onClick={() => setProfileOpen(true)}
          />
          <div className="hidden lg:block">
            <NavItem
              icon={<Settings className="w-5 h-5" />}
              label="Settings"
              active={activeTab === "settings"}
              onClick={() => setActiveTab("settings")}
            />
          </div>

          {/* System status + user card (desktop) */}
          <div className="hidden lg:flex flex-col gap-3 mt-auto pt-4">
            <div className="p-3 rounded-xl bg-[#10DDA0]/8 border border-[#10DDA0]/20">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#10DDA0]">
                <span className="relative flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#10DDA0] opacity-75" />
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-[#10DDA0]" />
                </span>
                System online
              </div>
              <div className="mt-1 text-[11px] text-teal-200/50">Updated {lastUpdated}</div>
            </div>
            <div className="flex items-center gap-3 p-2 rounded-xl border border-white/5 bg-white/3">
              <button
                onClick={() => setProfileOpen(true)}
                className="flex items-center gap-3 min-w-0 flex-1 text-left rounded-lg hover:bg-white/5 transition"
                title="Open profile"
              >
              <div className="w-9 h-9 rounded-full bg-linear-to-br from-[#10DDA0] to-[#20b8e5] text-[#00212b] text-sm font-bold flex items-center justify-center shrink-0">
                {currentUser.name.charAt(0).toUpperCase()}
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-sm font-semibold text-white truncate">{currentUser.name}</div>
                <div className="text-[11px] text-teal-200/50 truncate">{currentUser.systemId}</div>
              </div>
              </button>
              <button
                onClick={handleLogout}
                className="p-2 rounded-lg text-teal-200/50 hover:text-red-300 hover:bg-red-500/10 transition"
                aria-label="Log out"
                title="Log out"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </div>
        </nav>
      </div>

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
          subtitle: "Pagsubaybay sa hydroponics gamit ang IoT",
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
          subtitle: "IoT-Based Hydroponics Monitoring",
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
    <main className="auth-screen h-dvh w-full flex items-center justify-center p-4 relative overflow-hidden overscroll-none bg-white text-[#00212b] font-sans">
      <Image
        src={hydroponicBackground}
        alt=""
        fill
        priority
        sizes="100vw"
        className="object-cover"
      />
      <div className="absolute inset-0 bg-white/35" aria-hidden="true" />

      <div className="auth-content relative z-10 w-full max-w-105 flex flex-col items-center">
        {/* Brand */}
        <div className="auth-brand flex flex-col items-center text-center mb-6">
          <Image
            src={hydraLogo}
            alt={mode === "signin" ? "Hydra sign in" : "Hydra create account"}
            width={96}
            height={96}
            className="auth-brand-image object-contain"
          />
          <h1 className="m-0 text-3xl font-bold tracking-tight text-[#00212b] mt-2">
            {initialName.trim()
              ? `${language === "tl" ? "Kumusta" : "Hello"}, ${initialName.trim()}!`
              : language === "tl" ? "Maligayang pagdating!" : "Welcome!"}
          </h1>
          <p className="auth-brand-subtitle mt-1 text-xs text-slate-600">
            {copy.subtitle}
          </p>
        </div>

        {/* Card */}
        {!useEmailLogin ? (
        <section className="qr-card w-full p-6 bg-white border border-slate-200 shadow-xl">
          <h2 className="m-0 text-center text-2xl font-bold text-[#00212b] mb-1">Scan to Sign In</h2>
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
        <section className="auth-card w-full p-6 rounded-3xl border border-[#9afff1]/55 bg-linear-to-br from-[#6fff55]/25 via-[#155b6c]/75 to-[#002432]/90 backdrop-blur-xl shadow-[0_0_25px_rgba(0,255,213,0.12)]">
          <h2 className="m-0 text-center text-2xl font-bold text-white mb-1">
            {mode === "signin" ? copy.welcomeBack : copy.createAccount}
          </h2>
          <p className="m-0 text-center text-xs text-[#e0f2f7] mb-6">
            {mode === "signin"
              ? copy.signInDescription
              : copy.signUpDescription}
          </p>

          {errorMessage && (
            <div className="mb-4 p-2.5 rounded-xl bg-red-500/20 border border-red-400/40 text-red-200 text-xs text-center font-medium">
              {errorMessage}
            </div>
          )}

          <form onSubmit={handleSubmit} className="flex flex-col gap-3">
            {mode === "signup" && (
              <div className="flex items-center gap-3 h-12 px-3.5 rounded-xl border border-[#b6fffa]/50 bg-white/10 text-[#e6fbff] focus-within:border-[#36f4dd] focus-within:bg-white/15 focus-within:shadow-[0_0_12px_rgba(0,255,213,0.2)] transition">
                <UserIcon />
                <input
                  type="text"
                  name="name"
                  placeholder={copy.fullName}
                  autoComplete="name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full h-full bg-transparent border-none outline-none text-white text-xs placeholder-[#dcebf0]"
                  required
                />
              </div>
            )}

            <div className="flex items-center gap-3 h-12 px-3.5 rounded-xl border border-[#b6fffa]/50 bg-white/10 text-[#e6fbff] focus-within:border-[#36f4dd] focus-within:bg-white/15 focus-within:shadow-[0_0_12px_rgba(0,255,213,0.2)] transition">
              <MailIcon />
              <input
                type="email"
                name="email"
                placeholder={copy.email}
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full h-full bg-transparent border-none outline-none text-white text-xs placeholder-[#dcebf0]"
                required
              />
            </div>

            <div className="flex items-center gap-3 h-12 px-3.5 rounded-xl border border-[#b6fffa]/50 bg-white/10 text-[#e6fbff] focus-within:border-[#36f4dd] focus-within:bg-white/15 focus-within:shadow-[0_0_12px_rgba(0,255,213,0.2)] transition">
              <LockIcon />
              <input
                type={showPassword ? "text" : "password"}
                name="password"
                placeholder={copy.password}
                autoComplete={mode === "signin" ? "current-password" : "new-password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full h-full bg-transparent border-none outline-none text-white text-xs placeholder-[#dcebf0]"
                required
              />
              <button
                type="button"
                className="p-0 border-none bg-transparent text-[#e6fbff] cursor-pointer hover:text-[#36f4dd]"
                onClick={() => setShowPassword(!showPassword)}
                aria-label={showPassword ? copy.hidePassword : copy.showPassword}
              >
                <EyeIcon />
              </button>
            </div>

            {mode === "signup" && (
              <>
                <div className="flex items-center gap-3 h-12 px-3.5 rounded-xl border border-[#b6fffa]/50 bg-white/10 text-[#e6fbff] focus-within:border-[#36f4dd] focus-within:bg-white/15 focus-within:shadow-[0_0_12px_rgba(0,255,213,0.2)] transition">
                  <LockIcon />
                  <input
                    type={showConfirmPassword ? "text" : "password"}
                    name="confirmPassword"
                    placeholder={copy.confirmPassword}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="w-full h-full bg-transparent border-none outline-none text-white text-xs placeholder-[#dcebf0]"
                    required
                  />
                  <button
                    type="button"
                    className="p-0 border-none bg-transparent text-[#e6fbff] cursor-pointer hover:text-[#36f4dd]"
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
                  className="border-none bg-transparent text-[#b7f5f3] text-xs cursor-pointer hover:underline"
                  onClick={() => alert(copy.resetPasswordAlert)}
                >
                  {copy.forgotPassword}
                </button>
              </div>
            )}

            <button
              type="submit"
              className="w-full h-12 mt-2 rounded-full border border-white/75 bg-linear-to-r from-[#55f0b9] to-[#00dca8] text-[#00382e] text-sm font-bold cursor-pointer shadow-[0_0_16px_rgba(0,255,183,0.55)] hover:scale-[1.01] active:scale-[0.99] transition duration-200"
            >
              {mode === "signin" ? copy.signIn : copy.signUp}
            </button>
          </form>

          <p className="mt-5 text-center text-xs text-[#e0f2f7]">
            {mode === "signin" ? copy.newToApp : copy.existingAccount}
            <button
              type="button"
              className="ml-2 border-none bg-transparent text-[#23e7d0] font-bold cursor-pointer hover:underline"
              onClick={() => changeMode(mode === "signin" ? "signup" : "signin")}
            >
              {mode === "signin" ? copy.switchToSignUp : copy.switchToSignIn}
            </button>
          </p>
          <p className="mt-3 text-center text-xs">
            <button
              type="button"
              className="border-none bg-transparent text-[#23e7d0] font-bold cursor-pointer hover:underline"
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

// ============================================================================
// HOME / DASHBOARD VIEW (MATCHES IMAGE 1 PREVIEW)
// ============================================================================
function HomeView({
  user,
  telemetry,
  language,
  onNavigateAnalytics,
  onOpenSettings,
}: {
  user: UserData;
  telemetry: Telemetry;
  language: Language;
  onNavigateAnalytics: () => void;
  onOpenSettings: () => void;
}) {
  return (
    <div className="space-y-4 animate-fadeIn">
      {/* Brand Header */}
      <div className="flex justify-between items-center py-2">
        <button
          onClick={onOpenSettings}
          aria-label="Settings"
          className="p-2 rounded-lg bg-white/5 border border-white/10 text-slate-300 hover:bg-white/10"
        >
          <Sliders className="w-5 h-5" />
        </button>

        <div className="flex flex-col items-center">
          <div className="flex items-center gap-2">
            <HydroLogo size={28} />
            <h1 className="text-xl font-bold tracking-tight text-white">
              Hydro<span className="text-[#20e5dc]">Sense</span>
            </h1>
          </div>
          <span className="text-[10px] text-teal-200/70 tracking-wider">Dashboard</span>
        </div>

        <button className="relative p-2 rounded-lg bg-white/5 border border-white/10 text-slate-300 hover:bg-white/10">
          <Bell className="w-5 h-5" />
          <span className="absolute top-1 right-1 w-2 h-2 rounded-full bg-[#10DDA0]" />
        </button>
      </div>

      {/* Greeting Banner */}
      <div className="rounded-2xl p-4 bg-linear-to-r from-[#003847]/80 to-[#002833]/90 border border-[#00e5f0]/20 flex items-center gap-3 backdrop-blur-md shadow-lg">
        <div className="w-12 h-12 rounded-xl bg-[#10DDA0]/20 border border-[#10DDA0]/40 flex items-center justify-center text-[#10DDA0] shrink-0">
          <User className="w-6 h-6" />
        </div>
        <div>
          <h2 className="text-base font-bold text-white leading-snug">
            {getTimeBasedGreeting(language)}, {user.name}!
          </h2>
          <p className="text-xs text-teal-100/80">Your hydroponic system is online.</p>
        </div>
      </div>

      {/* Hydroponic Plant Banner Image */}
      <div className="relative rounded-2xl overflow-hidden border border-[#00e5f0]/20 shadow-lg group">
        <img
          src="https://images.unsplash.com/photo-1558449028-b53a39d100fc?auto=format&fit=crop&w=800&q=80"
          alt="Hydroponic Crops"
          className="w-full h-32 lg:h-56 object-cover transition-transform duration-500 group-hover:scale-105"
        />
        <div className="absolute inset-0 bg-linear-to-t from-[#00171f] via-transparent to-transparent" />
        <div className="absolute bottom-3 left-3 right-3 flex justify-between items-center">
          <span className="text-xs font-semibold text-white/90 bg-black/40 px-2.5 py-1 rounded-full backdrop-blur-md border border-white/10">
            System Status
          </span>
          <span className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#10DDA0]/20 border border-[#10DDA0]/50 text-[#10DDA0] text-xs font-medium backdrop-blur-md">
            <span className="w-2 h-2 rounded-full bg-[#10DDA0] animate-pulse" />
            Online
          </span>
        </div>
      </div>

      {/* Water Quality: pH, Temperature, EC/TDS */}
      <div className="p-4 rounded-2xl bg-[#002a36]/40 border border-[#00e5f0]/20 backdrop-blur-md">
      <div className="flex items-center gap-2 mb-3">
        <Droplets className="w-4 h-4 text-[#00E5F0]" />
        <h3 className="text-xs font-semibold text-teal-100 tracking-wider uppercase">Water Quality</h3>
      </div>
      <div className="grid grid-cols-3 gap-3 lg:gap-4">
        {/* pH Card */}
        <div className="p-3.5 rounded-2xl bg-[#002a36]/70 border border-[#00e5f0]/25 backdrop-blur-md shadow-md hover:border-[#20e5dc]/50 transition">
          <div className="flex items-center gap-2 mb-1">
            <Droplets className="w-5 h-5 text-[#00E5F0]" />
            <span className="text-xs text-teal-100/80 font-medium">pH</span>
          </div>
          <div className="text-2xl font-extrabold text-white my-1 font-mono tracking-tight">
            {telemetry.pH}
          </div>
          <span className="inline-block px-2.5 py-0.5 rounded-full bg-[#10DDA0]/20 text-[#10DDA0] text-[10px] font-semibold border border-[#10DDA0]/30">
            Normal
          </span>
        </div>

        {/* Temperature Card */}
        <div className="p-3.5 rounded-2xl bg-[#002a36]/70 border border-[#00e5f0]/25 backdrop-blur-md shadow-md hover:border-[#20e5dc]/50 transition">
          <div className="flex items-center gap-2 mb-1">
            <Thermometer className="w-5 h-5 text-[#00E5F0]" />
            <span className="text-xs text-teal-100/80 font-medium">Temperature</span>
          </div>
          <div className="text-2xl font-extrabold text-white my-1 font-mono tracking-tight">
            {telemetry.temp} <span className="text-base font-sans font-normal text-teal-200">°C</span>
          </div>
          <span className="inline-block px-2.5 py-0.5 rounded-full bg-[#10DDA0]/20 text-[#10DDA0] text-[10px] font-semibold border border-[#10DDA0]/30">
            Normal
          </span>
        </div>

        {/* EC / TDS Card */}
        <div className="p-3.5 rounded-2xl bg-[#002a36]/70 border border-[#00e5f0]/25 backdrop-blur-md shadow-md hover:border-[#20e5dc]/50 transition">
          <div className="flex items-center gap-2 mb-1">
            <Zap className="w-5 h-5 text-[#00E5F0]" />
            <span className="text-xs text-teal-100/80 font-medium">EC / TDS</span>
          </div>
          <div className="text-2xl font-extrabold text-white my-1 font-mono tracking-tight">
            {telemetry.ec} <span className="text-xs font-sans font-normal text-teal-200">mS/cm</span>
          </div>
          <span className="inline-block px-2.5 py-0.5 rounded-full bg-[#10DDA0]/20 text-[#10DDA0] text-[10px] font-semibold border border-[#10DDA0]/30">
            Normal
          </span>
        </div>
      </div>
      </div>

      {/* Leaf Status (AI Analysis) Card */}
      <div
        onClick={onNavigateAnalytics}
        className="cursor-pointer p-4 rounded-2xl bg-linear-to-r from-[#003340]/90 to-[#00222b]/90 border border-[#00e5f0]/30 backdrop-blur-md shadow-lg hover:border-[#10DDA0]/60 transition group"
      >
        <div className="flex justify-between items-center mb-2">
          <h3 className="text-xs font-semibold text-teal-100 tracking-wider uppercase">
            Leaf Status (AI Analysis)
          </h3>
          <ChevronRight className="w-4 h-4 text-teal-300 group-hover:translate-x-1 transition" />
        </div>

        <div className="flex items-center justify-between mt-3">
          <div className="flex items-center gap-3">
            <img
              src="https://images.unsplash.com/photo-1622206151226-18ca2c9ab4a1?auto=format&fit=crop&w=200&q=80"
              alt="Lettuce Scan"
              className="w-12 h-12 rounded-xl object-cover border border-[#10DDA0]/40"
            />
            <div>
              <div className="text-base font-bold text-white">Lettuce</div>
              <div className="flex items-center gap-1 text-xs text-[#10DDA0] font-medium">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Healthy (98%)</span>
              </div>
            </div>
          </div>
          <span className="text-[10px] text-teal-200/60 bg-white/5 px-2 py-1 rounded-md border border-white/5">
            Auto Scan: Active
          </span>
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
  subTab,
  setSubTab,
  user,
}: {
  user: UserData;
  telemetry: Telemetry;
  chartData: HistoricalDataPoint[];
  subTab: AnalyticsSubTab;
  setSubTab: React.Dispatch<React.SetStateAction<AnalyticsSubTab>>;
}) {
  return (
    <div className="space-y-4 animate-fadeIn">
      {/* View Header */}
      <div className="flex items-center justify-between py-2">
        <h2 className="text-lg font-bold text-white">Analytics & Insights</h2>
        <span className="text-[11px] text-[#20e5dc] font-mono bg-[#00e5f0]/10 px-2.5 py-0.5 rounded-full border border-[#00e5f0]/20">
          Live Sync
        </span>
      </div>

      {/* Sub-tab Switcher: Overview | Plant Health | Water Quality */}
      <div className="grid grid-cols-3 p-1 rounded-xl bg-[#00232e] border border-white/10 text-xs">
        <button
          onClick={() => setSubTab("overview")}
          className={`py-2 rounded-lg font-medium transition ${
            subTab === "overview"
              ? "bg-[#10DDA0] text-[#002e23] font-bold shadow-[0_0_12px_rgba(16,221,160,0.4)]"
              : "text-slate-300 hover:text-white"
          }`}
        >
          Overview
        </button>
        <button
          onClick={() => setSubTab("plant")}
          className={`py-2 rounded-lg font-medium transition ${
            subTab === "plant"
              ? "bg-[#10DDA0] text-[#002e23] font-bold shadow-[0_0_12px_rgba(16,221,160,0.4)]"
              : "text-slate-300 hover:text-white"
          }`}
        >
          Plant Health
        </button>
        <button
          onClick={() => setSubTab("water")}
          className={`py-2 rounded-lg font-medium transition ${
            subTab === "water"
              ? "bg-[#10DDA0] text-[#002e23] font-bold shadow-[0_0_12px_rgba(16,221,160,0.4)]"
              : "text-slate-300 hover:text-white"
          }`}
        >
          Water Quality
        </button>
      </div>

      {/* Sensor Trends (Last 24 Hours) - Interactive Chart */}
      <div className="p-4 rounded-2xl bg-[#002a36]/80 border border-[#00e5f0]/25 backdrop-blur-md shadow-lg">
        <div className="flex justify-between items-center mb-3">
          <h3 className="text-xs font-bold text-white tracking-wide">
            Sensor Trends <span className="text-teal-200/60 font-normal">(Last 24 Hours)</span>
          </h3>
        </div>

        {/* Legend */}
        <div className="flex items-center gap-4 text-[11px] mb-3 text-teal-100">
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#00E5F0]" />
            <span>pH</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#FFB800]" />
            <span>Temp (°C)</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#A855F7]" />
            <span>EC (mS/cm)</span>
          </div>
        </div>

        {/* Recharts Area Chart */}
        <div className="h-44 w-full -ml-4">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={chartData} margin={{ top: 5, right: 10, left: 0, bottom: 0 }}>
              <defs>
                <linearGradient id="colorPH" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#00E5F0" stopOpacity={0.4} />
                  <stop offset="95%" stopColor="#00E5F0" stopOpacity={0} />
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
              <CartesianGrid strokeDasharray="3 3" stroke="#00e5f0" strokeOpacity={0.1} />
              <XAxis dataKey="time" stroke="#719ba3" fontSize={10} tickLine={false} />
              <YAxis stroke="#719ba3" fontSize={10} tickLine={false} domain={[0, 30]} />
              <Tooltip
                contentStyle={{
                  backgroundColor: "#001a22",
                  borderColor: "#00e5f0",
                  borderRadius: "8px",
                  fontSize: "11px",
                  color: "#fff",
                }}
              />
              <Area type="monotone" dataKey="temp" stroke="#FFB800" strokeWidth={2} fillOpacity={1} fill="url(#colorTemp)" />
              <Area type="monotone" dataKey="EC" stroke="#A855F7" strokeWidth={2} fillOpacity={1} fill="url(#colorEC)" />
              <Area type="monotone" dataKey="pH" stroke="#00E5F0" strokeWidth={2} fillOpacity={1} fill="url(#colorPH)" />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* AI Leaf Dryness Analysis */}
      <LeafHealth user={user} sensors={telemetry} />

      {/* Snapshot AI pictures saved to this account */}
      <SavedSnapshots systemId={user.systemId} />

      {/* Anomaly Detection Card */}
      <div className="p-4 rounded-2xl bg-[#002a36]/80 border border-[#00e5f0]/25 backdrop-blur-md shadow-lg">
        <div className="flex items-center gap-2 mb-3">
          <ShieldCheck className="w-4 h-4 text-[#10DDA0]" />
          <h3 className="text-xs font-bold text-white tracking-wide">Anomaly Detection</h3>
        </div>

        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#10DDA0]/20 border border-[#10DDA0]/40 flex items-center justify-center text-[#10DDA0] shrink-0 mt-0.5">
            <CheckCircle2 className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs font-bold text-[#10DDA0]">No anomaly detected</div>
            <p className="text-[11px] text-teal-100/80 leading-relaxed mt-1">
              Water quality and environmental conditions are within normal target parameters.
            </p>
          </div>
        </div>
      </div>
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
        <h2 className="text-lg font-bold text-white">Plant Monitoring</h2>
        <span className="text-[11px] text-teal-200/60">Live camera</span>
      </div>
      <PlantCamera systemId={systemId} />
    </div>
  );
}

// ============================================================================
// ALERTS & NOTIFICATIONS VIEW
// ============================================================================
function AlertsView({ user }: { user: UserData }) {
  const [sendState, setSendState] = useState<
    Record<number, { status: "sending" | "sent" | "error"; message?: string }>
  >({});

  async function sendAlert(item: { id: number; title: string; desc: string; time: string; type: string }) {
    setSendState((prev) => ({ ...prev, [item.id]: { status: "sending" } }));
    try {
      const res = await fetch("/api/send-alert", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ systemId: user.systemId, ...item }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to send email.");
      setSendState((prev) => ({ ...prev, [item.id]: { status: "sent", message: data.to } }));
    } catch (err) {
      setSendState((prev) => ({
        ...prev,
        [item.id]: { status: "error", message: err instanceof Error ? err.message : "Failed to send email." },
      }));
    }
  }

  const alerts = [
    {
      id: 1,
      title: "pH Level Normalization",
      desc: "pH balanced automatically after automated dosing at 08:30 AM.",
      time: "25 mins ago",
      type: "info",
    },
    {
      id: 2,
      title: "Water Reservoir Refill Needed Soon",
      desc: "Tank level at 78%. Recommended refill in 48 hours.",
      time: "2 hours ago",
      type: "warning",
    },
    {
      id: 3,
      title: "Weekly AI Scan Completed",
      desc: "All 24 crop beds reported healthy root structures.",
      time: "1 day ago",
      type: "success",
    },
  ];

  return (
    <div className="space-y-4 animate-fadeIn">
      <div className="flex justify-between items-center py-2">
        <h2 className="text-lg font-bold text-white">System Alerts</h2>
        <span className="text-xs text-teal-200/70">3 Notifications</span>
      </div>

      <div className="space-y-2.5">
        {alerts.map((item) => (
          <div
            key={item.id}
            className="p-3.5 rounded-2xl bg-[#002a36]/80 border border-[#00e5f0]/20 backdrop-blur-md flex items-start gap-3"
          >
            <div
              className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${
                item.type === "warning"
                  ? "bg-amber-500/20 text-amber-400 border border-amber-500/40"
                  : "bg-[#10DDA0]/20 text-[#10DDA0] border border-[#10DDA0]/40"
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
                <h4 className="text-xs font-bold text-white">{item.title}</h4>
                <span className="text-[10px] text-teal-200/50">{item.time}</span>
              </div>
              <p className="text-xs text-teal-100/80 mt-1 leading-relaxed">{item.desc}</p>
              <div className="mt-2.5 flex flex-wrap items-center gap-2">
                <button
                  onClick={() => sendAlert(item)}
                  disabled={sendState[item.id]?.status === "sending"}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#10DDA0] text-[#00382e] text-xs font-bold hover:bg-[#00F5B5] disabled:opacity-60 disabled:cursor-wait transition"
                >
                  <Mail className="w-3.5 h-3.5" />
                  {sendState[item.id]?.status === "sending"
                    ? "Sending..."
                    : sendState[item.id]?.status === "sent"
                      ? "Resend"
                      : "Send"}
                </button>
                {sendState[item.id]?.status === "sent" && (
                  <span className="text-[11px] text-[#10DDA0]">Sent to {sendState[item.id]?.message || user.email}</span>
                )}
                {sendState[item.id]?.status === "error" && (
                  <span className="text-[11px] text-red-400">{sendState[item.id]?.message}</span>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ============================================================================
// SETTINGS VIEW
// ============================================================================
const SETTINGS_KEY = "hydra-settings";

type AppSettings = {
  emailAlerts: boolean;
  warningsOnly: boolean;
  alertSound: boolean;
  tempUnit: "C" | "F";
  refreshSeconds: number;
};

const DEFAULT_SETTINGS: AppSettings = {
  emailAlerts: true,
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

function SettingsView({ user, onLogout }: { user: UserData; onLogout: () => void }) {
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

  const section = "rounded-2xl bg-[#002a36]/70 border border-[#00e5f0]/20 backdrop-blur-md overflow-hidden";
  const row = "flex items-center justify-between gap-4 px-4 py-3.5";

  return (
    <div className="space-y-4 animate-fadeIn max-w-3xl">
      <div className="flex justify-between items-center py-2">
        <div>
          <h2 className="text-lg font-bold text-white">Settings</h2>
          <p className="text-xs text-teal-200/60">Manage your account and app preferences.</p>
        </div>
        <span className={`text-[11px] text-[#10DDA0] transition-opacity ${saved ? "opacity-100" : "opacity-0"}`}>
          Saved
        </span>
      </div>

      {/* Account */}
      <div className={section}>
        <div className="px-4 pt-4 pb-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-teal-200/40">Account</div>
        <div className="px-4 pb-4 flex items-center gap-4">
          <div className="w-14 h-14 rounded-2xl bg-linear-to-br from-[#10DDA0] to-[#20b8e5] text-[#00212b] text-xl font-bold flex items-center justify-center">
            {user.name.charAt(0).toUpperCase()}
          </div>
          <div className="min-w-0">
            <div className="text-base font-bold text-white truncate">{user.name}</div>
            <div className="text-xs text-teal-100/70 truncate">{user.email}</div>
            <div className="mt-1 flex gap-1.5">
              <span className="px-2 py-0.5 rounded-full bg-white/5 border border-white/10 text-[10px] text-teal-100/70">{user.role}</span>
              <span className="px-2 py-0.5 rounded-full bg-white/5 border border-white/10 text-[10px] font-mono text-teal-100/70">{user.systemId}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Notifications */}
      <div className={section}>
        <div className="px-4 pt-4 pb-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-teal-200/40">Notifications</div>
        <div className="divide-y divide-white/5">
          <SettingToggle
            className={row}
            title="Email alerts"
            desc={`Receive system alerts at ${user.email}`}
            checked={settings.emailAlerts}
            onChange={(v) => update("emailAlerts", v)}
          />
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

      {/* Display */}
      <div className={section}>
        <div className="px-4 pt-4 pb-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-teal-200/40">Display</div>
        <div className="divide-y divide-white/5">
          <div className={row}>
            <div>
              <div className="text-sm font-medium text-white">Temperature unit</div>
              <div className="text-xs text-teal-200/50">Used on the dashboard and reports</div>
            </div>
            <div className="flex rounded-lg border border-white/10 overflow-hidden">
              {(["C", "F"] as const).map((u) => (
                <button
                  key={u}
                  onClick={() => update("tempUnit", u)}
                  className={`w-12 h-9 text-sm font-semibold transition ${
                    settings.tempUnit === u ? "bg-[#10DDA0] text-[#00382e]" : "text-teal-200/70 hover:bg-white/5"
                  }`}
                >
                  °{u}
                </button>
              ))}
            </div>
          </div>
          <div className={row}>
            <div>
              <div className="text-sm font-medium text-white">Sensor refresh</div>
              <div className="text-xs text-teal-200/50">How often live readings update</div>
            </div>
            <select
              value={settings.refreshSeconds}
              onChange={(e) => update("refreshSeconds", Number(e.target.value))}
              className="h-9 px-3 rounded-lg bg-[#00212b] border border-white/10 text-sm text-teal-50 outline-none focus:border-[#10DDA0]"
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
      <div className={section}>
        <div className={row}>
          <div>
            <div className="text-sm font-medium text-white">Sign out</div>
            <div className="text-xs text-teal-200/50">Sign out of HydroSense on this device</div>
          </div>
          <button
            onClick={onLogout}
            className="h-9 px-4 rounded-lg border border-red-400/40 text-red-300 text-sm font-semibold flex items-center gap-2 hover:bg-red-500/10"
          >
            <LogOut className="w-4 h-4" /> Log out
          </button>
        </div>
      </div>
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
        <div className="text-sm font-medium text-white">{title}</div>
        <div className="text-xs text-teal-200/50 truncate">{desc}</div>
      </div>
      <button
        role="switch"
        aria-checked={checked}
        aria-label={title}
        onClick={() => onChange(!checked)}
        className={`relative w-11 h-6 rounded-full shrink-0 transition ${checked ? "bg-[#10DDA0]" : "bg-white/15"}`}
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
  const [copied, setCopied] = useState(false);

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

  async function copyId() {
    try {
      await navigator.clipboard.writeText(user.systemId);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // clipboard not available
    }
  }

  const details: { icon: React.ReactNode; label: string; value: string }[] = [
    { icon: <Mail className="w-4 h-4" />, label: "Email", value: user.email },
    { icon: <ShieldCheck className="w-4 h-4" />, label: "Role", value: user.role },
    { icon: <Cpu className="w-4 h-4" />, label: "Device", value: "HydroSense IoT Gateway" },
    { icon: <Calendar className="w-4 h-4" />, label: "Last sync", value: lastUpdated },
  ];

  const links: { icon: React.ReactNode; label: string; desc: string; tab: DashboardTab }[] = [
    { icon: <Settings className="w-4 h-4" />, label: "Settings", desc: "Preferences & IoT gateway", tab: "settings" },
    { icon: <Bell className="w-4 h-4" />, label: "Alerts", desc: "Thresholds & notifications", tab: "alerts" },
    { icon: <FileText className="w-4 h-4" />, label: "Reports", desc: "Download sensor reports", tab: "reports" },
  ];

  return (
    <div
      className="fixed inset-0 z-100 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm p-0 sm:p-4 animate-fadeIn"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="User profile"
    >
      <div
        className="w-full sm:max-w-md max-h-[90vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-[#001f28] border border-[#00e5f0]/25 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Banner */}
        <div className="relative h-24 bg-linear-to-r from-[#10DDA0]/30 via-[#20b8e5]/25 to-[#003847]">
          <button
            onClick={onClose}
            className="absolute top-3 right-3 p-1.5 rounded-lg bg-black/30 text-teal-100 hover:bg-black/50 transition"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Identity */}
        <div className="px-6 -mt-10">
          <div className="w-20 h-20 rounded-2xl bg-linear-to-br from-[#10DDA0] to-[#20b8e5] text-[#00212b] text-3xl font-bold flex items-center justify-center border-4 border-[#001f28] shadow-lg">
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
                  className="flex-1 min-w-0 px-3 py-1.5 rounded-lg bg-white/5 border border-[#20e5dc]/40 text-white text-base font-bold outline-none focus:border-[#10DDA0]"
                />
                <button
                  onClick={saveName}
                  className="p-2 rounded-lg bg-[#10DDA0]/20 text-[#10DDA0] hover:bg-[#10DDA0]/30 transition"
                  aria-label="Save name"
                >
                  <Check className="w-4 h-4" />
                </button>
              </>
            ) : (
              <>
                <h3 className="text-xl font-bold text-white truncate">{user.name}</h3>
                <button
                  onClick={() => setEditing(true)}
                  className="p-1.5 rounded-lg text-teal-200/60 hover:text-[#10DDA0] hover:bg-white/5 transition"
                  aria-label="Edit name"
                  title="Edit name"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
              </>
            )}
          </div>
          <p className="text-xs text-teal-200/70">{user.email}</p>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              onClick={copyId}
              className="flex items-center gap-1.5 text-[11px] bg-[#10DDA0]/15 text-[#10DDA0] px-2.5 py-1 rounded-full font-mono border border-[#10DDA0]/30 hover:bg-[#10DDA0]/25 transition"
              title="Copy System ID"
            >
              {user.systemId}
              {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
            </button>
            <span className="flex items-center gap-1.5 text-[11px] text-[#10DDA0] px-2.5 py-1 rounded-full bg-white/5 border border-white/10">
              <span className="w-1.5 h-1.5 rounded-full bg-[#10DDA0] animate-pulse" />
              System online
            </span>
          </div>
        </div>

        {/* Account details */}
        <div className="px-6 mt-5">
          <div className="text-[10px] font-semibold uppercase tracking-[0.18em] text-teal-200/40 mb-2">Account details</div>
          <div className="rounded-2xl bg-[#002a36]/70 border border-[#00e5f0]/15 divide-y divide-white/5">
            {details.map((d) => (
              <div key={d.label} className="flex items-center justify-between gap-3 px-4 py-3 text-xs">
                <div className="flex items-center gap-2.5 text-teal-200/70">
                  <span className="text-[#20e5dc]">{d.icon}</span>
                  {d.label}
                </div>
                <span className="text-slate-100 truncate text-right">{d.value}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Quick links */}
        <div className="px-6 mt-5">
          <div className="text-[10px] font-semibold uppercase tracking-[0.18em] text-teal-200/40 mb-2">Quick links</div>
          <div className="rounded-2xl bg-[#002a36]/70 border border-[#00e5f0]/15 p-1.5 space-y-0.5">
            {links.map((l) => (
              <button
                key={l.label}
                onClick={() => onNavigate(l.tab)}
                className="w-full p-3 rounded-xl hover:bg-white/5 flex items-center justify-between text-left transition"
              >
                <div className="flex items-center gap-3">
                  <span className="w-8 h-8 rounded-lg bg-[#20e5dc]/10 text-[#20e5dc] flex items-center justify-center">{l.icon}</span>
                  <div>
                    <div className="text-xs font-medium text-slate-100">{l.label}</div>
                    <div className="text-[11px] text-teal-200/50">{l.desc}</div>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-teal-300" />
              </button>
            ))}
          </div>
        </div>

        {/* Logout */}
        <div className="p-6">
          <button
            onClick={onLogout}
            className="w-full py-3 rounded-2xl bg-red-500/15 border border-red-500/30 text-red-300 text-xs font-bold flex items-center justify-center gap-2 hover:bg-red-500/25 transition active:scale-[0.99]"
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
      className={`relative flex flex-col items-center gap-1 transition lg:w-full lg:flex-row lg:gap-3 lg:px-3 lg:h-11 lg:rounded-xl ${
        active
          ? "text-[#10DDA0] lg:bg-linear-to-r lg:from-[#10DDA0]/15 lg:to-transparent lg:shadow-[inset_3px_0_0_#10DDA0]"
          : "text-teal-200/50 hover:text-teal-200 lg:hover:bg-white/5"
      }`}
    >
      <div className="relative">
        {icon}
        {badge && (
          <span className="absolute -top-1 -right-1 w-3.5 h-3.5 rounded-full bg-[#10DDA0] text-[#002a36] text-[9px] font-bold flex items-center justify-center">
            {badge}
          </span>
        )}
      </div>
      <span className="text-[10px] lg:text-sm font-medium">{label}</span>
      {active && (
        <span className="w-1 h-1 rounded-full bg-[#10DDA0] absolute -bottom-1 lg:hidden" />
      )}
    </button>
  );
}