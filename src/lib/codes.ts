export type CodeProduct = {
  id: string;
  name: string;
  slug: string;
  price?: number;
  sort_order?: number;
  is_active?: boolean;
  category_id?: string;
  category_name?: string;
  category_slug?: string;
};

/** Prefix kode role diambil dari slug produk; SUPER dipakai untuk Super Admin. */
const PREFIX_OVERRIDE: Record<string, string> = {
  superadmin: "SUPER",
};

export function codePrefix(product: Pick<CodeProduct, "slug">): string {
  const slug = String(product.slug ?? "").toLowerCase();
  if (PREFIX_OVERRIDE[slug]) return PREFIX_OVERRIDE[slug];
  return slug.replace(/[^a-z0-9]/g, "").toUpperCase();
}

export function rawPrefix(code: string): string {
  return String(code ?? "").trim().toUpperCase().split("-")[0] ?? "";
}

export function isGsProduct(p: Pick<CodeProduct, "slug" | "category_slug" | "category_name">): boolean {
  if (/^gs-\d+h$/i.test(String(p.slug ?? ""))) return true;
  if (p.category_slug && p.category_slug.toLowerCase() === "lainnya") return true;
  if (p.category_name && /global\s*sender/i.test(p.category_name)) return true;
  return false;
}

export function gsDays(p: Pick<CodeProduct, "slug" | "name">): number | null {
  const mSlug = String(p.slug ?? "").toLowerCase().match(/^gs-(\d+)h$/);
  if (mSlug) return Number(mSlug[1]);
  const mName = String(p.name ?? "").match(/(\d+)\s*(?:h|hari)\b/i);
  return mName ? Number(mName[1]) : null;
}

export function gsLabel(days: number): string {
  return `${days} Hari`;
}

/** Deteksi produk role dari prefix kode, mis. PREMIUM-XXXX -> Premium. */
export function matchRoleProduct(code: string, products: CodeProduct[]): CodeProduct | null {
  const prefix = rawPrefix(code);
  if (!prefix || prefix === "GLOBAL") return null;
  const roles = products.filter((p) => !isGsProduct(p));
  const exact = roles.find((p) => codePrefix(p) === prefix);
  if (exact) return exact;
  return (
    roles.find((p) => String(p.name ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "") === prefix) ?? null
  );
}
