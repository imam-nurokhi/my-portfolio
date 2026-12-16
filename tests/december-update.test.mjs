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

const card = (title) => page.locator(".pcard", { has: page.locator(".c-open", { hasText: title }) });
const descOf = async (title) => (await card(title).locator(".c-desc").textContent()).trim();

test("cards carry no release status, legend or progress bars", async () => {
  for (const sel of [".legend", "#cards .c-status", "#cards .bars", "#cards .tracks", "#d-status", "#d-tracks"]) {
    assert.equal(await page.locator(sel).count(), 0, `${sel} is still on the page`);
  }
  const html = read("public/index.html");
  assert.doesNotMatch(html, /release gate it has actually passed|gerbang rilis terakhir/);
});

test("roles and structured data do not mention staging", async () => {
  const roles = await page.$$eval("#cards .c-role", (els) => els.map((e) => e.textContent));
  for (const r of roles) assert.doesNotMatch(r, /staging/i, r);
  const ld = await page.locator('script[type="application/ld+json"]').textContent();
  assert.doesNotMatch(ld, /staging/i);
});

test("Selected Work lists the agreed projects, grouped by company", async () => {
  const titles = await page.$$eval("#cards .c-open", (els) => els.map((e) => e.textContent.trim()));
  assert.deepEqual(titles, [
    "NexProject", "KMS", "SuperApp & SSO", "NexFinance", "NEXA", "NexPOS",
    "Service Desk", "OneAlpha", "OneDataHub", "Audit-Q v1/v2", "OneGRC", "Certificate Validation",
    "Telunjuk.com", "Compas", "PT PLN Energi Gas", "Beli Royal Enfield",
  ]);
  const cats = await page.$$eval("#cards .pcard", (els) => els.map((e) => e.dataset.cat));
  assert.deepEqual(cats.filter((c) => c === "nexora").length, 6);
  assert.deepEqual(cats.filter((c) => c === "cbqa").length, 6);
  assert.deepEqual(cats.filter((c) => c === "earlier").length, 4);
  assert.equal(await card("Service Desk").getAttribute("data-cat"), "cbqa");
  assert.equal(await card("Certificate Validation").getAttribute("data-cat"), "cbqa");
});

test("retired or unreleased products are gone from the page", () => {
  const html = read("public/index.html");
  for (const name of ["SUPPORT / Resolv", "Resolv", "NexServe", "NexAcademy", "NexAccred", "Tenant edition"]) {
    assert.ok(!html.includes(name), `${name} is still on the page`);
  }
});

test("project descriptions say what each product does", async () => {
  assert.match(await descOf("NexProject"), /formerly NEXONE/);
  assert.match(await descOf("Service Desk"), /booking/);
  assert.match(await descOf("SuperApp"), /One login/);
  assert.match(await descOf("Certificate Validation"), /certificate number/);
  const t = await descOf("Telunjuk.com");
  assert.match(t, /renamed Compas/);
  assert.match(t, /compas\.co\.id/);
  assert.match(read("public/index.html"), /Telunjuk\.com \(now Compas\)/, "experience entry names the rename");
});

test("OneGRC is the multi-framework audit platform with BBS in production", async () => {
  const desc = await descOf("OneGRC");
  for (const s of ["multi-framework", "Behavior-Based Safety", "Bradley Curve", "ISO 27001"]) assert.ok(desc.includes(s), `desc missing ${s}`);
  const html = read("public/index.html");
  for (const s of ["Assessment engine", "13-site", "SuperApp stack (target)", "Tolan"]) assert.ok(!html.includes(s), `${s} still on the page`);
});

// ---------- About, AI lab and headline role ----------

test("About facts fill the right-hand column on desktop", async () => {
  const copy = await page.locator(".about-copy").boundingBox();
  const facts = await page.locator(".facts").boundingBox();
  assert.ok(facts.x > copy.x + copy.width - 1, "facts sit to the right of the copy");
  assert.ok(facts.y < copy.y + copy.height / 2, "facts start alongside the copy, not under it");
  assert.equal(await page.locator(".about-copy .facts").count(), 0);
});

test("About facts stack under the copy on mobile", async () => {
  const p = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await p.goto(URL_UNDER_TEST, { waitUntil: "load" });
  const copy = await p.locator(".about-copy").boundingBox();
  const facts = await p.locator(".facts").boundingBox();
  assert.ok(facts.y >= copy.y + copy.height - 1);
  await p.close();
});

test("the AI lab names the AI Agent and shows no test-count numbers", async () => {
  const heads = await page.$$eval(".ai-list h3", (els) => els.map((e) => e.textContent.trim()));
  assert.equal(heads[0], "AI Agent");
  const html = read("public/index.html");
  assert.ok(!/Agent Harness|core harness tests|tes inti harness/.test(html), "old harness wording remains");
  assert.equal(await page.locator(".evidence").count(), 0, "the 366 / 100% block was removed on request");
  assert.doesNotMatch(html, /\bev[34]\b|366|63%|\.evidence/);
});

test("headline role reads Tech Lead, Product and Project Manager", async () => {
  assert.match(await page.locator('[data-i18n="kick"]').textContent(), /^TECH LEAD, PRODUCT AND PROJECT MANAGER · JAKARTA/);
  assert.match(await page.title(), /Tech Lead, Product & Project Manager/);
  assert.doesNotMatch(read("public/index.html"), /SOFTWARE ARCHITECT\b|Software Architect\b/);
});

test("filters and counters match 16 projects", async () => {
  assert.equal((await page.locator('.filter[data-f="all"] span').nth(1).textContent()).trim(), "16");
  assert.match(await page.locator("#count").textContent(), /SHOWING 16 PROJECTS/);
  await page.click('.filter[data-f="nexora"]');
  assert.equal(await page.locator(".pcard:not([hidden])").count(), 6);
  await page.click('.filter[data-f="earlier"]');
  assert.equal(await page.locator(".pcard:not([hidden])").count(), 4);
  await page.click('.filter[data-f="all"]');
  assert.equal(await page.locator(".pcard:not([hidden])").count(), 16);
});

const SITES = {
  "Compas": "https://compas.co.id/",
  "PT PLN Energi Gas": "https://www.plnenergigas.co.id/",
  "Beli Royal Enfield": "https://beliroyalenfield.com/",
};

test("Compas, PLN Energi Gas and Beli Royal Enfield link to their sites in a new tab", async () => {
  await page.setViewportSize({ width: 1280, height: 900 });
  for (const [title, href] of Object.entries(SITES)) {
    const a = card(title).locator("a.c-link");
    assert.equal(await a.count(), 1, `${title} has no site link`);
    assert.equal(await a.getAttribute("href"), href);
    assert.equal(await a.getAttribute("target"), "_blank");
    assert.match(await a.getAttribute("rel"), /noopener/);
    await a.scrollIntoViewIfNeeded();
    const onTop = await a.evaluate((el) => {
      const r = el.getBoundingClientRect();
      return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
    });
    assert.ok(onTop, `${title} link is covered by the card's click area`);
    assert.ok((await card(title).locator(".c-desc").textContent()).trim().length > 80, `${title} needs a description`);
  }
  assert.equal(await card("Telunjuk.com").locator("a.c-link").count(), 0);
});

test("the project dialog shows the site link only for cards that have one", async () => {
  await card("Compas").locator(".c-open").click();
  const d = page.locator("#d-link");
  assert.ok(await d.isVisible());
  assert.equal(await d.getAttribute("href"), "https://compas.co.id/");
  assert.equal(await d.getAttribute("target"), "_blank");
  await page.click("#d-close");
  await card("KMS").locator(".c-open").click();
  assert.ok(!(await d.isVisible()), "KMS has no site link");
  await page.click("#d-close");
});

test("independent consulting is split into client cards; the Odoo work stays in Experience", () => {
  const html = read("public/index.html");
  assert.ok(!html.includes("Independent consulting"));
  assert.match(html, /data-i18n="lane">[^<]*Odoo 18/);
});

test("the 'also led' list does not repeat projects that have their own card", async () => {
  const also = await page.locator(".also").textContent();
  for (const n of ["NexUMKM", "NexWorkshop"]) assert.ok(also.includes(n), `missing ${n}`);
  for (const n of ["NEXA", "NexPOS", "NEXONE SME"]) assert.ok(!also.includes(n), `${n} should not be in the list`);
});

test("header subtitle reads Tech Lead, Product and Project Manager and does not collide with the nav", async () => {
  assert.equal((await page.locator('[data-i18n="brandsub"]').textContent()).trim(), "TECH LEAD, PRODUCT AND PROJECT MANAGER");
  assert.doesNotMatch(read("public/index.html"), /TECH LEAD \/ ARCHITECTURE|TECH LEAD \/ ARSITEKTUR/);
  for (const width of [1440, 1280, 1180, 1024, 768, 390]) {
    const p = await browser.newPage({ viewport: { width, height: 800 } });
    await p.goto(URL_UNDER_TEST, { waitUntil: "load" });
    const overlap = await p.evaluate(() => {
      const brand = document.querySelector(".brand").getBoundingClientRect();
      const others = [...document.querySelectorAll(".nav, .actions")].map((e) => e.getBoundingClientRect()).filter((r) => r.width > 0);
      return others.some((r) => r.left < brand.right && r.right > brand.left && r.top < brand.bottom && r.bottom > brand.top);
    });
    assert.ok(!overlap, `header items overlap at ${width}px`);
    await p.close();
  }
});

test("Keycloak is gone: it was never implemented", () => {
  for (const f of ["public/index.html", "scripts/cv.html"]) assert.doesNotMatch(read(f), /keycloak/i, f);
});

test("Contact asks for the new role, in English and Indonesian", async () => {
  const p = await browser.newPage();
  await p.goto(URL_UNDER_TEST, { waitUntil: "load" });
  assert.equal((await p.locator('[data-i18n="c-k"]').textContent()).trim(), "HIRING A TECH LEAD, PRODUCT OR PROJECT MANAGER?");
  await p.click("#lang");
  assert.equal((await p.locator('[data-i18n="c-k"]').textContent()).trim(), "MENCARI TECH LEAD, PRODUCT ATAU PROJECT MANAGER?");
  await p.close();
  assert.doesNotMatch(read("public/index.html"), /Architect roles|OR ARCHITECT|Arsitek remote|ATAU ARSITEK/);
  assert.doesNotMatch(read("scripts/cv.html"), /Tech Lead and software architect/);
});
