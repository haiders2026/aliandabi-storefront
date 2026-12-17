"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { useCart } from "./CartProvider";
import { WishlistButton } from "./WishlistButton";
import { priceText } from "./WishlistProvider";

export type CardData = {
  id: number;
  name: string;
  href: string;
  image: { src: string; alt: string } | null;
  type: string;
  inStock: boolean;
  purchasable: boolean;
  onSale: boolean;
  prices: { price: string; regular: string; min?: string; max?: string; symbol: string; minor: number };
  swatches: { name: string; terms: { slug: string; name: string; fill: string }[] } | null;
  otherChoices: number;
  variations: { id: number; attributes: { name: string; value: string }[]; info?: VariationInfo }[];
};

export type VariationInfo = {
  prices?: { price: string; regular_price: string };
  image?: { src: string; thumbnail?: string; alt?: string } | null;
  inStock?: boolean;
};

function money(value: string | number, symbol: string, minor: number) {
  const n = Number(value) / 10 ** minor;
  return `${symbol}${n.toLocaleString("en-US", { minimumFractionDigits: minor, maximumFractionDigits: minor })}`;
}

export function ProductCardView({ data, priority = false }: { data: CardData; priority?: boolean }) {
  const { add } = useCart();
  const [chosen, setChosen] = useState<string | null>(null);
  const [variation, setVariation] = useState<{ id: number; info: VariationInfo } | null>(null);
  const [added, setAdded] = useState(false);
  const [hint, setHint] = useState(false);
  const [loading, setLoading] = useState(false);

  const sw = data.swatches && data.swatches.terms.length > 1 ? data.swatches : null;
  const p = data.prices;
  const isVariable = data.type === "variable";

  // Price: the chosen variation's, else the product's (a "from – to" range for variable products).
  const vp = variation?.info.prices;
  const price = vp?.price ?? p.price;
  const regular = vp?.regular_price ?? p.regular;
  const onSale = vp ? Number(regular) > Number(price) : data.onSale && Number(regular) > Number(price);
  const showRange = !vp && isVariable && p.min && p.max && p.min !== p.max;
  const save = onSale && Number(regular) > 0 ? Math.round(((Number(regular) - Number(price)) / Number(regular)) * 100) : 0;

  const image = variation?.info.image?.src ? { src: variation.info.image.src, alt: variation.info.image.alt || data.name } : data.image;
  const inStock = variation?.info.inStock ?? data.inStock;

  async function choose(slug: string) {
    if (!sw) return;
    setChosen(slug);
    setHint(false);
    const v = data.variations.find((x) => x.attributes.some((a) => a.name.toLowerCase() === sw.name.toLowerCase() && (!a.value || a.value === slug)));
    if (!v) return setVariation(null);
    if (v.info) return setVariation({ id: v.id, info: v.info }); // loaded with the page: switch at once
    setLoading(true);
    try {
      const res = await fetch(`/api/variation/${v.id}`);
      const info = res.ok ? ((await res.json()) as VariationInfo) : {};
      setVariation({ id: v.id, info });
    } catch {
      setVariation({ id: v.id, info: {} });
    } finally {
      setLoading(false);
    }
  }

  // What the button does: add now, ask for the metal first, or go to the product page for other options.
  const canAddDirect = !isVariable || data.otherChoices === 0;
  const needsMetal = isVariable && data.otherChoices === 0 && sw && !variation;

  function onAdd() {
    if (needsMetal) {
      setHint(true);
      return;
    }
    const label = sw && chosen ? `${sw.name}: ${sw.terms.find((t) => t.slug === chosen)?.name ?? chosen}` : undefined;
    add({
      productId: data.id,
      variationId: isVariable ? (variation?.id ?? 0) : 0,
      qty: 1,
      name: data.name,
      unitMinor: Number(price),
      minorUnit: p.minor,
      symbol: p.symbol,
      image: variation?.info.image?.thumbnail || image?.src,
      href: data.href,
      label,
    });
    setAdded(true);
    setTimeout(() => setAdded(false), 2500);
  }

  // What the wishlist keeps: the product (not the chosen metal) with its usual price text.
  const wishPrice = priceText(isVariable ? (p.min ?? p.price) : p.price, p.minor, p.symbol, isVariable);
  const wishItem = {
    id: data.id,
    name: data.name,
    href: data.href,
    image: data.image?.src,
    price: wishPrice,
    cart: !isVariable && data.purchasable !== false && data.inStock ? { unitMinor: Number(p.price), minorUnit: p.minor, symbol: p.symbol } : undefined,
  };

  return (
    <article className="card">
      <WishlistButton item={wishItem} />
      <Link href={data.href} className={`card-media${loading ? " is-loading" : ""}`}>
        {image ? (
          <Image src={image.src} alt={image.alt} width={600} height={600} sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, (max-width: 1500px) 25vw, 20vw" priority={priority} />
        ) : (
          <div className="card-placeholder" />
        )}
      </Link>
      <div className="card-body">
        {/* The swatch row is always there (empty without swatches) so titles and prices line up across cards. */}
        {!sw && <div className="card-swatches" aria-hidden="true" />}
        {sw && (
          <div className={`card-swatches${hint ? " is-hint" : ""}`} role="radiogroup" aria-label={sw.name}>
            {sw.terms.map((t) => (
              <button
                key={t.slug}
                type="button"
                role="radio"
                aria-checked={chosen === t.slug}
                title={t.name}
                aria-label={t.name}
                className={`card-swatch${chosen === t.slug ? " is-on" : ""}`}
                onClick={() => choose(t.slug)}
              >
                <span style={{ background: t.fill }} />
              </button>
            ))}
            {hint && <span className="card-hint">Choose a {sw.name.toLowerCase()}</span>}
          </div>
        )}
        <h3 className="card-title" title={data.name}>
          <Link href={data.href}>{data.name}</Link>
        </h3>
        <p className="price">
          {showRange ? (
            <>
              <span className="price-from">From</span> {money(p.min!, p.symbol, p.minor)}
            </>
          ) : onSale ? (
            <>
              <ins>
                <span className="sr-only">Sale price </span>
                {money(price, p.symbol, p.minor)}
              </ins>{" "}
              <del>
                <span className="sr-only">Regular price </span>
                {money(regular, p.symbol, p.minor)}
              </del>
              {save > 0 && <span className="card-save">Save {save}%</span>}
            </>
          ) : (
            money(price, p.symbol, p.minor)
          )}
        </p>
        <div className="card-actions">
          {!inStock ? (
            <span className="card-btn is-disabled">Out of stock</span>
          ) : canAddDirect && data.purchasable !== false ? (
            <button type="button" className={`card-btn${added ? " is-added" : ""}`} onClick={onAdd}>
              {added ? "Added ✓" : "Add to cart"}
            </button>
          ) : (
            <Link href={data.href} className="card-btn is-outline">
              Choose options
            </Link>
          )}
        </div>
      </div>
    </article>
  );
}
