"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

// Wishlist saved in this browser (localStorage), like the cart. It does not sync with a WordPress account.

export type WishlistItem = {
  id: number; // product id
  name: string;
  href: string;
  image?: string;
  price?: string; // display text when saved, e.g. "$1,250" or "From $899"
  // Set for products that can go straight into the cart (simple products).
  cart?: { unitMinor: number; minorUnit: number; symbol: string };
  addedAt: number;
};

type WishlistCtx = {
  items: WishlistItem[];
  ready: boolean;
  count: number;
  has: (id: number) => boolean;
  toggle: (item: Omit<WishlistItem, "addedAt">) => boolean; // returns true when now saved
  remove: (id: number) => void;
};

const Ctx = createContext<WishlistCtx | null>(null);
const STORAGE_KEY = "aliandabi-wishlist-v1";

function read(): WishlistItem[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const list = raw ? (JSON.parse(raw) as WishlistItem[]) : [];
    return Array.isArray(list) ? list.filter((i) => i && typeof i.id === "number") : [];
  } catch {
    return [];
  }
}

function write(items: WishlistItem[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  } catch {
    /* storage unavailable (private mode) */
  }
}

export function WishlistProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<WishlistItem[]>([]);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setItems(read());
    setReady(true);
    // Keep other open tabs in step.
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY) setItems(read());
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const update = useCallback((fn: (prev: WishlistItem[]) => WishlistItem[]) => {
    setItems((prev) => {
      const next = fn(prev);
      write(next);
      return next;
    });
  }, []);

  const toggle = useCallback(
    (item: Omit<WishlistItem, "addedAt">) => {
      const saved = items.some((i) => i.id === item.id);
      update((prev) => (saved ? prev.filter((i) => i.id !== item.id) : [{ ...item, addedAt: Date.now() }, ...prev.filter((i) => i.id !== item.id)]));
      return !saved;
    },
    [items, update],
  );

  const remove = useCallback((id: number) => update((prev) => prev.filter((i) => i.id !== id)), [update]);

  const value = useMemo<WishlistCtx>(() => {
    const ids = new Set(items.map((i) => i.id));
    return { items, ready, count: items.length, has: (id) => ids.has(id), toggle, remove };
  }, [items, ready, toggle, remove]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useWishlist(): WishlistCtx {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useWishlist must be used inside <WishlistProvider>");
  return ctx;
}
