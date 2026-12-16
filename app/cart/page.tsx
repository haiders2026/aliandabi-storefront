"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { useCart } from "@/components/CartProvider";
import { TrustBadges } from "@/components/TrustBadges";
import { display, sans, serif } from "@/lib/fonts";

const FREE_SHIPPING_FROM = 100; // dollars; matches "Free Shipping – Orders Over $100" in the top bar

// $999 for whole amounts, $999.50 otherwise (same as the product page).
function fmt(minor: number, minorUnit: number, symbol: string) {
  const n = minor / 10 ** minorUnit;
  const digits = Number.isInteger(n) ? 0 : minorUnit;
  return `${symbol}${n.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
}

export default function CartPage() {
  const { items, ready, count, subtotalMinor, setQty, remove, checkoutUrl } = useCart();
  const [coupon, setCoupon] = useState("");
  const fonts = `pdp-page cart-page ${serif.variable} ${sans.variable} ${display.variable}`;

  if (!ready) {
    return (
      <div className={`${fonts} container section`}>
        <p className="muted">Loading your cart…</p>
      </div>
    );
  }

  if (!items.length) {
    return (
      <div className={`${fonts} container section cart-empty`}>
        <h1 className="pdp-title">Your cart is empty</h1>
        <p className="muted">Find something you love and it will be waiting here.</p>
        <Link href="/shop" className="pdp-add cart-btn">
          Continue shopping
        </Link>
      </div>
    );
  }

  const { minorUnit, symbol } = items[0];
  const money = (minor: number) => fmt(minor, minorUnit, symbol);
  const freeFrom = FREE_SHIPPING_FROM * 10 ** minorUnit;
  const freeShipping = subtotalMinor >= freeFrom;
  // The bridge plugin applies the code on the WooCommerce side (&coupon=CODE).
  const code = coupon.trim();
  const href = code ? `${checkoutUrl}&coupon=${encodeURIComponent(code)}` : checkoutUrl;

  return (
    <div className={`${fonts} container section`}>
      <header className="cart-head">
        <h1 className="pdp-title">Your cart</h1>
        <span className="pdp-label">
          {count} {count === 1 ? "item" : "items"}
        </span>
      </header>

      <div className="cart">
        <ul className="cart-lines">
          {items.map((i) => (
            <li key={i.key}>
              <Link href={i.href} className="cart-thumb" tabIndex={-1} aria-hidden="true">
                {i.image ? <Image src={i.image} alt="" width={120} height={120} /> : <span className="card-placeholder" />}
              </Link>
              <div className="cart-info">
                <Link href={i.href} className="cart-name">
                  {i.name}
                </Link>
                {i.label && (
                  <p className="cart-options">
                    {i.label.split(", ").map((part) => (
                      <span key={part}>{part}</span>
                    ))}
                  </p>
                )}
                {i.qty > 1 && <p className="cart-each">{money(i.unitMinor)} each</p>}
                <div className="cart-actions">
                  <div className="pdp-qty cart-qty">
                    <button type="button" onClick={() => setQty(i.key, i.qty - 1)} aria-label="Decrease quantity">
                      −
                    </button>
                    <span>{i.qty}</span>
                    <button type="button" onClick={() => setQty(i.key, i.qty + 1)} aria-label="Increase quantity">
                      +
                    </button>
                  </div>
                  <button type="button" className="cart-remove" onClick={() => remove(i.key)}>
                    Remove
                  </button>
                </div>
              </div>
              <strong className="cart-line-total">{money(i.unitMinor * i.qty)}</strong>
            </li>
          ))}
        </ul>

        <aside className="cart-summary">
          <h2>Order summary</h2>
          <dl className="cart-rows">
            <div>
              <dt>
                Subtotal ({count} {count === 1 ? "item" : "items"})
              </dt>
              <dd>{money(subtotalMinor)}</dd>
            </div>
            <div>
              <dt>Shipping</dt>
              <dd className={freeShipping ? "is-free" : ""}>{freeShipping ? "Free" : "At checkout"}</dd>
            </div>
            <div>
              <dt>Taxes</dt>
              <dd>At checkout</dd>
            </div>
          </dl>
          {!freeShipping && <p className="cart-hint">Add {money(freeFrom - subtotalMinor)} more for free insured shipping.</p>}
          <div className="cart-total">
            <span>Estimated total</span>
            <strong>{money(subtotalMinor)}</strong>
          </div>

          <details className="cart-coupon">
            <summary>Have a promo code?</summary>
            <input value={coupon} onChange={(e) => setCoupon(e.target.value)} placeholder="Enter code" aria-label="Promo code" maxLength={40} />
            <small>Your code is applied at checkout.</small>
          </details>

          <a href={href} className="pdp-add cart-btn">
            <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
              <rect x="5" y="10" width="14" height="10" rx="2" fill="none" stroke="currentColor" strokeWidth="1.8" />
              <path d="M8 10V7a4 4 0 0 1 8 0v3" fill="none" stroke="currentColor" strokeWidth="1.8" />
            </svg>
            Proceed to checkout
          </a>
          <Link href="/shop" className="cart-continue">
            <span aria-hidden="true">←</span> Continue shopping
          </Link>

          <TrustBadges className="cart-trust" />
        </aside>
      </div>
    </div>
  );
}
