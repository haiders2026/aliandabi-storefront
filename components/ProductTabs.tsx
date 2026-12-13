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

// Attributes about the stone (shape, carat, clarity...) go in the stone column; the rest (metal...) in the other.
const STONE_ATTR = /shape|stone|diamond|gem|carat|clarity|cut/i;

type Row = { key: string; label: string; value: string };

function SpecGroup({ title, rows }: { title: string; rows: Row[] }) {
  if (!rows.length) return null;
  return (
    <table className="pdp-spec-table">
      <tbody>
        <tr className="pdp-spec-group">
          <th colSpan={2}>{title}</th>
        </tr>
        {rows.map((r) => (
          <tr key={r.key}>
            <th>{r.label}</th>
            <td>{r.value}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

// The Specifications tab, in two columns on desktop (one under the other on phones):
//   left  = Stone Details: stone attributes (e.g. Shape) + the stone fields from WordPress
//   right = Metal Details (SKU + the other attributes), then Dimensions and Sizing.
// Variant attributes show the chosen value once picked, otherwise every option; it all follows the buy panel.
// Empty fields are left out, and so is a group whose fields are all empty.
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

  const attrRows: Row[] = [
    ...variantAttributes.map((a) => ({ key: `attr-${a.name}`, label: a.name, value: selection.chosen[a.name] ?? a.terms.map((t) => t.name).join(", ") })),
    ...specs.map((s) => ({ key: `spec-${s.name}`, label: s.name, value: s.value })),
  ].filter((r) => r.value.trim());

  const groupRows = (title: string): Row[] =>
    (DETAIL_GROUPS.find((g) => g.title === title)?.fields ?? [])
      .filter(([key]) => details[key]?.trim())
      .map(([key, label]) => ({ key, label, value: details[key] }));

  const stone = [...attrRows.filter((r) => STONE_ATTR.test(r.label)), ...groupRows("Stone Details")];
  const metal = [...(shownSku ? [{ key: "sku", label: "SKU", value: shownSku }] : []), ...attrRows.filter((r) => !STONE_ATTR.test(r.label))];
  const dimensions = groupRows("Dimensions");
  const sizing = groupRows("Sizing");
  const right = metal.length + dimensions.length + sizing.length > 0;

  return (
    <div className={`pdp-specs${stone.length && right ? " is-split" : ""}`}>
      {stone.length > 0 && (
        <div className="pdp-specs-col">
          <SpecGroup title="Stone Details" rows={stone} />
        </div>
      )}
      {right && (
        <div className="pdp-specs-col">
          <SpecGroup title="Metal Details" rows={metal} />
          <SpecGroup title="Dimensions" rows={dimensions} />
          <SpecGroup title="Sizing" rows={sizing} />
        </div>
      )}
    </div>
  );
}
