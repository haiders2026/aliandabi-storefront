import Link from "next/link";
import { Countdown } from "@/components/Countdown";
import { decodeEntities, formatMoney, productPath, type Spotlight } from "@/lib/woo";

const FEATURES = [
  "Handcrafted Custom Designs",
  "Complimentary Insured Shipping",
  "IGI or GIA Certified Conflict-Free Diamonds",
  "Aliandabi Lifetime Warranty",
  "Ethically Sourced Precious Metals",
  "Personalized 1-on-1 Consultations",
];

function plainText(html: string, max = 260): string {
  const text = decodeEntities(html.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
  if (text.length <= max) return text;
  return `${text.slice(0, max).replace(/\s+\S*$/, "")}…`;
}

/** Home page "Weekly Spotlight": the product with a scheduled sale in WooCommerce, with a countdown to its end. */
export function WeeklySpotlight({ spotlight }: { spotlight: Spotlight }) {
  const { product, variation, saleToTs } = spotlight;
  const priced = variation ?? product;
  const m = priced.prices;
  const onSale = Number(m.regular_price) > Number(m.price);
  const image = variation?.images?.[0] ?? product.images?.[0];
  const description = plainText(product.short_description || product.description);
  const href = productPath(product);
  const name = decodeEntities(product.name);

  return (
    <section className="spotlight">
      <div className="container split">
        <Link href={href} className="spotlight-img">
          {image ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={image.src} alt={image.alt || name} loading="lazy" />
          ) : (
            <div className="card-placeholder" />
          )}
        </Link>
        <div>
          <p className="eyebrow">Limited Time Special</p>
          <h2>The Weekly Spotlight</h2>
          <p>Every week, we feature a masterfully crafted piece at an exclusive tier.</p>
          <h3 className="spotlight-name">{name}</h3>
          {description && <p>{description}</p>}
          <p className="price price-large">
            {onSale ? (
              <>
                <ins>{formatMoney(m.price, m)}</ins> <del>{formatMoney(m.regular_price, m)}</del>
              </>
            ) : (
              <span>{formatMoney(m.price, m)}</span>
            )}
          </p>
          <Countdown endsAt={saleToTs} />
          <Link href={href} className="btn btn-primary">
            View Now
          </Link>
          <ul className="ticks">
            {FEATURES.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
