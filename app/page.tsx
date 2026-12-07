"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import dynamic from "next/dynamic";

const SESSION_KEY = "hydra-session";
// Dashboard reads the saved session from the browser, so render it client-side only
const Login = dynamic(() => import("./login"), { ssr: false });
import hydraLogo from "../hydralogo.png";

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

  useEffect(() => {
    // Already signed in: skip the splash on reload
    try {
      if (localStorage.getItem(SESSION_KEY)) {
        const skip = setTimeout(() => setShowSplash(false), 0);
        return () => clearTimeout(skip);
      }
    } catch {
      // storage unavailable
    }

    const timer = setTimeout(() => {
      setShowSplash(false);
    }, 2200);

    return () => clearTimeout(timer);
  }, []);

  // After the splash, go straight to sign in (English by default)
  if (!showSplash) {
    return <Login language="en" initialName="" />;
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
      ) : null}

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
          background: linear-gradient(145deg, #f4f6ee 0%, #e8f5e9 100%);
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
