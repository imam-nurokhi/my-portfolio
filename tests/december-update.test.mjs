// December 2026 update: custom domain, light theme by default, and the
// Selected Work section refreshed to the current status of each platform
// without exposing internal dev/staging environments.
// Same targets as portfolio.test.mjs: public/index.html by default, or a
// running server when BASE_URL is set.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright";

const ROOT = new URL("../", import.meta.url);
const read = (p) => readFileSync(fileURLToPath(new URL(p, ROOT)), "utf8");
const URL_UNDER_TEST = process.env.BASE_URL || pathToFileURL(fileURLToPath(new URL("public/index.html", ROOT))).href;
const DOMAIN = "mimamnurokhi.my.id";

let browser, page;

before(async () => {
  browser = await chromium.launch();
  page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await page.goto(URL_UNDER_TEST, { waitUntil: "load" });
});

after(async () => {
  await browser?.close();
});

// ---------- domain ----------

test("no source still points at the old vercel.app domain", () => {
  for (const f of ["public/index.html", "src/app/site.ts", "scripts/cv.html", "scripts/og.html", "README.md"]) {
    assert.doesNotMatch(read(f), /imamnurokhi\.vercel\.app/, `${f} still mentions imamnurokhi.vercel.app`);
  }
  assert.match(read("src/app/site.ts"), new RegExp(`SITE_URL = "https://${DOMAIN}"`));
  assert.match(read("scripts/og.html"), new RegExp(`>${DOMAIN.replace(/\./g, "\\.")}<`));
});

// ---------- light theme by default ----------

const bgOf = (p) => p.evaluate(() => getComputedStyle(document.body).backgroundColor);
const LIGHT_BG = "rgb(245, 243, 236)"; // --bg #F5F3EC
const DARK_BG = "rgb(11, 21, 36)"; // --bg #0B1524

test("a visitor whose OS prefers dark still gets the light theme", async () => {
  const ctx = await browser.newContext({ colorScheme: "dark" });
  const p = await ctx.newPage();
  await p.goto(URL_UNDER_TEST, { waitUntil: "load" });
  assert.equal(await bgOf(p), LIGHT_BG);
  assert.notEqual(await p.getAttribute("html", "data-theme"), "dark");
  await ctx.close();
});

test("the theme button switches to dark and the choice persists", async () => {
  const ctx = await browser.newContext({ colorScheme: "dark" });
  const p = await ctx.newPage();
  await p.goto(URL_UNDER_TEST, { waitUntil: "load" });
  await p.click("#theme");
  assert.equal(await p.getAttribute("html", "data-theme"), "dark");
  assert.equal(await bgOf(p), DARK_BG);
  await p.reload({ waitUntil: "load" });
  assert.equal(await bgOf(p), DARK_BG, "dark choice did not survive a reload");
  await p.click("#theme");
  assert.equal(await bgOf(p), LIGHT_BG);
  await ctx.close();
});

test("browser chrome colour is the light one", async () => {
  const metas = await page.$$eval('meta[name="theme-color"]', (ms) => ms.map((m) => m.content));
  assert.deepEqual(metas, ["#F5F3EC"]);
});

// ---------- Selected Work ----------

const STATUS_SEL = "#cards .c-status, #cards .t-head span";
const statusTexts = () => page.$$eval(STATUS_SEL, (els) => els.map((e) => e.textContent.trim()));
const NO_ENV = /\bdev\b|development|staging/i;

test("status labels do not expose dev or staging, in English and Indonesian", async () => {
  for (const lang of ["en", "id"]) {
    for (const s of await statusTexts()) assert.doesNotMatch(s, NO_ENV, `${lang}: status "${s}"`);
    await page.click("#lang");
  }
});

test("cards, bars and structured data do not mention staging", async () => {
  const roles = await page.$$eval("#cards .c-role", (els) => els.map((e) => e.textContent));
  for (const r of roles) assert.doesNotMatch(r, /staging/i, r);
  const bars = await page.$$eval("#cards .bars", (els) => els.map((e) => e.getAttribute("aria-label")));
  for (const b of bars) assert.doesNotMatch(b, NO_ENV, `bars aria-label "${b}"`);
  const ld = await page.locator('script[type="application/ld+json"]').textContent();
  assert.doesNotMatch(ld, /staging/i);
});

const card = (title) => page.locator(".pcard", { has: page.locator(".c-open", { hasText: title }) });
const statusOf = async (title) => (await card(title).locator(".c-status").textContent()).trim();
const onBars = (title) => card(title).locator(".bars i.on").count();

test("Selected Work lists the agreed projects, grouped by company", async () => {
  const titles = await page.$$eval("#cards .c-open", (els) => els.map((e) => e.textContent.trim()));
  assert.deepEqual(titles, [
    "NexProject", "KMS", "SuperApp & SSO", "NexFinance", "NEXA", "NexPOS",
    "Service Desk", "OneAlpha", "OneDataHub", "Audit-Q v1/v2", "OneGRC", "Certificate Validation",
    "Compas", "Independent consulting",
  ]);
  const cats = await page.$$eval("#cards .pcard", (els) => els.map((e) => e.dataset.cat));
  assert.deepEqual(cats.filter((c) => c === "nexora").length, 6);
  assert.deepEqual(cats.filter((c) => c === "cbqa").length, 6);
  assert.equal(await card("Service Desk").getAttribute("data-cat"), "cbqa");
  assert.equal(await card("Certificate Validation").getAttribute("data-cat"), "cbqa");
});

test("retired or unreleased products are gone from the page", () => {
  const html = read("public/index.html");
  for (const name of ["SUPPORT / Resolv", "Resolv", "NexServe", "NexAcademy", "NexAccred", "Tenant edition"]) {
    assert.ok(!html.includes(name), `${name} is still on the page`);
  }
});

test("statuses reflect December 2026", async () => {
  assert.equal(await statusOf("SuperApp"), "Production, internal");
  assert.equal(await onBars("SuperApp"), 5);

  assert.equal(await statusOf("NexFinance"), "Production, client");
  assert.equal(await card("NexFinance").locator(".t-head").count(), 0, "NexFinance shows one edition only");
  assert.equal(await onBars("NexFinance"), 5);

  assert.equal(await statusOf("Service Desk"), "Production");
  assert.match(await card("Service Desk").locator(".c-desc").textContent(), /booking/);
  assert.equal(await statusOf("Certificate Validation"), "Production, public");
  assert.equal(await statusOf("NEXA"), "Production, rebuilding");
  assert.equal(await statusOf("NexPOS"), "Live demo");
  assert.match(await card("NexProject").locator(".c-desc").textContent(), /formerly NEXONE/);
});

test("OneGRC is the multi-framework audit platform with BBS in production", async () => {
  assert.equal(await statusOf("OneGRC"), "Production");
  assert.equal(await card("OneGRC").locator(".t-head").count(), 0, "OneGRC no longer shows two tracks");
  assert.equal(await onBars("OneGRC"), 5);
  const desc = await card("OneGRC").locator(".c-desc").textContent();
  for (const s of ["multi-framework", "Behavior-Based Safety", "Bradley Curve", "ISO 27001"]) assert.ok(desc.includes(s), `desc missing ${s}`);
  const html = read("public/index.html");
  for (const s of ["Assessment engine", "13-site", "SuperApp stack (target)", "Tolan"]) assert.ok(!html.includes(s), `${s} still on the page`);
});

test("filters and counters match 14 projects", async () => {
  assert.equal((await page.locator('.filter[data-f="all"] span').nth(1).textContent()).trim(), "14");
  assert.match(await page.locator("#count").textContent(), /SHOWING 14 PROJECTS/);
  await page.click('.filter[data-f="nexora"]');
  assert.equal(await page.locator(".pcard:not([hidden])").count(), 6);
  await page.click('.filter[data-f="all"]');
  assert.equal(await page.locator(".pcard:not([hidden])").count(), 14);
});

test("the 'also led' list does not repeat projects that have their own card", async () => {
  const also = await page.locator(".also").textContent();
  for (const n of ["NexUMKM", "NexWorkshop"]) assert.ok(also.includes(n), `missing ${n}`);
  for (const n of ["NEXA", "NexPOS", "NEXONE SME"]) assert.ok(!also.includes(n), `${n} should not be in the list`);
});
