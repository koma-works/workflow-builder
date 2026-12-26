// The variable names are used in app/globals.css. Change the fonts, keep the names.
import {
  Barlow as createSans,
  Barlow_Semi_Condensed as createDisplay,
  JetBrains_Mono as createMono,
} from "next/font/google";

export const sans = createSans({
  variable: "--font-brand-sans",
  subsets: ["latin", "latin-ext"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
});

export const display = createDisplay({
  variable: "--font-brand-display",
  subsets: ["latin", "latin-ext"],
  weight: ["600"],
  display: "swap",
});

export const mono = createMono({
  variable: "--font-brand-mono",
  subsets: ["latin", "latin-ext"],
  weight: "variable",
  display: "swap",
});
