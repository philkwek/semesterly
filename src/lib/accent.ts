// User-chosen accent colour.
//
// The user picks any hex colour; we derive light- and dark-mode accent tokens
// from it in OKLCH, clamping lightness so the accent keeps readable contrast
// (white text on it in light mode, graphite text on it in dark mode).
// `null` means "use the built-in signal orange" from globals.css.

export interface AccentPreset {
  /** Hex value stored in settings, or null for the default. */
  value: string | null;
  label: string;
  /** Swatch colour shown in the picker. */
  swatch: string;
}

export const ACCENT_PRESETS: AccentPreset[] = [
  { value: null, label: "Signal", swatch: "#e0641f" },
  { value: "#0a84ff", label: "Blue", swatch: "#0a84ff" },
  { value: "#5e5ce6", label: "Indigo", swatch: "#5e5ce6" },
  { value: "#bf5af2", label: "Purple", swatch: "#bf5af2" },
  { value: "#ff375f", label: "Pink", swatch: "#ff375f" },
  { value: "#30d158", label: "Green", swatch: "#30d158" },
  { value: "#40c8e0", label: "Teal", swatch: "#40c8e0" },
  { value: "#8e8e93", label: "Graphite", swatch: "#8e8e93" },
];

export const ACCENT_CSS_STORAGE_KEY = "semesterly:accent-css";
export const ACCENT_STYLE_ID = "semesterly-accent";

const HEX_RE = /^#[0-9a-f]{6}$/i;

/** Normalise a stored value: a 6-digit hex (lowercased) or null. */
export function normalizeAccent(value: unknown): string | null {
  return typeof value === "string" && HEX_RE.test(value) ? value.toLowerCase() : null;
}

export interface Oklch {
  l: number;
  c: number;
  h: number;
}

/** sRGB hex -> OKLCH (Björn Ottosson's OKLab). */
export function hexToOklch(hex: string): Oklch {
  const n = parseInt(hex.slice(1), 16);
  const toLinear = (v: number) => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  const r = toLinear((n >> 16) & 255);
  const g = toLinear((n >> 8) & 255);
  const b = toLinear(n & 255);

  const l_ = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m_ = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s_ = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);

  const L = 0.2104542553 * l_ + 0.793617785 * m_ - 0.0040720468 * s_;
  const A = 1.9779984951 * l_ - 2.428592205 * m_ + 0.4505937099 * s_;
  const B = 0.0259040371 * l_ + 0.7827717662 * m_ - 0.808675766 * s_;

  const c = Math.sqrt(A * A + B * B);
  let h = (Math.atan2(B, A) * 180) / Math.PI;
  if (h < 0) h += 360;
  return { l: L, c, h };
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const fmt = (v: number, digits = 3) => Number(v.toFixed(digits)).toString();

function oklch(l: number, c: number, h: number, alpha?: number): string {
  const base = `${fmt(l * 100, 1)}% ${fmt(c)} ${fmt(h, 1)}`;
  return alpha === undefined ? `oklch(${base})` : `oklch(${base} / ${alpha})`;
}

export interface AccentTokens {
  accent: string;
  accentFg: string;
  accentSoft: string;
}

/** Derive contrast-safe accent tokens for light and dark mode. */
export function accentTokens(hex: string): { light: AccentTokens; dark: AccentTokens } {
  const { l, c, h } = hexToOklch(hex);
  const chroma = Math.min(c, 0.2);

  const lightL = clamp(l, 0.4, 0.58);
  const darkL = clamp(l, 0.7, 0.84);

  return {
    light: {
      accent: oklch(lightL, chroma, h),
      accentFg: "oklch(99% 0.003 85)",
      accentSoft: oklch(lightL, chroma, h, 0.1),
    },
    dark: {
      accent: oklch(darkL, chroma, h),
      accentFg: oklch(0.17, Math.min(chroma, 0.03), h),
      accentSoft: oklch(darkL, chroma, h, 0.15),
    },
  };
}

function block(selector: string, t: AccentTokens): string {
  return `${selector}{--accent:${t.accent};--accent-fg:${t.accentFg};--accent-soft:${t.accentSoft};}`;
}

/**
 * CSS overriding the accent tokens. Selectors use `html[data-theme=…]` so they
 * outrank the `:root` / `[data-theme]` blocks in globals.css. Empty string for
 * the default accent.
 */
export function accentCss(hex: string | null): string {
  const value = normalizeAccent(hex);
  if (!value) return "";
  const { light, dark } = accentTokens(value);
  return block('html[data-theme="light"]', light) + block('html[data-theme="dark"]', dark);
}

/** Apply the accent to the live document and cache it for the pre-paint script. */
export function applyAccent(hex: string | null): void {
  if (typeof document === "undefined") return;
  const css = accentCss(hex);
  let style = document.getElementById(ACCENT_STYLE_ID) as HTMLStyleElement | null;
  if (css) {
    if (!style) {
      style = document.createElement("style");
      style.id = ACCENT_STYLE_ID;
      document.head.appendChild(style);
    }
    if (style.textContent !== css) style.textContent = css;
  } else if (style) {
    style.remove();
  }
  try {
    if (css) window.localStorage.setItem(ACCENT_CSS_STORAGE_KEY, css);
    else window.localStorage.removeItem(ACCENT_CSS_STORAGE_KEY);
  } catch {
    // localStorage unavailable; the accent still applies for this session.
  }
}
