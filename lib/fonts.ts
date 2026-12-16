import { Cormorant_Garamond, Marcellus, Poppins } from "next/font/google";

// Shop fonts (product page and cart): a light serif for titles and numbers, a geometric sans for the small caps labels.
export const serif = Marcellus({ subsets: ["latin"], weight: "400", display: "swap", variable: "--pdp-serif" });
export const sans = Poppins({ subsets: ["latin"], weight: ["400", "500", "600"], display: "swap", variable: "--pdp-sans" });
// Product titles: a refined, high-contrast serif that suits fine jewellery.
export const display = Cormorant_Garamond({ subsets: ["latin"], weight: ["500", "600"], display: "swap", variable: "--pdp-display" });
