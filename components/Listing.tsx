import Link from "next/link";
import { decodeEntities, getAttributes, getAttributeTerms, getCollectionData, getProducts, getProductsByVariationSku, type ProductQuery } from "@/lib/woo";
import { FILTER_ATTRIBUTES, SORTS, STOCK_LABELS, filterHref, parseFilters, type Facets, type FilterState } from "@/lib/filters";
import { ProductGrid } from "./ProductCard";
import { FilterBar, ListingProvider, ListingResults } from "./FilterBar";

const MINOR_UNIT = 2; // the store's currency (USD) has cents; the Store API takes prices in cents

export { parseFilters as parseListingParams };

/** Numbers like carats and ring sizes sort by value; everything else keeps the order set in WordPress. */
function sortTerms<T extends { name: string }>(terms: T[]): T[] {
  const nums = terms.map((t) => Number.parseFloat(t.name.replace(/[^\d.]/g, "")));
  if (nums.some((n) => Number.isNaN(n))) return terms;
  return terms
    .map((t, i) => ({ t, n: nums[i] }))
    .sort((a, b) => a.n - b.n)
    .map((x) => x.t);
}

export async function Listing({
  basePath,
  searchParams,
  category,
  search,
}: {
  basePath: string;
  searchParams: Record<string, string | string[] | undefined>;
  category?: string;
  search?: string;
}) {
  const state: FilterState = parseFilters(searchParams);
  const extra: Record<string, string> = search ? { q: search } : {};

  // Only attributes that exist in WordPress are offered.
  const allAttributes = await getAttributes();
  const configured = FILTER_ATTRIBUTES.map((f) => ({ ...f, info: allAttributes.find((a) => a.taxonomy === f.taxonomy) })).filter(
    (f) => f.info && f.info.count > 0,
  );

  const query: ProductQuery = {
    category,
    search,
    attributes: Object.entries(state.attrs)
      .filter(([taxonomy]) => configured.some((c) => c.taxonomy === taxonomy))
      .map(([taxonomy, slugs]) => ({ taxonomy, slugs })),
    minPrice: state.min !== undefined ? Math.round(state.min * 10 ** MINOR_UNIT) : undefined,
    maxPrice: state.max !== undefined ? Math.round(state.max * 10 ** MINOR_UNIT) : undefined,
    stockStatus: state.stock,
  };
  const sort = SORTS[state.sort];

  const [{ products, totalPages, total }, collection, stockCollection, termLists] = await Promise.all([
    getProducts({ ...query, page: state.page, perPage: 60, orderby: sort.orderby, order: sort.order }),
    getCollectionData(
      query,
      configured.map((c) => c.taxonomy),
    ),
    // Stock counts are filtered by the stock choice itself, so with one active they come from a query without it.
    state.stock.length ? getCollectionData({ ...query, stockStatus: [] }, []) : null,
    Promise.all(configured.map((c) => getAttributeTerms(c.info!.id))),
  ]);

  // A search for a variation SKU (e.g. "KJ02348R.EM-1-21F") also lists the products that own it,
  // on the first page, when no other filters narrow the results.
  const unfiltered = !query.attributes?.length && query.minPrice === undefined && query.maxPrice === undefined && !state.stock.length;
  const skuMatches = search && state.page === 1 && unfiltered ? await getProductsByVariationSku(search, products.map((p) => p.id)) : [];
  const shown = [...skuMatches, ...products];
  const shownTotal = total + skuMatches.length;

  const counts = new Map((collection.attribute_counts ?? []).map((c) => [c.term, c.count]));
  const facets: Facets = {
    attributes: configured
      .map((c, i) => {
        const selected = state.attrs[c.taxonomy] ?? [];
        const terms = sortTerms(
          termLists[i]
            .map((t) => ({ slug: t.slug, name: decodeEntities(t.name), count: counts.get(t.id) ?? 0 }))
            .filter((t) => t.count > 0 || selected.includes(t.slug)),
        );
        return { taxonomy: c.taxonomy, label: c.label ?? decodeEntities(c.info!.name), terms, selected };
      })
      // A filter with a single possible value would not narrow anything down.
      .filter((f) => f.terms.length > 1 || f.selected.length > 0)
      .map(({ selected: _s, ...f }) => f),
    price: null,
    stock: [],
  };

  const pr = collection.price_range;
  if (pr) {
    const unit = 10 ** (pr.currency_minor_unit ?? MINOR_UNIT);
    const min = Math.floor(Number(pr.min_price) / unit);
    const max = Math.ceil(Number(pr.max_price) / unit);
    if (Number.isFinite(min) && Number.isFinite(max) && max > min) facets.price = { min, max, symbol: decodeEntities(pr.currency_symbol || "$") };
  }
  const stockCounts = (stockCollection ?? collection).stock_status_counts ?? [];
  facets.stock = Object.keys(STOCK_LABELS)
    .map((status) => ({ status, label: STOCK_LABELS[status], count: stockCounts.find((s) => s.status === status)?.count ?? 0 }))
    .filter((s) => s.count > 0 || state.stock.includes(s.status));

  const pageHref = (page: number) => filterHref(basePath, { ...state, page }, extra);

  return (
    <ListingProvider>
     <section className="listing">
      <FilterBar basePath={basePath} extra={extra} state={state} facets={facets} total={shownTotal} />
      <ListingResults>
        <ProductGrid products={shown} />
        {shown.length === 0 && (
          <p className="center">
            <Link href={filterHref(basePath, { attrs: {}, stock: [], sort: state.sort, page: 1 }, extra)} className="btn">
              Clear filters
            </Link>
          </p>
        )}
        {totalPages > 1 && (
          <nav className="pagination" aria-label="Pagination">
            {state.page > 1 && <Link href={pageHref(state.page - 1)}>← Previous</Link>}
            <span>
              Page {state.page} of {totalPages}
            </span>
            {state.page < totalPages && <Link href={pageHref(state.page + 1)}>Next →</Link>}
          </nav>
        )}
      </ListingResults>
     </section>
    </ListingProvider>
  );
}
