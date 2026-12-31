import type { Metadata, Viewport } from "next";
import { Barlow, Barlow_Condensed, Hanken_Grotesk, Instrument_Sans, Newsreader } from "next/font/google";
import { Suspense } from "react";
import { LookSync } from "@/components/look-picker";
import { PreviewProvider } from "@/components/preview-player";
import { SiteNav } from "@/components/site-nav";
import { VisitTracker } from "@/components/visit-tracker";
import { DEFAULT_LOOK, LOOK_SCRIPT, LOOKS } from "@/lib/look";
import "./globals.css";

const hanken = Hanken_Grotesk({
  variable: "--font-hanken",
  subsets: ["latin", "latin-ext"],
});

// The other looks' fonts. Browsers fetch them only when a look uses them.
const newsreader = Newsreader({
  variable: "--font-newsreader",
  subsets: ["latin", "latin-ext"],
  style: ["normal", "italic"],
  preload: false,
});
const instrument = Instrument_Sans({
  variable: "--font-instrument",
  subsets: ["latin", "latin-ext"],
  preload: false,
});
const barlow = Barlow({
  variable: "--font-barlow",
  weight: ["500", "700"],
  subsets: ["latin", "latin-ext"],
  preload: false,
});
const barlowCondensed = Barlow_Condensed({
  variable: "--font-barlow-condensed",
  weight: ["600", "800"],
  subsets: ["latin", "latin-ext"],
  preload: false,
});
const fonts = [hanken, newsreader, instrument, barlow, barlowCondensed].map((f) => f.variable).join(" ");

export const metadata: Metadata = {
  title: "Music Taste",
  description: "Discover music through head-to-head song faceoffs",
};

export const viewport: Viewport = { themeColor: LOOKS[DEFAULT_LOOK].ground, viewportFit: "cover" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      data-look={DEFAULT_LOOK}
      className={`${fonts} h-full antialiased`}
      // The script below may change data-look before React starts.
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: LOOK_SCRIPT }} />
      </head>
      <body className="flex min-h-full flex-col pb-[calc(4.5rem+env(safe-area-inset-bottom))] sm:pb-8">
        <LookSync />
        <SiteNav />
        <Suspense fallback={null}>
          <VisitTracker />
        </Suspense>
        <PreviewProvider>{children}</PreviewProvider>
      </body>
    </html>
  );
}
