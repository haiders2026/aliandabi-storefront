import Image from "next/image";
import Link from "next/link";
import { decodeEntities, formatMoney, productPath, type WooProduct } from "@/lib/woo";

/** Sale price in red first, then the regular price struck through (e.g. "$38 $78"). */
export function Price({ prices, onSale }: { prices: WooProduct["prices"]; onSale: boolean }) {
  const sale = onSale && Number(prices.regular_price) > Number(prices.price);
  return (
    <span className="price">
      {sale ? (
        <>
          <ins>
            <span className="sr-only">Sale price </span>
            {formatMoney(prices.price, prices)}
          </ins>{" "}
          <del>
            <span className="sr-only">Regular price </span>
            {formatMoney(prices.regular_price, prices)}
          </del>
        </>
      ) : (
        formatMoney(prices.price, prices)
      )}
    </span>
  );
}

function savePercent(prices: WooProduct["prices"]): number {
  const reg = Number(prices.regular_price);
  const now = Number(prices.price);
  return reg > now && reg > 0 ? Math.round(((reg - now) / reg) * 100) : 0;
}

export function ProductCard({ product, priority = false }: { product: WooProduct; priority?: boolean }) {
  const img = product.images[0];
  const save = savePercent(product.prices);
  return (
    <article className="card">
      <Link href={productPath(product)} className="card-media">
        {img ? (
          <Image
            src={img.src}
            alt={img.alt || decodeEntities(product.name)}
            width={600}
            height={600}
            sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw"
            priority={priority}
          />
        ) : (
          <div className="card-placeholder" />
        )}
      </Link>
      <div className="card-body">
        {product.on_sale && save > 0 && <p className="card-flag">Save {save}%</p>}
        <h3 className="card-title">
          <Link href={productPath(product)}>{decodeEntities(product.name)}</Link>
        </h3>
        <Price prices={product.prices} onSale={product.on_sale} />
        {product.is_in_stock === false && <p className="card-stock">Out of stock</p>}
      </div>
    </article>
  );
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
