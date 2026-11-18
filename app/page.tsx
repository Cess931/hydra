"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Login from "./login";
import alertHydra from "../alert hydra.png";
import hydraAsk from "../hydra ask.png";
import hydraLogo from "../hydralogo.png";
import hiHydra from "../hi hydra.png";
import smartHydra from "../smart hydra.png";
import timeHydra from "../time hydra.png";

type Language = "en" | "tl";

const slides = [
  {
    title: "Welcome to HYDRA",
    description:
      "A smarter way to monitor and manage your hydroponic garden.",
    titleTl: "Maligayang pagdating sa HYDRA",
    descriptionTl:
      "Mas matalinong paraan para subaybayan at pamahalaan ang iyong hydroponic garden.",
    image: smartHydra,
    accentBg: "#e8f5e9",
  },
  {
    title: "Monitor Your Plants",
    description:
      "Track your plants' health and growing conditions in real time.",
    titleTl: "Subaybayan ang mga halaman mo",
    descriptionTl:
      "Subaybayan ang kalusugan ng iyong mga halaman at ang mga kondisyon sa paglaki ng mga ito nang real time.",
    image: timeHydra,
    accentBg: "#e3f2fd",
  },
  {
    title: "Grow Smarter",
    description:
      "Get insights and alerts to help your plants thrive.",
    titleTl: "Mas matalinong pagtatanim",
    descriptionTl:
      "Kumuha ng mga insight at alerto para umunlad ang iyong mga halaman.",
    image: alertHydra,
    accentBg: "#fef3c7",
  },
];

function HydraLogo({ size = 100 }: { size?: number }) {
  return (
    <Image
      src={hydraLogo}
      alt="HYDRA logo"
      width={size}
      height={size}
      style={{ objectFit: "contain" }}
    />
  );
}

export default function Home() {
  const [showSplash, setShowSplash] = useState(true);
  const [currentSlide, setCurrentSlide] = useState(0);
  const [isScanning, setIsScanning] = useState(false);
  const [showPaywall, setShowPaywall] = useState(false);
  const [showLogin, setShowLogin] = useState(false);
  const [language, setLanguage] = useState<Language | null>(null);
  const [name, setName] = useState("");
  const [hasEnteredName, setHasEnteredName] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      setShowSplash(false);
    }, 2200);

    return () => clearTimeout(timer);
  }, []);

  const handleNextSlide = () => {
    if (currentSlide === 0 && !isScanning) {
      setIsScanning(true);
      setTimeout(() => {
        setIsScanning(false);
        setCurrentSlide(1);
      }, 1500);
      return;
    }

    if (currentSlide < slides.length - 1) {
      setCurrentSlide((prev) => prev + 1);
    } else {
      setShowPaywall(true); // Pumunta muna sa paywall bago mag-login
    }
  };

  const handlePrevSlide = () => {
    if (isScanning) {
      setIsScanning(false);
      return;
    }
    if (currentSlide > 0) {
      setCurrentSlide((prev) => prev - 1);
    } else {
      setHasEnteredName(false);
    }
  };

  if (showLogin && language !== null) {
    return <Login language={language} initialName={name.trim()} />;
  }

  return (
    <main className="app">
      {/* 1. SPLASH SCREEN */}
      {showSplash ? (
        <section className="splash">
          <div className="splash-card">
            <HydraLogo size={90} />
            <span className="splash-brand">HYDRA</span>
          </div>

          <div className="splash-footer">
            <div className="spinner" aria-label="Loading" />
            <p>HYDRA</p>
          </div>
        </section>
      ) : language === null ? (
        /* 2. LANGUAGE SELECTION SCREEN */
        <section className="setup-screen">
          <div className="setup-content">
            <div className="visual-card" style={{ background: "#e3f2fd" }}>
              <Image
                src={hydraAsk}
                alt="Hydra asking which language you prefer"
                width={140}
                height={140}
                style={{ objectFit: "contain" }}
              />
            </div>

            <h1>Choose your language</h1>
            <p>Piliin ang iyong wika / Select your language</p>

            <div className="pill-row">
              <button
                className="pill-btn pill-primary"
                onClick={() => setLanguage("en")}
              >
                English
              </button>
              <button
                className="pill-btn pill-primary"
                onClick={() => setLanguage("tl")}
              >
                Tagalog
              </button>
            </div>
          </div>
        </section>
      ) : !hasEnteredName ? (
        /* 3. NAME INPUT SCREEN */
        <section className="setup-screen">
          <form
            className="setup-content"
            onSubmit={(event) => {
              event.preventDefault();
              if (name.trim()) {
                setHasEnteredName(true);
              }
            }}
          >
            <div className="visual-card" style={{ background: "#e8f5e9" }}>
              <Image
                src={hiHydra}
                alt="Hydra greeting you"
                width={140}
                height={140}
                style={{ objectFit: "contain" }}
              />
            </div>

            <h1>
              {language === "tl" ? "Kumusta! Ako si Hydra!" : "Hello! I'm Hydra!"}
            </h1>
            <label htmlFor="user-name">
              {language === "tl" ? "Ano ang pangalan mo?" : "What is your name?"}
            </label>

            <input
              id="user-name"
              type="text"
              autoComplete="given-name"
              placeholder={language === "tl" ? "Pangalan mo" : "Your name"}
              value={name}
              onChange={(event) => setName(event.target.value)}
              required
            />

            <div className="pill-row">
              <button
                type="button"
                className="pill-btn pill-secondary"
                onClick={() => setLanguage(null)}
              >
                {language === "tl" ? "Bumalik" : "Previous"}
              </button>
              <button className="pill-btn pill-primary" type="submit">
                {language === "tl" ? "Susunod" : "Next"}
              </button>
            </div>
          </form>
        </section>
      ) : showPaywall ? (
        /* 4. START LIKE A PRO (PAYWALL SCREEN) */
        <section className="paywall-screen">
          <button
            className="close-btn"
            onClick={() => setShowLogin(true)}
            aria-label="Close"
          >
            ✕
          </button>

          <div className="paywall-content">
            <div className="paywall-header">
              <div className="badge-icon">🌿</div>
              <h2>{language === "tl" ? "Magsimula Tulad ng Pro" : "START LIKE A PRO"}</h2>
              <p>{language === "tl" ? "I-unlock Lahat ng Features" : "Unlock All Features"}</p>
            </div>

            <div className="pricing-headers">
              <span className="col-feature"></span>
              <span className="col-plan premium-col">PREMIUM</span>
              <span className="col-plan">BASIC</span>
            </div>

            <div className="features-list">
              <div className="feature-row">
                <span className="feature-name">
                  {language === "tl" ? "Plant Identifier (Pagtukoy ng Halaman)" : "Plant Identifier"}
                </span>
                <span className="check premium-check">✓</span>
                <span className="check">✓</span>
              </div>
              <div className="feature-row">
                <span className="feature-name">
                  {language === "tl" ? "Suriin ang Kondisyon ng Ilaw" : "Check Light Conditions"}
                </span>
                <span className="check premium-check">✓</span>
                <span className="dash">-</span>
              </div>
              <div className="feature-row">
                <span className="feature-name">
                  {language === "tl" ? "Walang Hanggang Pagsusuri" : "Limitless Diagnosing"}
                </span>
                <span className="check premium-check">✓</span>
                <span className="dash">-</span>
              </div>
              <div className="feature-row">
                <span className="feature-name">
                  {language === "tl" ? "VIP Customer Support" : "VIP Customer Support"}
                </span>
                <span className="check premium-check">✓</span>
                <span className="dash">-</span>
              </div>
              <div className="feature-row">
                <span className="feature-name">
                  {language === "tl" ? "Alisin ang mga Ads" : "Remove Ads"}
                </span>
                <span className="check premium-check">✓</span>
                <span className="dash">-</span>
              </div>
            </div>

            <div className="paywall-footer">
              <p className="trial-price">
                {language === "tl"
                  ? "₱500.00/linggo pagkatapos ng LIBRENG 3-araw na trial"
                  : "₱500.00/week after FREE 3-day trial"}
              </p>

              <button
                className="pill-btn pill-primary full-width"
                onClick={() => setShowLogin(true)}
              >
                {language === "tl" ? "SIMULAN ANG LIBRENG TRIAL" : "START FREE TRIAL"}
              </button>

              <p className="terms-text">
                {language === "tl"
                  ? "Sa pagpapatuloy, sumasang-ayon ka sa aming Mga Tuntunin at Patakaran sa Privacy. Sisingilin ang subscription pagkatapos ng trial at kusang mag-a-renew. Maaaring mag-cancel anumang oras bago matapos ang trial para maiwasan ang bayad."
                  : "By continuing you agree to our Terms and Privacy policies. Subscription is billed after the trial ends and will auto-renew. Cancel subscription anytime before trial ends to avoid charges."}
              </p>
            </div>
          </div>
        </section>
      ) : (
        /* 5. ONBOARDING SLIDES */
        <section className="onboarding">
          <div className="content">
            <div className="scanner-stage">
              <div
                className="visual-card"
                style={{ background: slides[currentSlide].accentBg }}
              >
                <Image
                  src={slides[currentSlide].image}
                  alt="HYDRA illustration"
                  width={150}
                  height={150}
                  style={{ objectFit: "contain" }}
                />
              </div>

              {isScanning && (
                <div className="scan-overlay" aria-hidden="true">
                  <span className="corner tl" />
                  <span className="corner tr" />
                  <span className="corner bl" />
                  <span className="corner br" />
                  <div className="scan-beam" />
                </div>
              )}
            </div>

            <div className="slide-copy" key={`${currentSlide}-${isScanning}`}>
              <h1>
                {isScanning
                  ? language === "tl"
                    ? "Sinusuri ang Sistema..."
                    : "Syncing System..."
                  : currentSlide === 0
                    ? language === "tl"
                      ? `${slides[currentSlide].titleTl}, ${name.trim()}!`
                      : `${slides[currentSlide].title}, ${name.trim()}!`
                    : language === "tl"
                      ? slides[currentSlide].titleTl
                      : slides[currentSlide].title}
              </h1>

              <p>
                {isScanning
                  ? language === "tl"
                    ? "Inihahanda ang iyong smart hydroponic dashboard..."
                    : "Calibrating your smart hydroponic sensors..."
                  : language === "tl"
                    ? slides[currentSlide].descriptionTl
                    : slides[currentSlide].description}
              </p>
            </div>

            <div className="dots">
              {slides.map((_, index) => (
                <span
                  key={index}
                  className={index === currentSlide ? "active" : ""}
                />
              ))}
            </div>
          </div>

          <div className="bottom-nav">
            {currentSlide === 0 && !isScanning ? (
              <button
                className="pill-btn pill-primary full-width"
                onClick={handleNextSlide}
              >
                {language === "tl" ? "Suriin at Magsimula" : "Scan & Begin"}
              </button>
            ) : (
              <div className="pill-row">
                <button
                  className="pill-btn pill-secondary"
                  onClick={handlePrevSlide}
                >
                  {language === "tl" ? "Nakaraan" : "Previous"}
                </button>
                <button
                  className="pill-btn pill-primary"
                  onClick={handleNextSlide}
                  disabled={isScanning}
                >
                  {isScanning
                    ? language === "tl"
                      ? "Susunod"
                      : "Next"
                    : currentSlide === slides.length - 1
                      ? language === "tl"
                        ? "Mag-subscribe"
                        : "Continue"
                      : language === "tl"
                        ? "Susunod"
                        : "Next"}
                </button>
              </div>
            )}
          </div>
        </section>
      )}

      <style jsx global>{`
        * {
          box-sizing: border-box;
        }

        html,
        body {
          margin: 0;
          padding: 0;
          background: #ffffff;
          font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto,
            Helvetica, Arial, sans-serif;
        }

        .app {
          position: relative;
          overflow-x: hidden;
          min-height: 100dvh;
          background: #ffffff;
          color: #111827;
          display: flex;
          justify-content: center;
          align-items: center;
        }

        /* 1. SPLASH SCREEN */
        .splash {
          width: 100%;
          max-width: 440px;
          min-height: 100dvh;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          gap: 32px;
          padding: 24px;
          background: #ffffff;
          margin: 0 auto;
        }

        .splash-card {
          width: 170px;
          height: 170px;
          border-radius: 32px;
          background: linear-gradient(145deg, #f0f9ff 0%, #e8f5e9 100%);
          box-shadow: 0 12px 32px rgb(24 119 242 / 10%);
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          gap: 8px;
          animation: popIn 0.6s cubic-bezier(0.16, 1, 0.3, 1) both;
        }

        .splash-brand {
          color: #1877f2;
          font-size: 22px;
          font-weight: 800;
          letter-spacing: 2px;
        }

        .splash-footer {
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 12px;
        }

        .splash-footer p {
          margin: 0;
          font-size: 18px;
          font-weight: 500;
          color: #111827;
        }

        .spinner {
          width: 24px;
          height: 24px;
          border: 2.5px solid #e5e7eb;
          border-top-color: #1877f2;
          border-radius: 50%;
          animation: spin 0.85s linear infinite;
        }

        @keyframes spin {
          to {
            transform: rotate(360deg);
          }
        }

        @keyframes popIn {
          from {
            opacity: 0;
            transform: scale(0.88);
          }
          to {
            opacity: 1;
            transform: scale(1);
          }
        }

        /* 2. SETUP SCREENS */
        .setup-screen {
          width: 100%;
          max-width: 440px;
          min-height: 100dvh;
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 24px;
          background: #ffffff;
          margin: 0 auto;
        }

        .setup-content {
          display: flex;
          flex-direction: column;
          align-items: center;
          width: 100%;
          text-align: center;
        }

        .visual-card {
          width: 180px;
          height: 180px;
          border-radius: 32px;
          display: flex;
          align-items: center;
          justify-content: center;
          margin-bottom: 24px;
          box-shadow: 0 10px 24px rgb(0 0 0 / 5%);
          transition: background 0.35s ease;
        }

        .setup-content h1,
        .content h1 {
          margin: 0 0 8px;
          color: #111827;
          font-size: 24px;
          font-weight: 700;
          line-height: 1.25;
          letter-spacing: -0.01em;
        }

        .setup-content p,
        .setup-content label,
        .content p {
          margin: 0 0 20px;
          color: #4b5563;
          font-size: 15px;
          line-height: 1.4;
          max-width: 340px;
        }

        .setup-content input {
          width: 100%;
          height: 50px;
          margin-bottom: 16px;
          padding: 0 20px;
          border: 1.5px solid #cbd5e1;
          border-radius: 999px;
          background: #ffffff;
          color: #111827;
          font: inherit;
          font-size: 16px;
          text-align: center;
        }

        .setup-content input:focus {
          border-color: #1877f2;
          outline: none;
          box-shadow: 0 0 0 3px rgb(24 119 242 / 15%);
        }

        /* 3. PAYWALL SCREEN (Start Like a Pro) */
        .paywall-screen {
          width: 100%;
          max-width: 440px;
          min-height: 100dvh;
          display: flex;
          flex-direction: column;
          justify-content: space-between;
          padding: 24px;
          background: #ffffff;
          margin: 0 auto;
          position: relative;
        }

        .close-btn {
          position: absolute;
          top: 16px;
          left: 16px;
          background: transparent;
          border: none;
          font-size: 20px;
          cursor: pointer;
          color: #4b5563;
        }

        .paywall-content {
          display: flex;
          flex-direction: column;
          width: 100%;
          margin-top: 24px;
        }

        .paywall-header {
          text-align: center;
          margin-bottom: 20px;
        }

        .badge-icon {
          font-size: 32px;
          margin-bottom: 8px;
        }

        .paywall-header h2 {
          margin: 0;
          font-size: 22px;
          font-weight: 800;
          color: #111827;
          letter-spacing: 0.5px;
        }

        .paywall-header p {
          margin: 4px 0 0;
          font-size: 15px;
          color: #4b5563;
        }

        .pricing-headers {
          display: flex;
          justify-content: space-between;
          padding: 0 8px 8px;
          border-bottom: 1px solid #e5e7eb;
          font-size: 12px;
          font-weight: 700;
          color: #6b7280;
        }

        .premium-col {
          color: #166534;
        }

        .features-list {
          display: flex;
          flex-direction: column;
          gap: 12px;
          margin: 16px 0;
        }

        .feature-row {
          display: flex;
          align-items: center;
          justify-content: space-between;
          font-size: 14px;
          color: #374151;
        }

        .feature-name {
          flex: 1;
        }

        .check, .dash {
          width: 60px;
          text-align: center;
          font-weight: bold;
        }

        .premium-check {
          color: #16a34a;
          font-size: 16px;
        }

        .dash {
          color: #9ca3af;
        }

        .paywall-footer {
          margin-top: auto;
          text-align: center;
        }

        .trial-price {
          font-size: 13px;
          font-weight: 600;
          color: #111827;
          margin-bottom: 12px;
        }

        .terms-text {
          font-size: 11px;
          color: #6b7280;
          line-height: 1.4;
          margin-top: 12px;
          text-align: center;
        }

        /* 4. ONBOARDING & SCANNER STAGE */
        .onboarding {
          width: 100%;
          max-width: 440px;
          min-height: 100dvh;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: space-between;
          padding: 32px 24px;
          background: #ffffff;
          margin: 0 auto;
        }

        .content {
          width: 100%;
          display: flex;
          flex-direction: column;
          align-items: center;
          text-align: center;
          margin-top: auto;
          margin-bottom: auto;
        }

        .scanner-stage {
          position: relative;
          display: flex;
          align-items: center;
          justify-content: center;
        }

        .scan-overlay {
          position: absolute;
          inset: -10px;
          pointer-events: none;
          overflow: hidden;
          border-radius: 26px;
        }

        .corner {
          position: absolute;
          width: 22px;
          height: 22px;
          border: 3.5px solid #1877f2;
        }

        .corner.tl {
          top: 4px;
          left: 4px;
          border-right: none;
          border-bottom: none;
          border-top-left-radius: 12px;
        }

        .corner.tr {
          top: 4px;
          right: 4px;
          border-left: none;
          border-bottom: none;
          border-top-right-radius: 12px;
        }

        .corner.bl {
          bottom: 4px;
          left: 4px;
          border-right: none;
          border-top: none;
          border-bottom-left-radius: 12px;
        }

        .corner.br {
          bottom: 4px;
          right: 4px;
          border-left: none;
          border-top: none;
          border-bottom-right-radius: 12px;
        }

        .scan-beam {
          position: absolute;
          left: 0;
          right: 0;
          height: 50%;
          background: linear-gradient(
            to bottom,
            rgb(24 119 242 / 30%),
            rgb(24 119 242 / 0%)
          );
          border-top: 2.5px solid #1877f2;
          animation: scanMove 1.4s ease-in-out infinite alternate;
        }

        @keyframes scanMove {
          from {
            top: 6%;
          }
          to {
            top: 44%;
          }
        }

        .slide-copy {
          animation: fadeSlideUp 0.45s ease-out both;
          margin-top: 16px;
        }

        @keyframes fadeSlideUp {
          from {
            opacity: 0;
            transform: translateY(6px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }

        .dots {
          display: flex;
          align-items: center;
          gap: 6px;
          margin-top: 16px;
        }

        .dots span {
          width: 7px;
          height: 7px;
          border-radius: 999px;
          background: #d1d5db;
          transition: all 0.3s ease;
        }

        .dots span.active {
          width: 20px;
          background: #1877f2;
        }

        /* 5. PILL BUTTON SYSTEM */
        .bottom-nav {
          width: 100%;
          margin-top: 24px;
        }

        .pill-row {
          display: flex;
          width: 100%;
          gap: 12px;
        }

        .pill-btn {
          flex: 1;
          height: 50px;
          border: none;
          border-radius: 999px;
          font-size: 16px;
          font-weight: 600;
          cursor: pointer;
          transition: transform 0.15s ease, background 0.2s ease, opacity 0.2s ease;
        }

        .pill-btn:active {
          transform: scale(0.98);
        }

        .pill-btn:disabled {
          opacity: 0.65;
          cursor: default;
        }

        .pill-btn.full-width {
          width: 100%;
        }

        .pill-primary {
          background: #16a34a;
          color: #ffffff;
          box-shadow: 0 4px 14px rgb(22 163 74 / 22%);
        }

        .pill-primary:hover:not(:disabled) {
          background: #15803d;
        }

        .pill-secondary {
          background: #f1f5f9;
          color: #1f2937;
        }

        .pill-secondary:hover {
          background: #e2e8f0;
        }
      `}</style>
    </main>
  );
}
