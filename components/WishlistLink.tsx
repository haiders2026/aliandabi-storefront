"use client";

import Link from "next/link";
import { HeartIcon } from "./WishlistButton";
import { useWishlist } from "./WishlistProvider";

export function WishlistLink() {
  const { count, ready } = useWishlist();
  const n = ready ? count : 0;
  return (
    <Link href="/wishlist" className="cart-link wish-link" aria-label={`Wishlist, ${n} items`} title="Wishlist">
      <HeartIcon size={20} />
      {n > 0 && <span className="cart-count">{n}</span>}
    </Link>
  );
}
