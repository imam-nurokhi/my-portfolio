// The two company-profile builds (compro-1, compro-2) are served as static
// sub-sites under /portfolio/<name>. Static checks always run; the HTTP and
// browser checks need a running server (BASE_URL), because clean URLs such as
// /portfolio/compro-1/about depend on the Next rewrites.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const BASE_URL = process.env.BASE_URL;
const ORIGIN = "https://mimamnurokhi.my.id";
const SITES = {
  "compro-1": ["index", "about", "services", "products", "contact", "404"],
  "compro-2": ["index", "about", "services", "products", "contact", "404",
    "products/nexone-erp", "products/nexone-umkm", "products/nexfinance"],
};

const dirOf = (site) => join(ROOT, "public", "portfolio", site);
const walk = (d) => readdirSync(d).flatMap((f) => {
  const p = join(d, f);
  return statSync(p).isDirectory() ? walk(p) : [p];
});
const htmlFiles = (site) => walk(dirOf(site)).filter((f) => f.endsWith(".html"));
// href / src / action / srcset values and url(...) in inline styles
const refsIn = (html) => {
  const out = [];
  for (const m of html.matchAll(/\s(?:href|src|action|poster)="([^"]*)"/g)) out.push(m[1]);
  for (const m of html.matchAll(/\ssrcset="([^"]*)"/g)) for (const part of m[1].split(",")) out.push(part.trim().split(/\s+/)[0]);
  return out.map((r) => r.replace(/&amp;/g, "&")).filter(Boolean);
};

// ---------- static output ----------

for (const [site, pages] of Object.entries(SITES)) {
  test(`${site}: every page is built`, () => {
    for (const p of pages) assert.ok(existsSync(join(dirOf(site), `${p}.html`)), `${site}/${p}.html missing`);
  });

  test(`${site}: every local link and asset stays under /portfolio/${site} and exists`, () => {
    const prefix = `/portfolio/${site}`;
    for (const file of htmlFiles(site)) {
      const name = relative(dirOf(site), file);
      for (const ref of refsIn(readFileSync(file, "utf8"))) {
        if (!ref.startsWith("/") || ref.startsWith("//")) continue;
        assert.ok(ref === prefix || ref.startsWith(prefix + "/") || ref.startsWith(prefix + "#") || ref.startsWith(prefix + "?"),
          `${name}: "${ref}" escapes ${prefix}`);
        const path = ref.slice(prefix.length).split(/[?#]/)[0].replace(/^\//, "");
        const target = path === "" ? "index.html" : /\.[a-z0-9]+$/i.test(path) ? path : `${path}.html`;
        assert.ok(existsSync(join(dirOf(site), target)), `${name}: "${ref}" points at a missing file (${target})`);
      }
    }
  });

  test(`${site}: web manifest icons use the sub-path`, () => {
    const m = JSON.parse(readFileSync(join(dirOf(site), "site.webmanifest"), "utf8"));
    for (const i of m.icons) assert.ok(i.src.startsWith(`/portfolio/${site}/`), i.src);
  });

  test(`${site}: SEO head — indexable, clean canonical, social image, unique titles`, () => {
    const titles = new Map(), descs = new Map();
    for (const p of SITES[site]) {
      const html = readFileSync(join(dirOf(site), `${p}.html`), "utf8");
      const clean = `${ORIGIN}/portfolio/${site}${p === "index" ? "" : "/" + p}`;
      const meta = (attr, key) => (html.match(new RegExp(`<meta ${attr}="${key}" content="([^"]*)"`)) || [])[1];
      assert.match(html, /<html lang="en"/);
      assert.doesNotMatch(html, /rel="sitemap"/, `${p}: points at a sitemap the sub-site does not serve`);
      if (p === "404") { assert.match(meta("name", "robots") || "", /noindex/, "the 404 page must not be indexed"); continue; }
      assert.ok(!/noindex/.test(meta("name", "robots") || ""), `${p}: must be indexable`);
      assert.equal((html.match(/<link rel="canonical" href="([^"]*)"/) || [])[1], clean, `${p}: canonical`);
      assert.equal(meta("property", "og:url"), clean, `${p}: og:url`);
      for (const img of [meta("property", "og:image"), meta("name", "twitter:image")]) {
        assert.ok(img?.startsWith(`${ORIGIN}/portfolio/${site}/`), `${p}: social image ${img}`);
        assert.ok(existsSync(join(dirOf(site), img.slice(`${ORIGIN}/portfolio/${site}/`.length))), `${p}: ${img} missing`);
      }
      const title = ((html.match(/<title>([^<]*)<\/title>/) || [])[1] || "").replace(/&amp;/g, "&");
      const desc = meta("name", "description") || "";
      assert.ok(title.length >= 10 && title.length <= 70, `${p}: title length ${title.length}`);
      assert.ok(desc.length >= 50 && desc.length <= 160, `${p}: description length ${desc.length}`);
      assert.ok(!titles.has(title), `${p}: title duplicates ${titles.get(title)}`);
      assert.ok(!descs.has(desc), `${p}: description duplicates ${descs.get(desc)}`);
      titles.set(title, p); descs.set(desc, p);
      assert.equal((html.match(/<h1[\s>]/g) || []).length, 1, `${p}: exactly one h1`);
      for (const img of html.match(/<img\b[^>]*>/g) || []) {
        assert.match(img, /\salt(?:="|[\s>])/, `${p}: img without alt: ${img.slice(0, 80)}`);
        assert.match(img, /\swidth="\d+"[^>]*\sheight="\d+"|\sheight="\d+"[^>]*\swidth="\d+"/, `${p}: img without size: ${img.slice(0, 80)}`);
      }
    }
  });

  test(`${site}: structured data parses and points at the pages actually served`, () => {
    for (const file of htmlFiles(site)) {
      const name = relative(dirOf(site), file);
      const blocks = [...readFileSync(file, "utf8").matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
      if (!name.startsWith("404")) assert.ok(blocks.length >= 2, `${name}: Organization + WebSite expected`);
      for (const [, json] of blocks) {
        const text = JSON.stringify(JSON.parse(json));
        assert.doesNotMatch(text, /"https:\/\/nexoratech\.co[/"#]/, `${name}: JSON-LD links the other domain`);
        for (const [u] of text.matchAll(/https:\/\/mimamnurokhi\.my\.id[^"]*/g)) {
          assert.ok(u.startsWith(`${ORIGIN}/portfolio/${site}`), `${name}: ${u} outside the sub-site`);
          assert.doesNotMatch(u, /\.html\b/, `${name}: ${u} is not the clean URL`);
        }
      }
    }
  });
}

test("the site manifest lists every indexable page, and the sitemap uses it", () => {
  const m = JSON.parse(readFileSync(join(ROOT, "src/generated/compro.json"), "utf8"));
  for (const [site, pages] of Object.entries(SITES)) {
    assert.deepEqual([...m[site].pages].sort(), pages.filter((p) => p !== "404").map((p) => (p === "index" ? "" : p)).sort());
    assert.match(m[site].notFound, /<html/);
  }
  assert.match(readFileSync(join(ROOT, "src/app/sitemap.ts"), "utf8"), /generated\/compro\.json/);
});

test("next config serves the clean sub-site URLs from the manifest", () => {
  const cfg = readFileSync(join(ROOT, "next.config.ts"), "utf8");
  assert.match(cfg, /generated\/compro\.json/);
});

// ---------- served (BASE_URL) ----------

let browser;
before(async () => { if (BASE_URL) browser = await chromium.launch(); });
after(async () => { await browser?.close(); });

const served = { skip: !BASE_URL && "needs BASE_URL (running server)" };

for (const [site, pages] of Object.entries(SITES)) {
  test(`${site}: clean URLs answer 200 and unknown pages 404`, served, async () => {
    for (const p of pages.filter((x) => x !== "404")) {
      const path = p === "index" ? `/portfolio/${site}` : `/portfolio/${site}/${p}`;
      const res = await fetch(BASE_URL + path);
      assert.equal(res.status, 200, `${path} -> ${res.status}`);
      assert.match(res.headers.get("content-type"), /text\/html/);
      const body = await res.text();
      assert.match(body, /Nexora/);
      assert.ok(body.includes(`<link rel="canonical" href="${ORIGIN}${path}"`), `${path}: canonical is not this URL`);
      const old = await fetch(`${BASE_URL}/portfolio/${site}/${p}.html`, { redirect: "manual" });
      assert.ok([301, 308].includes(old.status), `${p}.html should redirect permanently, got ${old.status}`);
      assert.equal(new URL(old.headers.get("location"), BASE_URL).pathname, path);
    }
    const slash = await fetch(`${BASE_URL}/portfolio/${site}/`);
    assert.equal(slash.status, 200, "trailing slash still reaches the home page");
    const missing = await fetch(`${BASE_URL}/portfolio/${site}/no-such-page`);
    assert.equal(missing.status, 404, "unknown pages are real 404s, not soft 404s");
    const missingBody = await missing.text();
    assert.match(missingBody, /Nexora/, "the sub-site's own 404 page is shown");
    assert.match(missingBody, /noindex/);
    const html = await (await fetch(`${BASE_URL}/portfolio/${site}`)).text();
    const asset = html.match(/\/portfolio\/[a-z0-9-]+\/_astro\/[^"]+\.(?:css|js)/)[0];
    assert.match((await fetch(BASE_URL + asset)).headers.get("cache-control") || "", /immutable/, "hashed assets cache for a year");
  });

  test(`${site}: pages load with no failed requests or script errors, and the nav works`, served, async () => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    const problems = [];
    page.on("pageerror", (e) => problems.push(`pageerror: ${e.message}`));
    page.on("console", (m) => { if (m.type() === "error") problems.push(`console: ${m.text()}`); });
    page.on("response", (r) => {
      if (r.url().startsWith(BASE_URL) && r.status() >= 400) problems.push(`${r.status()} ${r.url()}`);
    });
    for (const p of pages.filter((x) => x !== "404")) {
      await page.goto(`${BASE_URL}/portfolio/${site}${p === "index" ? "" : "/" + p}`, { waitUntil: "networkidle" });
    }
    await page.goto(`${BASE_URL}/portfolio/${site}`, { waitUntil: "networkidle" });
    await page.locator('header a[href$="/about"]').first().click();
    await page.waitForURL(`**/portfolio/${site}/about`);
    assert.match(await page.title(), /About/i);
    await page.close();
    assert.deepEqual(problems, []);
  });
}

test("the sitemap lists every sub-site page by its clean URL", served, async () => {
  const xml = await (await fetch(`${BASE_URL}/sitemap.xml`)).text();
  assert.match(xml, new RegExp(`<loc>${ORIGIN}/</loc>`), "the portfolio home stays in the sitemap");
  for (const [site, pages] of Object.entries(SITES)) for (const p of pages.filter((x) => x !== "404")) {
    const loc = `${ORIGIN}/portfolio/${site}${p === "index" ? "" : "/" + p}`;
    assert.ok(xml.includes(`<loc>${loc}</loc>`), `sitemap misses ${loc}`);
  }
});
