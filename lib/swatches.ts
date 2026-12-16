// Fill colors for metal swatches, matched on the term name or slug.
export const METAL_FILLS: [RegExp, string][] = [
  [/rose/i, "linear-gradient(135deg, #f6d3c4, #d99a83 55%, #b9735d)"],
  [/two.?tone/i, "linear-gradient(135deg, #f1f1f1 50%, #d8b25a 50%)"],
  [/white|platinum|silver/i, "linear-gradient(135deg, #ffffff, #d6d6d6 55%, #a9a9a9)"], // before "gold", so "White Gold" is white
  [/yellow|gold/i, "linear-gradient(135deg, #f3dc7a, #c9a227 50%, #9c7a12)"],
  [/black/i, "linear-gradient(135deg, #555, #222)"],
];

