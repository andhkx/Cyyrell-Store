"use client";
import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";

// Dimuat terpisah supaya halaman admin tidak ikut mengunduh chat & framer-motion.
const LiveChatWrapper = dynamic(() => import("@/components/LiveChatWrapper"), { ssr: false });
const NotificationPrompt = dynamic(() => import("@/components/NotificationPrompt"), { ssr: false });

export default function SiteOverlays() {
  const pathname = usePathname();
  if (pathname?.startsWith("/cyyrell")) return null;
  return (
    <>
      <NotificationPrompt />
      <LiveChatWrapper />
    </>
  );
}
