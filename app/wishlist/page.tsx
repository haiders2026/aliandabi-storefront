"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { useCart } from "@/components/CartProvider";
import { HeartIcon } from "@/components/WishlistButton";
import { useWishlist } from "@/components/WishlistProvider";

export default function WishlistPage() {
  const { items, ready, remove, account } = useWishlist();
  const { add } = useCart();
  const [added, setAdded] = useState<number | null>(null);

  return (
    <div className="container section wishlist-page">
      <h1>Wishlist</h1>
      {!ready ? (
        <p className="muted">Loading your wishlist…</p>
      ) : !items.length ? (
        <div className="wish-empty">
          <span className="wish-empty-icon">
            <HeartIcon size={34} />
          </span>
          <p>Your wishlist is empty. Tap the heart on any piece to save it here.</p>
          <Link href="/shop" className="card-btn wish-shop">
            Continue shopping
          </Link>
        </div>
      ) : (
        <>
          <p className="muted">
            {items.length} saved {items.length === 1 ? "piece" : "pieces"}.{" "}
            {account ? (
              <>Saved to your account{account.name ? `, ${account.name}` : ""}.</>
            ) : (
              <>
                Kept in this browser. <Link href="/account">Log in</Link> to keep it in your account.
              </>
            )}
          </p>
          <div className="grid wish-grid">
            {items.map((i) => (
              <article className="card" key={i.id}>
                <Link href={i.href} className="card-media">
                  {i.image ? <Image src={i.image} alt={i.name} width={600} height={600} sizes="(max-width: 640px) 50vw, 25vw" /> : <div className="card-placeholder" />}
                </Link>
                <button type="button" className="wish-remove" onClick={() => remove(i.id)} aria-label={`Remove ${i.name} from wishlist`} title="Remove">
                  ×
                </button>
                <div className="card-body">
                  <h3 className="card-title" title={i.name}>
                    <Link href={i.href}>{i.name}</Link>
                  </h3>
                  {i.price && <p className="price">{i.price}</p>}
                  <div className="card-actions">
                    {i.cart ? (
                      <button
                        type="button"
                        className={`card-btn${added === i.id ? " is-added" : ""}`}
                        onClick={() => {
                          add({ productId: i.id, variationId: 0, qty: 1, name: i.name, image: i.image, href: i.href, ...i.cart! });
                          setAdded(i.id);
                          setTimeout(() => setAdded((cur) => (cur === i.id ? null : cur)), 2500);
                        }}
                      >
                        {added === i.id ? "Added ✓" : "Add to cart"}
                      </button>
                    ) : (
                      <Link href={i.href} className="card-btn is-outline">
                        Choose options
                      </Link>
                    )}
                  </div>
                </div>
              </article>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
