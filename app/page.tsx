"use client";

import dynamic from "next/dynamic";
import LoadingScreen from "./loading-screen";

// The dashboard reads the saved session from the browser, so it renders client-side only.
// The loading screen stays exactly until its code has arrived.
const Login = dynamic(() => import("./login"), { ssr: false, loading: () => <LoadingScreen /> });

export default function Home() {
  return <Login language="en" initialName="" />;
}
