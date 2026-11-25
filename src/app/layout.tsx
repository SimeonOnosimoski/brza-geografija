import type { Metadata, Viewport } from "next";
import "./globals.css";

const TITLE = "Брза географија — Дневен предизвик";
const DESCRIPTION =
  "Една буква, шест категории и стоперка. Играј го дневниот предизвик без временско ограничување, собери поени и сподели го резултатот без спојлери.";

/** Absolute base for OpenGraph image URLs: real domain in production. */
const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: TITLE,
  description: DESCRIPTION,
  applicationName: "Брза географија",
  manifest: "/manifest.json",
  icons: {
    icon: [
      { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: "/apple-touch-icon.png",
    shortcut: "/icon.png",
  },
  appleWebApp: {
    capable: true,
    title: "Брза географија",
    statusBarStyle: "default",
  },
  openGraph: {
    type: "website",
    locale: "mk_MK",
    url: "/",
    siteName: "Брза географија",
    title: TITLE,
    description: DESCRIPTION,
    images: [
      {
        url: "/og.png",
        width: 1200,
        height: 630,
        alt: "Брза географија — дневна игра со букви",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: TITLE,
    description: DESCRIPTION,
    images: ["/og.png"],
  },
};

export const viewport: Viewport = {
  themeColor: "#f7f4ed",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="mk" className="h-full antialiased">
      <body className="min-h-full bg-paper text-ink">{children}</body>
    </html>
  );
}
