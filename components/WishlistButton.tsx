"use client";

import { useWishlist, type WishlistItem } from "./WishlistProvider";

export function HeartIcon({ filled = false, size = 20 }: { filled?: boolean; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill={filled ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 20.5s-7.5-4.6-9.3-9.4C1.5 7.8 3.6 4.5 7 4.5c2 0 3.6 1.1 5 3 1.4-1.9 3-3 5-3 3.4 0 5.5 3.3 4.3 6.6-1.8 4.8-9.3 9.4-9.3 9.4Z" />
    </svg>
  );
}

/** Heart toggle for product cards ("card") and the product page ("pdp"). */
export function WishlistButton({ item, variant = "card" }: { item: Omit<WishlistItem, "addedAt">; variant?: "card" | "pdp" }) {
  const { has, toggle, ready } = useWishlist();
  const on = ready && has(item.id);
  return (
    <button
      type="button"
      className={`wish-btn wish-${variant}${on ? " is-on" : ""}`}
      aria-pressed={on}
      aria-label={on ? `Remove ${item.name} from wishlist` : `Add ${item.name} to wishlist`}
      title={on ? "Remove from wishlist" : "Add to wishlist"}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        toggle(item);
      }}
    >
      <HeartIcon filled={on} size={variant === "pdp" ? 22 : 18} />
    </button>
  );
}
