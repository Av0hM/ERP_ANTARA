import type { Metadata } from "next";
import { DM_Sans, Plus_Jakarta_Sans, Space_Grotesk } from "next/font/google";

import "@/globals.css";

import { AppProviders } from "@/components/providers/app-providers";

const font = Space_Grotesk({
  subsets: ["latin"],
  variable: "--font-space-grotesk",
});
const bodyFont = DM_Sans({ subsets: ["latin"], variable: "--font-dm-sans" });
const headingFont = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-jakarta",
});

export const metadata: Metadata = {
  title: "AntaraERP",
  description:
    "AI-powered operations and collaboration platform for the ANTARA CubeSat mission.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${font.variable} ${bodyFont.variable} ${headingFont.variable}`}>
      <body>
        <AppProviders>{children}</AppProviders>
      </body>
    </html>
  );
}