const API_BASE =
  process.env.NEXT_PUBLIC_API_BASE || "http://localhost:4000";

export async function apiFetch(
  path: string,
  opts: RequestInit = {}
): Promise<any> {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: { "Content-Type": "application/json", ...opts.headers },
    ...opts,
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || `HTTP ${res.status}`);
  }
  return res.json();
}

export const apiUrl = (path: string) => `${API_BASE}${path}`;

export type OrderItem = {
  id: string;
  product: string;
  quantity: number;
  size: string | null;
  modifiers: string[];
  unitPrice: number;
  lineTotal: number;
};

export type OrderSummary = {
  id: string;
  status: string;
  orderType: string;
  customerName: string | null;
  customerPhone: string | null;
  deliveryAddress: string | null;
  items: OrderItem[];
  subtotal: number;
  deliveryFee: number;
  total: number;
  createdAt: string;
};
