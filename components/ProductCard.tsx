import { decodeEntities, productPath, type WooProduct } from "@/lib/woo";
import { METAL_FILLS } from "@/lib/swatches";
import { ProductCardView, type CardData } from "./ProductCardView";

// Product cards for grids (listing pages, home page, related products). The server trims each product down to
// what the card needs, so the page does not ship full descriptions to the browser.

const fillFor = (name: string, slug: string) => METAL_FILLS.find(([re]) => re.test(name) || re.test(slug))?.[1];

function toCardData(p: WooProduct): CardData {
  const variationAttrs = p.attributes.filter((a) => a.has_variations);
  // Metal / colour swatches: the first variation attribute whose values all have a metal colour.
  const swatchAttr = variationAttrs.find(
    (a) => /material|metal|colou?r/i.test(a.name) && !/diamond|gem|stone/i.test(a.name) && a.terms.length > 1 && a.terms.every((t) => fillFor(t.name, t.slug)),
  );
  const img = p.images[0];
  const range = (p.prices as WooProduct["prices"] & { price_range?: { min_amount: string; max_amount: string } | null }).price_range;
  return {
    id: p.id,
    name: decodeEntities(p.name),
    href: productPath(p),
    image: img ? { src: img.src, alt: img.alt || decodeEntities(p.name) } : null,
    type: p.type,
    inStock: p.is_in_stock,
    purchasable: p.is_purchasable,
    onSale: p.on_sale,
    prices: {
      price: p.prices.price,
      regular: p.prices.regular_price,
      min: range?.min_amount,
      max: range?.max_amount,
      symbol: decodeEntities(p.prices.currency_symbol),
      minor: p.prices.currency_minor_unit,
    },
    swatches: swatchAttr
      ? {
          name: swatchAttr.name,
          terms: swatchAttr.terms
            .filter((t) => p.variations.some((v) => v.attributes.some((va) => va.name.toLowerCase() === swatchAttr.name.toLowerCase() && (!va.value || va.value === t.slug))))
            .map((t) => ({ slug: t.slug, name: decodeEntities(t.name), fill: fillFor(t.name, t.slug)! })),
        }
      : null,
    // A variable product can be added from the card only when the swatch row is its one choice.
    otherChoices: variationAttrs.filter((a) => a !== swatchAttr).length,
    variations: p.variations.map((v) => ({ id: v.id, attributes: v.attributes })),
  };
}

export function ProductCard({ product, priority = false }: { product: WooProduct; priority?: boolean }) {
  return <ProductCardView data={toCardData(product)} priority={priority} />;
}

export function ProductGrid({ products }: { products: WooProduct[] }) {
  if (!products.length) return <p className="empty">No products found.</p>;
  return (
    <div className="grid">
      {products.map((p, i) => (
        <ProductCard key={p.id} product={p} priority={i < 4} />
      ))}
    </div>
  );
}
