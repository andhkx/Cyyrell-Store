/** Keranjang belanja (localStorage). Satu order bisa berisi banyak produk berbeda. */

export type CartLine = {
  product_id: string;
  name: string;
  price: number;
  qty: number;
  image: string | null;
  days?: number | null;
};

const KEY = "cyy_cart_v1";
const EVENT = "cyy-cart-updated";

export function readCart(): CartLine[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const list = JSON.parse(raw);
    if (!Array.isArray(list)) return [];
    return list
      .filter((l) => l && typeof l.product_id === "string" && typeof l.price === "number")
      .map((l) => ({
        product_id: String(l.product_id),
        name: String(l.name ?? "Produk"),
        price: Number(l.price) || 0,
        qty: Math.max(1, Math.min(20, Math.floor(Number(l.qty) || 1))),
        image: typeof l.image === "string" ? l.image : null,
        days: typeof l.days === "number" ? l.days : null,
      }));
  } catch {
    return [];
  }
}

function write(list: CartLine[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
    window.dispatchEvent(new Event(EVENT));
  } catch {
    // storage penuh / diblokir: abaikan
  }
}

export function onCartChange(cb: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = () => cb();
  window.addEventListener(EVENT, handler);
  window.addEventListener("storage", handler);
  return () => {
    window.removeEventListener(EVENT, handler);
    window.removeEventListener("storage", handler);
  };
}

/** Tambah / gabung baris keranjang. Mengembalikan jumlah total item di keranjang. */
export function addToCart(line: Omit<CartLine, "qty">, qty = 1): number {
  const list = readCart();
  const maxPerLine = 20;
  const found = list.find((l) => l.product_id === line.product_id);
  if (found) {
    found.qty = Math.min(maxPerLine, found.qty + qty);
  } else {
    list.push({ ...line, qty: Math.min(maxPerLine, Math.max(1, qty)) });
  }
  write(list);
  return list.reduce((sum, l) => sum + l.qty, 0);
}

export function setCartQty(product_id: string, qty: number) {
  const list = readCart();
  const found = list.find((l) => l.product_id === product_id);
  if (!found) return;
  found.qty = Math.max(1, Math.min(20, Math.floor(qty) || 1));
  write(list);
}

export function removeFromCart(product_id: string) {
  write(readCart().filter((l) => l.product_id !== product_id));
}

export function clearCart() {
  write([]);
}

export function cartCount(list?: CartLine[]): number {
  const data = list ?? readCart();
  return data.reduce((sum, l) => sum + l.qty, 0);
}

export function cartSubtotal(list?: CartLine[]): number {
  const data = list ?? readCart();
  return data.reduce((sum, l) => sum + l.price * l.qty, 0);
}

export const CART_EVENT = EVENT;
