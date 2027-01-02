/* Builds one plain, crawlable page per exhibit (/arena/, /garden/, …) from archive/content.js.
   The 3D archive stays the front door; these pages carry the same text as real HTML for search
   engines, link previews and readers without WebGL, and each links back into the world.
   Run from the repo root after changing content.js:  node tools/build-exhibits.mjs */
import { mkdir, writeFile, readFile } from "node:fs/promises";
import { SECTORS, EMAIL } from "../archive/content.js";
import { UI, LOCALES, localizeSectors } from "../archive/i18n.js";
import { venueEmbedMarkup, VENUES, placeVenues, VIEWER_URL } from "../js/venues.js";
import { LICENSING, LICENSING_EMAIL, PATENTS, SIDE_BETS, BADUGI_BONUS } from "../archive/licensing.js";

const SITE = "https://d22soso.com";
let ui = UI.en;
const HTML_LANG = { en: "en", ko: "ko", zh: "zh-Hans" };
// Page chrome. Exhibit text itself comes from content.js and its translations in i18n.js.
const CHROME = {
  en: { open: "Open in the 3D archive", skip: "Skip to the exhibit", archive: "The 3D archive", demo: "A playable 2 Hand Hold’em demo is in the <a href=\"{href}\">3D archive</a>.", exhibits: "Exhibits", language: "Language", prev: "Previous", next: "Next" },
  ko: { open: "3D 아카이브에서 열기", skip: "전시 내용으로 건너뛰기", archive: "3D 아카이브", demo: "플레이 가능한 2 Hand Hold’em 데모는 <a href=\"{href}\">3D 아카이브</a>에 있습니다.", exhibits: "전시", language: "언어", prev: "이전", next: "다음" },
  zh: { open: "在3D档案馆中打开", skip: "跳到展区内容", archive: "3D档案馆", demo: "可试玩的 2 Hand Hold’em 演示在<a href=\"{href}\">3D档案馆</a>中。", exhibits: "展区", language: "语言", prev: "上一个", next: "下一个" },
};
let loc = "en", chrome = CHROME.en;
// "seven exhibits" in each language, counted from content.js so a new sector updates every footer.
const COUNT = {
  en: (n) => `${["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"][n] ?? n} exhibits`,
  ko: (n) => `${["", "한", "두", "세", "네", "다섯", "여섯", "일곱", "여덟", "아홉", "열"][n] ?? n} 개의 전시`,
  zh: (n) => `${["零", "一", "两", "三", "四", "五", "六", "七", "八", "九", "十"][n] ?? n}个展区`,
};
// Search results show about 160 characters, so descriptions stop at a sentence or word before that.
const clip = (text, max = 160) => {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const stop = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("。"), cut.lastIndexOf("다. "));
  if (stop > max * 0.5) return cut.slice(0, stop + 1).trim();
  return cut.slice(0, max - 1).replace(/\s+\S*$/, "") + "…";
};
const pathFor = (l, id) => (l === "en" ? `/${id}/` : `/${l}/${id}/`);
const worldFor = (l, id) => (l === "en" ? `/#${id}` : `/?lang=${l}#${id}`);
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
// content.js paths are written for the root page ("../assets/…" resolves to /assets/…). Make them absolute.
const abs = (p) => (/^https?:/.test(p) ? p : "/" + String(p).replace(/^(\.\.\/|\.\/)+/, ""));
const full = (p) => (/^https?:/.test(p) ? p : SITE + abs(p));
const ext = (href) => (/^https?:/.test(href) ? ' target="_blank" rel="noopener noreferrer"' : "");

// One row per link: the label, then an arrow that says where it goes (↗ another site, ↓ a file, → this site).
const linkRow = (label, href, download = false) => {
  const out = /^https?:/.test(href), mail = href.startsWith("mailto:");
  const arrow = download ? "↓" : out ? "↗" : mail ? "✉" : "→";
  return `<li><a href="${esc(href)}"${out ? ext(href) : ""}${download ? " download" : ""}><span>${esc(label)}</span><span class="arr" aria-hidden="true">${arrow}</span></a></li>`;
};

const BLOCKS = {
  gallery: (b) => `<div class="gallery">${b.items.map((it) => it.rounds
    ? `<figure class="path"><p class="plabel">${esc(ui.pathLabel)}</p><ol>${it.rounds.map((r) => `<li>${esc(r)}</li>`).join("")}</ol><figcaption><a href="${esc(abs(it.src))}">${esc(it.caption)}</a></figcaption></figure>`
    : `<figure><img src="${esc(abs(it.src))}" alt="${esc(it.alt)}" loading="lazy" decoding="async" style="object-position:${esc(it.pos || "50% 50%")}" />${it.caption ? `<figcaption>${esc(it.caption)}</figcaption>` : ""}</figure>`).join("")}</div>`,
  story: (b) => `<section>${b.title ? `<h2>${esc(b.title)}</h2>` : ""}${b.text.map((p) => `<p>${esc(p)}</p>`).join("")}</section>`,
  quote: (b) => `<blockquote><p>${esc(b.text)}</p><cite>${esc(b.cite)}</cite></blockquote>`,
  timeline: (b) => `<section>${b.title ? `<h2>${esc(b.title)}</h2>` : ""}<ol class="timeline">${b.items.map(([d, t, key]) => `<li${key ? ' class="key"' : ""}><span>${esc(d)}</span><span>${esc(t)}</span></li>`).join("")}</ol></section>`,
  facts: (b) => `<dl class="facts">${b.items.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl>`,
  links: (b) => `<section>${b.title ? `<h2>${esc(b.title)}</h2>` : ""}<ul class="links">${b.items.map((l) => linkRow(l.label, abs(l.href))).join("")}</ul></section>`,
  media: (b) => `<section><h2>${esc(b.title)}</h2><ul class="cards">${b.items.map((m) => `<li><a href="${esc(m.href)}"${ext(m.href)}><strong>${esc(m.title)}</strong><span>${esc(m.source)}</span></a></li>`).join("")}</ul></section>`,
  monitors: (b) => BLOCKS.media(b),
  steps: (b) => `<section><h2>${esc(b.title)}</h2><ol class="steps">${b.items.map(([k, v]) => `<li><strong>${esc(k)}</strong> ${esc(v)}</li>`).join("")}</ol></section>`,
  demo: () => `<p class="note">${chrome.demo.replace("{href}", worldFor(loc, "foundry"))}</p>`,
  book: (b) => `<figure class="book"><img src="${esc(abs(b.cover))}" alt="${esc(ui.bookCoverAlt)}" loading="lazy" /><figcaption><strong>${esc(ui.bookQuote)}</strong> ${esc(ui.bookDesc)}</figcaption></figure>`,
  contact: () => `<section class="contact"><p class="eyebrow">${esc(ui.contactEyebrow)}</p><p><a href="mailto:${esc(EMAIL)}">${esc(EMAIL)}</a></p><p><a href="${pathFor(loc, "licensing")}">${esc(ui.licensingPage)}</a></p></section>`,
  venues: () => venueEmbedMarkup(ui.venueMapLabel),
  downloads: (b) => `<section><h2>${esc(b.title)}</h2><ul class="links">${b.items.map((d) => linkRow(d.label, abs(d.href), true)).join("")}</ul></section>`,
};

const CSS = `:root{--bg:#07080b;--panel:#101116;--ink:#ece8dc;--small:#b9b4a8;--rule:rgba(236,232,220,.14);--gold:#e8c44a;--display:"Space Grotesk",system-ui,sans-serif;--body:"IBM Plex Sans",system-ui,sans-serif;--mono:"IBM Plex Mono",ui-monospace,monospace}
*{box-sizing:border-box}html{background:var(--bg)}body{margin:0;background:var(--bg);color:var(--ink);font:400 17px/1.6 var(--body)}
a{color:var(--gold)}a:hover{color:#fff}.skip{position:absolute;left:8px;top:-60px;background:var(--gold);color:#07080b;padding:8px 12px;border-radius:6px}.skip:focus{top:8px}
.wrap{max-width:760px;margin:0 auto;padding:0 20px}header.top{position:sticky;top:0;z-index:10;border-bottom:1px solid var(--rule);padding:12px 0;background:rgba(7,8,11,.9);-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px)}header.top .wrap{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap}
.brand{font:600 17px var(--display);color:var(--ink);text-decoration:none}.cta{display:inline-block;background:var(--gold);color:#07080b;font:600 13px var(--mono);letter-spacing:.06em;text-transform:uppercase;padding:10px 14px;border-radius:6px;text-decoration:none}.cta:hover{color:#07080b;background:#f3d571}
main.wrap{padding-top:44px;padding-bottom:56px}.head{display:grid;grid-template-columns:minmax(0,1fr) 200px;gap:28px;align-items:start}.head:not(:has(figure)){grid-template-columns:1fr}.hero{margin:6px 0 0;border:2px solid var(--gold);border-radius:8px;overflow:hidden;background:radial-gradient(circle,#1f2a24,#0c0d11);box-shadow:0 0 28px rgba(232,196,74,.16)}.hero img{width:100%;aspect-ratio:4/5;object-fit:cover;border-radius:0;display:block}.hero.logo img{object-fit:contain;padding:14px;background:none}.hero.wide img{aspect-ratio:16/9}
.langs{display:flex;gap:10px;font:500 13px var(--mono)}.langs [aria-current]{color:var(--ink);text-decoration:none}.kicker,.eyebrow{font:500 12px var(--mono);letter-spacing:.1em;text-transform:uppercase;color:var(--gold)}h1{font:700 clamp(30px,6vw,46px)/1.08 var(--display);margin:8px 0 16px;letter-spacing:-.02em}
h2{font:600 22px/1.25 var(--display);letter-spacing:-.01em;margin:52px 0 14px;padding-bottom:10px;border-bottom:1px solid var(--rule)}.lede{font-size:19px;color:var(--ink)}section{scroll-margin-top:72px}p{max-width:66ch}
.gallery{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px;margin:24px 0}figure{margin:0}figure img{width:100%;height:auto;border-radius:6px;background:#000;display:block}.gallery figure img{max-height:560px;object-fit:cover}
html[lang="ko"] body{word-break:keep-all;overflow-wrap:anywhere}figcaption{font-size:14px;color:var(--small);margin-top:6px}
.plabel{margin:0 0 8px;font:500 12px var(--mono);letter-spacing:.1em;text-transform:uppercase;color:var(--small)}.path ol{list-style:none;margin:0 0 8px;padding:0 0 0 14px;border-left:2px solid var(--rule)}.path li{font:600 17px/1.9 var(--display)}.path li:last-child{color:var(--gold)}
blockquote{margin:28px 0;padding:4px 0 4px 18px;border-left:3px solid var(--gold);font-size:19px}cite{display:block;font:500 12px var(--mono);color:var(--small);font-style:normal;margin-top:6px}
.timeline{list-style:none;padding:0;margin:0}.timeline li{display:grid;grid-template-columns:96px 1fr;gap:12px;padding:8px 0;border-bottom:1px solid var(--rule)}.timeline li span:first-child{font:500 13px var(--mono);color:var(--small)}.timeline li.key span:last-child{color:var(--gold)}
.facts{margin:24px 0;display:grid;gap:0}.facts div{display:grid;grid-template-columns:180px 1fr;gap:12px;padding:10px 0;border-bottom:1px solid var(--rule)}dt{font:500 13px var(--mono);color:var(--small)}dd{margin:0}
.links{list-style:none;padding:0;margin:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));column-gap:28px}.links a{display:flex;justify-content:space-between;align-items:baseline;gap:12px;padding:12px 0;border-bottom:1px solid var(--rule);color:var(--ink);text-decoration:none}.links a:hover{color:var(--gold)}.links .arr{font:500 16px var(--body);color:var(--gold);flex:none}.links a:hover .arr{transform:translateX(2px)}
.cards{list-style:none;padding:0;margin:0;display:grid;gap:8px}.cards a{display:grid;padding:12px 14px;border:1px solid var(--rule);border-radius:6px;text-decoration:none;color:var(--ink)}.cards a:hover{border-color:var(--gold)}.cards span{font-size:14px;color:var(--small)}
.steps{list-style:none;padding:0;margin:0;counter-reset:st}.steps li{counter-increment:st;position:relative;padding:10px 0 10px 44px;border-bottom:1px solid var(--rule)}.steps li::before{content:counter(st);position:absolute;left:0;top:9px;width:28px;height:28px;border:1px solid var(--gold);border-radius:50%;display:grid;place-items:center;font:500 13px var(--mono);color:var(--gold)}.steps strong{display:block;font:600 16px var(--display)}.book{display:grid;grid-template-columns:160px 1fr;gap:18px;align-items:center;margin:24px 0}.book img{aspect-ratio:2/3}.note{color:var(--small)}
nav.exhibits{border-top:1px solid var(--rule);padding-top:32px;padding-bottom:40px}.pn{display:flex;justify-content:space-between;gap:12px;margin:0 0 28px}.pn a{flex:1 1 0;display:grid;gap:2px;padding:14px 16px;border:1px solid var(--rule);border-radius:8px;text-decoration:none;color:var(--ink)}.pn a:hover{border-color:var(--gold)}.pn a[rel=next]{text-align:right}.pn small{font:500 12px var(--mono);letter-spacing:.08em;text-transform:uppercase;color:var(--gold)}.pn b{font:600 18px var(--display)}
nav.exhibits ol{list-style:none;padding:0;margin:12px 0 0;display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:8px}nav.exhibits ol a{display:grid;grid-template-columns:28px 1fr;column-gap:6px;padding:10px 12px;border-left:2px solid var(--accent,var(--gold));background:var(--panel);border-radius:0 3px 3px 0;text-decoration:none;color:var(--ink);height:100%}nav.exhibits ol a:hover{background:#171820}nav.exhibits ol a[aria-current]{background:color-mix(in srgb,var(--accent,var(--gold)) 22%,var(--panel))}nav.exhibits .n{font:500 13px/1.6 var(--mono);color:color-mix(in srgb,var(--accent,var(--gold)) 55%,#fff);grid-row:span 2}nav.exhibits b{font:600 15px/1.35 var(--display)}nav.exhibits ol span:last-child{font-size:13px;line-height:1.4;color:var(--small)}
.contact{margin:28px 0;padding:16px 20px;border-left:2px solid var(--gold);background:var(--panel);border-radius:0 8px 8px 0}.contact p{margin:6px 0}.contact a[href^="mailto"]{font:600 22px var(--display);overflow-wrap:anywhere}
footer{font:500 13px var(--mono);color:var(--small);padding-bottom:40px}footer a{color:var(--small)}footer a:hover{color:var(--gold)}
@media (max-width:560px){.head{grid-template-columns:1fr;gap:16px}.hero{max-width:200px;order:-1}.hero.wide{max-width:none}.facts div,.book{grid-template-columns:1fr}.timeline li{grid-template-columns:80px 1fr}body{font-size:16px}h2{font-size:20px}header.top .cta{padding:8px 10px;font-size:12px}.pn b{font-size:16px}main.wrap{padding-top:28px}}`;

// Only the Foundry carries the venue map, so only its pages carry these rules.
const VENUE_CSS = `.venue-map{width:100%;aspect-ratio:16/10;max-height:300px;margin:24px 0;border-radius:6px;overflow:hidden;background:#101116}.venue-map iframe{display:block;width:100%;height:100%;border:0}`;

function page(s, i, SECTORS) {
  const ex = s.exhibit;
  const url = `${SITE}${pathFor(loc, s.id)}`;
  const headline = /D22-soso/.test(ex.title) ? "" : `${ex.title} · `;
  const title = `${headline}${s.name.replace(/^The /, "")} · Wayne “D22-soso” Chiang`;
  const k = s.key || {};
  const heroSrc = k.src ? abs(k.m ? k.src.replace(/\.webp(\?|$)/, "-m.webp$1") : k.src) : "";
  const heroClass = k.fit === "contain" && (k.ratio || 1) <= 1.3 ? "hero logo" : (k.ratio || 1) > 1.3 ? "hero wide" : "hero";
  // A wide poster is the exhibit's own lead photo a few lines below, so it is not shown twice.
  const hero = heroSrc && heroClass !== "hero wide" ? `<figure class="${heroClass}"><img src="${esc(heroSrc)}" alt="${esc(k.alt)}" style="object-position:${esc(k.pos || "50% 30%")}" fetchpriority="high" /></figure>` : "";
  const alternates = LOCALES.map((l) => `<link rel="alternate" hreflang="${HTML_LANG[l.code]}" href="${SITE}${pathFor(l.code, s.id)}" />`).join("\n") +
    `\n<link rel="alternate" hreflang="x-default" href="${SITE}${pathFor("en", s.id)}" />`;
  const langs = `<nav class="langs" aria-label="${esc(chrome.language)}">${LOCALES.map((l) => `<a href="${pathFor(l.code, s.id)}" hreflang="${HTML_LANG[l.code]}" lang="${HTML_LANG[l.code]}"${l.code === loc ? ' aria-current="page"' : ""}>${esc(l.label)}</a>`).join("")}</nav>`;
  const desc = clip(ex.lede);
  // Wide JPG share cards (1200 × 630) made by tools/build-share-cards.mjs; link previews crop tall or WebP images badly.
  const image = `${SITE}/assets/img/og/${loc === "en" ? "" : `${loc}/`}${s.id}.jpg`;
  const prev = SECTORS[(i - 1 + SECTORS.length) % SECTORS.length], next = SECTORS[(i + 1) % SECTORS.length];
  const ld = {
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "WebPage", "@id": url, url, name: title, description: desc, image, inLanguage: HTML_LANG[loc],
        isPartOf: { "@type": "WebSite", name: "D22-soso", url: `${SITE}/` },
        about: { "@type": "Person", name: "Wayne Chiang", alternateName: "D22-soso", url: `${SITE}/` } },
      { "@type": "BreadcrumbList", itemListElement: [
        { "@type": "ListItem", position: 1, name: ui.livingArchive, item: `${SITE}/${loc === "en" ? "" : `?lang=${loc}`}` },
        { "@type": "ListItem", position: 2, name: s.name, item: url } ] },
    ],
  };
  return `<!doctype html>
<html lang="${HTML_LANG[loc]}">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}" />
<link rel="canonical" href="${url}" />
${alternates}
<meta property="og:type" content="article" />
<meta property="og:url" content="${url}" />
<meta property="og:site_name" content="D22-soso" />
<meta property="og:title" content="${esc(headline ? ex.title : s.name.replace(/^The /, ""))} · Wayne “D22-soso” Chiang" />
<meta property="og:description" content="${esc(desc)}" />
<meta property="og:image" content="${esc(image)}" />
<meta property="og:image:width" content="1200" />
<meta property="og:image:height" content="630" />
<meta property="og:image:alt" content="${esc(s.key?.alt || "")}" />
<meta name="twitter:card" content="summary_large_image" />
<meta name="theme-color" content="#07080b" />
<link rel="icon" href="/assets/img/apple-touch-icon.png" />
<link rel="preconnect" href="https://fonts.googleapis.com" /><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@500&family=IBM+Plex+Sans:wght@400&family=Space+Grotesk:wght@600;700&display=swap" />
<style>${CSS}${ex.blocks.some((b) => b.type === "venues") ? "\n" + VENUE_CSS : ""}</style>
<script type="application/ld+json">${JSON.stringify(ld)}</script>
</head>
<body>
<a class="skip" href="#content">${esc(chrome.skip)}</a>
<header class="top"><div class="wrap"><a class="brand" href="${loc === "en" ? "/" : `/?lang=${loc}`}">Wayne “D22-soso” Chiang</a>${langs}<a class="cta" href="${worldFor(loc, s.id)}">${esc(chrome.open)} →</a></div></header>
<main id="content" class="wrap">
<div class="head"><div>
<p class="kicker">${esc(ex.kicker)} · ${esc(s.era)}</p>
<h1>${esc(ex.title)}</h1>
<p class="lede">${esc(ex.lede)}</p>
</div>${hero}</div>
${ex.blocks.map((b) => (BLOCKS[b.type] ? BLOCKS[b.type](b) : "")).join("\n")}
</main>
<nav class="exhibits wrap" aria-label="${esc(chrome.exhibits)}">
<div class="pn"><a href="${pathFor(loc, prev.id)}" rel="prev"><small>← ${esc(chrome.prev)}</small><b>${esc(prev.name.replace(/^The /, ""))}</b></a><a href="${pathFor(loc, next.id)}" rel="next"><small>${esc(chrome.next)} →</small><b>${esc(next.name.replace(/^The /, ""))}</b></a></div>
<p class="eyebrow">${esc(ui.livingArchive)} · ${esc(COUNT[loc](SECTORS.length))}</p>
<ol>${SECTORS.map((x, j) => `<li><a href="${pathFor(loc, x.id)}" style="--accent:${esc(x.accent)}"${x.id === s.id ? ' aria-current="page"' : ""}><span class="n">${String(j + 1).padStart(2, "0")}</span><b>${esc(x.name.replace(/^The /, ""))}</b><span>${esc(x.tagline || x.era)}</span></a></li>`).join("")}</ol>
</nav>
<footer class="wrap"><a href="${loc === "en" ? "/" : `/?lang=${loc}`}">${esc(chrome.archive)}</a> · <a href="/classic.html">${esc(ui.classicSite)}</a> · <a href="https://chrisswimlee.com" target="_blank" rel="noopener noreferrer">${esc(ui.designedBy || "Designed by chrisswimlee")}</a></footer>
</body>
</html>
`;
}

// /licensing/: one page for casino and card-room buyers. Copy lives in archive/licensing.js.
const LICENSING_CSS = `.actions{display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin:24px 0 6px}.ghost{display:inline-block;border:1px solid var(--rule);color:var(--ink);font:600 13px var(--mono);letter-spacing:.06em;text-transform:uppercase;padding:9px 14px;border-radius:6px;text-decoration:none}.ghost:hover{border-color:var(--gold);color:var(--ink)}.terms{font-size:15px;color:var(--small);margin:6px 0 0}
.venues-list{list-style:none;padding:0;margin:12px 0 0}.venues-list li{display:flex;justify-content:space-between;gap:12px;padding:9px 0;border-bottom:1px solid var(--rule)}.venues-list span{font:500 12px var(--mono);letter-spacing:.06em;text-transform:uppercase;color:var(--small)}
.chips{list-style:none;padding:0;margin:8px 0 0;display:flex;flex-wrap:wrap;gap:8px}.chips li{font:500 13px var(--mono);padding:6px 10px;border:1px solid var(--rule);border-radius:3px}
.sub{font:500 12px var(--mono);letter-spacing:.1em;text-transform:uppercase;color:var(--small);margin:22px 0 4px}
.pay{border-collapse:collapse;margin:8px 0 0;min-width:240px}.pay td{padding:7px 18px 7px 0;border-bottom:1px solid var(--rule);font:500 14px var(--mono)}.pay td:last-child{color:var(--gold);text-align:right;padding-right:0}`;

function licensingPage(L, sectors) {
  const url = `${SITE}${pathFor(loc, "licensing")}`;
  const venues = placeVenues(VENUES);
  const lede = L.lede.replace("{n}", String(venues.length));
  const title = `${L.title} · Wayne “D22-soso” Chiang`;
  const foundry = sectors.find((x) => x.id === "foundry");
  const steps = foundry.exhibit.blocks.find((b) => b.type === "steps");
  const mail = `mailto:${LICENSING_EMAIL}?subject=${encodeURIComponent(L.askSubject)}`;
  const patentLinks = (list) => list.map(([n, href]) => `<a href="${href}" target="_blank" rel="noopener noreferrer">${esc(n)}</a>`).join(" · ");
  const alternates = LOCALES.map((l) => `<link rel="alternate" hreflang="${HTML_LANG[l.code]}" href="${SITE}${pathFor(l.code, "licensing")}" />`).join("\n") +
    `\n<link rel="alternate" hreflang="x-default" href="${SITE}${pathFor("en", "licensing")}" />`;
  const langs = `<nav class="langs" aria-label="${esc(chrome.language)}">${LOCALES.map((l) => `<a href="${pathFor(l.code, "licensing")}" hreflang="${HTML_LANG[l.code]}" lang="${HTML_LANG[l.code]}"${l.code === loc ? ' aria-current="page"' : ""}>${esc(l.label)}</a>`).join("")}</nav>`;
  const inventor = { "@type": "Person", name: "Wayne Chiang", alternateName: "D22-soso", url: `${SITE}/` };
  const org = { "@type": "Organization", "@id": `${SITE}/licensing/#2hh-llc`, name: "2 HH, LLC", email: LICENSING_EMAIL, url: `${SITE}/licensing/` };
  const ld = { "@context": "https://schema.org", "@graph": [
    { "@type": "WebPage", "@id": url, url, name: title, description: lede, inLanguage: HTML_LANG[loc], isPartOf: { "@type": "WebSite", name: "D22-soso", url: `${SITE}/` } },
    org,
    { "@type": "Game", name: "2 Hand Hold’em", description: L.twohhPitch, author: inventor, copyrightHolder: { "@id": org["@id"] }, url: "https://play2hh.com" },
    { "@type": "Game", name: "Badugi Chase", description: L.badugiPitch, author: inventor, copyrightHolder: { "@id": org["@id"] } },
  ] };
  return `<!doctype html>
<html lang="${HTML_LANG[loc]}">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${esc(title)}</title>
<meta name="description" content="${esc(clip(lede))}" />
<link rel="canonical" href="${url}" />
${alternates}
<meta property="og:type" content="website" />
<meta property="og:url" content="${url}" />
<meta property="og:site_name" content="D22-soso" />
<meta property="og:title" content="${esc(L.title)}" />
<meta property="og:description" content="${esc(lede)}" />
<meta property="og:image" content="${SITE}/assets/img/og/${loc === "en" ? "" : `${loc}/`}licensing.jpg" />
<meta property="og:image:width" content="1200" />
<meta property="og:image:height" content="630" />
<meta property="og:image:alt" content="2 Hand Hold’em logo" />
<meta name="twitter:card" content="summary_large_image" />
<meta name="theme-color" content="#07080b" />
<link rel="icon" href="/assets/img/apple-touch-icon.png" />
<link rel="preconnect" href="https://fonts.googleapis.com" /><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@500&family=IBM+Plex+Sans:wght@400&family=Space+Grotesk:wght@600;700&display=swap" />
<style>${CSS}
${VENUE_CSS}
${LICENSING_CSS}</style>
<script type="application/ld+json">${JSON.stringify(ld)}</script>
</head>
<body>
<a class="skip" href="#content">${esc(chrome.skip)}</a>
<header class="top"><div class="wrap"><a class="brand" href="${loc === "en" ? "/" : `/?lang=${loc}`}">Wayne “D22-soso” Chiang</a>${langs}<a class="cta" href="${mail}">${esc(L.ask)} →</a></div></header>
<main id="content" class="wrap">
<div class="head"><div>
<p class="kicker">${esc(L.kicker)}</p>
<h1>${esc(L.title)}</h1>
<p class="lede">${esc(lede)}</p>
</div><figure class="hero logo"><img src="/assets/img/twohh-logo-cut.webp" alt="2 Hand Hold’em logo" style="object-position:50% 30%" fetchpriority="high" /></figure></div>
<div class="actions"><a class="cta" href="${mail}">${esc(L.ask)} →</a><a class="ghost" href="https://play2hh.com" target="_blank" rel="noopener noreferrer">${esc(L.demo)}</a></div>
<p class="terms">${esc(L.terms)} <a href="${mail}">${esc(LICENSING_EMAIL)}</a></p>
<dl class="facts">${L.facts.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl>
<section><h2>${esc(L.liveTitle)}</h2>${venueEmbedMarkup(L.mapLabel)}
<ul class="venues-list">${venues.map((v) => `<li>${esc(v.name)}<span>${esc(L.regions[v.region] || v.region)}</span></li>`).join("")}</ul>
<p class="venue-more"><a href="${VIEWER_URL}" target="_blank" rel="noopener noreferrer">${esc(L.fullMap)} →</a></p></section>
<section id="2hh"><h2>${esc(L.twohhTitle)}</h2><p>${esc(L.twohhPitch)}</p>
<ol class="steps">${steps.items.map(([k, v]) => `<li><strong>${esc(k)}</strong> ${esc(v)}</li>`).join("")}</ol>
<p class="sub">${esc(L.sideBets)}</p><ul class="chips">${SIDE_BETS.map((b) => `<li>${esc(b)}</li>`).join("")}</ul>
<p class="sub">${esc(L.patents)}</p><p>${patentLinks(PATENTS.twohh)}</p></section>
<section id="badugi"><h2>${esc(L.badugiTitle)}</h2><p>${esc(L.badugiPitch)}</p>
<p class="sub">${esc(L.bonusTitle)}</p><table class="pay"><tbody>${BADUGI_BONUS.map(([n, pay]) => `<tr><td>${esc(L.bonusHigh.replace("{n}", n))}</td><td>${esc(pay)}</td></tr>`).join("")}</tbody></table>
<p class="sub">${esc(L.patents)}</p><p>${patentLinks(PATENTS.badugi)}</p>
<p class="sub">${esc(L.pending)}</p><p>${patentLinks([PATENTS.pending])}</p></section>
<section><h2>${esc(L.pressTitle)}</h2><ul class="links">${L.press.map(([label, href]) => linkRow(label, href, href.startsWith("/assets/"))).join("")}</ul></section>
</main>
<footer class="wrap"><a href="${loc === "en" ? "/" : `/?lang=${loc}`}">${esc(chrome.archive)}</a> · <a href="/classic.html">${esc(ui.classicSite)}</a> · <a href="https://chrisswimlee.com" target="_blank" rel="noopener noreferrer">${esc(ui.designedBy || "Designed by chrisswimlee")}</a></footer>
</body>
</html>
`;
}

for (const { code } of LOCALES) {
  loc = code; chrome = CHROME[code]; ui = { ...UI.en, ...UI[code] };
  const sectors = localizeSectors(SECTORS, code);
  for (const [i, s] of sectors.entries()) {
    const dir = pathFor(code, s.id).slice(1);
    await mkdir(dir, { recursive: true });
    await writeFile(`${dir}index.html`, page(s, i, sectors));
    console.log(`wrote ${dir}index.html`);
  }
  const ldir = pathFor(code, "licensing").slice(1);
  await mkdir(ldir, { recursive: true });
  await writeFile(`${ldir}index.html`, licensingPage(LICENSING[code], sectors));
  console.log(`wrote ${ldir}index.html`);
}

// Keep the sitemap in step: one entry per exhibit page, dated today.
const today = new Date().toISOString().slice(0, 10);
let map = await readFile("sitemap.xml", "utf8");
map = map.replace(/\s*<url>\s*<loc>https:\/\/d22soso\.com\/((ko|zh)\/)?(arena|garden|cube|broadcast|foundry|library|command|licensing)\/<\/loc>[\s\S]*?<\/url>/g, "");
const entries = LOCALES.flatMap(({ code }) => [...SECTORS.map((s) => s.id), "licensing"].map((id) => `  <url>\n    <loc>${SITE}${pathFor(code, id)}</loc>\n    <lastmod>${today}</lastmod>\n    <changefreq>monthly</changefreq>\n    <priority>${id === "licensing" ? (code === "en" ? "0.9" : "0.8") : code === "en" ? "0.8" : "0.7"}</priority>\n  </url>`)).join("\n");
map = map.replace("</urlset>", `${entries}\n</urlset>`);
await writeFile("sitemap.xml", map);
console.log("updated sitemap.xml");
