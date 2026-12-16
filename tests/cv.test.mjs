// The downloadable CV must mirror the owner's OrgScale CV, minus the phone
// number (the PDF is public), and point at the current domain.
// Needs poppler's pdftotext/pdfinfo; skipped when they are not installed.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const PDF = fileURLToPath(new URL("../public/cv/Muhammad_Imam_Nurokhi_CV.pdf", import.meta.url));
const run = (cmd, args) => execFileSync(cmd, args, { encoding: "utf8" });
let hasPoppler = true;
try { run("pdftotext", ["-v"]); } catch { hasPoppler = false; }

const text = () => run("pdftotext", ["-layout", PDF, "-"]).replace(/\s+/g, " ");

test("CV is a one-page A4 PDF titled for the owner", { skip: !hasPoppler }, () => {
  const info = run("pdfinfo", [PDF]);
  assert.match(info, /Pages:\s+1\n/);
  assert.match(info, /Page size:.*\(A4\)/);
  assert.match(info, /Title:\s+Muhammad Imam Nurokhi – CV/);
});

test("CV has no phone number", { skip: !hasPoppler }, () => {
  const t = text();
  assert.doesNotMatch(t, /\+62|819[-\s]?5331|5331[-\s]?9918/);
  assert.doesNotMatch(t, /\+?\d[\d\s-]{9,}\d/);
});

test("CV links to the current domain and profiles", { skip: !hasPoppler }, () => {
  const t = text();
  assert.match(t, /mimamnurokhi\.my\.id/);
  assert.doesNotMatch(t, /vercel\.app/);
  assert.doesNotMatch(t, /portfolio-nu-azure-20/);
  for (const s of ["mimamnuro@gmail.com", "linkedin.com/in/muhammad-imam-nurokhi", "github.com/imam-nurokhi"]) {
    assert.ok(t.includes(s), `missing ${s}`);
  }
});

test("CV names current projects, including OneGRC", { skip: !hasPoppler }, () => {
  const t = text();
  assert.ok(t.includes("NexProject / Service Desk:"), "missing NexProject / Service Desk");
  assert.doesNotMatch(t, /NEXONE|SUPPORT:/);
  assert.ok(t.includes("OneGRC (client: CBQA Global)"), "missing OneGRC");
  assert.match(t, /Behavior-\s?Based Safety/);
  assert.doesNotMatch(t, /Tolan/);
  assert.doesNotMatch(t, /Keycloak/i);
});

test("CV carries the OrgScale content", { skip: !hasPoppler }, () => {
  const t = text();
  for (const s of [
    "Tech Lead, Product & Project Manager · Backend Product Engineering",
    "Jakarta, Indonesia (GMT+7) · Open to remote",
    "Comfortable working fully remote with overlap to Malaysian hours.",
    "AI Agent tests",
    "later renamed Compas",
    "Authored SPEC-001, the platform standard for the app suite",
    "NexFinance: tech lead and business analyst",
    "closed a CI gap where deploys reported success without shipping",
    "OneAlpha (client: CBQA Global): principal engineer and architect",
    "Set up pull-based continuous deployment with automatic rollback",
    "Independent IT Consultant (part-time) · Self-employed",
    "Leadership & AI: Technical leadership, mentoring",
    "Certifications: ISO/IEC 27001:2022 Awareness · Data Privacy Protection (2024) · Advanced SQL (2019)",
  ]) {
    assert.ok(t.includes(s), `missing: ${s}`);
  }
  // same order of roles as the original
  const roles = ["Tech Lead ·", "Senior IT Programmer", "Independent IT Consultant", "Full-Stack Engineer",
    "Back End Engineer", "Product Development Team Lead", "Product Engineer ·", "Web Developer"];
  const at = roles.map((r) => t.indexOf(r));
  assert.ok(at.every((i) => i >= 0), `missing role: ${roles[at.indexOf(-1)]}`);
  assert.deepEqual([...at].sort((a, b) => a - b), at, "roles out of order");
});
