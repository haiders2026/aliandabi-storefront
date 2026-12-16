"use client";

import { createContext, useContext, useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { SORTS, activeCount, filterHref, type Facets, type FilterState, type SortKey } from "@/lib/filters";
import { METAL_FILLS } from "@/lib/swatches";
import { ShapeIcon } from "./ShapeIcon";

// Filters live in the URL. Every change navigates to the new URL inside a transition, so the server
// renders the filtered products while the current grid stays on screen (dimmed) until they arrive.

const PendingCtx = createContext<{ pending: boolean; go: (href: string) => void }>({ pending: false, go: () => {} });

export function ListingProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const go = (href: string) => start(() => router.push(href, { scroll: false }));
  return <PendingCtx.Provider value={{ pending, go }}>{children}</PendingCtx.Provider>;
}

export function ListingResults({ children }: { children: ReactNode }) {
  const { pending } = useContext(PendingCtx);
  return (
    <div className={`listing-results${pending ? " is-pending" : ""}`} aria-busy={pending}>
      {children}
    </div>
  );
}

type Props = { basePath: string; extra: Record<string, string>; state: FilterState; facets: Facets; total: number };

const BAR_ATTRIBUTES = 4; // attribute menus shown in the row on desktop; the rest are under "All filters"

const toggle = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
const money = (n: number, symbol: string) => `${symbol}${n.toLocaleString("en-US")}`;

function Chevron() {
  return (
    <svg className="fb-chev" viewBox="0 0 12 12" width="12" height="12" aria-hidden="true">
      <path d="M2.5 4.5 6 8l3.5-3.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function SlidersIcon() {
  return (
    <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
      <path d="M3 5h8M15 5h2M3 10h2M9 10h8M3 15h10M17 15h0" />
      <circle cx="13" cy="5" r="2" />
      <circle cx="7" cy="10" r="2" />
      <circle cx="15" cy="15" r="2" />
    </svg>
  );
}

function SortIcon() {
  return (
    <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M6 4v12M3 13l3 3 3-3M14 16V4M11 7l3-3 3 3" />
    </svg>
  );
}

/** A small picture for a value where it helps: the cut for shapes, a metal dot for metal colours. */
function TermIcon({ label, slug, name }: { label: string; slug: string; name: string }) {
  if (/shape/i.test(label)) {
    return (
      <span className="fb-term-icon">
        <ShapeIcon shape={slug || name} />
      </span>
    );
  }
  if (/colou?r|metal/i.test(label) && !/diamond|gem/i.test(label)) {
    const fill = METAL_FILLS.find(([re]) => re.test(name) || re.test(slug))?.[1];
    if (fill) return <span className="fb-dot" style={{ background: fill }} />;
  }
  return null;
}

function OptionList({
  label,
  terms,
  selected,
  onToggle,
}: {
  label: string;
  terms: { value: string; name: string; count?: number; slug?: string }[];
  selected: string[];
  onToggle: (v: string) => void;
}) {
  return (
    <ul className="fb-options" role="group" aria-label={label}>
      {terms.map((t) => (
        <li key={t.value}>
          <label className="fb-option">
            <input type="checkbox" checked={selected.includes(t.value)} onChange={() => onToggle(t.value)} />
            <span className="fb-box" aria-hidden="true" />
            <TermIcon label={label} slug={t.slug ?? ""} name={t.name} />
            <span className="fb-name">{t.name}</span>
            {t.count !== undefined && <span className="fb-count">{t.count}</span>}
          </label>
        </li>
      ))}
    </ul>
  );
}

const PRICE_STEPS = [0, 250, 500, 1000, 2500, 5000, 10000];

function PriceForm({ state, price, onApply }: { state: FilterState; price: NonNullable<Facets["price"]>; onApply: (min?: number, max?: number) => void }) {
  const [min, setMin] = useState(state.min !== undefined ? String(state.min) : "");
  const [max, setMax] = useState(state.max !== undefined ? String(state.max) : "");
  useEffect(() => {
    setMin(state.min !== undefined ? String(state.min) : "");
    setMax(state.max !== undefined ? String(state.max) : "");
  }, [state.min, state.max]);

  // Quick ranges that overlap this page's prices.
  const presets: { min?: number; max?: number; label: string }[] = [];
  for (let i = 0; i < PRICE_STEPS.length; i++) {
    const lo = PRICE_STEPS[i];
    const hi = PRICE_STEPS[i + 1];
    if (hi !== undefined && (hi <= price.min || lo >= price.max)) continue;
    if (hi === undefined && lo >= price.max) continue;
    presets.push(
      lo === 0
        ? { max: hi, label: `Under ${money(hi, price.symbol)}` }
        : hi === undefined
          ? { min: lo, label: `${money(lo, price.symbol)} and above` }
          : { min: lo, max: hi, label: `${money(lo, price.symbol)} – ${money(hi, price.symbol)}` },
    );
  }

  const parse = (v: string) => {
    const n = Number.parseFloat(v.replace(/[^\d.]/g, ""));
    return Number.isFinite(n) && n >= 0 ? n : undefined;
  };

  return (
    <form
      className="fb-price"
      onSubmit={(e) => {
        e.preventDefault();
        let lo = parse(min);
        let hi = parse(max);
        if (lo !== undefined && hi !== undefined && lo > hi) [lo, hi] = [hi, lo];
        onApply(lo, hi);
      }}
    >
      <ul className="fb-presets">
        {presets.map((p) => {
          const on = state.min === p.min && state.max === p.max;
          return (
            <li key={p.label}>
              <button type="button" className={`fb-preset${on ? " is-on" : ""}`} aria-pressed={on} onClick={() => (on ? onApply() : onApply(p.min, p.max))}>
                {p.label}
              </button>
            </li>
          );
        })}
      </ul>
      <div className="fb-price-inputs">
        <label>
          <span>Min</span>
          <span className="fb-money">
            <i>{price.symbol}</i>
            <input inputMode="numeric" placeholder={String(price.min)} value={min} onChange={(e) => setMin(e.target.value)} aria-label="Minimum price" />
          </span>
        </label>
        <span className="fb-dash" aria-hidden="true">–</span>
        <label>
          <span>Max</span>
          <span className="fb-money">
            <i>{price.symbol}</i>
            <input inputMode="numeric" placeholder={String(price.max)} value={max} onChange={(e) => setMax(e.target.value)} aria-label="Maximum price" />
          </span>
        </label>
      </div>
      <button type="submit" className="fb-apply">
        Apply
      </button>
    </form>
  );
}

export function FilterBar({ basePath, extra, state, facets, total }: Props) {
  const { go, pending } = useContext(PendingCtx);
  const [open, setOpen] = useState<string | null>(null); // which dropdown is open
  const [drawer, setDrawer] = useState(false);
  const barRef = useRef<HTMLDivElement>(null);

  const apply = (next: Partial<FilterState>) => go(filterHref(basePath, { ...state, ...next, page: 1 }, extra));
  const setAttr = (taxonomy: string, slugs: string[]) => {
    const attrs = { ...state.attrs };
    if (slugs.length) attrs[taxonomy] = slugs;
    else delete attrs[taxonomy];
    apply({ attrs });
  };
  const clearAll = () => apply({ attrs: {}, min: undefined, max: undefined, stock: [] });

  // Close an open dropdown on an outside click or Escape.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (barRef.current && !barRef.current.contains(e.target as Node)) setOpen(null);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(null);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  // The drawer locks page scroll while it is open.
  useEffect(() => {
    if (!drawer) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setDrawer(false);
    document.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      document.removeEventListener("keydown", onKey);
    };
  }, [drawer]);

  const n = activeCount(state);
  const hasPrice = state.min !== undefined || state.max !== undefined;
  const priceLabel = (sym: string) =>
    state.min !== undefined && state.max !== undefined
      ? `${money(state.min, sym)} – ${money(state.max, sym)}`
      : state.min !== undefined
        ? `${money(state.min, sym)}+`
        : `Under ${money(state.max ?? 0, sym)}`;
  const symbol = facets.price?.symbol ?? "$";

  // Removable chips for everything that is switched on.
  const chips: { key: string; label: string; remove: () => void }[] = [];
  for (const f of facets.attributes) {
    for (const slug of state.attrs[f.taxonomy] ?? []) {
      const name = f.terms.find((t) => t.slug === slug)?.name ?? slug;
      chips.push({ key: `${f.taxonomy}:${slug}`, label: name, remove: () => setAttr(f.taxonomy, (state.attrs[f.taxonomy] ?? []).filter((s) => s !== slug)) });
    }
  }
  if (hasPrice) chips.push({ key: "price", label: priceLabel(symbol), remove: () => apply({ min: undefined, max: undefined }) });
  for (const s of state.stock) {
    chips.push({ key: `stock:${s}`, label: facets.stock.find((x) => x.status === s)?.label ?? s, remove: () => apply({ stock: state.stock.filter((x) => x !== s) }) });
  }

  // One description per filter, used by both the dropdown row and the drawer.
  const sections: { id: string; label: string; summary?: string; active: boolean; body: ReactNode }[] = [
    ...facets.attributes.map((f) => {
      const sel = state.attrs[f.taxonomy] ?? [];
      return {
        id: f.taxonomy,
        label: f.label,
        summary: sel.length === 1 ? f.terms.find((t) => t.slug === sel[0])?.name : sel.length > 1 ? `${sel.length} selected` : undefined,
        active: sel.length > 0,
        body: (
          <OptionList
            label={f.label}
            terms={f.terms.map((t) => ({ value: t.slug, slug: t.slug, name: t.name, count: t.count }))}
            selected={sel}
            onToggle={(v) => setAttr(f.taxonomy, toggle(sel, v))}
          />
        ),
      };
    }),
    ...(facets.price
      ? [
          {
            id: "price",
            label: "Price",
            summary: hasPrice ? priceLabel(symbol) : undefined,
            active: hasPrice,
            body: <PriceForm state={state} price={facets.price} onApply={(min, max) => apply({ min, max })} />,
          },
        ]
      : []),
    ...(facets.stock.length
      ? [
          {
            id: "stock",
            label: "Availability",
            summary: state.stock.length === 1 ? facets.stock.find((s) => s.status === state.stock[0])?.label : state.stock.length > 1 ? `${state.stock.length} selected` : undefined,
            active: state.stock.length > 0,
            body: (
              <OptionList
                label="Availability"
                terms={facets.stock.map((s) => ({ value: s.status, name: s.label, count: s.count }))}
                selected={state.stock}
                onToggle={(v) => apply({ stock: toggle(state.stock, v) })}
              />
            ),
          },
        ]
      : []),
  ];

  const attrSections = sections.filter((s) => s.id.startsWith("pa_"));
  const barSections = [...attrSections.slice(0, BAR_ATTRIBUTES), ...sections.filter((s) => !s.id.startsWith("pa_"))];

  const sortList = (
    <ul className="fb-sorts" role="listbox" aria-label="Sort by">
      {(Object.keys(SORTS) as SortKey[]).map((k) => (
        <li key={k}>
          <button
            type="button"
            role="option"
            aria-selected={state.sort === k}
            className={`fb-sort${state.sort === k ? " is-on" : ""}`}
            onClick={() => {
              setOpen(null);
              go(filterHref(basePath, { ...state, sort: k, page: 1 }, extra));
            }}
          >
            {SORTS[k].label}
          </button>
        </li>
      ))}
    </ul>
  );

  return (
    <div className="fb" ref={barRef}>
      <div className="fb-row">
        <button type="button" className={`fb-btn fb-all${n ? " is-active" : ""}`} onClick={() => { setOpen(null); setDrawer(true); }}>
          <SlidersIcon />
          <span>Filter</span>
          {n > 0 && <span className="fb-badge">{n}</span>}
        </button>

        <div className="fb-drop">
          <button
            type="button"
            className={`fb-btn${state.sort !== "newest" ? " is-active" : ""}`}
            aria-expanded={open === "sort"}
            aria-label={`Sort by: ${SORTS[state.sort].label}`}
            onClick={() => setOpen(open === "sort" ? null : "sort")}
          >
            <SortIcon />
            <span className="fb-sort-label">{SORTS[state.sort].label}</span>
            <Chevron />
          </button>
          {open === "sort" && <div className="fb-pop fb-pop-sort">{sortList}</div>}
        </div>

        {barSections.map((s) => (
          <div key={s.id} className="fb-drop fb-desktop">
            <button type="button" className={`fb-btn${s.active ? " is-active" : ""}`} aria-expanded={open === s.id} onClick={() => setOpen(open === s.id ? null : s.id)}>
              <span>
                {s.label}
                {s.summary ? ":" : ""}
              </span>
              {s.summary && <span className="fb-summary">{s.summary}</span>}
              <Chevron />
            </button>
            {open === s.id && (
              <div className="fb-pop">
                <div className="fb-pop-head">
                  <b>{s.label}</b>
                  {s.active && (
                    <button type="button" className="fb-link" onClick={() => (s.id === "price" ? apply({ min: undefined, max: undefined }) : s.id === "stock" ? apply({ stock: [] }) : setAttr(s.id, []))}>
                      Clear
                    </button>
                  )}
                </div>
                {s.body}
              </div>
            )}
          </div>
        ))}

        <span className="fb-total" aria-live="polite">
          {pending ? "Updating…" : `${total} ${total === 1 ? "piece" : "pieces"}`}
        </span>
      </div>

      {chips.length > 0 && (
        <div className="fb-chips">
          {chips.map((c) => (
            <button key={c.key} type="button" className="fb-chip" onClick={c.remove} aria-label={`Remove filter ${c.label}`}>
              {c.label}
              <span aria-hidden="true">×</span>
            </button>
          ))}
          <button type="button" className="fb-link" onClick={clearAll}>
            Clear all
          </button>
        </div>
      )}

      <div className={`fb-drawer${drawer ? " is-open" : ""}`} aria-hidden={!drawer} inert={!drawer}>
        <div className="fb-scrim" onClick={() => setDrawer(false)} />
        <aside className="fb-panel" role="dialog" aria-modal="true" aria-label="Filters">
          <header className="fb-panel-head">
            <h2>Filter &amp; sort</h2>
            <button type="button" className="fb-close" onClick={() => setDrawer(false)} aria-label="Close filters">
              ×
            </button>
          </header>
          <div className="fb-panel-body">
            <details className="fb-section">
              <summary>
                <span>Sort by</span>
                <span className="fb-summary">{SORTS[state.sort].label}</span>
                <Chevron />
              </summary>
              {sortList}
            </details>
            {sections.map((s) => (
              <details key={s.id} className="fb-section" open={s.active || undefined}>
                <summary>
                  <span>{s.label}</span>
                  {s.summary && <span className="fb-summary">{s.summary}</span>}
                  <Chevron />
                </summary>
                {s.body}
              </details>
            ))}
          </div>
          <footer className="fb-panel-foot">
            <button type="button" className="fb-clear" onClick={clearAll} disabled={!n}>
              Clear all
            </button>
            <button type="button" className="fb-show" onClick={() => setDrawer(false)}>
              {pending ? "Updating…" : `Show ${total} ${total === 1 ? "result" : "results"}`}
            </button>
          </footer>
        </aside>
      </div>
    </div>
  );
}
