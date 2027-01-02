"use client";
import ChatsTab from "@/components/admin/ChatsTab";
import { useAdminRefresh } from "@/components/admin/AdminShell";

export default function AdminChatPage() {
  const refreshKey = useAdminRefresh();
  return <ChatsTab refreshKey={refreshKey} />;
}
