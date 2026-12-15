import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { AppProviders } from "@/data/provider";
import { ToastProvider } from "@/components/ui/Toast";
import { QuickAddProvider } from "@/components/shell/QuickAddContext";
import { AppShell } from "@/components/shell/AppShell";
import { AppRuntime } from "@/components/shell/AppRuntime";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Semesterly",
  description: "Your semester, sorted.",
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
  viewportFit: "cover",
  colorScheme: "light dark",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f7f7f8" },
    { media: "(prefers-color-scheme: dark)", color: "#0b0b0d" },
  ],
};

// Runs before first paint so the correct theme is applied without a flash.
// Reads localStorage "semesterly:theme" ("light" | "dark" | "system") and falls
// back to prefers-color-scheme.
const themeScript = `(function(){try{var t=localStorage.getItem("semesterly:theme");var m=window.matchMedia&&window.matchMedia("(prefers-color-scheme: dark)").matches;var dark=t==="dark"||(t!=="light"&&m);var d=document.documentElement;d.setAttribute("data-theme",dark?"dark":"light");d.style.colorScheme=dark?"dark":"light";}catch(e){}})();`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning className={`${inter.variable} h-full`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-full bg-bg font-sans text-text antialiased">
        <AppProviders>
          <ToastProvider>
            <QuickAddProvider>
              <AppRuntime>
                <AppShell>{children}</AppShell>
              </AppRuntime>
            </QuickAddProvider>
          </ToastProvider>
        </AppProviders>
      </body>
    </html>
  );
}
