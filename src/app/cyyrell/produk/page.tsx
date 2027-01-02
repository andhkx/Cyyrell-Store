"use client";
import ProductsTab from "@/components/admin/ProductsTab";
import { useAdminRefresh } from "@/components/admin/AdminShell";

export default function AdminProductsPage() {
  const refreshKey = useAdminRefresh();
  return <ProductsTab refreshKey={refreshKey} />;
}
