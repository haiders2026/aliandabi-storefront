"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";

// Wishlist. Kept in this browser (localStorage) for guests. When the shopper is logged in to WordPress, the list is
// their YITH wishlist, read and changed through the "Aliandabi Wishlist Sync" plugin (/wp-json/aliandabi/v1/wishlist);
// on login, pieces saved as a guest are added to the account list. The browser only sends the WordPress login cookie
// when the storefront and WordPress share a domain (aliandabi.com + www.aliandabi.com), so on *.vercel.app the
// shopper always looks like a guest.

export type WishlistItem = {
  id: number; // product id
  name: string;
  href: string;
  image?: string;
  price?: string; // display text, e.g. "$1,250" or "From $899"
  // Set for products that can go straight into the cart (simple products).
  cart?: { unitMinor: number; minorUnit: number; symbol: string };
  addedAt: number;
};

type Account = { name: string };

type WishlistCtx = {
  items: WishlistItem[];
  ready: boolean;
  count: number;
  account: Account | null; // logged-in WordPress shopper, when the list is saved to their account
  has: (id: number) => boolean;
  toggle: (item: Omit<WishlistItem, "addedAt">) => boolean; // returns true when now saved
  remove: (id: number) => void;
};

type ServerItem = {
  id: number;
  name: string;
  permalink: string;
  slug: string;
  image: string | null;
  type: string;
  inStock: boolean;
  purchasable: boolean;
  price: number;
  minorUnit: number;
  symbol: string;
  addedAt: number;
};
type ServerList = { loggedIn: boolean; name?: string; items: ServerItem[] };

const Ctx = createContext<WishlistCtx | null>(null);
const STORAGE_KEY = "aliandabi-wishlist-v1";
const ACCOUNT_KEY = "aliandabi-wishlist-account"; // "1" while the list in this browser mirrors a WordPress account
const WC_BASE = (process.env.NEXT_PUBLIC_WC_BASE_URL ?? "https://www.aliandabi.com").replace(/\/$/, "");
const ENDPOINT = `${WC_BASE}/wp-json/aliandabi/v1/wishlist`;

/** "$1,250" for whole amounts, "$1,250.50" otherwise, with "From " for products with options. */
export function priceText(minor: number | string, minorUnit: number, symbol: string, from = false) {
  const n = Number(minor) / 10 ** minorUnit;
  const digits = Number.isInteger(n) ? 0 : minorUnit;
  return `${from ? "From " : ""}${symbol}${n.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
}

function pathOf(permalink: string, slug: string) {
  try {
    return new URL(permalink).pathname.replace(/\/$/, "") || `/shop/${slug}`;
  } catch {
    return `/shop/${slug}`;
  }
}

function fromServer(i: ServerItem): WishlistItem {
  const simple = i.type === "simple";
  return {
    id: i.id,
    name: i.name,
    href: pathOf(i.permalink, i.slug),
    image: i.image ?? undefined,
    price: priceText(i.price, i.minorUnit, i.symbol, i.type === "variable"),
    cart: simple && i.inStock && i.purchasable ? { unitMinor: i.price, minorUnit: i.minorUnit, symbol: i.symbol } : undefined,
    addedAt: i.addedAt || Date.now(),
  };
}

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

function linked(value?: boolean) {
  try {
    if (value === undefined) return localStorage.getItem(ACCOUNT_KEY) === "1";
    if (value) localStorage.setItem(ACCOUNT_KEY, "1");
    else localStorage.removeItem(ACCOUNT_KEY);
  } catch {
    /* ignore */
  }
  return Boolean(value);
}

async function callServer(body?: { add?: number[]; remove?: number[] }): Promise<ServerList | null> {
  try {
    const res = await fetch(ENDPOINT, {
      method: body ? "POST" : "GET",
      credentials: "include", // sends the WordPress login cookie (same site only)
      cache: "no-store",
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!res.ok && res.status !== 401) return null; // plugin missing or WordPress error: stay on the browser list
    const data = (await res.json()) as ServerList;
    return data && typeof data.loggedIn === "boolean" ? data : null;
  } catch {
    return null;
  }
}

export function WishlistProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<WishlistItem[]>([]);
  const [ready, setReady] = useState(false);
  const [account, setAccount] = useState<Account | null>(null);
  const accountRef = useRef<Account | null>(null);
  const lastCheck = useRef(0);

  const commit = useCallback((next: WishlistItem[]) => {
    write(next);
    setItems(next);
  }, []);

  const applyServer = useCallback(
    (data: ServerList) => {
      const acct = { name: data.name ?? "" };
      accountRef.current = acct;
      setAccount(acct);
      linked(true);
      commit(data.items.map(fromServer));
    },
    [commit],
  );

  // Ask WordPress who is logged in, and line the list up with their account.
  const sync = useCallback(async () => {
    lastCheck.current = Date.now();
    const data = await callServer();
    if (!data) return;
    if (!data.loggedIn) {
      if (accountRef.current || linked()) {
        // Logged out since the last visit: don't leave the account's list on this browser.
        accountRef.current = null;
        setAccount(null);
        linked(false);
        commit([]);
      }
      return;
    }
    if (!linked()) {
      // First time this browser sees the account: add pieces saved as a guest.
      const serverIds = new Set(data.items.map((i) => i.id));
      const extra = read().filter((i) => !serverIds.has(i.id)).map((i) => i.id);
      if (extra.length) {
        const merged = await callServer({ add: extra });
        if (merged?.loggedIn) return applyServer(merged);
      }
    }
    applyServer(data);
  }, [applyServer, commit]);

  useEffect(() => {
    setItems(read());
    setReady(true);
    void sync();
    // Keep other open tabs in step, and check again when the shopper comes back (they may have logged in or out).
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY) setItems(read());
    };
    const onVisible = () => {
      if (document.visibilityState === "visible" && Date.now() - lastCheck.current > 20_000) void sync();
    };
    window.addEventListener("storage", onStorage);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("storage", onStorage);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [sync]);

  const push = useCallback(
    async (body: { add?: number[]; remove?: number[] }) => {
      if (!accountRef.current) return;
      const data = await callServer(body);
      if (data?.loggedIn) applyServer(data);
      else if (data && !data.loggedIn) void sync(); // session ended
    },
    [applyServer, sync],
  );

  const toggle = useCallback(
    (item: Omit<WishlistItem, "addedAt">) => {
      const current = read();
      const saved = current.some((i) => i.id === item.id);
      commit(saved ? current.filter((i) => i.id !== item.id) : [{ ...item, addedAt: Date.now() }, ...current]);
      void push(saved ? { remove: [item.id] } : { add: [item.id] });
      return !saved;
    },
    [commit, push],
  );

  const remove = useCallback(
    (id: number) => {
      commit(read().filter((i) => i.id !== id));
      void push({ remove: [id] });
    },
    [commit, push],
  );

  const value = useMemo<WishlistCtx>(() => {
    const ids = new Set(items.map((i) => i.id));
    return { items, ready, count: items.length, account, has: (id) => ids.has(id), toggle, remove };
  }, [items, ready, account, toggle, remove]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useWishlist(): WishlistCtx {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useWishlist must be used inside <WishlistProvider>");
  return ctx;
}
