"use client";
import OrdersTab from "@/components/admin/OrdersTab";
import { useAdminRefresh } from "@/components/admin/AdminShell";

export default function AdminOrdersPage() {
  const refreshKey = useAdminRefresh();
  return <OrdersTab refreshKey={refreshKey} />;
}
