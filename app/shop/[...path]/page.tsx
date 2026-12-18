import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BuyBox } from "@/components/BuyBox";
import { Gallery } from "@/components/Gallery";
import { ProductGrid } from "@/components/ProductCard";
import { WC_BASE, categoryPath, decodeEntities, getCategories, getProductBySlug, getProducts, getReviews, getVariationsByParents, productPath } from "@/lib/woo";
import { defaultSelection } from "@/lib/defaultVariant";
import { Reviews } from "@/components/Reviews";
import { DescriptionPanel, ProductTabs, SpecsTable } from "@/components/ProductTabs";
import { extractDetails } from "@/lib/productDetails";
import { getVideos } from "@/lib/vimeo";

type Neighbor = { id: number; name: string; slug: string; permalink: string };

// The products just before and after this one in its first category, for the Previous / Next buttons
// (same order as the category page; wraps around at the ends). Only a few fields are requested to keep it light.
async function getNeighbors(categorySlug: string | undefined, id: number) {
  if (!categorySlug) return { prev: null, next: null };
  try {
    const url = `${WC_BASE}/wp-json/wc/store/v1/products?category=${encodeURIComponent(categorySlug)}&per_page=100&_fields=id,name,slug,permalink`;
    const res = await fetch(url, { next: { revalidate: 300 } });
    const list = res.ok ? ((await res.json()) as Neighbor[]) : [];
    const i = Array.isArray(list) ? list.findIndex((p) => p.id === id) : -1;
    if (i < 0 || list.length < 2) return { prev: null, next: null };
    return { prev: list[(i - 1 + list.length) % list.length], next: list[(i + 1) % list.length] };
  } catch {
    return { prev: null, next: null };
  }
}

type Props = { params: Promise<{ path: string[] }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { path } = await params;
  const product = await getProductBySlug(path[path.length - 1]);
  if (!product) return {};
  const text = decodeEntities(product.short_description.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
  return {
    title: decodeEntities(product.name),
    description: text.slice(0, 160),
    alternates: { canonical: productPath(product) },
    openGraph: { images: product.images[0] ? [product.images[0].src] : undefined },
  };
}

export default async function ProductPage({ params }: Props) {
  const { path } = await params;
  const product = await getProductBySlug(path[path.length - 1]);
  if (!product) notFound();

  const isVariable = product.type === "variable" && product.variations.length > 0;
  const [cats, related, reviews, neighbors, videos, variationSummaries] = await Promise.all([
    getCategories(),
    product.categories[0] ? getProducts({ category: product.categories[0].slug, perPage: 5 }) : Promise.resolve({ products: [] }),
    getReviews(product.id),
    getNeighbors(product.categories[0]?.slug, product.id),
    getVideos(product),
    // Variation prices, to preselect the cheapest option when the page opens.
    isVariable ? getVariationsByParents([product.id]).catch(() => []) : Promise.resolve([]),
  ]);

  const name = decodeEntities(product.name);
  const crumbCat = product.categories.map((c) => cats.find((x) => x.id === c.id)).find(Boolean);
  const variationAttributes = product.attributes
    .filter((a) => a.has_variations)
    .map((a) => ({ name: a.name, terms: a.terms.map((t) => ({ name: decodeEntities(t.name), slug: t.slug })) }));
  const initialSelection = isVariable ? defaultSelection(variationAttributes, product.variations, variationSummaries) : {};
  const details = product.description || product.short_description;
  // Stone / dimension / sizing fields from WordPress (empty ones are never sent).
  const productDetails = extractDetails(product);
  // Fixed specs: attributes that are not used for variations.
  const specs = product.attributes
    .filter((a) => !a.has_variations && a.terms.length)
    .map((a) => ({ name: decodeEntities(a.name), value: a.terms.map((t) => decodeEntities(t.name)).join(", ") }));

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Product",
    name,
    sku: product.sku || undefined,
    image: product.images.map((i) => i.src),
    description: decodeEntities(product.short_description.replace(/<[^>]+>/g, " ")).trim(),
    ...(reviews.length
      ? {
          aggregateRating: {
            "@type": "AggregateRating",
            ratingValue: (reviews.reduce((n, r) => n + r.rating, 0) / reviews.length).toFixed(1),
            reviewCount: reviews.length,
          },
        }
      : {}),
    offers: {
      "@type": "Offer",
      priceCurrency: product.prices.currency_code,
      price: (Number(product.prices.price) / 10 ** product.prices.currency_minor_unit).toFixed(product.prices.currency_minor_unit),
      availability: product.is_in_stock ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
    },
  };

  return (
    <div className="pdp-page">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />

      <div className="pdp">
        <div className="pdp-media">
          <Link href={crumbCat ? categoryPath(crumbCat, cats) : "/shop"} className="pdp-back">
            <span aria-hidden="true">←</span> Back to shop
          </Link>
          <Gallery images={product.images} videos={videos} name={name} />
        </div>

        <div className="pdp-side">
          {(neighbors.prev || neighbors.next) && (
            <nav className="pdp-nav" aria-label="More products">
              {neighbors.prev && (
                <Link href={productPath(neighbors.prev)} title={decodeEntities(neighbors.prev.name)}>
                  <span aria-hidden="true">‹</span> Previous
                </Link>
              )}
              {neighbors.next && (
                <Link href={productPath(neighbors.next)} title={decodeEntities(neighbors.next.name)}>
                  Next <span aria-hidden="true">›</span>
                </Link>
              )}
            </nav>
          )}
          <aside className="pdp-panel">
            <BuyBox
              productId={product.id}
              name={name}
              sku={product.sku}
              href={productPath(product)}
              image={product.images[0]?.thumbnail ?? product.images[0]?.src}
              fullImage={product.images[0]?.src}
              type={product.type}
              prices={product.prices}
              onSale={product.on_sale}
              inStock={product.is_in_stock}
              purchasable={product.is_purchasable}
              variationAttributes={variationAttributes}
              variations={product.variations}
              initialSelection={initialSelection}
            />

          </aside>
        </div>
      </div>

      <div className="container">
        <ProductTabs
          tabs={[
            ...(details ? [{ id: "description", label: "Description", content: <DescriptionPanel html={details} /> }] : []),
            ...(variationAttributes.length || specs.length || product.sku || Object.keys(productDetails).length
              ? [{ id: "specifications", label: "Specifications", content: <SpecsTable sku={product.sku} variantAttributes={variationAttributes} specs={specs} details={productDetails} /> }]
              : []),
            {
              id: "reviews",
              label: `Reviews (${reviews.length})`,
              content: <Reviews reviews={reviews} writeUrl={`${product.permalink}#reviews`} />,
            },
          ]}
        />

        {related.products.filter((p) => p.id !== product.id).length > 0 && (
          <section className="pdp-related">
            <h2>Related products</h2>
            <ProductGrid products={related.products.filter((p) => p.id !== product.id).slice(0, 4)} />
          </section>
        )}
      </div>
    </div>
  );
}
