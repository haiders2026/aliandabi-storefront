"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useCart } from "./CartProvider";
import { ShapeIcon } from "./ShapeIcon";
import { METAL_FILLS } from "@/lib/swatches";
import type { VariantInfo } from "@/lib/productDetails";
import type { GalleryVideo } from "@/lib/vimeo";
import { TrustBadges } from "./TrustBadges";
import { ShareButtons } from "./ShareButtons";
import { WishlistButton } from "./WishlistButton";
import { priceText } from "./WishlistProvider";

type Attr = { name: string; terms: { name: string; slug: string }[] };
type Variation = { id: number; attributes: { name: string; value: string }[] };
type PriceBlock = { price: string; regular_price: string; sale_price: string; currency_symbol: string; currency_minor_unit: number };
type VariationImage = { id: number; src: string; thumbnail: string; alt: string };
type VariationData = { prices?: PriceBlock; image?: VariationImage | null; sku?: string; inStock?: boolean; variant?: VariantInfo; videos?: GalleryVideo[] };

function swatchKind(attrName: string): "metal" | "color" | "shape" | "text" {
  if (/material|metal/i.test(attrName)) return "metal"; // pill with a small metal dot and the full name
  if (/colou?r/i.test(attrName)) return "color";
  if (/shape/i.test(attrName)) return "shape";
  return "text";
}

// Product names end in a metal ("... Ring in 14K White Gold"). Swap the last metal in the name
// for the chosen Material term, so the title follows the selection even without a variant title.
const METAL_IN_NAME = /\b(?:\d{1,2}\s?K\s+)?(?:(?:white|yellow|rose|two[-\s]?tone)\s+)?gold\b|\bplatinum\b|\b(?:sterling\s+)?silver\b/gi;
function nameWithMetal(name: string, metal?: string) {
  if (!metal) return name;
  const hits = [...name.matchAll(METAL_IN_NAME)];
  const last = hits[hits.length - 1];
  if (!last || last.index === undefined) return name;
  return name.slice(0, last.index) + metal + name.slice(last.index + last[0].length);
}

// Short row labels: "Total Gem Weight (cts)" reads as "Carat", like the reference design.
function rowLabel(attrName: string) {
  if (/carat|cts|gem.?weight/i.test(attrName)) return "Carat";
  return attrName;
}

function same(a: string, b: string) {
  return a.toLowerCase() === b.toLowerCase();
}

// A variation fits the current choices if every chosen attribute matches (an empty value means "any").
function fits(v: Variation, chosen: Record<string, string>) {
  return Object.entries(chosen).every(([name, slug]) => {
    const va = v.attributes.find((a) => same(a.name, name));
    return !va || !va.value || same(va.value, slug);
  });
}

export type BuyBoxProps = {
  productId: number;
  name: string;
  sku?: string;
  href: string;
  image?: string;
  fullImage?: string; // large picture for Pinterest and the wishlist
  type: string;
  prices: PriceBlock;
  onSale: boolean;
  inStock: boolean;
  purchasable: boolean;
  variationAttributes: Attr[]; // only attributes that drive variations
  variations: Variation[];
  initialSelection?: Record<string, string>; // options picked when the page opens (cheapest variation)
};

function money(value: string, p: PriceBlock) {
  const n = Number(value) / 10 ** p.currency_minor_unit;
  const digits = Number.isInteger(n) ? 0 : p.currency_minor_unit; // $999 rather than $999.00
  return `${p.currency_symbol}${n.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
}

// A row of text options (carat sizes) that scrolls sideways, with an arrow when there are more than fit.
function ScrollRow({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const check = () => setMore(el.scrollLeft + el.clientWidth < el.scrollWidth - 2);
    check();
    el.addEventListener("scroll", check, { passive: true });
    window.addEventListener("resize", check);
    return () => {
      el.removeEventListener("scroll", check);
      window.removeEventListener("resize", check);
    };
  }, []);
  return (
    <div className={`opt-scroll${more ? " has-more" : ""}`}>
      <div className="opt-scroll-track" ref={ref}>
        {children}
      </div>
      {more && (
        <button type="button" className="opt-scroll-next" aria-label="More options" onClick={() => ref.current?.scrollBy({ left: 160, behavior: "smooth" })}>
          ›
        </button>
      )}
    </div>
  );
}

export function BuyBox(props: BuyBoxProps) {
  const { add } = useCart();
  const [qty, setQty] = useState(1);
  // A full variation is picked when the page opens: the cheapest one (smallest stone weight on a tie),
  // worked out on the server. Without it, yellow gold is still picked on the Material/Metal row.
  const [selected, setSelected] = useState<Record<string, string>>(() => {
    if (props.type !== "variable") return {};
    const init = props.initialSelection ?? {};
    if (Object.keys(init).length && props.variations.some((v) => fits(v, init))) return { ...init };
    const start: Record<string, string> = {};
    for (const a of props.variationAttributes) {
      if (swatchKind(a.name) !== "metal") continue;
      const yellow = a.terms.find((t) => /yellow/i.test(t.name) || /yellow/i.test(t.slug));
      if (yellow && props.variations.some((v) => fits(v, { [a.name]: yellow.slug }))) start[a.name] = yellow.slug;
    }
    return start;
  });
  const [variationData, setVariationData] = useState<VariationData | null>(null);
  const [added, setAdded] = useState(false);

  const isVariable = props.type === "variable" && props.variationAttributes.length > 0;
  const cache = useRef(new Map<number, Promise<VariationData | null>>());

  function loadVariation(id: number) {
    let p = cache.current.get(id);
    if (!p) {
      p = fetch(`/api/variation/${id}`)
        .then((r) => (r.ok ? (r.json() as Promise<VariationData>) : null))
        .catch(() => null);
      cache.current.set(id, p);
    }
    return p;
  }

  // Products with a few variations (usually one per metal): load them all up front, so picking a metal
  // switches the gallery picture at once instead of after a round trip to WooCommerce.
  useEffect(() => {
    if (!isVariable || props.variations.length > 8) return;
    for (const v of props.variations) loadVariation(v.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const allChosen = isVariable && props.variationAttributes.every((a) => selected[a.name]);

  const matched = useMemo(() => {
    if (!allChosen) return null;
    return props.variations.find((v) => fits(v, selected)) ?? null;
  }, [allChosen, props.variations, selected]);

  // For the picture, the first variation that fits what has been chosen so far
  // (so picking only a metal color already switches the image).
  const preview = useMemo(() => {
    if (!isVariable || !Object.keys(selected).length) return null;
    return matched ?? props.variations.find((v) => fits(v, selected)) ?? null;
  }, [isVariable, matched, props.variations, selected]);

  useEffect(() => {
    if (!preview) return;
    let cancelled = false;
    loadVariation(preview.id).then((data) => {
      if (cancelled || !data) return;
      if (data.image?.src) window.dispatchEvent(new CustomEvent("aa:variation-image", { detail: data.image }));
      // The variation's Vimeo videos (its own, or the product's when it has none).
      if (data.videos) window.dispatchEvent(new CustomEvent("aa:variation-videos", { detail: data.videos }));
    });
    return () => {
      cancelled = true;
    };
  }, [preview]);

  useEffect(() => {
    setVariationData(null);
    if (!matched) return;
    let cancelled = false;
    loadVariation(matched.id).then((data) => {
      if (!cancelled && data) setVariationData(data);
    });
    return () => {
      cancelled = true;
    };
  }, [matched]);

  // Tell the Description and Specifications tabs what has been chosen. "variant" holds the chosen
  // variation's title, description and stone/size details (null = show the product's own).
  useEffect(() => {
    const chosen = Object.fromEntries(
      props.variationAttributes
        .filter((a) => selected[a.name])
        .map((a) => [a.name, a.terms.find((t) => t.slug === selected[a.name])?.name ?? selected[a.name]]),
    );
    window.dispatchEvent(new CustomEvent("aa:selection", { detail: { chosen, sku: variationData?.sku, variant: variationData?.variant ?? null } }));
  }, [selected, variationData, props.variationAttributes]);

  function choose(attr: string, slug: string) {
    setSelected((s) => {
      const next = { ...s, [attr]: slug };
      if (s[attr] === slug) delete next[attr]; // clicking the chosen swatch again clears it
      return next;
    });
  }

  // An option is available if some variation fits it together with the other choices.
  function available(attr: string, slug: string) {
    const others = { ...selected, [attr]: slug };
    return props.variations.some((v) => fits(v, others));
  }

  const metalAttr = props.variationAttributes.find((a) => swatchKind(a.name) === "metal" && selected[a.name]);
  const chosenMetal = metalAttr?.terms.find((t) => t.slug === selected[metalAttr.name])?.name;

  const activePrices = variationData?.prices ?? props.prices;
  // On sale whenever the regular price is higher than the price being charged.
  const sale = Number(activePrices.regular_price) > Number(activePrices.price);
  const discount = sale ? Math.round((1 - Number(activePrices.price) / Number(activePrices.regular_price)) * 100) : 0;
  const inStock = variationData?.inStock ?? props.inStock;
  const sku = variationData?.sku || props.sku;
  const canAdd = inStock && props.purchasable && (!isVariable || Boolean(matched));
  const fromPrice = isVariable && !matched;

  function handleAdd() {
    if (!canAdd) return;
    const parts = isVariable
      ? props.variationAttributes.map((a) => `${a.name}: ${a.terms.find((t) => t.slug === selected[a.name])?.name ?? selected[a.name]}`)
      : [];
    add({
      productId: props.productId,
      variationId: matched?.id ?? 0,
      qty,
      name: props.name,
      unitMinor: Number(activePrices.price),
      minorUnit: activePrices.currency_minor_unit,
      symbol: activePrices.currency_symbol,
      image: variationData?.image?.thumbnail || variationData?.image?.src || props.image, // the chosen variation's picture
      href: props.href,
      label: parts.length ? parts.join(", ") : undefined,
    });
    setAdded(true);
    setTimeout(() => setAdded(false), 2500);
  }

  return (
    <div className="buybox">
      <div className="pdp-head">
        <h1 className="pdp-title">{variationData?.variant?.title || nameWithMetal(props.name, chosenMetal)}</h1>
        <WishlistButton
          variant="pdp"
          item={{
            id: props.productId,
            name: props.name,
            href: props.href,
            image: props.fullImage || props.image,
            price: priceText(props.prices.price, props.prices.currency_minor_unit, props.prices.currency_symbol, isVariable),
            cart: !isVariable && props.purchasable && props.inStock
              ? { unitMinor: Number(props.prices.price), minorUnit: props.prices.currency_minor_unit, symbol: props.prices.currency_symbol }
              : undefined,
          }}
        />
      </div>

      <p className="pdp-price">
        {fromPrice && <span className="pdp-from">From</span>}
        <b className={sale ? "is-sale" : undefined}>{money(activePrices.price, activePrices)}</b>
        {sale && <del>{money(activePrices.regular_price, activePrices)}</del>}
        {sale && discount > 0 && <span className="pdp-badge">{discount}% off</span>}
      </p>

      {isVariable && (
        <div className="pdp-options">
          {props.variationAttributes.map((attr) => {
            const kind = swatchKind(attr.name);
            const buttons = attr.terms.map((t) => {
              const on = selected[attr.name] === t.slug;
              const ok = available(attr.name, t.slug);
              const tone = kind === "metal" ? METAL_FILLS.find(([re]) => re.test(t.name) || re.test(t.slug))?.[1] : undefined;
              const fill = kind === "color" ? METAL_FILLS.find(([re]) => re.test(t.name) || re.test(t.slug))?.[1] : undefined;
              const icon = kind === "shape" ? <ShapeIcon shape={t.slug || t.name} /> : null;
              return (
                <button
                  key={t.slug}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  aria-label={t.name}
                  title={t.name}
                  disabled={!ok}
                  className={`opt opt-${kind}${on ? " is-on" : ""}${fill ? " opt-fill" : ""}`}
                  onClick={() => choose(attr.name, t.slug)}
                >
                  {kind === "metal" ? (
                    <>
                      {tone && <i className="opt-dot" style={{ background: tone }} aria-hidden="true" />}
                      <span>{t.name}</span>
                    </>
                  ) : fill ? <i style={{ background: fill }} /> : icon ?? <span>{t.name.replace(/\s*(ct|cts|carats?)\.?$/i, "")}</span>}
                </button>
              );
            });
            return (
              <div key={attr.name} className="opt-row" role="radiogroup" aria-label={attr.name}>
                <span className="pdp-label">{rowLabel(attr.name)}</span>
                {kind === "metal" ? <div className="opt-list opt-pills">{buttons}</div> : kind === "text" ? <ScrollRow>{buttons}</ScrollRow> : <div className="opt-list">{buttons}</div>}
              </div>
            );
          })}
        </div>
      )}

      <div className="pdp-buy">
        <div className="pdp-qty">
          <button type="button" onClick={() => setQty((q) => Math.max(1, q - 1))} disabled={qty <= 1} aria-label="Decrease quantity">
            −
          </button>
          <span aria-live="polite">{qty}</span>
          <button type="button" onClick={() => setQty((q) => Math.min(10, q + 1))} aria-label="Increase quantity">
            +
          </button>
        </div>
        <button type="button" className="pdp-add" disabled={!canAdd} onClick={handleAdd}>
          {!inStock ? "Out of stock" : isVariable && !matched ? "Choose options" : "Add to cart"}
          {inStock && (isVariable ? matched : true) && <span className="pdp-arrow" aria-hidden="true">→</span>}
        </button>
      </div>

      <div className="pdp-meta">
        {sku && <p className="pdp-sku">SKU: {sku}</p>}
        <ShareButtons
          path={props.href}
          title={variationData?.variant?.title || nameWithMetal(props.name, chosenMetal)}
          image={variationData?.image?.src || props.fullImage || props.image}
        />
      </div>

      <TrustBadges />

      {added && (
        <p className="added" role="status">
          Added to cart. <Link href="/cart">View cart</Link>
        </p>
      )}
    </div>
  );
}
