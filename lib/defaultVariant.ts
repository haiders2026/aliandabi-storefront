import type { VariationSummary, WooVariation } from "./woo";

type Attr = { name: string; terms: { name: string; slug: string }[] };

function same(a: string, b: string) {
  return a.toLowerCase() === b.toLowerCase();
}

const isMetal = (name: string) => /material|metal/i.test(name);
const isWeight = (name: string) => /carat|cts|gem.?weight|stone.?weight|weight/i.test(name);

// "0.50 ct", "1-1/2 ct", "1-50" (slug) -> a number for sorting; Infinity when there is none.
function weightOf(term: { name: string; slug: string } | undefined) {
  if (!term) return Infinity;
  const frac = term.name.match(/(\d+)\s*[- ]\s*(\d+)\/(\d+)/); // 1-1/2
  if (frac) return Number(frac[1]) + Number(frac[2]) / Number(frac[3]);
  const plainFrac = term.name.match(/^\s*(\d+)\/(\d+)/); // 3/4
  if (plainFrac) return Number(plainFrac[1]) / Number(plainFrac[2]);
  const n = term.name.match(/\d+(?:[.,]\d+)?/);
  if (n) return Number(n[0].replace(",", "."));
  const s = term.slug.match(/\d+(?:-\d+)?/);
  return s ? Number(s[0].replace("-", ".")) : Infinity;
}

/**
 * The options picked when a variable product page opens: the cheapest in-stock variation, and among
 * equally priced ones the smallest stone weight. Yellow gold stays the preferred metal when the
 * product offers it (the cheapest yellow-gold variation is used). Attributes a variation leaves as
 * "any" get the smallest weight / first term. Returns {} when nothing fits, so nothing is preselected.
 */
export function defaultSelection(attrs: Attr[], variations: WooVariation[], summaries: VariationSummary[]): Record<string, string> {
  if (!attrs.length || !variations.length) return {};
  const byId = new Map(summaries.map((s) => [s.id, s]));
  const weightAttr = attrs.find((a) => isWeight(a.name) && !isMetal(a.name));
  const metalAttr = attrs.find((a) => isMetal(a.name));
  const yellow = metalAttr?.terms.find((t) => /yellow/i.test(t.name) || /yellow/i.test(t.slug));

  const valueOf = (v: WooVariation, attr: Attr) => v.attributes.find((a) => same(a.name, attr.name))?.value ?? "";
  const termOf = (attr: Attr, slug: string) => attr.terms.find((t) => same(t.slug, slug));
  // Smallest weight a variation can have (an "any" weight means it can take the smallest term).
  const minWeight = (v: WooVariation) => {
    if (!weightAttr) return 0;
    const val = valueOf(v, weightAttr);
    if (val) return weightOf(termOf(weightAttr, val));
    return Math.min(...weightAttr.terms.map(weightOf));
  };
  const price = (v: WooVariation) => {
    const p = Number(byId.get(v.id)?.prices?.price);
    return Number.isFinite(p) && p > 0 ? p : Infinity;
  };

  let pool = variations.filter((v) => byId.get(v.id)?.is_in_stock !== false);
  if (!pool.length) pool = variations;
  if (metalAttr && yellow) {
    const ys = pool.filter((v) => {
      const val = valueOf(v, metalAttr);
      return !val || same(val, yellow.slug);
    });
    if (ys.length) pool = ys;
  }

  const best = [...pool].sort((a, b) => price(a) - price(b) || minWeight(a) - minWeight(b))[0];
  if (!best) return {};

  const pick: Record<string, string> = {};
  for (const attr of attrs) {
    const val = valueOf(best, attr);
    if (val) {
      pick[attr.name] = termOf(attr, val)?.slug ?? val;
    } else if (attr === metalAttr && yellow) {
      pick[attr.name] = yellow.slug;
    } else if (attr === weightAttr) {
      const sorted = [...attr.terms].sort((a, b) => weightOf(a) - weightOf(b));
      if (sorted[0]) pick[attr.name] = sorted[0].slug;
    } else if (attr.terms[0]) {
      pick[attr.name] = attr.terms[0].slug;
    }
  }
  return pick;
}
