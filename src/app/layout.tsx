import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { PreviewProvider } from "@/components/preview-player";
import { SiteNav } from "@/components/site-nav";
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
  title: "Music Taste",
  description: "Discover music through head-to-head song faceoffs",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <SiteNav />
        <PreviewProvider>{children}</PreviewProvider>
      </body>
    </html>
  );
}
