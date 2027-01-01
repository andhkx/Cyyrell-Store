import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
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
  title: "Cyyrell Store — Kode Aktivasi Jester Project",
  description:
    "Toko digital kode aktivasi Jester Project: Role Premium, Reseller, Co Admin, Admin, Super Admin, dan Global Sender. Verifikasi cepat via QRIS.",
  metadataBase: new URL("https://cyyrell.web.id"),
  openGraph: {
    title: "Cyyrell Store",
    description: "Kode aktivasi Jester Project — verifikasi cepat via QRIS.",
    images: ["/assets/Jester Project.png"],
  },
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [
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
