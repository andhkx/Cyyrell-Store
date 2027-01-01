import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import { SITE_KEYWORDS, SITE_URL } from "@/lib/site";
import "./globals.css";
import PetalsBackground from "@/components/PetalsBackground";
import NotificationPrompt from "@/components/NotificationPrompt";
import LiveChatWrapper from "@/components/LiveChatWrapper";

const sans = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Cyyrell Store — Kode Redeem Jester Project & APK Bug WA",
  description:
    "Toko digital kode aktivasi Jester Project: Role Premium, Reseller, Co Admin, Admin, Super Admin, dan Global Sender. Pembayaran Transfer Dana / QRIS, verifikasi cepat.",
  keywords: SITE_KEYWORDS,
  applicationName: "Cyyrell Store",
  metadataBase: new URL(SITE_URL),
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    locale: "id_ID",
    url: SITE_URL,
    siteName: "Cyyrell Store",
    title: "Cyyrell Store — Kode Redeem Jester Project",
    description:
      "Beli kode redeem Jester Project (Role & Global Sender) di Cyyrell Store. Pembayaran Transfer Dana / QRIS, verifikasi cepat, kode aman.",
    images: [
      {
        url: "/assets/banner.jpg",
        width: 1600,
        height: 658,
        alt: "Cyyrell Store — Kode Aktivasi Jester Project",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Cyyrell Store — Kode Redeem Jester Project",
    description:
      "Beli kode redeem Jester Project (Role & Global Sender) di Cyyrell Store. Pembayaran Transfer Dana / QRIS, verifikasi cepat.",
    images: ["/assets/banner.jpg"],
  },
  verification: process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION
    ? { google: process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION }
    : undefined,
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "any", type: "image/x-icon" },
      { url: "/assets/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/assets/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: "/assets/apple-touch-icon.png",
  },
  appleWebApp: {
    capable: true,
    title: "Cyyrell Store",
    statusBarStyle: "default",
  },
};

export const viewport: Viewport = {
  themeColor: "#fde4f2",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id" className={sans.variable}>
      <body>
        <PetalsBackground />
        {children}
        <NotificationPrompt />
        <LiveChatWrapper />
      </body>
    </html>
  );
}
