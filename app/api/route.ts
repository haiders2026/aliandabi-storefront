import { revalidatePath, revalidateTag } from "next/cache";
import { NextResponse } from "next/server";
import { TAGS } from "@/lib/woo";

// Called by the WordPress plugin wordpress/aliandabi-revalidate.php whenever a product, its stock,
// a variation or a category changes, so the storefront shows the change right away instead of
// waiting for the 5-minute cache.
//
// POST /api/revalidate
//   header  x-revalidate-secret: REVALIDATE_SECRET   (or ?secret=... for older WooCommerce webhooks)
//   body    { "products": [{ "id": 123, "slug": "ring" }], "categories": true, "pages": true, "all": true }
//           Every field is optional. An empty body refreshes everything.
//
// Quick manual test in a browser:  /api/revalidate?secret=REVALIDATE_SECRET  (refreshes everything)

type Body = {
  products?: { id?: number | string; slug?: string }[];
  categories?: boolean;
  pages?: boolean;
  all?: boolean;
};

function authorized(req: Request): boolean {
  const expected = process.env.REVALIDATE_SECRET;
  if (!expected) return false;
  const given = req.headers.get("x-revalidate-secret") ?? new URL(req.url).searchParams.get("secret");
  return given === expected;
}

function refreshAll() {
  revalidateTag(TAGS.all);
  revalidatePath("/", "layout");
}

export async function POST(req: Request) {
  if (!authorized(req)) return NextResponse.json({ ok: false }, { status: 401 });

  let body: Body = {};
  try {
    body = (await req.json()) as Body;
  } catch {
    // No JSON body (for example a WooCommerce webhook ping): refresh everything.
  }

  const products = Array.isArray(body.products) ? body.products.slice(0, 200) : [];
  const nothingNamed = !products.length && !body.categories && !body.pages;

  if (body.all || nothingNamed) {
    refreshAll();
    return NextResponse.json({ ok: true, refreshed: "all", at: Date.now() });
  }

  const tags = new Set<string>();
  if (products.length) tags.add(TAGS.products); // lists, home page, search, related products, sitemap
  for (const p of products) {
    const id = Number(p.id);
    if (Number.isFinite(id) && id > 0) {
      tags.add(TAGS.productId(id));
      tags.add(TAGS.reviews(id));
    }
    if (typeof p.slug === "string" && p.slug) {
      tags.add(TAGS.productSlug(p.slug));
      try {
        const decoded = decodeURIComponent(p.slug);
        if (decoded !== p.slug) tags.add(TAGS.productSlug(decoded));
      } catch {
        // slug was not URL-encoded
      }
    }
  }
  if (body.categories) {
    tags.add(TAGS.categories);
    tags.add(TAGS.products); // category pages list products
  }
  if (body.pages) tags.add(TAGS.pages);

  for (const tag of tags) revalidateTag(tag);
  return NextResponse.json({ ok: true, refreshed: [...tags], at: Date.now() });
}

// Lets you test the secret from a browser address bar. Refreshes everything.
export async function GET(req: Request) {
  if (!authorized(req)) return NextResponse.json({ ok: false }, { status: 401 });
  refreshAll();
  return NextResponse.json({ ok: true, refreshed: "all", at: Date.now() });
}
