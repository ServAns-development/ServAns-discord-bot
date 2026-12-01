import type { Metadata } from "next";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import "./globals.css";

function resolveAppUrl(): string {
  const configured = process.env.APP_URL?.trim().replace(/\/+$/, "");
  if (configured) {
    try {
      return new URL(configured).origin;
    } catch {
      // Fall through to platform defaults.
    }
  }
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  if (vercel) {
    return `https://${vercel.replace(/^https?:\/\//, "").replace(/\/+$/, "")}`;
  }
  return "http://localhost:3000";
}

export const metadata: Metadata = {
  metadataBase: new URL(resolveAppUrl()),
  title: {
    default: "ServAns Tickets",
    template: "%s · ServAns Tickets",
  },
  description:
    "ServAns support tickets: a private Discord ticket system with a staff dashboard and container editor.",
  applicationName: "ServAns Tickets",
  openGraph: {
    type: "website",
    siteName: "ServAns Tickets",
    title: "ServAns Tickets",
    description:
      "ServAns support tickets: a private Discord ticket system with a staff dashboard and container editor.",
    url: resolveAppUrl(),
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${GeistSans.variable} ${GeistMono.variable}`}>
      <body className="font-sans">{children}</body>
    </html>
  );
}
