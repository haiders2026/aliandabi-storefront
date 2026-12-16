// Listing filters: which attributes get a filter menu, and how filters are read from / written to the URL.
// Shared by the server (Listing) and the browser (FilterBar), so keep it free of server-only imports.

/**
 * The product attributes offered as filters, in the order they appear. A filter is only shown on a page when
 * at least two of its values occur among that page's products. `label` overrides the WordPress attribute name.
 * To add another attribute, add its taxonomy (Products → Attributes in WordPress, prefixed with "pa_").
 */
export const FILTER_ATTRIBUTES: { taxonomy: string; label?: string }[] = [
  { taxonomy: "pa_shape" },
  { taxonomy: "pa_diamond_shape" },
  { taxonomy: "pa_main_gemstone_shape", label: "Gemstone Shape" },
  { taxonomy: "pa_color", label: "Metal Color" },
  { taxonomy: "pa_metal" },
  { taxonomy: "pa_metal_color" },
  { taxonomy: "pa_total-gem-weight-cts", label: "Carats" },
  { taxonomy: "pa_main_gemstone", label: "Gemstone" },
  { taxonomy: "pa_diamond-color" },
  { taxonomy: "pa_diamond-clarity" },
  { taxonomy: "pa_ring_size" },
  { taxonomy: "pa_band-width-mm" },
  { taxonomy: "pa_brand" },
];

export const SORTS = {
  newest: { label: "Newest", orderby: "date", order: "desc" },
  popular: { label: "Best selling", orderby: "popularity", order: "desc" },
  "price-asc": { label: "Price: low to high", orderby: "price", order: "asc" },
  "price-desc": { label: "Price: high to low", orderby: "price", order: "desc" },
  name: { label: "Name: A to Z", orderby: "title", order: "asc" },
} as const;
export type SortKey = keyof typeof SORTS;

export const STOCK_LABELS: Record<string, string> = {
  instock: "In stock",
  onbackorder: "Available to order",
  outofstock: "Out of stock",
};

/** URL key for an attribute: "pa_shape" → "filter_shape" (the same names WooCommerce itself uses). */
export const paramKey = (taxonomy: string) => `filter_${taxonomy.replace(/^pa_/, "")}`;

export type FilterState = {
  attrs: Record<string, string[]>; // taxonomy → selected term slugs
  min?: number; // whole currency units
  max?: number;
  stock: string[];
  sort: SortKey;
  page: number;
};

type Params = Record<string, string | string[] | undefined>;

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const list = (v: string | string[] | undefined) =>
  first(v)
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
const num = (v: string | string[] | undefined) => {
  const n = Number.parseFloat(first(v));
  return Number.isFinite(n) && n >= 0 ? n : undefined;
};

export function parseFilters(sp: Params): FilterState {
  const attrs: Record<string, string[]> = {};
  for (const { taxonomy } of FILTER_ATTRIBUTES) {
    const slugs = list(sp[paramKey(taxonomy)]);
    if (slugs.length) attrs[taxonomy] = slugs;
  }
  const sort = first(sp.sort);
  return {
    attrs,
    min: num(sp.min_price),
    max: num(sp.max_price),
    stock: list(sp.stock).filter((s) => s in STOCK_LABELS),
    sort: sort in SORTS ? (sort as SortKey) : "newest",
    page: Math.max(1, Number.parseInt(first(sp.page), 10) || 1),
  };
}

/** Builds a listing URL. Changing any filter drops the page number, so results start from page 1. */
export function filterHref(basePath: string, s: FilterState, extra: Record<string, string> = {}): string {
  const q = new URLSearchParams(extra);
  for (const { taxonomy } of FILTER_ATTRIBUTES) {
    const slugs = s.attrs[taxonomy];
    if (slugs?.length) q.set(paramKey(taxonomy), slugs.join(","));
  }
  if (s.min !== undefined) q.set("min_price", String(s.min));
  if (s.max !== undefined) q.set("max_price", String(s.max));
  if (s.stock.length) q.set("stock", s.stock.join(","));
  if (s.sort !== "newest") q.set("sort", s.sort);
  if (s.page > 1) q.set("page", String(s.page));
  const str = q.toString();
  return str ? `${basePath}?${str}` : basePath;
}

export function activeCount(s: FilterState): number {
  return (
    Object.values(s.attrs).reduce((n, v) => n + v.length, 0) +
    (s.min !== undefined || s.max !== undefined ? 1 : 0) +
    s.stock.length
  );
}

/** What the filter menus need, worked out on the server. */
export type Facets = {
  attributes: { taxonomy: string; label: string; terms: { slug: string; name: string; count: number }[] }[];
  price: { min: number; max: number; symbol: string } | null; // whole currency units
  stock: { status: string; label: string; count: number }[];
};
