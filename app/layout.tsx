import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "HydroSense | Hydroponics Monitoring",
  description:
    "HydroSense: IoT-Based Hydroponics Monitoring Using Multimodal Plant Health Analytics and Water Quality Anomaly Detection",
};

// "Desktop site" on a phone lays the page out 980px wide and shrinks it, which makes everything tiny.
// Detect that case before the first paint: scale the page back to the phone width and turn off the
// wide-screen layouts (see the breakpoint variants in globals.css).
const FIT_PHONE = `(function(){var d=document.documentElement;function fit(){try{var land=matchMedia("(orientation: landscape)").matches,a=screen.width,b=screen.height,sw=land?Math.max(a,b):Math.min(a,b),w=window.innerWidth,on=matchMedia("(pointer: coarse)").matches&&sw<1024&&w>sw*1.15;if(on){d.setAttribute("data-phone-zoom","");d.style.zoom=String(w/sw);d.style.setProperty("--phone-zoom",String(w/sw))}else{d.removeAttribute("data-phone-zoom");d.style.zoom="";d.style.removeProperty("--phone-zoom")}}catch(e){}}fit();addEventListener("resize",fit);addEventListener("orientationchange",fit)})()`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: FIT_PHONE }} />
      </head>
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
