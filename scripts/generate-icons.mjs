// Generates every app icon from one design: the Graphite brand mark
// (a graphite ink tile with a signal-orange cursor bar, as in the sidebar).
//
//   node scripts/generate-icons.mjs
//
// Outputs:
//   src/app/icon.svg           SVG favicon / "any" manifest icon (rounded tile)
//   src/app/favicon.ico        16/32/48 px fallback favicon
//   src/app/apple-icon.png     180 px iOS home-screen icon (full bleed; iOS rounds it)
//   public/icons/icon-192.png  manifest icon
//   public/icons/icon-512.png  manifest icon
//   public/icons/maskable-512.png  Android adaptive icon (mark inside the safe zone)
//
// Uses `sharp`, which Next.js installs for image optimisation.

import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

const ROOT = path.resolve(import.meta.dirname, "..");

// Graphite tokens (see src/app/globals.css / design.md), as sRGB hex.
const INK = "#1a1814"; // --ink, oklch(21% 0.008 85)
const SIGNAL = "#f58028"; // dark-mode accent, oklch(72% 0.17 52) — reads best on ink

/**
 * @param {object} o
 * @param {number} o.radius  corner radius as a fraction of the size (0 = full bleed square)
 * @param {number} o.pad     inset of the cursor bar from the bottom-left corner, fraction of size
 * @param {number} o.barW    bar width, fraction of size
 * @param {number} o.barH    bar height, fraction of size
 */
function markSvg({ radius, pad, barW, barH }) {
  const S = 1024;
  const r = Math.round(S * radius);
  const w = Math.round(S * barW);
  const h = Math.round(S * barH);
  const x = Math.round(S * pad);
  const y = S - Math.round(S * pad) - h;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${S} ${S}">
  <rect width="${S}" height="${S}" rx="${r}" fill="${INK}"/>
  <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${Math.round(h / 2)}" fill="${SIGNAL}"/>
</svg>
`;
}

// Same proportions as the in-app BrandMark (28px tile, 6px inset, 9x3 bar).
const standard = { radius: 0.2857, pad: 0.2143, barW: 0.3214, barH: 0.1071 };
// Small favicons: chunkier bar so it survives 16px.
const tiny = { radius: 0.22, pad: 0.19, barW: 0.42, barH: 0.16 };
// Full-bleed for iOS (it applies its own mask).
const apple = { ...standard, radius: 0 };
// Maskable: keep the bar inside the 80% safe-zone circle.
const maskable = { radius: 0, pad: 0.29, barW: 0.3, barH: 0.1 };

async function png(svg, size) {
  return sharp(Buffer.from(svg)).resize(size, size).png().toBuffer();
}

/** Minimal ICO container holding PNG images. */
function ico(images) {
  const header = Buffer.alloc(6 + images.length * 16);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  let offset = header.length;
  images.forEach(({ size, data }, i) => {
    const e = 6 + i * 16;
    header.writeUInt8(size >= 256 ? 0 : size, e);
    header.writeUInt8(size >= 256 ? 0 : size, e + 1);
    header.writeUInt8(0, e + 2);
    header.writeUInt8(0, e + 3);
    header.writeUInt16LE(1, e + 4);
    header.writeUInt16LE(32, e + 6);
    header.writeUInt32LE(data.length, e + 8);
    header.writeUInt32LE(offset, e + 12);
    offset += data.length;
  });
  return Buffer.concat([header, ...images.map((im) => im.data)]);
}

async function main() {
  const out = (p) => path.join(ROOT, p);
  await mkdir(out("public/icons"), { recursive: true });

  const standardSvg = markSvg(standard);
  await writeFile(out("src/app/icon.svg"), standardSvg);

  const tinySvg = markSvg(tiny);
  const icoImages = await Promise.all(
    [16, 32, 48].map(async (size) => ({ size, data: await png(size <= 32 ? tinySvg : standardSvg, size) })),
  );
  await writeFile(out("src/app/favicon.ico"), ico(icoImages));

  await writeFile(out("src/app/apple-icon.png"), await png(markSvg(apple), 180));
  await writeFile(out("public/icons/icon-192.png"), await png(standardSvg, 192));
  await writeFile(out("public/icons/icon-512.png"), await png(standardSvg, 512));
  await writeFile(out("public/icons/maskable-512.png"), await png(markSvg(maskable), 512));

  console.log("Icons written.");
}

await main();
