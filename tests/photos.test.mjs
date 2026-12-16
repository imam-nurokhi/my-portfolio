// Portrait set: the "Same person, bigger ideas" picture in the hero and four
// work-day photos in About. Runs against public/index.html, or BASE_URL.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright";

const pub = (p) => fileURLToPath(new URL(`../public/${p}`, import.meta.url));
const FILE = pub("index.html");
const HTML = readFileSync(FILE, "utf8");
const URL_UNDER_TEST = process.env.BASE_URL || pathToFileURL(FILE).href;
const MOMENTS = ["think", "write", "frame", "coffee"];

let browser;
before(async () => { browser = await chromium.launch(); });
after(async () => { await browser?.close(); });

const open = async (width, height = 900) => {
  const page = await browser.newPage({ viewport: { width, height } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("requestfailed", (r) => errors.push(`request failed: ${r.url()}`));
  await page.goto(URL_UNDER_TEST, { waitUntil: "load" });
  return { page, errors };
};

test("photo files exist in two sizes and stay light", () => {
  const files = [["hero-ideas", [540, 1080]], ...MOMENTS.map((m) => [`moment-${m}`, [400, 800]])];
  for (const [name, widths] of files) for (const w of widths) {
    const f = pub(`img/${name}-${w}.webp`);
    assert.ok(existsSync(f), `${f} missing`);
    assert.ok(statSync(f).size < 120_000, `${name}-${w}.webp is ${statSync(f).size} bytes`);
  }
});

test("hero shows the 'bigger ideas' picture with a retina source", () => {
  const img = HTML.match(/<img id="hero-img"[^>]*>/)[0];
  assert.match(img, /src="img\/hero-ideas-540\.webp"/);
  assert.match(img, /srcset="img\/hero-ideas-540\.webp 540w, img\/hero-ideas-1080\.webp 1080w"/);
  assert.match(img, /width="540" height="720"/);
  assert.match(img, /alt="[^"]*Muhammad Imam Nurokhi[^"]*"/);
  assert.match(img, /fetchpriority="high"/);
});

test("About has four captioned work-day photos, lazy-loaded with sizes", () => {
  const block = HTML.match(/<div class="moments[^"]*"[\s\S]*?<\/div>/)?.[0];
  assert.ok(block, "About photo row missing");
  const figs = block.match(/<figure[\s\S]*?<\/figure>/g) || [];
  assert.equal(figs.length, 4);
  figs.forEach((f, i) => {
    assert.match(f, new RegExp(`src="img/moment-${MOMENTS[i]}-400\\.webp"`));
    assert.match(f, new RegExp(`srcset="img/moment-${MOMENTS[i]}-400\\.webp 400w, img/moment-${MOMENTS[i]}-800\\.webp 800w"`));
    assert.match(f, /width="400" height="600"/);
    assert.match(f, /loading="lazy"/);
    assert.match(f, /alt="[^"]{15,}"/);
    assert.match(f, /<figcaption[^>]*data-i18n="mo\d"/);
  });
  assert.ok(HTML.indexOf('class="moments') > HTML.indexOf('id="about"') && HTML.indexOf('class="moments') < HTML.indexOf('id="work"'), "photos belong in About");
});

test("structured data and social cards carry a photo of the person", () => {
  const person = HTML.match(/\{"@type":"Person"[^\n]*/)[0];
  assert.match(person, /"image":"https:\/\/mimamnurokhi\.my\.id\/img\/hero-ideas-1080\.webp"/);
});

for (const [width, cols] of [[1280, 4], [768, 4], [390, 2]]) {
  test(`photos load and fit at ${width}px (${cols} per row)`, async () => {
    const { page, errors } = await open(width);
    await page.locator(".moments").scrollIntoViewIfNeeded();
    await page.waitForFunction(() => [...document.querySelectorAll(".moments img")].every((i) => i.complete && i.naturalWidth > 0), null, { timeout: 10000 });
    const r = await page.evaluate(() => {
      const figs = [...document.querySelectorAll(".moments figure")].map((f) => f.getBoundingClientRect());
      return {
        rows: new Set(figs.map((b) => Math.round(b.top))).size,
        overflow: document.documentElement.scrollWidth - innerWidth,
        hero: (() => { const i = document.querySelector("#hero-img"); return i.complete && i.naturalWidth > 0; })(),
        ratio: figs[0].height / figs[0].width,
      };
    });
    assert.equal(r.rows, 4 / cols, `expected ${cols} per row`);
    assert.ok(r.overflow <= 0, `horizontal overflow ${r.overflow}px`);
    assert.ok(r.hero, "hero image did not load");
    assert.ok(r.ratio > 1.3, "photos keep their portrait shape");
    assert.deepEqual(errors, []);
    await page.close();
  });
}

test("captions switch to Indonesian", async () => {
  const { page } = await open(1280);
  const en = await page.locator(".moments figcaption").first().textContent();
  await page.click("#lang");
  const id = await page.locator(".moments figcaption").first().textContent();
  assert.notEqual(id.trim(), en.trim());
  await page.close();
});
