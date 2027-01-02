"use client";
import SettingsTab from "@/components/admin/SettingsTab";
import { useAdminRefresh } from "@/components/admin/AdminShell";

export default function AdminSettingsPage() {
  const refreshKey = useAdminRefresh();
  return <SettingsTab refreshKey={refreshKey} />;
}
