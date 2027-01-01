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
  title: "CyyRells Store — Kode Aktivasi Jester Project",
  description:
    "Toko digital kode aktivasi Jester Project: Role Premium, Reseller, Co Admin, Admin, Super Admin, dan Global Sender. Verifikasi cepat via QRIS.",
  metadataBase: new URL("https://cyyrells-store.vercel.app"),
  openGraph: {
    title: "CyyRells Store",
    description: "Kode aktivasi Jester Project — verifikasi cepat via QRIS.",
    images: ["/assets/Jester Project.png"],
  },
  icons: { icon: "/assets/Jester Project.png" },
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
