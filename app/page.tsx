
"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Login from "./login";
import alertHydra from "../alert hydra.png";
import greenhouseBackground from "../Greenhouse.png";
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
  },
  {
    title: "Monitor Your Plants",
    description:
      "Track your plants' health and growing conditions in real time.",
    titleTl: "Subaybayan ang mga halaman mo",
    descriptionTl:
      "Subaybayan ang kalusugan ng iyong mga halaman at ang mga kondisyon sa paglaki ng mga ito nang real time.",
    image: timeHydra,
  },
  {
    title: "Grow Smarter",
    description:
      "Get insights and alerts to help your plants thrive.",
    titleTl: "Mas matalinong pagtatanim",
    descriptionTl:
      "Kumuha ng mga insight at alerto para umunlad ang iyong mga halaman.",
    image: alertHydra,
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
  const [showLogin, setShowLogin] = useState(false);
  const [language, setLanguage] = useState<Language | null>(null);
  const [name, setName] = useState("");
  const [hasEnteredName, setHasEnteredName] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      setShowSplash(false);
    }, 2000);

    return () => clearTimeout(timer);
  }, []);

  if (showLogin && language !== null) {
    return <Login language={language} initialName={name.trim()} />;
  }

  return (
    <main className="app">
      <div className="app-background" aria-hidden="true">
        <Image
          src={greenhouseBackground}
          alt=""
          fill
          priority
          sizes="100vw"
          style={{ objectFit: "cover" }}
        />
        <div className="app-background-overlay" />
      </div>
      {showSplash ? (
        <section className="splash">
          <div className="splash-logo">
            <HydraLogo size={220} />
            <h1>HYDRA</h1>
          </div>
        </section>
      ) : language === null ? (
        <section className="setup-screen">
          <div className="setup-content">
            <div className="setup-logo">
              <Image
                src={hydraAsk}
                alt="Hydra asking which language you prefer"
                width={180}
                height={180}
                style={{ objectFit: "contain" }}
              />
            </div>
            <h1>Choose your language</h1>
            <p>Piliin ang iyong wika / Select your language</p>
            <div className="language-options">
              <button
                className="language-button"
                onClick={() => setLanguage("en")}
              >
                English
              </button>
              <button
                className="language-button"
                onClick={() => setLanguage("tl")}
              >
                Tagalog
              </button>
            </div>
          </div>
        </section>
      ) : !hasEnteredName ? (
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
            <div className="setup-logo">
              <Image
                src={hiHydra}
                alt="Hydra greeting you"
                width={180}
                height={180}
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
            <button className="next" type="submit">
              {language === "tl" ? "Susunod" : "Next"}
            </button>
          </form>
        </section>
      ) : (
        <section className="onboarding">
          <div className="content">
            <div className="logo">
              <Image
                src={slides[currentSlide].image}
                alt="HYDRA illustration"
                width={220}
                height={220}
                style={{ objectFit: "contain" }}
              />
            </div>

            <div className="slide-copy" key={currentSlide}>
              <h1>
                {currentSlide === 0
                  ? language === "tl"
                    ? `${slides[currentSlide].titleTl}, ${name.trim()}!`
                    : `${slides[currentSlide].title}, ${name.trim()}!`
                  : language === "tl"
                    ? slides[currentSlide].titleTl
                    : slides[currentSlide].title}
              </h1>

              <p>
                {language === "tl"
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

          <button
            className="next"
            onClick={() => {
              if (currentSlide < slides.length - 1) {
                setCurrentSlide((prev) => prev + 1);
              } else {
                setShowLogin(true);
              }
            }}
          >
            {currentSlide === slides.length - 1
              ? language === "tl"
                ? "Magsimula"
                : "Get Started"
              : language === "tl"
                ? "Susunod"
                : "Next"}
          </button>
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
          background: white;
          font-family: Arial, Helvetica, sans-serif;
        }

        .app {
          position: relative;
          isolation: isolate;
          overflow: hidden;
          min-height: 100dvh;
          background: #e8f5e9;
          color: #111827;
        }

        .app-background {
          position: absolute;
          inset: 0;
          z-index: -1;
        }

        .app-background-overlay {
          position: absolute;
          inset: 0;
          background: rgb(255 255 255 / 45%);
        }

        .setup-screen {
          min-height: 100dvh;
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 32px 24px;
          background: transparent;
        }

        .setup-content {
          display: flex;
          flex-direction: column;
          align-items: center;
          width: 100%;
          max-width: 420px;
          text-align: center;
        }

        .setup-logo {
          margin-bottom: 20px;
        }

        .setup-content h1 {
          margin: 0 0 16px;
          color: #111827;
          font-size: 32px;
          font-weight: 700;
        }

        .setup-content p,
        .setup-content label {
          margin: 0 0 24px;
          color: #000000;
          font-size: 20px;
          line-height: 1.5;
        }

        .language-options {
          display: flex;
          width: 100%;
          gap: 12px;
        }

        .language-button {
          flex: 1;
          min-height: 64px;
          border: 2px solid #1877f2;
          border-radius: 16px;
          background: transparent;
          color: #1877f2;
          font-size: 20px;
          font-weight: 700;
          cursor: pointer;
          transition: background 0.2s ease, color 0.2s ease;
        }

        .language-button:hover {
          background: #1877f2;
          color: white;
        }

        .setup-content input {
          width: 100%;
          min-height: 58px;
          margin-bottom: 16px;
          padding: 0 16px;
          border: 1px solid #cbd5e1;
          border-radius: 12px;
          color: #111827;
          font: inherit;
          font-size: 18px;
        }

        .setup-content input:focus {
          border-color: #1877f2;
          outline: 2px solid #1877f2;
          outline-offset: 2px;
        }

        /* Logo splash screen */

        .splash {
          min-height: 100dvh;
          display: flex;
          align-items: center;
          justify-content: center;
          background: transparent;
          overflow: hidden;
        }

        .splash-logo {
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 12px;
          animation: hydraFlash 2s ease-in-out forwards;
        }

        .splash-logo h1 {
          margin: 0;
          color: #1877f2;
          font-size: 32px;
          font-weight: 800;
          letter-spacing: 5px;
        }

        @keyframes hydraFlash {
          0% {
            opacity: 0;
            transform: scale(0.65);
          }

          25% {
            opacity: 1;
            transform: scale(1.08);
          }

          45% {
            transform: scale(1);
          }

          75% {
            opacity: 1;
          }

          100% {
            opacity: 0;
            transform: scale(1.15);
          }
        }

        /* Onboarding screen */

        .onboarding {
          min-height: 100dvh;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: space-between;
          padding: 32px 24px 45px;
          background: transparent;
        }

        .content {
          width: 100%;
          display: flex;
          flex-direction: column;
          align-items: center;
          text-align: center;
        }

        .logo {
          margin-bottom: 12px;
        }

        .slide-copy {
          width: 100%;
          text-align: center;
        }

        .content h1 {
          margin: 0 0 20px;
          text-align: center;
          font-size: 32px;
          font-weight: 700;
          color: #111827;
          animation: lineReveal 700ms ease-out both;
        }

        .content p {
          max-width: 360px;
          margin: 0 auto;
          text-align: center;
          color: #000000;
          font-size: 20px;
          line-height: 1.5;
          animation: lineReveal 700ms 180ms ease-out both;
        }

        @keyframes lineReveal {
          from {
            clip-path: inset(0 0 100% 0);
            transform: translateY(0.25em);
          }

          to {
            clip-path: inset(0 0 0 0);
            transform: translateY(0);
          }
        }

        @media (prefers-reduced-motion: reduce) {
          .content h1,
          .content p {
            animation: none;
          }
        }

        .dots {
          display: flex;
          align-items: center;
          gap: 10px;
          margin-top: 26px;
        }

        .dots span {
          width: 10px;
          height: 10px;
          border-radius: 999px;
          background: #e5e7eb;
          transition: all 0.3s ease;
        }

        .dots span.active {
          width: 20px;
          background: #1877f2;
        }

        .next {
          width: 100%;
          max-width: 420px;
          height: 64px;
          border: none;
          border-radius: 16px;
          background: #1877f2;
          color: white;
          font-size: 20px;
          font-weight: 700;
          cursor: pointer;
          transition: background 0.2s ease;
        }

        .next:hover {
          background: #1266d6;
        }

        @media (max-width: 480px) {
          .content h1 {
            font-size: 28px;
          }

          .content p {
            font-size: 18px;
          }
        }
      `}</style>
    </main>
  );
}
