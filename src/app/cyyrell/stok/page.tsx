"use client";
import CodesTab from "@/components/admin/CodesTab";
import { useAdminRefresh } from "@/components/admin/AdminShell";

export default function AdminCodesPage() {
  const refreshKey = useAdminRefresh();
  return <CodesTab refreshKey={refreshKey} />;
}
