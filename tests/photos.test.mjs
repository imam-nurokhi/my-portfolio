// Hero portrait: the "Same person, bigger ideas" picture. The About photo row
// was removed on request. Runs against public/index.html, or BASE_URL.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright";

const pub = (p) => fileURLToPath(new URL(`../public/${p}`, import.meta.url));
const FILE = pub("index.html");
const HTML = readFileSync(FILE, "utf8");
const URL_UNDER_TEST = process.env.BASE_URL || pathToFileURL(FILE).href;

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

test("hero photo exists in two sizes and stays light; About photos are not shipped", () => {
  for (const m of ["think", "write", "frame", "coffee"]) for (const w of [400, 800]) assert.ok(!existsSync(pub(`img/moment-${m}-${w}.webp`)), `moment-${m}-${w}.webp still shipped`);
  const files = [["hero-ideas", [540, 1080]]];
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

test("About has no photo row (removed on request)", () => {
  assert.doesNotMatch(HTML, /class="moments|moment-|data-i18n="mo\d"|\.moments/);
});

test("structured data and social cards carry a photo of the person", () => {
  const person = HTML.match(/\{"@type":"Person"[^\n]*/)[0];
  assert.match(person, /"image":"https:\/\/mimamnurokhi\.my\.id\/img\/hero-ideas-1080\.webp"/);
});

test("hero photo loads at desktop and phone widths", async () => {
  for (const width of [1280, 390]) {
    const { page, errors } = await open(width);
    assert.ok(await page.$eval("#hero-img", (i) => i.complete && i.naturalWidth > 0), `hero image did not load at ${width}px`);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `overflow at ${width}px`);
    assert.deepEqual(errors, []);
    await page.close();
  }
});
