import { decodeEntities, getVariationsByParents, productPath, type VariationSummary, type WooProduct } from "@/lib/woo";
import { METAL_FILLS } from "@/lib/swatches";
import { ProductCardView, type CardData } from "./ProductCardView";

// Product cards for grids (listing pages, home page, related products). The server trims each product down to
// what the card needs, so the page does not ship full descriptions to the browser.

const fillFor = (name: string, slug: string) => METAL_FILLS.find(([re]) => re.test(name) || re.test(slug))?.[1];

function toCardData(p: WooProduct, known: Map<number, VariationSummary>): CardData {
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
    variations: p.variations.map((v) => {
      const k = known.get(v.id);
      return {
        id: v.id,
        attributes: v.attributes,
        // Picture, price and stock when already loaded with the page (see ProductGrid); otherwise fetched on click.
        info: k
          ? {
              image: k.images[0] ? { src: k.images[0].src, thumbnail: k.images[0].thumbnail, alt: k.images[0].alt } : null,
              prices: { price: k.prices.price, regular_price: k.prices.regular_price },
              inStock: k.is_in_stock,
            }
          : undefined,
      };
    }),
  };
}

const SWATCH_ATTR = /material|metal|colou?r/i;
const MAX_PRELOAD = 8; // products with more variations than this load a variation's picture when its swatch is clicked

/** Loads, in as few requests as possible, the variations of the products that show metal swatches. */
async function preloadVariations(products: WooProduct[]): Promise<Map<number, VariationSummary>> {
  const wanted = products.filter(
    (p) => p.type === "variable" && p.variations.length > 1 && p.variations.length <= MAX_PRELOAD && p.attributes.some((a) => a.has_variations && SWATCH_ATTR.test(a.name)),
  );
  const batches: number[][] = [];
  let cur: number[] = [];
  let size = 0;
  for (const p of wanted) {
    if (size + p.variations.length > 100) {
      batches.push(cur);
      cur = [];
      size = 0;
    }
    cur.push(p.id);
    size += p.variations.length;
  }
  if (cur.length) batches.push(cur);
  const lists = await Promise.all(batches.map((ids) => getVariationsByParents(ids)));
  return new Map(lists.flat().map((v) => [v.id, v]));
}

export async function ProductGrid({ products }: { products: WooProduct[] }) {
  if (!products.length) return <p className="empty">No products found.</p>;
  const known = await preloadVariations(products);
  return (
    <div className="grid">
      {products.map((p, i) => (
        <ProductCardView key={p.id} data={toCardData(p, known)} priority={i < 4} />
      ))}
    </div>
  );
}
