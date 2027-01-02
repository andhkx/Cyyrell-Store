"use client";
import { useRouter } from "next/navigation";
import OverviewTab from "@/components/admin/OverviewTab";
import { useAdminRefresh } from "@/components/admin/AdminShell";
import type { AdminTab } from "@/components/admin/types";

const TAB_ROUTES: Record<AdminTab, string> = {
  overview: "/cyyrell/ringkasan",
  orders: "/cyyrell/pesanan",
  products: "/cyyrell/produk",
  codes: "/cyyrell/stok",
  chats: "/cyyrell/chat",
  settings: "/cyyrell/pengaturan",
};

export default function AdminOverviewPage() {
  const refreshKey = useAdminRefresh();
  const router = useRouter();
  return <OverviewTab refreshKey={refreshKey} onNavigate={(tab) => router.push(TAB_ROUTES[tab])} />;
}
