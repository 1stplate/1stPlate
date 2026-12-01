import type { Metadata, Viewport } from "next";
import { Caveat, Geist, Geist_Mono, Patrick_Hand } from "next/font/google";
import { themeBootScript } from "@/lib/theme";
import "./globals.css";

const geistSans = Geist({ subsets: ["latin"], variable: "--font-geist-sans" });
const geistMono = Geist_Mono({ subsets: ["latin"], variable: "--font-geist-mono" });
// Notebook finish only. Not preloaded, so other finishes never download them.
const hand = Patrick_Hand({ subsets: ["latin"], weight: "400", variable: "--font-hand", preload: false });
const handDisplay = Caveat({ subsets: ["latin"], weight: ["500", "700"], variable: "--font-hand-display", preload: false });

export const metadata: Metadata = {
  title: "1stPlate",
  description: "Open-source training, nutrition and wellbeing tracking you can self-host.",
  applicationName: "1stPlate",
  // Not "black-translucent": on iOS 26 that cuts the home-screen app short of the screen bottom (WebKit 301108).
  appleWebApp: { title: "1stPlate", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  // Lets the bottom tab bar sit above the home indicator (env(safe-area-inset-bottom)).
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#e8e8e7" },
    { media: "(prefers-color-scheme: dark)", color: "#131313" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // The boot script sets data-theme before React hydrates; the DOM wins.
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} ${hand.variable} ${handDisplay.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeBootScript }} />
      </head>
      <body className="flex min-h-full flex-col">{children}</body>
    </html>
  );
}
