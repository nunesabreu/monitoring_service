// src/hooks/useProducts.ts
import { useState, useEffect, useCallback } from "react";
import { api, type Product } from "../lib/api";

export function useProducts() {
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const data = await api.listProducts();
      setProducts(data);
      setError(null);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
    const id = setInterval(refresh, 30_000);
    return () => clearInterval(id);
  }, [refresh]);

  const add = useCallback(async (url: string, targetPrice: number) => {
    const p = await api.createProduct(url, targetPrice);
    setProducts((prev) => [p, ...prev]);
  }, []);

  const remove = useCallback(async (id: string) => {
    await api.deleteProduct(id);
    setProducts((prev) => prev.filter((p) => p.id !== id));
  }, []);

  const reactivate = useCallback(async (id: string) => {
    await api.reactivateProduct(id);
    setProducts((prev) =>
      prev.map((p) => (p.id === id ? { ...p, status: "active" as const, consecutiveFailures: 0 } : p))
    );
  }, []);

  return { products, loading, error, refresh, add, remove, reactivate };
}
