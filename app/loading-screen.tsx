import Logo from "./logo";

/** Full-page loading: logo, name and a turning ring. Plain CSS, so it shows before any script has loaded. */
export default function LoadingScreen() {
  return (
    <main role="status" className="min-h-dvh flex flex-col items-center justify-center bg-[#f6f4ec] px-6 text-center">
      <Logo size={88} />
      <p aria-hidden="true" className="mt-4 text-3xl font-bold tracking-tight text-[#1f3324]">
        Hydro<span className="text-[#5a8a2e]">Sense</span>
      </p>
      <span aria-hidden="true" className="loading-ring mt-8" />
      <span className="sr-only">Loading</span>
      <p className="loading-slow mt-5 text-sm text-stone-600">Still loading. Please check your internet connection.</p>
    </main>
  );
}
