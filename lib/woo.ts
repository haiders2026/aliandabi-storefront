// Thin client for the WooCommerce Store API (public, no keys needed for catalog reads).
// Every call fails soft (returns an empty result) so builds and pages never crash if WooCommerce is unreachable.

export const WC_BASE = (process.env.WC_BASE_URL ?? "https://www.aliandabi.com").replace(/\/$/, "");
export const WC_PUBLIC_BASE = (process.env.NEXT_PUBLIC_WC_BASE_URL ?? WC_BASE).replace(/\/$/, "");
const STORE = `${WC_BASE}/wp-json/wc/store/v1`;
const WP = `${WC_BASE}/wp-json/wp/v2`;
const REVALIDATE_SECONDS = 300;

/**
 * Cache tags. WordPress calls /api/revalidate (plugin wordpress/aliandabi-revalidate.php) when a product,
 * its stock or a category changes, and that route clears only the matching tags, so edits show up at once.
 * The 5-minute timer above stays as a safety net.
 */
export const TAGS = {
  all: "woo", // every WooCommerce/WordPress fetch
  products: "products", // product lists: home, categories, search, related, sitemap
  categories: "categories",
  pages: "wp-pages",
  productId: (id: number | string) => `product-id-${id}`,
  productSlug: (slug: string) => `product-slug-${slug}`,
  reviews: (id: number | string) => `reviews-${id}`,
};

export type Money = {
  price: string;
  regular_price: string;
  sale_price: string;
  currency_code: string;
  currency_symbol: string;
  currency_minor_unit: number;
};

export type WooImage = { id: number; src: string; thumbnail: string; alt: string; name?: string };

export type WooAttribute = {
  id: number;
  name: string;
  taxonomy: string;
  has_variations: boolean;
  terms: { id: number; name: string; slug: string }[];
};

export type WooVariation = { id: number; attributes: { name: string; value: string }[] };

export type WooProduct = {
  id: number;
  name: string;
  slug: string;
  parent?: number;
  type: string;
  permalink: string;
  sku: string;
  short_description: string;
  description: string;
  on_sale: boolean;
  prices: Money;
  images: WooImage[];
  categories: { id: number; name: string; slug: string; link: string }[];
  attributes: WooAttribute[];
  variations: WooVariation[];
  is_purchasable: boolean;
  is_in_stock: boolean;
  average_rating?: string;
  review_count?: number;
};

export type WooCategory = {
  id: number;
  name: string;
  slug: string;
  parent: number;
  count: number;
  description: string;
  image: { src: string; alt: string } | null;
  permalink: string;
};

export type WooReview = {
  id: number;
  date_created: string;
  reviewer: string;
  review: string;
  rating: number;
  verified?: boolean;
};

export type WpPage = { id: number; slug: string; title: { rendered: string }; content: { rendered: string } };

async function getJson<T>(url: string, fallback: T, tags: string[] = []): Promise<{ data: T; headers: Headers | null }> {
  try {
    const res = await fetch(url, { next: { revalidate: REVALIDATE_SECONDS, tags: [TAGS.all, ...tags] } });
    if (!res.ok) return { data: fallback, headers: null };
    return { data: (await res.json()) as T, headers: res.headers };
  } catch {
    return { data: fallback, headers: null };
  }
}

type PriceFallback = { price: string; regular_price: string; min_amount: string; max_amount: string };

/**
 * A variable product whose variations are all out of stock comes back from the Store API with a price
 * of 0 (WooCommerce's "Hide out of stock items" leaves those variations out). The WordPress plugin
 * wordpress/aa-product-details.php (v2.5.0+) sends the real price in extensions.aliandabi.price_fallback;
 * this puts it in place so every page shows it.
 */
function withPrice<T extends WooProduct | null>(p: T): T {
  if (!p || Number(p.prices?.price) > 0) return p;
  const fb = (p as { extensions?: { aliandabi?: { price_fallback?: PriceFallback | null } } }).extensions?.aliandabi?.price_fallback;
  if (!fb || !(Number(fb.price) > 0)) return p;
  const onSale = Number(fb.regular_price) > Number(fb.price);
  return {
    ...p,
    prices: {
      ...p.prices,
      price: fb.price,
      regular_price: fb.regular_price,
      sale_price: fb.price,
      price_range: fb.min_amount === fb.max_amount ? null : { min_amount: fb.min_amount, max_amount: fb.max_amount },
    } as Money,
    on_sale: p.on_sale || onSale,
  };
}

const withPrices = (list: WooProduct[]) => list.map((p) => withPrice(p));

export function decodeEntities(input: string): string {
  return input
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&nbsp;/g, " ");
}

export function formatMoney(
  value: string | number,
  m: Pick<Money, "currency_symbol" | "currency_minor_unit">,
): string {
  const n = Number(value) / 10 ** m.currency_minor_unit;
  const digits = m.currency_minor_unit;
  return `${decodeEntities(m.currency_symbol)}${n.toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })}`;
}

export type ProductQuery = {
  category?: string; // category slug or id
  search?: string;
  page?: number;
  perPage?: number;
  orderby?: "date" | "price" | "title" | "popularity" | "rating";
  order?: "asc" | "desc";
  featured?: boolean;
  onSale?: boolean;
  /** Attribute filters, e.g. [{ taxonomy: "pa_shape", slugs: ["round", "oval"] }] (any of the slugs matches). */
  attributes?: { taxonomy: string; slugs: string[] }[];
  /** Price limits in the currency's smallest unit (cents), as the Store API expects. */
  minPrice?: number;
  maxPrice?: number;
  /** e.g. ["instock", "onbackorder"] */
  stockStatus?: string[];
};

/** Adds the filter part of a ProductQuery (category, search, attributes, price, stock) to a Store API query. */
function appendFilters(q: URLSearchParams, opts: ProductQuery) {
  if (opts.category) q.set("category", opts.category);
  if (opts.search) q.set("search", opts.search);
  if (opts.featured) q.set("featured", "true");
  if (opts.onSale) q.set("on_sale", "true");
  (opts.attributes ?? []).forEach((a, i) => {
    q.set(`attributes[${i}][attribute]`, a.taxonomy);
    q.set(`attributes[${i}][operator]`, "in");
    for (const slug of a.slugs) q.append(`attributes[${i}][slug][]`, slug);
  });
  if (opts.attributes?.length) q.set("attribute_relation", "and");
  if (opts.minPrice !== undefined) q.set("min_price", String(opts.minPrice));
  if (opts.maxPrice !== undefined) q.set("max_price", String(opts.maxPrice));
  for (const s of opts.stockStatus ?? []) q.append("stock_status[]", s);
}

export async function getProducts(opts: ProductQuery = {}) {
  const q = new URLSearchParams();
  q.set("per_page", String(opts.perPage ?? 24));
  q.set("page", String(opts.page ?? 1));
  appendFilters(q, opts);
  if (opts.orderby) q.set("orderby", opts.orderby);
  if (opts.order) q.set("order", opts.order);
  const { data, headers } = await getJson<WooProduct[]>(`${STORE}/products?${q}`, [], [TAGS.products]);
  const products = withPrices(Array.isArray(data) ? data : []);
  return {
    products,
    totalPages: Number(headers?.get("x-wp-totalpages") ?? 1) || 1,
    total: Number(headers?.get("x-wp-total") ?? products.length) || 0,
  };
}

/**
 * The Store API's normal search finds a simple product by its SKU, but not a variable product
 * whose SKUs are on its variations. For SKU-like queries (one word with a digit, e.g. "KJ02348R"
 * or "KJ02348R.EM-1-21F") this searches the variations too and returns their parent products.
 */
export async function getProductsByVariationSku(search: string, excludeIds: number[] = []): Promise<WooProduct[]> {
  const term = search.trim();
  if (!term || /\s/.test(term) || !/\d/.test(term)) return [];
  const q = new URLSearchParams({ search: term, type: "variation", per_page: "50" });
  const { data } = await getJson<WooProduct[]>(`${STORE}/products?${q}`, [], [TAGS.products]);
  const parentIds = [...new Set((Array.isArray(data) ? data : []).map((v) => v.parent ?? 0))].filter(
    (id) => id && !excludeIds.includes(id),
  );
  if (!parentIds.length) return [];
  const pq = new URLSearchParams({ include: parentIds.join(","), per_page: String(parentIds.length) });
  const { data: parents } = await getJson<WooProduct[]>(`${STORE}/products?${pq}`, [], [TAGS.products]);
  return withPrices(Array.isArray(parents) ? parents : []);
}

export async function getProductBySlug(slug: string): Promise<WooProduct | null> {
  // A slug lookup in the Store API also searches variations, and on this store the variations share
  // the parent's slug. Prefer the real product; if only a variation comes back, load its parent.
  const { data } = await getJson<WooProduct[]>(`${STORE}/products?slug=${encodeURIComponent(slug)}`, [], [
    TAGS.productSlug(slug),
  ]);
  if (!Array.isArray(data) || !data.length) return null;
  const product = data.find((p) => p.type !== "variation");
  if (product) return withPrice(product);
  const parentId = data[0].parent;
  return parentId ? getProductById(parentId) : null;
}

export async function getProductById(id: number): Promise<WooProduct | null> {
  const { data } = await getJson<WooProduct | null>(`${STORE}/products/${id}`, null, [TAGS.productId(id)]);
  return data && typeof data === "object" && "id" in data ? withPrice(data) : null;
}

export async function getCategories(): Promise<WooCategory[]> {
  const { data } = await getJson<WooCategory[]>(`${STORE}/products/categories?per_page=100`, [], [TAGS.categories]);
  return Array.isArray(data) ? data : [];
}

/** Builds the same path WooCommerce uses, e.g. /product-category/all_jewelry/engagement_rings */
export function categoryPath(cat: WooCategory, all: WooCategory[]): string {
  const parts = [cat.slug];
  let cur = cat;
  while (cur.parent) {
    const parent = all.find((c) => c.id === cur.parent);
    if (!parent) break;
    parts.unshift(parent.slug);
    cur = parent;
  }
  return `/product-category/${parts.join("/")}`;
}

/** Keeps the existing WooCommerce product URL structure so SEO is preserved after the switch. */
export function productPath(p: Pick<WooProduct, "permalink" | "slug">): string {
  try {
    return new URL(p.permalink).pathname.replace(/\/$/, "") || `/shop/${p.slug}`;
  } catch {
    return `/shop/${p.slug}`;
  }
}

export async function getWpPage(slug: string): Promise<WpPage | null> {
  const { data } = await getJson<WpPage[]>(`${WP}/pages?slug=${encodeURIComponent(slug)}`, [], [TAGS.pages]);
  return Array.isArray(data) && data.length ? data[0] : null;
}

export async function getReviews(productId: number): Promise<WooReview[]> {
  const { data } = await getJson<WooReview[]>(`${STORE}/products/reviews?product_id=${productId}&per_page=20&orderby=date_gmt&order=desc`, [], [TAGS.reviews(productId)]);
  return Array.isArray(data) ? data : [];
}

export type WooAttributeInfo = { id: number; name: string; taxonomy: string; count: number };
export type WooTerm = { id: number; name: string; slug: string; count: number };

/** All global product attributes (Products → Attributes in WordPress). */
export async function getAttributes(): Promise<WooAttributeInfo[]> {
  const { data } = await getJson<WooAttributeInfo[]>(`${STORE}/products/attributes`, [], [TAGS.products]);
  return Array.isArray(data) ? data : [];
}

export async function getAttributeTerms(attributeId: number): Promise<WooTerm[]> {
  const { data } = await getJson<WooTerm[]>(
    `${STORE}/products/attributes/${attributeId}/terms?per_page=100&orderby=menu_order`,
    [],
    [TAGS.products],
  );
  return Array.isArray(data) ? data : [];
}

export type CollectionData = {
  price_range: { min_price: string; max_price: string; currency_minor_unit: number; currency_symbol: string } | null;
  attribute_counts: { term: number; count: number }[] | null;
  stock_status_counts: { status: string; count: number }[] | null;
};

/**
 * Counts for the filter menus: the price range, how many products have each attribute term and each stock status,
 * all within the current category/search and the other active filters.
 */
export async function getCollectionData(opts: ProductQuery, countTaxonomies: string[]): Promise<CollectionData> {
  const q = new URLSearchParams();
  appendFilters(q, opts);
  q.set("calculate_price_range", "true");
  q.set("calculate_stock_status_counts", "true");
  countTaxonomies.forEach((t, i) => {
    q.set(`calculate_attribute_counts[${i}][taxonomy]`, t);
    q.set(`calculate_attribute_counts[${i}][query_type]`, "or");
  });
  const empty: CollectionData = { price_range: null, attribute_counts: null, stock_status_counts: null };
  const { data } = await getJson<CollectionData>(`${STORE}/products/collection-data?${q}`, empty, [TAGS.products]);
  return data && typeof data === "object" ? data : empty;
}

export type Spotlight = {
  product: WooProduct;
  /** The variation on sale, when the sale is set on a variation of a variable product. */
  variation: WooProduct | null;
  saleTo: string; // ISO date-time with the store's offset
  saleToTs: number; // Unix seconds
};

/**
 * Home page "Weekly Spotlight": the product with a scheduled sale, chosen by the WordPress snippet
 * wordpress/aa-weekly-spotlight.php (tag "weekly-spotlight" first, then the sale that ends soonest).
 * Null when nothing qualifies (or the snippet is not installed), and the section is hidden.
 */
export async function getSpotlight(): Promise<Spotlight | null> {
  type Pick = { product_id?: number; variation_id?: number; sale_to?: string; sale_to_ts?: number };
  const { data } = await getJson<Pick | null>(`${WC_BASE}/wp-json/aliandabi/v1/spotlight`, null, [TAGS.products]);
  if (!data?.product_id || !data.sale_to_ts || data.sale_to_ts * 1000 <= Date.now()) return null;
  const [product, variation] = await Promise.all([
    getProductById(data.product_id),
    data.variation_id ? getProductById(data.variation_id) : Promise.resolve(null),
  ]);
  if (!product) return null;
  return { product, variation, saleTo: data.sale_to ?? "", saleToTs: data.sale_to_ts };
}

export type VariationSummary = { id: number; parent: number; images: WooImage[]; prices: Money; is_in_stock: boolean };

/**
 * The variations of several products in one request (Store API type=variation with parent[]),
 * so product cards can switch picture and price as soon as a metal is clicked.
 */
export async function getVariationsByParents(parentIds: number[]): Promise<VariationSummary[]> {
  if (!parentIds.length) return [];
  const q = new URLSearchParams({ type: "variation", per_page: "100", _fields: "id,parent,images,prices,is_in_stock" });
  parentIds.forEach((id, i) => q.set(`parent[${i}]`, String(id)));
  const { data } = await getJson<VariationSummary[]>(`${STORE}/products?${q}`, [], [TAGS.products]);
  return Array.isArray(data) ? data : [];
}
