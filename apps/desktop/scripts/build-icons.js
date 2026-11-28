// Generates every icon the desktop app ships from the drawings below, so a
// change to the mark is one edit here followed by `pnpm build-icons`.
// Outputs are committed: build/ is read by electron-builder at packaging
// time, assets/tray/ is loaded by the running app.
//
// The geometry is the web app's mark (apps/web/src/app/icon.svg): a plate
// seen face-on with the 1 where the bar goes through, on a 32-unit grid.
import { execFileSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";

const root = path.join(import.meta.dirname, "..");
const build = path.join(root, "build");
const tray = path.join(root, "assets/tray");

const TILE = "#1b1b1b";
const RIM = "#ebebeb";
const ACCENT = "#e5793e";

/** The full drawing, for 32 px and up. `inset` leaves the margin macOS expects around the tile. */
const icon = (inset = 0) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-inset} ${-inset} ${32 + 2 * inset} ${32 + 2 * inset}">
  <rect width="32" height="32" rx="7.2" fill="${TILE}"/>
  <circle cx="16" cy="16" r="10.5" fill="none" stroke="${RIM}" stroke-width="3"/>
  <path d="M12.75 12.5L16.75 10v12.5" fill="none" stroke="${ACCENT}" stroke-width="2.75"/>
</svg>`;

/** A heavier redraw for 16 to 24 px, where the full drawing's strokes go soft. */
const iconSmall = (inset = 0) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-inset} ${-inset} ${32 + 2 * inset} ${32 + 2 * inset}">
  <rect width="32" height="32" rx="6" fill="${TILE}"/>
  <circle cx="16" cy="16" r="10" fill="none" stroke="${RIM}" stroke-width="4"/>
  <path d="M12.3 12.7L17 9.7v13.1" fill="none" stroke="${ACCENT}" stroke-width="3.7"/>
</svg>`;

/** Menu bar glyphs: the mark without its tile, black on transparent, so macOS can tint them. */
const one = `<path d="M6.2 6.1L8.45 4.7v6.9" fill="none" stroke="#000" stroke-width="1.6"/>`;
const ring = (extra = "") => `<circle cx="8" cy="8" r="5.9" fill="none" stroke="#000" stroke-width="1.8" ${extra}/>`;
const glyph = (body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16">${body}</svg>`;
const glyphs = {
  running: glyph(ring() + one),
  starting: glyph(ring(`stroke-dasharray="26.4 10.67" transform="rotate(-70 8 8)"`) + one),
  attention: glyph(ring(`stroke-dasharray="29.5 7.57" transform="rotate(-30 8 8)"`) + one + `<circle cx="13" cy="3" r="2.5"/>`),
};

/**
 * Disk image background. Finder draws the two icons and their labels (in
 * black, in light mode, hence the light ground); this supplies the bar they
 * sit on, the arrow, and the wording.
 */
const dmgBackground = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 660 400">
  <rect width="660" height="400" fill="#e8e8e7"/>
  <svg x="36" y="32" width="26" height="26" viewBox="0 0 32 32">
    <rect width="32" height="32" rx="7.2" fill="${TILE}"/>
    <circle cx="16" cy="16" r="10.5" fill="none" stroke="${RIM}" stroke-width="3"/>
    <path d="M12.75 12.5L16.75 10v12.5" fill="none" stroke="${ACCENT}" stroke-width="2.75"/>
  </svg>
  <text x="72" y="51" font-family="Helvetica Neue, Helvetica, Arial, sans-serif" font-size="17" font-weight="bold" fill="#161616">1stplate</text>
  <line x1="60" y1="196" x2="600" y2="196" stroke="#161616" stroke-width="3"/>
  <rect x="52" y="186" width="10" height="20" rx="2" fill="#161616"/>
  <rect x="598" y="186" width="10" height="20" rx="2" fill="#161616"/>
  <path d="M319 180l22 16-22 16" fill="none" stroke="#b4501b" stroke-width="4"/>
  <text x="36" y="366" font-family="Menlo, Courier New, monospace" font-size="12" fill="#5e5e5e">Drag 1stplate onto Applications. Your data stays on this computer.</text>
</svg>`;

/** Rasterise at the density that makes the drawing's own width land on `size` pixels. */
function png(svg, size, height = size) {
  const width = Number(/viewBox="[-\d.]+ [-\d.]+ ([\d.]+)/.exec(svg)[1]);
  return sharp(Buffer.from(svg), { density: Math.max(72, Math.ceil((72 * size) / width)) })
    .resize(size, height)
    .png()
    .toBuffer();
}
const drawing = (size, inset) => (size <= 24 ? iconSmall(inset) : icon(inset));

/** A Windows .ico: 32-bit bitmaps for the small sizes, PNG for 256, which is what Windows and NSIS expect. */
async function ico(sizes) {
  const images = await Promise.all(
    sizes.map(async (size) => {
      if (size >= 256) return png(drawing(size, 0), size);
      const rgba = await sharp(await png(drawing(size, 0), size)).ensureAlpha().raw().toBuffer();
      const header = Buffer.alloc(40);
      header.writeUInt32LE(40, 0);
      header.writeInt32LE(size, 4);
      header.writeInt32LE(size * 2, 8); // colour rows plus the mask
      header.writeUInt16LE(1, 12);
      header.writeUInt16LE(32, 14);
      const pixels = Buffer.alloc(size * size * 4);
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const from = ((size - 1 - y) * size + x) * 4; // bitmaps are stored bottom row first
          const to = (y * size + x) * 4;
          pixels[to] = rgba[from + 2];
          pixels[to + 1] = rgba[from + 1];
          pixels[to + 2] = rgba[from];
          pixels[to + 3] = rgba[from + 3];
        }
      }
      const mask = Buffer.alloc(Math.ceil(size / 32) * 4 * size); // all zero: alpha decides
      return Buffer.concat([header, pixels, mask]);
    }),
  );
  const dir = Buffer.alloc(6 + 16 * sizes.length);
  dir.writeUInt16LE(1, 2);
  dir.writeUInt16LE(sizes.length, 4);
  let offset = dir.length;
  sizes.forEach((size, i) => {
    const entry = 6 + 16 * i;
    dir.writeUInt8(size >= 256 ? 0 : size, entry);
    dir.writeUInt8(size >= 256 ? 0 : size, entry + 1);
    dir.writeUInt16LE(1, entry + 4);
    dir.writeUInt16LE(32, entry + 6);
    dir.writeUInt32LE(images[i].length, entry + 8);
    dir.writeUInt32LE(offset, entry + 12);
    offset += images[i].length;
  });
  return Buffer.concat([dir, ...images]);
}

rmSync(build, { recursive: true, force: true });
rmSync(tray, { recursive: true, force: true });
mkdirSync(path.join(build, "icons"), { recursive: true });
mkdirSync(tray, { recursive: true });

// Windows: app, installer and tray.
writeFileSync(path.join(build, "icon.ico"), await ico([16, 24, 32, 48, 64, 256]));
writeFileSync(path.join(tray, "tray.ico"), await ico([16, 24, 32]));

// Linux: app icon sizes, and the tray.
for (const size of [16, 32, 48, 64, 128, 256, 512]) {
  writeFileSync(path.join(build, "icons", `${size}x${size}.png`), await png(drawing(size, 0), size));
}
writeFileSync(path.join(tray, "tray.png"), await png(iconSmall(0), 24));

// macOS menu bar: "Template" in the name tells Electron to let the system tint it.
for (const [state, svg] of Object.entries(glyphs)) {
  writeFileSync(path.join(tray, `${state}Template.png`), await png(svg, 16));
  writeFileSync(path.join(tray, `${state}Template@2x.png`), await png(svg, 32));
}

// macOS disk image.
writeFileSync(path.join(build, "background.png"), await png(dmgBackground, 660, 400));
writeFileSync(path.join(build, "background@2x.png"), await png(dmgBackground, 1320, 800));

// macOS app icon. The tile fills 824 of 1024 px, leaving the standard margin.
// iconutil ships with macOS; elsewhere the committed icon.icns is kept.
if (process.platform === "darwin") {
  const inset = (32 * (1024 - 824)) / 824 / 2;
  const iconset = path.join(build, "icon.iconset");
  mkdirSync(iconset);
  for (const points of [16, 32, 128, 256, 512]) {
    writeFileSync(path.join(iconset, `icon_${points}x${points}.png`), await png(drawing(points, inset), points));
    writeFileSync(path.join(iconset, `icon_${points}x${points}@2x.png`), await png(drawing(points * 2, inset), points * 2));
  }
  execFileSync("iconutil", ["--convert", "icns", "--output", path.join(build, "icon.icns"), iconset]);
  rmSync(iconset, { recursive: true });
} else {
  execFileSync("git", ["checkout", "--", path.join(build, "icon.icns")], { stdio: "inherit" });
}

console.log(`Icons written to ${build} and ${tray}`);
