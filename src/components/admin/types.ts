export type AdminTab = "overview" | "orders" | "products" | "codes" | "chats" | "settings";

export type AdminCategory = {
  id: string;
  name: string;
  slug: string;
  sort_order: number;
  is_active: boolean;
  created_at: string;
  product_count?: number;
};

export type AdminProduct = {
  id: string;
  category_id: string;
  category_name?: string;
  name: string;
  slug: string;
  price: number;
  badge_image: string | null;
  note: string | null;
  is_active: boolean;
  sort_order: number;
  stock: number;
  created_at?: string;
};

export type AdminOrderItem = {
  product_id: string;
  product_name: string;
  price: number;
  qty: number;
};

export type AdminOrder = {
  id: string;
  invoice_code: string;
  product_id: string;
  product_name: string;
  items?: AdminOrderItem[];
  buyer_email: string;
  qty: number;
  base_amount: number;
  unique_code: number;
  total_amount: number;
  status: "PENDING" | "WAITING_VERIFICATION" | "PAID" | "REJECTED" | "EXPIRED" | "CANCELED";
  proof_url: string | null;
  proof_signed_url: string | null;
  admin_note: string | null;
  paid_at: string | null;
  expires_at: string;
  created_at: string;
};

export type AdminRoom = {
  id: string;
  buyer_name: string | null;
  buyer_email: string | null;
  invoice_code: string | null;
  last_message_at: string;
  unread_admin_count: number;
  created_at: string;
  last_message?: { message: string; sender_role: string; created_at: string } | null;
};

export type AdminMessage = {
  id: string;
  sender_role: "BUYER" | "ADMIN";
  message: string;
  is_read: boolean;
  created_at: string;
  image_path?: string | null;
  image_url?: string | null;
};

export type OverviewData = {
  counts: Record<string, number>;
  revenue: number;
  products_count: number;
  available_codes: number;
  unread_chats: number;
  low_stock: Array<{ id: string; name: string; stock: number }>;
  recent_orders: Array<{
    id: string;
    invoice_code: string;
    product_name: string;
    buyer_email: string;
    qty: number;
    total_amount: number;
    status: string;
    created_at: string;
  }>;
};

export const ORDER_STATUS_STYLE: Record<string, string> = {
  PENDING: "bg-[#fff0d9] text-[#8a5a00]",
  WAITING_VERIFICATION: "bg-[#e6eeff] text-[#2b4c8c]",
  PAID: "bg-[#dff7e6] text-[#146c37]",
  REJECTED: "bg-[#ffe3ea] text-[#8a2545]",
  EXPIRED: "bg-[#eee6ec] text-[#6d5262]",
  CANCELED: "bg-[#eee6ec] text-[#6d5262]",
};

export const BADGE_OPTIONS = [
  "/assets/premium.webp",
  "/assets/reseller.webp",
  "/assets/coadmin.webp",
  "/assets/admin.webp",
  "/assets/superadmin.webp",
  "/assets/global-sender.png",
  "/assets/icon-192.png",
];
