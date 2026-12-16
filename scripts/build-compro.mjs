// Build a company-profile repo (Astro) as a static sub-site of this portfolio:
//   node scripts/build-compro.mjs <name> <path-to-clone>
// e.g. node scripts/build-compro.mjs compro-1 ../compro-1
// Output: public/portfolio/<name>/, served at /portfolio/<name> (see next.config.ts).
//
// The source repos stay untouched. A scratch copy is built with Astro's --base,
// then root-relative links the templates hard-code ("/about", "/favicon.svg")
// are moved under the sub-path, and every absolute URL in the head (canonical,
// og:url, og:image, JSON-LD) is pointed at the clean URL that is actually
// served here. src/generated/compro.json records the pages (for the rewrites
// and the sitemap) and the 404 page (served with a real 404 status).
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const [name, srcArg] = process.argv.slice(2);
if (!/^compro-\d+$/.test(name || "") || !srcArg) {
  console.error("usage: node scripts/build-compro.mjs compro-N <path-to-clone>");
  process.exit(1);
}
const ROOT = fileURLToPath(new URL("../", import.meta.url));
const SRC = resolve(srcArg);
const BASE = `/portfolio/${name}`;
const SITE = "https://mimamnurokhi.my.id";
const WORK = join(process.env.XDG_CACHE_HOME || join(homedir(), ".cache"), "compro-build", name);
const OUT = join(ROOT, "public", "portfolio", name);

const run = (cmd, args) => execFileSync(cmd, args, { cwd: WORK, stdio: "inherit" });
const walk = (d) => readdirSync(d).flatMap((f) => {
  const p = join(d, f);
  return statSync(p).isDirectory() ? walk(p) : [p];
});

// 1. fresh scratch copy (keep node_modules between runs when the lockfile is unchanged)
mkdirSync(WORK, { recursive: true });
for (const f of readdirSync(WORK)) if (f !== "node_modules" && f !== ".lock-stamp") rmSync(join(WORK, f), { recursive: true, force: true });
for (const f of ["src", "public", "package.json", "package-lock.json", "astro.config.mjs", "tsconfig.json"]) {
  if (existsSync(join(SRC, f))) cpSync(join(SRC, f), join(WORK, f), { recursive: true, filter: (p) => !p.endsWith(".DS_Store") });
}

// 2a. the company's own URL becomes the sub-site URL, so JSON-LD and links built
//     from SITE.url describe the pages served here
const consts = join(WORK, "src/consts.ts");
const c = readFileSync(consts, "utf8");
const c2 = c.replace(/(\n\s*url:\s*)'[^']*'/, `$1'${SITE}${BASE}'`);
if (c2 === c) throw new Error("consts.ts: SITE.url not found; update build-compro.mjs");
writeFileSync(consts, c2);

// 2b. search results cut titles near 60-70 characters and descriptions near 160
const SEO_EDITS = [
  ["src/pages/services.astro",
    'title="IT Services: Managed IT, Cloud, Cybersecurity & Custom Development"',
    'title="IT Services: Managed IT, Cloud, Security & Custom Software"'],
  ["src/pages/services.astro",
    `description="Nexora's five service pillars: OpsCare managed IT, CloudSpace cloud and modern workplace, SecureGov governance and cybersecurity, CoreBuild custom development, and DigitalSuite SaaS."`,
    `description="Nexora's five IT service pillars: managed IT, cloud and modern workplace, governance and cybersecurity, custom development, and SaaS."`],
  ["src/pages/products.astro",
    `description="Nexora's software catalog: NEXONE ERP for integrated business management, NEXONE UMKM for small business POS and operations, and NexFinance for school finance. Book a free demo."`,
    `description="Nexora's software: NEXONE ERP for business management, NEXONE UMKM for small-business POS, and NexFinance for school finance. Book a free demo."`],
];
for (const [file, from, to] of SEO_EDITS) {
  const f = join(WORK, file);
  const text = readFileSync(f, "utf8");
  if (!text.includes(from)) console.warn(`SEO edit skipped, text changed upstream: ${file}`);
  writeFileSync(f, text.replace(from, to));
}

// 2c. the header marks the current page from the URL path; strip the base first
const header = join(WORK, "src/components/Header.astro");
const h = readFileSync(header, "utf8");
const patched = h.replace("Astro.url.pathname.replace(", "Astro.url.pathname.slice(import.meta.env.BASE_URL.replace(/\\/$/, '').length).replace(");
if (patched === h) throw new Error("Header.astro: current-page logic not found; update build-compro.mjs");
writeFileSync(header, patched);

// 3. install (only when the lockfile changed) and build with the sub-path
const lock = readFileSync(join(WORK, "package-lock.json"), "utf8");
const stamp = join(WORK, ".lock-stamp");
if (!existsSync(join(WORK, "node_modules")) || !existsSync(stamp) || readFileSync(stamp, "utf8") !== lock) {
  run("npm", ["ci", "--no-audit", "--no-fund"]);
  writeFileSync(stamp, lock);
}
run("npx", ["astro", "build", "--base", BASE, "--site", SITE]);

// 4. move hard-coded root links under the base, clean absolute URLs, drop robots/sitemap
const DIST = join(WORK, "dist");
const HOME_DESCRIPTION = "Nexora is a Jakarta IT company: managed IT, cloud, cybersecurity, custom software and the SaaS products NEXONE ERP, NEXONE UMKM and NexFinance.";
const ORIGIN_RE = new RegExp(`${SITE.replace(/[.]/g, "\\.")}(/[^"'\\s<>)]*)?`, "g");
// absolute URL on this origin -> under the base, without .html / index
const fixAbs = (_, path = "/") => {
  let p = path.replace(/\\\//g, "/");
  const [, pathname, rest = ""] = p.match(/^([^?#]*)(.*)$/);
  let q = pathname.startsWith(BASE + "/") || pathname === BASE ? pathname : BASE + (pathname === "/" ? "" : pathname);
  q = q.replace(/\/index(\.html)?$/, "").replace(/\.html$/, "").replace(/\/$/, "");
  return SITE + q + rest;
};
for (const f of ["robots.txt", "sitemap-index.xml", "sitemap-0.xml"]) rmSync(join(DIST, f), { force: true });
const fix = (url) => {
  if (!url.startsWith("/") || url.startsWith("//") || url === BASE || url.startsWith(BASE + "/") || url.startsWith(BASE + "#") || url.startsWith(BASE + "?")) return url;
  return url === "/" ? BASE : url.startsWith("/#") || url.startsWith("/?") ? BASE + url.slice(1) : BASE + url;
};
for (const file of walk(DIST)) {
  if (file.endsWith(".html")) {
    let html = readFileSync(file, "utf8");
    html = html.replace(/(\s(?:href|src|action|poster)=")([^"]*)"/g, (_, a, v) => `${a}${fix(v)}"`);
    html = html.replace(/(\ssrcset=")([^"]*)"/g, (_, a, v) => `${a}${v.split(",").map((s) => s.trim().replace(/^\S+/, fix)).join(", ")}"`);
    html = html.replace(/<link rel="sitemap"[^>]*>/g, "");
    html = html.replace(ORIGIN_RE, fixAbs);
    // search snippets are cut near 160 characters; the home page reuses the long company blurb
    if (file === join(DIST, "index.html")) {
      html = html.replace(/(<meta (?:name="description"|property="og:description"|name="twitter:description") content=")[^"]*"/g, `$1${HOME_DESCRIPTION}"`);
    }
    writeFileSync(file, html);
  } else if (file.endsWith(".webmanifest")) {
    const m = JSON.parse(readFileSync(file, "utf8"));
    for (const i of m.icons || []) i.src = fix(i.src);
    if (m.start_url) m.start_url = fix(m.start_url);
    if (m.scope) m.scope = fix(m.scope);
    writeFileSync(file, JSON.stringify(m, null, 2) + "\n");
  }
}

const sha = (() => { try { return execFileSync("git", ["-C", SRC, "rev-parse", "--short", "HEAD"]).toString().trim(); } catch { return "unknown"; } })();

// 5. publish
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
cpSync(DIST, OUT, { recursive: true, filter: (p) => !p.endsWith(".DS_Store") });

// 6. manifest for next.config.ts (rewrites) and src/app/sitemap.ts
const MANIFEST = join(ROOT, "src", "generated", "compro.json");
mkdirSync(dirname(MANIFEST), { recursive: true });
const manifest = existsSync(MANIFEST) ? JSON.parse(readFileSync(MANIFEST, "utf8")) : {};
const pages = walk(OUT).filter((f) => f.endsWith(".html") && !f.endsWith("404.html"))
  .map((f) => relative(OUT, f).replace(/\.html$/, "").replace(/^index$/, "")).sort();
manifest[name] = { source: sha, builtAt: new Date().toISOString().slice(0, 10), pages, notFound: readFileSync(join(OUT, "404.html"), "utf8") };
writeFileSync(MANIFEST, JSON.stringify(Object.fromEntries(Object.entries(manifest).sort()), null, 2) + "\n");
console.log(`built ${name} from ${SRC} @ ${sha} -> public/portfolio/${name}`);
