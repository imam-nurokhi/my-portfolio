// UI polish and the three.js scenes: a "systems" network behind the hero
// portrait and a globe in the contact section. The 3D layer is an extra: it
// loads after the page, needs WebGL, pauses when off screen and must never
// break the page when WebGL or motion is unavailable.
// Same targets as portfolio.test.mjs: public/index.html by default, or a
// running server when BASE_URL is set.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, statSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright";

const ROOT = new URL("../", import.meta.url);
const path = (p) => fileURLToPath(new URL(p, ROOT));
const URL_UNDER_TEST = process.env.BASE_URL || pathToFileURL(path("public/index.html")).href;
const BUNDLE = "public/js/scenes.js";
// Software WebGL, so the scenes can be exercised in headless Chromium.
const GL_ARGS = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"];

let gl, noGl;

before(async () => {
  gl = await chromium.launch({ args: GL_ARGS });
  noGl = await chromium.launch({ args: ["--disable-gpu", "--disable-webgl", "--disable-3d-apis"] });
});

after(async () => {
  await gl?.close();
  await noGl?.close();
});

async function open(browser, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, ...opts });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("requestfailed", (r) => errors.push(`request failed: ${r.url()}`));
  await page.goto(URL_UNDER_TEST, { waitUntil: "load" });
  return { ctx, page, errors };
}

const stateOf = (page, scene) =>
  page.waitForFunction((s) => {
    const c = document.querySelector(`canvas[data-scene="${s}"]`);
    return c && c.dataset.state ? c.dataset.state : false;
  }, scene, { timeout: 15000 }).then((h) => h.jsonValue());

// ---------- bundle ----------

test("three.js ships as one small, self-contained, up-to-date bundle", () => {
  const src = readFileSync(path(BUNDLE), "utf8");
  const kb = statSync(path(BUNDLE)).size / 1024;
  assert.ok(kb < 560, `${kb.toFixed(0)} KB is too big for a decorative layer`);
  assert.doesNotMatch(src, /\bimport\s*[{("']|\bexport\s*[{*]/, "bundle must be a classic script (works from file:// too)");

  const out = join(mkdtempSync(join(tmpdir(), "scenes-")), "scenes.js");
  execFileSync(path("node_modules/.bin/esbuild"), ["scripts/scenes.src.mjs", "--bundle", "--minify", "--format=iife", "--target=es2020", "--legal-comments=none", `--outfile=${out}`], { cwd: path("."), stdio: "pipe" });
  assert.equal(readFileSync(out, "utf8"), src, "public/js/scenes.js is stale: run npm run scenes");
});

test("the page itself stays lean and loads three.js only after the load event", () => {
  const html = readFileSync(path("public/index.html"), "utf8");
  assert.doesNotMatch(html, /<script[^>]+src=["'][^"']*scenes\.js/, "scenes.js must not block the first render");
  assert.match(html, /js\/scenes\.js/);
  assert.ok(statSync(path("public/index.html")).size < 124000);
});

// ---------- scenes with WebGL ----------

test("with WebGL both scenes render and animate, without console errors", async () => {
  const { ctx, page, errors } = await open(gl);
  assert.equal(await stateOf(page, "hero"), "ready");
  const hero = page.locator('canvas[data-scene="hero"]');
  assert.equal(await hero.getAttribute("aria-hidden"), "true");
  assert.equal(await hero.getAttribute("data-anim"), "1");
  const box = await hero.boundingBox();
  assert.ok(box.width > 300 && box.height > 300, `hero canvas is ${box.width}x${box.height}`);

  // something is actually drawn: compare the canvas area with and without
  // the canvas once it has faded in (the portrait sits on top, so only the
  // scene differs; WebGL buffers cannot be read back directly)
  await page.waitForFunction(() => getComputedStyle(document.querySelector('canvas[data-scene="hero"]')).opacity === "1");
  const vp = page.viewportSize();
  const x0 = Math.max(0, box.x), y0 = Math.max(0, box.y);
  const clip = { x: x0, y: y0, width: Math.min(vp.width, box.x + box.width) - x0, height: Math.min(vp.height, box.y + box.height) - y0 };
  const shot = () => page.screenshot({ clip }).then((b) => b.toString("base64"));
  const withScene = await shot();
  await hero.evaluate((c) => { c.style.visibility = "hidden"; });
  const without = await shot();
  await hero.evaluate((c) => { c.style.visibility = ""; });
  const lit = await page.evaluate(async ([a, b]) => {
    const load = (d) => new Promise((r) => { const i = new Image(); i.onload = () => r(i); i.src = "data:image/png;base64," + d; });
    const [ia, ib] = await Promise.all([load(a), load(b)]);
    const px = (img) => { const c = document.createElement("canvas"); c.width = img.width; c.height = img.height; const x = c.getContext("2d"); x.drawImage(img, 0, 0); return x.getImageData(0, 0, c.width, c.height).data; };
    const da = px(ia), db = px(ib); let n = 0;
    for (let i = 0; i < da.length; i += 4) if (Math.abs(da[i] - db[i]) + Math.abs(da[i + 1] - db[i + 1]) + Math.abs(da[i + 2] - db[i + 2]) > 24) n++;
    return n;
  }, [withScene, without]);
  assert.ok(lit > 1500, `only ${lit} pixels differ with the scene on`);

  await page.locator("#contact").scrollIntoViewIfNeeded();
  assert.equal(await stateOf(page, "globe"), "ready");

  // the hero scene pauses while it is off screen
  await page.waitForTimeout(400);
  assert.equal(await hero.getAttribute("data-running"), "0");
  await page.evaluate(() => scrollTo(0, 0));
  await page.waitForFunction(() => document.querySelector('canvas[data-scene="hero"]').dataset.running === "1");

  assert.deepEqual(errors, []);
  await ctx.close();
});

test("the portrait stays above the 3D layer and readable", async () => {
  const { ctx, page } = await open(gl);
  await stateOf(page, "hero");
  const z = await page.evaluate(() => {
    const r = document.querySelector(".arch").getBoundingClientRect();
    const el = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    return el && el.closest(".arch") ? "arch" : el?.tagName;
  });
  assert.equal(z, "arch");
  await ctx.close();
});

test("reduced motion draws a still frame and does not animate", async () => {
  const { ctx, page, errors } = await open(gl, { reducedMotion: "reduce" });
  assert.equal(await stateOf(page, "hero"), "ready");
  assert.equal(await page.getAttribute('canvas[data-scene="hero"]', "data-anim"), "0");
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("the theme switch recolours the hero scene", async () => {
  const { ctx, page } = await open(gl);
  await stateOf(page, "hero");
  const before = await page.getAttribute('canvas[data-scene="hero"]', "data-theme");
  await page.click("#theme");
  await page.waitForFunction((b) => document.querySelector('canvas[data-scene="hero"]').dataset.theme !== b, before);
  assert.equal(await page.getAttribute('canvas[data-scene="hero"]', "data-theme"), "dark");
  await ctx.close();
});

// ---------- without WebGL ----------

test("without WebGL the page falls back quietly", async () => {
  const { ctx, page, errors } = await open(noGl);
  assert.equal(await stateOf(page, "hero"), "fallback");
  assert.ok(await page.locator(".halo").isVisible(), "the CSS halo stays as the fallback");
  assert.deepEqual(errors, []);
  await ctx.close();
});

// ---------- UI polish ----------

test("facts count up to their real values", async () => {
  const { ctx, page } = await open(gl);
  await page.locator(".facts").scrollIntoViewIfNeeded();
  await page.waitForFunction(() => [...document.querySelectorAll(".facts strong")].map((e) => e.textContent).join("|") === "11+|4–5|20+|30+", null, { timeout: 5000 });
  await ctx.close();
});

test("project cards follow the pointer with a spotlight", async () => {
  const { ctx, page } = await open(gl);
  const card = page.locator(".pcard").first();
  await card.scrollIntoViewIfNeeded();
  await page.waitForTimeout(900);
  const b = await card.boundingBox();
  await page.mouse.move(b.x + b.width * 0.25, b.y + b.height * 0.75);
  const mx = await card.evaluate((e) => e.style.getPropertyValue("--mx"));
  assert.match(mx, /^2\d(\.\d+)?%$/);
  const bg = await card.evaluate((e) => getComputedStyle(e, "::before").backgroundImage);
  assert.match(bg, /radial-gradient/);
  await ctx.close();
});
