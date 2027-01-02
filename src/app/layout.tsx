import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";

import { AnalyticsBeacon } from "@/components/AnalyticsBeacon";
import { RegistryProvider } from "@/components/RegistryProvider";
import { SiteHeader } from "@/components/SiteHeader";

import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL("https://anything.archee.studio"),
  title: {
    default: "Archee Anything · Open Mechanical Registry",
    template: "%s · Archee Anything",
  },
  description:
    "Browse verified .arcl mechanical designs, interactive 3D previews, 2D engineering drawings, BOMs, and Ed25519 seals.",
  icons: {
    icon: [{ url: "/favicon.svg?v=7", type: "image/svg+xml" }],
  },
  alternates: {
    canonical: "https://anything.archee.studio/",
  },
};

export const viewport: Viewport = {
  colorScheme: "dark",
  themeColor: "#0a142d",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="vi" suppressHydrationWarning>
      <head>
        <meta name="cf-beacon-token" content="" />
      </head>
      <body>
        <RegistryProvider>
          <div className="app-shell">
            <SiteHeader />
            <main className="page-wrap">{children}</main>
          </div>
          <AnalyticsBeacon />
        </RegistryProvider>
      </body>
    </html>
  );
}
