import type { Metadata, Viewport } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import { Analytics } from "@vercel/analytics/next";
import "./globals.css";
import { AppProviders } from "@/data/provider";
import { MotionProvider, ToastProvider } from "@/components/ui";
import { QuickAddProvider } from "@/components/shell/QuickAddContext";
import { AppShell } from "@/components/shell/AppShell";
import { AppRuntime } from "@/components/shell/AppRuntime";
import { ACCENT_CSS_STORAGE_KEY, ACCENT_STYLE_ID } from "@/lib/accent";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
  preload: false,
});

const jetbrains = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains",
  weight: ["400", "500", "600", "700"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "Semesterly",
  description: "Keeping up with school made easy.",
  applicationName: "Semesterly",
  appleWebApp: {
    capable: true,
    title: "Semesterly",
    statusBarStyle: "default",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
  colorScheme: "light dark",
  themeColor: [
    // Graphite --bg tokens as hex (light oklch(97.2% 0.004 85), dark oklch(16.5% 0.004 85)).
    { media: "(prefers-color-scheme: light)", color: "#f7f6f3" },
    { media: "(prefers-color-scheme: dark)", color: "#0f0e0c" },
  ],
};

// Runs before first paint so the correct theme and accent are applied without a flash.
// Reads localStorage "semesterly:theme" ("light" | "dark" | "system") and falls
// back to prefers-color-scheme; injects the cached accent CSS (see src/lib/accent.ts).
const themeScript = `(function(){try{var t=localStorage.getItem("semesterly:theme");var m=window.matchMedia&&window.matchMedia("(prefers-color-scheme: dark)").matches;var dark=t==="dark"||(t!=="light"&&m);var d=document.documentElement;d.setAttribute("data-theme",dark?"dark":"light");d.style.colorScheme=dark?"dark":"light";var a=localStorage.getItem("${ACCENT_CSS_STORAGE_KEY}");if(a){var s=document.createElement("style");s.id="${ACCENT_STYLE_ID}";s.textContent=a;document.head.appendChild(s);}}catch(e){}})();`;

// iOS Safari ignores user-scalable=no for accessibility, so also cancel its
// proprietary pinch gesture events and double-tap zoom. CSS touch-action handles the rest.
const zoomGuardScript = `(function(){var p=function(e){e.preventDefault();};["gesturestart","gesturechange","gestureend"].forEach(function(n){document.addEventListener(n,p,{passive:false});});var last=0,lx=0,ly=0;document.addEventListener("touchend",function(e){var t=e.changedTouches&&e.changedTouches[0];if(!t)return;var now=Date.now(),dx=t.clientX-lx,dy=t.clientY-ly;if(now-last<=300&&dx*dx+dy*dy<900){e.preventDefault();}last=now;lx=t.clientX;ly=t.clientY;},{passive:false});})();`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning className={`${inter.variable} ${jetbrains.variable} h-full`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        <script dangerouslySetInnerHTML={{ __html: zoomGuardScript }} />
      </head>
      <body className="min-h-full bg-bg font-sans text-text antialiased">
        <MotionProvider>
          <AppProviders>
            <ToastProvider>
              <QuickAddProvider>
                <AppRuntime>
                  <AppShell>{children}</AppShell>
                </AppRuntime>
              </QuickAddProvider>
            </ToastProvider>
          </AppProviders>
        </MotionProvider>
        <Analytics />
      </body>
    </html>
  );
}
