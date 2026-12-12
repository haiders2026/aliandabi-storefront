"use client";

import { useEffect, useState, type ReactNode } from "react";
import { DETAIL_GROUPS, type Details, type VariantInfo } from "@/lib/productDetails";

export type Tab = { id: string; label: string; content: ReactNode };

// Description / Specifications / Reviews tabs under the product gallery.
// A link to "#reviews" (or "#specifications") opens that tab.
export function ProductTabs({ tabs }: { tabs: Tab[] }) {
  const [active, setActive] = useState(tabs[0]?.id);

  useEffect(() => {
    function fromHash() {
      const id = window.location.hash.slice(1);
      if (tabs.some((t) => t.id === id)) setActive(id);
    }
    fromHash();
    window.addEventListener("hashchange", fromHash);
    return () => window.removeEventListener("hashchange", fromHash);
  }, [tabs]);

  if (!tabs.length) return null;

  return (
    <section className="pdp-tabs">
      <div className="pdp-tablist" role="tablist">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            id={`tab-${t.id}`}
            aria-selected={active === t.id}
            aria-controls={`panel-${t.id}`}
            className={active === t.id ? "is-on" : ""}
            onClick={() => setActive(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>
      {tabs.map((t) => (
        <div key={t.id} id={`panel-${t.id}`} role="tabpanel" aria-labelledby={`tab-${t.id}`} hidden={active !== t.id} className="pdp-tabpanel">
          {t.content}
        </div>
      ))}
    </section>
  );
}

type SpecRow = { name: string; value: string };
type VariantAttr = { name: string; terms: { name: string; slug: string }[] };
type Selection = { chosen: Record<string, string>; sku?: string; variant?: VariantInfo | null };

// What has been chosen in the buy panel (BuyBox sends "aa:selection").
function useSelection(): Selection {
  const [selection, setSelection] = useState<Selection>({ chosen: {} });
  useEffect(() => {
    function onSelection(e: Event) {
      setSelection((e as CustomEvent<Selection>).detail ?? { chosen: {} });
    }
    window.addEventListener("aa:selection", onSelection);
    return () => window.removeEventListener("aa:selection", onSelection);
  }, []);
  return selection;
}

// The Description tab: the chosen variation's "Variant Description" when it has one, otherwise the product's.
export function DescriptionPanel({ html }: { html: string }) {
  const { variant } = useSelection();
  return <div className="prose" dangerouslySetInnerHTML={{ __html: variant?.description || html }} />;
}

// The Specifications table: the variant attributes (the chosen value once picked, otherwise every option),
// then the fixed specs, then Stone Details / Dimensions / Sizing. It follows the choices made in the buy panel.
// Empty detail fields are left out, and so is a group whose fields are all empty.
export function SpecsTable({
  sku,
  variantAttributes,
  specs,
  details: productDetails = {},
}: {
  sku?: string;
  variantAttributes: VariantAttr[];
  specs: SpecRow[];
  details?: Details;
}) {
  const selection = useSelection();
  const shownSku = selection.sku || sku;
  const details = selection.variant?.details ?? productDetails;
  const groups = DETAIL_GROUPS.map((g) => ({ ...g, rows: g.fields.filter(([key]) => details[key]?.trim()) })).filter((g) => g.rows.length);

  return (
    <table className="pdp-spec-table">
      <tbody>
        {shownSku && (
          <tr>
            <th>SKU</th>
            <td>{shownSku}</td>
          </tr>
        )}
        {variantAttributes.map((a) => (
          <tr key={a.name}>
            <th>{a.name}</th>
            <td>{selection.chosen[a.name] ?? a.terms.map((t) => t.name).join(", ")}</td>
          </tr>
        ))}
        {specs.map((s) => (
          <tr key={s.name}>
            <th>{s.name}</th>
            <td>{s.value}</td>
          </tr>
        ))}
      </tbody>
      {groups.map((g) => (
        <tbody key={g.title}>
          <tr className="pdp-spec-group">
            <th colSpan={2}>{g.title}</th>
          </tr>
          {g.rows.map(([key, label]) => (
            <tr key={key}>
              <th>{label}</th>
              <td>{details[key]}</td>
            </tr>
          ))}
        </tbody>
      ))}
    </table>
  );
}
