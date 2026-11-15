// Builds generated static assets from their HTML sources:
//   scripts/og.html -> public/og.jpg (1200x630 social preview)
//   scripts/cv.html -> public/cv/Muhammad_Imam_Nurokhi_CV.pdf
// Run with `npm run assets` after changing either source.
import { mkdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright";

const at = (p) => fileURLToPath(new URL(`../${p}`, import.meta.url));
const browser = await chromium.launch();

const og = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await og.goto(pathToFileURL(at("scripts/og.html")).href, { waitUntil: "networkidle" });
await og.screenshot({ path: at("public/og.jpg"), type: "jpeg", quality: 88 });

mkdirSync(at("public/cv"), { recursive: true });
const cv = await browser.newPage();
await cv.goto(pathToFileURL(at("scripts/cv.html")).href, { waitUntil: "networkidle" });
await cv.pdf({ path: at("public/cv/Muhammad_Imam_Nurokhi_CV.pdf"), format: "A4", preferCSSPageSize: true, printBackground: true });

await browser.close();
console.log("built public/og.jpg and public/cv/Muhammad_Imam_Nurokhi_CV.pdf");
