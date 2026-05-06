// src/lib/api.ts
const API_BASE = import.meta.env.VITE_API_URL ?? "";

export type ProductStatus = "active" | "paused" | "needs_attention";

export interface PriceHistory {
  id: string;
  productId: string;
  price: string;
  timestamp: string;
}

export interface Product {
  id: string;
  userId: string;
  url: string;
  siteType: string;
  targetPrice: string;
  lastPrice: string | null;
  isActive: boolean;
  status: ProductStatus;
  checkIntervalMinutes: number;
  lastCheck: string | null;
  consecutiveFailures: number;
  notified: boolean;
  createdAt: string;
  priceHistory: PriceHistory[];
}

function headers(): HeadersInit {
  return {
    "Content-Type": "application/json",
    "x-user-id": localStorage.getItem("userId") ?? "",
  };
}

async function handle<T>(res: Response): Promise<T> {
  if (res.status === 204) return undefined as T;
  const data = await res.json();
  if (!res.ok) throw new Error(data?.error ?? `HTTP ${res.status}`);
  return data as T;
}

export const api = {
  listProducts: () =>
    fetch(`${API_BASE}/products`, { headers: headers() }).then(handle<Product[]>),

  getProduct: (id: string) =>
    fetch(`${API_BASE}/products/${id}`, { headers: headers() }).then(handle<Product>),

  createProduct: (url: string, targetPrice: number) =>
    fetch(`${API_BASE}/products`, {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({ url, targetPrice }),
    }).then(handle<Product>),

  deleteProduct: (id: string) =>
    fetch(`${API_BASE}/products/${id}`, {
      method: "DELETE",
      headers: headers(),
    }).then(handle<void>),

  reactivateProduct: (id: string) =>
    fetch(`${API_BASE}/products/${id}/reactivate`, {
      method: "POST",
      headers: headers(),
    }).then(handle<{ message: string; product: Product }>),
};
