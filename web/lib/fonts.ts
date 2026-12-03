import { Mountains_of_Christmas } from "next/font/google"

/** Festive display font, only for the Christmas section title. */
export const christmasFont = Mountains_of_Christmas({
  weight: ["700"],
  subsets: ["latin"],
  display: "swap",
  // next/font has no fallback metrics for this font (build warning otherwise)
  adjustFontFallback: false,
})
