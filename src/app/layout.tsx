import type { Metadata, Viewport } from "next";
import { Hanken_Grotesk } from "next/font/google";
import { Suspense } from "react";
import { PreviewProvider } from "@/components/preview-player";
import { SiteNav } from "@/components/site-nav";
import { VisitTracker } from "@/components/visit-tracker";
import "./globals.css";

const hanken = Hanken_Grotesk({
  variable: "--font-hanken",
  subsets: ["latin", "latin-ext"],
});

export const metadata: Metadata = {
  title: "Music Taste",
  description: "Discover music through head-to-head song faceoffs",
};

export const viewport: Viewport = { themeColor: "#1b1224", viewportFit: "cover" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${hanken.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col pb-[calc(4.5rem+env(safe-area-inset-bottom))] sm:pb-8">
        <SiteNav />
        <Suspense fallback={null}>
          <VisitTracker />
        </Suspense>
        <PreviewProvider>{children}</PreviewProvider>
      </body>
    </html>
  );
}
