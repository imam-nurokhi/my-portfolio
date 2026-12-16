// Tests for the job-search enhancements (CV download, remote availability,
// domain/SEO metadata, external assets). Same targets as portfolio.test.mjs:
// public/index.html by default, or a running server when BASE_URL is set.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright";

const ROOT = new URL("../", import.meta.url);
const pub = (p) => fileURLToPath(new URL(`public/${p}`, ROOT));
const FILE = pub("index.html");
const BASE = process.env.BASE_URL;
const URL_UNDER_TEST = BASE || pathToFileURL(FILE).href;

const SITE = "https://mimamnurokhi.my.id/";
const CV_PATH = "cv/Muhammad_Imam_Nurokhi_CV.pdf";

let browser, page;
const errors = [];

before(async () => {
  browser = await chromium.launch();
  page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("requestfailed", (r) => errors.push(`request failed: ${r.url()}`));
  await page.goto(URL_UNDER_TEST, { waitUntil: "load" });
});

after(async () => {
  await browser?.close();
});

test("canonical, og:url and JSON-LD use the new domain", async () => {
  assert.equal(await page.getAttribute('link[rel="canonical"]', "href"), SITE);
  assert.equal(await page.getAttribute('meta[property="og:url"]', "content"), SITE);
  const ld = await page.locator('script[type="application/ld+json"]').textContent();
  assert.doesNotMatch(ld, /portfolio-nu-azure-20/);
  const graph = JSON.parse(ld)["@graph"];
  assert.equal(graph.find((n) => n["@type"] === "WebSite").url, SITE);
  assert.equal(graph.find((n) => n["@type"] === "Person")["@id"], `${SITE}#person`);
});

test("og:image is an absolute 1200x630 image that exists", async () => {
  const og = await page.getAttribute('meta[property="og:image"]', "content");
  assert.ok(og?.startsWith(SITE), `og:image ${og} is not absolute on ${SITE}`);
  assert.equal(await page.getAttribute('meta[property="og:image:width"]', "content"), "1200");
  assert.equal(await page.getAttribute('meta[property="og:image:height"]', "content"), "630");
  assert.equal(await page.getAttribute('meta[name="twitter:card"]', "content"), "summary_large_image");
  const rel = og.slice(SITE.length);
  const src = BASE ? new URL(rel, BASE).href : pathToFileURL(pub(rel)).href;
  const size = await page.evaluate(
    (s) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok([i.naturalWidth, i.naturalHeight]); i.onerror = no; i.src = s; }),
    src
  );
  assert.deepEqual(size, [1200, 630]);
});

test("hero photo is a cacheable file, not inlined base64", async () => {
  assert.doesNotMatch(readFileSync(FILE, "utf8"), /data:image\/(webp|jpe?g|png);base64/);
  assert.equal(await page.getAttribute("#hero-img", "src"), "img/hero-ideas-540.webp");
  assert.ok(await page.$eval("#hero-img", (i) => i.complete && i.naturalWidth > 0), "hero image did not load");
  assert.ok((await page.getAttribute("#hero-img", "alt"))?.length > 0, "hero image needs alt text");
});

test("CV can be downloaded from the header and the contact section", async () => {
  const links = page.locator(`a[href="${CV_PATH}"][download]`);
  assert.equal(await page.locator(`header.top a[href="${CV_PATH}"][download]`).count(), 1);
  assert.equal(await page.locator(`#contact .c-links a[href="${CV_PATH}"][download]`).count(), 1);
  assert.ok((await links.count()) >= 2);
  if (BASE) {
    const res = await fetch(new URL(CV_PATH, BASE));
    assert.equal(res.status, 200);
    assert.match(res.headers.get("content-type"), /application\/pdf/);
  } else {
    assert.ok(existsSync(pub(CV_PATH)), "CV PDF missing");
    const pdf = readFileSync(pub(CV_PATH));
    assert.equal(pdf.subarray(0, 5).toString(), "%PDF-");
    assert.ok(pdf.length > 10_000, "CV PDF looks empty");
  }
});

test("remote availability is stated in the hero and contact", async () => {
  assert.match(await page.locator(".kicker").textContent(), /OPEN TO REMOTE/);
  const avail = page.locator("#contact .avail");
  assert.equal(await avail.count(), 1);
  assert.equal(
    (await avail.textContent()).trim(),
    "Open to remote Tech Lead, Product or Project Manager roles · GMT+7 · APAC, AU/NZ and US-overlap hours"
  );
  // it sits above the "Hiring a tech lead" prompt
  const order = await page.$$eval("#contact .avail, #contact .c-main > p.mono", (els) => els.map((e) => e.className));
  assert.equal(order[0], "avail mono");
});

test("Indonesian toggle translates availability and meta description", async () => {
  const enDesc = await page.getAttribute('meta[name="description"]', "content");
  await page.click("#lang");
  assert.equal(
    (await page.locator("#contact .avail").textContent()).trim(),
    "Terbuka untuk peran remote Tech Lead, Product atau Project Manager · GMT+7 · zona APAC, AU/NZ dan overlap AS"
  );
  const idDesc = await page.getAttribute('meta[name="description"]', "content");
  assert.notEqual(idDesc, enDesc);
  assert.match(idDesc, /pengalaman|tahun/);
  await page.click("#lang");
  assert.equal(await page.getAttribute('meta[name="description"]', "content"), enDesc);
});

test("KMS role typo is fixed", async () => {
  const role = await page.locator('[data-i18n="nx2r"]').textContent();
  assert.match(role, /and governed enhancement releases/);
  assert.doesNotMatch(role, /and govern enhancement/);
});

test("robots.txt and sitemap.xml point at the new domain", { skip: !BASE }, async () => {
  const robots = await (await fetch(new URL("/robots.txt", BASE))).text();
  assert.match(robots, /Allow: \//);
  assert.match(robots, new RegExp(`Sitemap: ${SITE}sitemap.xml`));
  const res = await fetch(new URL("/sitemap.xml", BASE));
  assert.equal(res.status, 200);
  assert.match(await res.text(), new RegExp(`<loc>${SITE}</loc>`));
});

test("no failed requests or console errors", () => {
  assert.deepEqual(errors, []);
});

test("availability pill is not covered by the contact arrow on mobile", async () => {
  const m = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await m.goto(URL_UNDER_TEST, { waitUntil: "load" });
  const [a, b] = await Promise.all(["#contact .avail", "#contact .big-arrow"].map((s) => m.locator(s).boundingBox()));
  await m.close();
  const overlap = a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
  assert.ok(!overlap, `pill ${JSON.stringify(a)} overlaps arrow ${JSON.stringify(b)}`);
});
