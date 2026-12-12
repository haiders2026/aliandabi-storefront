// Jewelry details (stones, dimensions, sizing) entered in WooCommerce under "Product Details".
// The WordPress snippet aa-product-details.php adds them to the public Store API as
// product.extensions.aliandabi.details = { key: value }, already merged so a variation's own
// value wins and an empty variation field falls back to the parent product. Empty fields are
// never sent, and the page hides them (and a whole group when all of its fields are empty).

export type Details = Record<string, string>;

export const DETAIL_GROUPS: { title: string; fields: [key: string, label: string][] }[] = [
  {
    title: "Stone Details",
    fields: [
      ["number_of_stones", "Number of Stones"],
      ["diamond_color", "Diamond Color"],
      ["diamond_clarity", "Diamond Clarity"],
      ["main_stone_wt", "Main Stone Wt (ct)"],
      ["main_stone_qty", "Main Stone Qty"],
      ["side_stone_wt", "Side Stone Wt (ct)"],
      ["side_stone_qty", "Side Stone Qty"],
    ],
  },
  {
    title: "Dimensions",
    fields: [
      ["length_mm", "Length (mm)"],
      ["width_mm", "Width (mm)"],
      ["height_mm", "Height (mm)"],
    ],
  },
  {
    title: "Sizing",
    fields: [
      ["ring_size", "Ring Size"],
      ["bracelet_length", "Bracelet Length"],
      ["necklace_length", "Necklace Length"],
      ["clasp_type", "Clasp Type"],
    ],
  },
];

type Ext = { details?: unknown; variant_title?: unknown; variant_description?: unknown };
function ext(product: unknown): Ext | undefined {
  return (product as { extensions?: { aliandabi?: Ext } } | null)?.extensions?.aliandabi;
}

/** What a chosen variation can override on the product page. Empty title/description = use the product's. */
export type VariantInfo = { details: Details; title: string; description: string };

export function extractVariant(product: unknown): VariantInfo {
  const e = ext(product);
  return {
    details: extractDetails(product),
    title: typeof e?.variant_title === "string" ? e.variant_title.trim() : "",
    description: typeof e?.variant_description === "string" ? e.variant_description.trim() : "",
  };
}

/** Reads the details from a Store API product or variation. Returns only non-empty values. */
export function extractDetails(product: unknown): Details {
  const raw = ext(product)?.details;
  const out: Details = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    const text = typeof value === "number" ? String(value) : typeof value === "string" ? value.trim() : "";
    if (text) out[key] = text;
  }
  return out;
}
