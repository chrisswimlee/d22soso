/* Builds the 1200 × 630 link-preview images (og:image) for every exhibit page and the licensing
   page, in each language, into assets/img/og/. Link previews on LinkedIn, Slack and iMessage want a
   wide JPG; the exhibit signs are tall WebP files that get cropped or dropped.
   It also refreshes the title line on the homepage card (assets/img/og-living-archive.jpg).
   Needs Playwright with Chromium. Run from the repo root with a local server on :8080:
     python3 -m http.server 8080 &  node tools/build-share-cards.mjs */
import { createRequire } from "node:module";
import { mkdir } from "node:fs/promises";
import { SECTORS } from "../archive/content.js";
import { UI, LOCALES, localizeSectors } from "../archive/i18n.js";
import { LICENSING } from "../archive/licensing.js";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const BASE = "http://localhost:8080";
const FONTS = {
  en: "family=IBM+Plex+Mono:wght@500&family=IBM+Plex+Sans:wght@400&family=Space+Grotesk:wght@700",
  ko: "family=IBM+Plex+Mono:wght@500&family=IBM+Plex+Sans:wght@400&family=Noto+Sans+KR:wght@400;700&family=Space+Grotesk:wght@700",
  zh: "family=IBM+Plex+Mono:wght@500&family=IBM+Plex+Sans:wght@400&family=Noto+Sans+SC:wght@400;700&family=Space+Grotesk:wght@700",
};
const BODY = { en: '"IBM Plex Sans"', ko: '"Noto Sans KR"', zh: '"Noto Sans SC"' };
const HEAD = { en: '"Space Grotesk"', ko: '"Space Grotesk","Noto Sans KR"', zh: '"Space Grotesk","Noto Sans SC"' };
const esc = (v) => String(v ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const abs = (p) => "/" + String(p).replace(/^(\.\.\/|\.\/)+/, "");

function card({ loc, color, eyebrow, title, sub, url, img }) {
  const k = img;
  const contain = k.fit === "contain";
  const ratio = k.ratio || 1;
  // Photos sit in a gold frame; logos float on a soft glow.
  const box = ratio > 1.3 ? { w: 440, h: Math.round(440 / ratio) } : ratio < 0.9 ? { w: 300, h: Math.round(300 / ratio) } : { w: 360, h: 360 };
  const frame = contain && !k.frame ? "" : "border:3px solid #e8c44a;border-radius:10px;box-shadow:0 0 40px rgba(232,196,74,.22);";
  return `<!doctype html><html lang="${loc}"><head><meta charset="utf-8">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?${FONTS[loc]}&display=block">
<style>
*{box-sizing:border-box;margin:0}
body{width:1200px;height:630px;overflow:hidden;background:#07080b;color:#ece8dc;font-family:${BODY[loc]},sans-serif;position:relative}
.glow{position:absolute;left:-120px;top:-60px;width:820px;height:760px;background:radial-gradient(closest-side,${color}33,transparent)}
.art{position:absolute;left:${310 - box.w / 2}px;top:${300 - box.h / 2}px;width:${box.w}px;height:${box.h}px;${frame}overflow:hidden;background:${contain ? "transparent" : "#000"}}
.art img{width:100%;height:100%;object-fit:${contain ? "contain" : "cover"};object-position:${k.pos || "50% 40%"};display:block}
.text{position:absolute;left:620px;right:70px;top:0;bottom:0;display:flex;flex-direction:column;justify-content:center}
.eyebrow{font:500 17px "IBM Plex Mono",monospace;letter-spacing:.16em;text-transform:uppercase;color:#e8c44a;margin-bottom:22px}
h1{font:700 52px/1.12 ${HEAD[loc]},sans-serif;letter-spacing:-.01em;margin-bottom:22px;word-break:keep-all;overflow-wrap:anywhere}
.sub{font:400 24px "IBM Plex Sans",sans-serif;color:#cfcabd}
.url{position:absolute;left:620px;bottom:58px;font:500 15px "IBM Plex Mono",monospace;letter-spacing:.14em;color:#8f8a7f;text-transform:uppercase}
.bar{position:absolute;left:0;right:0;bottom:0;height:6px;background:linear-gradient(90deg,#8b5cf6,#60a5fa,#22c55e,#e8c44a)}
</style></head><body>
<div class="glow"></div>
<div class="art"><img src="${esc(abs(k.src))}"></div>
<div class="text"><p class="eyebrow">${esc(eyebrow)}</p><h1>${esc(title)}</h1><p class="sub">${esc(sub)}</p></div>
<p class="url">${esc(url)}</p><div class="bar"></div>
</body></html>`;
}

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
async function shoot(html, out) {
  await page.goto(`${BASE}/404.html`);
  await page.setContent(html, { waitUntil: "networkidle" });
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: out, type: "jpeg", quality: 86 });
  console.log(`wrote ${out}`);
}

for (const { code } of LOCALES) {
  const ui = { ...UI.en, ...UI[code] };
  const dir = code === "en" ? "assets/img/og" : `assets/img/og/${code}`;
  await mkdir(dir, { recursive: true });
  const prefix = code === "en" ? "" : `${code}/`;
  for (const [i, s] of localizeSectors(SECTORS, code).entries()) {
    const named = /D22-soso/.test(s.exhibit.title);
    await shoot(card({
      loc: code, color: s.color || s.accent || "#e8c44a", img: s.key,
      eyebrow: `${String(i + 1).padStart(2, "0")} · ${s.name.replace(/^The /, "")}`,
      title: named ? s.exhibit.kicker.split(" · ").slice(1).join(" · ") : s.exhibit.title,
      sub: "Wayne “D22‑soso” Chiang",
      url: `d22soso.com/${prefix}${s.id}`,
    }), `${dir}/${s.id}.jpg`);
  }
  const L = LICENSING[code];
  await shoot(card({
    loc: code, color: "#e8c44a", img: { src: "../assets/img/twohh-logo-cut.webp", fit: "contain", ratio: 1.15 },
    eyebrow: L.kicker, title: L.title, sub: "Wayne “D22‑soso” Chiang", url: `d22soso.com/${prefix}licensing`,
  }), `${dir}/licensing.jpg`);
}

// Homepage card: keep the island and portrait, repaint only the title line over empty background
// copied from lower down the same card.
await shoot(`<!doctype html><html><head><meta charset="utf-8">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?${FONTS.en}&display=block">
<style>*{margin:0}body{width:1200px;height:630px;background:url(/assets/img/og-living-archive.jpg) 0 0/1200px 630px no-repeat;position:relative}
p{position:absolute;left:660px;top:308px;width:520px;height:42px;padding:6px 0 0 8px;background:url(/assets/img/og-living-archive.jpg) -660px -440px/1200px 630px no-repeat;font:400 22px "IBM Plex Sans",sans-serif;color:#ece8dc}</style>
</head><body><p>${esc(UI.en.introLead)}</p></body></html>`, "assets/img/og-living-archive.jpg");

await browser.close();
