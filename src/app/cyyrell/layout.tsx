import type { Metadata } from "next";
import AdminShell from "@/components/admin/AdminShell";

export const metadata: Metadata = {
  title: "Cyyrell Admin",
  manifest: "/manifest-admin.webmanifest",
  appleWebApp: {
    capable: true,
    title: "Cyyrell Admin",
    statusBarStyle: "default",
  },
};

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <AdminShell>{children}</AdminShell>;
}
