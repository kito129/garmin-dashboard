#!/usr/bin/env node
// Create GitHub issues from reviewed drafts and link each to its parent epic.
// Idempotent: a second run creates nothing and adds no link.
//
//   node scripts/github/create-issues.mjs <drafts-dir> [--dry-run]
//
// Each draft is a markdown file with front matter:
//   ---
//   title: Exact issue title
//   labels: type:task, area:platform, status:ready, size:s
//   milestone: M1 Walking skeleton
//   parent: Exact title of the parent epic   (optional)
//   ---
//   Body in markdown.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const PROJECT_TITLE = "RRC Beta";
const [dir, ...flags] = process.argv.slice(2);
const dryRun = flags.includes("--dry-run");
if (!dir) {
  console.error("usage: create-issues.mjs <drafts-dir> [--dry-run]");
  process.exit(2);
}

const gh = (...args) => execFileSync("gh", args, { encoding: "utf8" }).trim();
const ghJson = (...args) => JSON.parse(gh(...args) || "null");

function parseDraft(file) {
  const text = readFileSync(join(dir, file), "utf8");
  const match = text.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!match) throw new Error(`${file}: missing front matter`);
  const meta = Object.fromEntries(
    match[1].split("\n").map((line) => {
      const i = line.indexOf(":");
      return [line.slice(0, i).trim(), line.slice(i + 1).trim()];
    }),
  );
  if (!meta.title) throw new Error(`${file}: missing title`);
  return {
    file,
    title: meta.title,
    labels: (meta.labels ?? "")
      .split(",")
      .map((l) => l.trim())
      .filter(Boolean),
    milestone: meta.milestone ?? "",
    parent: meta.parent ?? "",
    body: match[2].trim() + "\n",
  };
}

const drafts = readdirSync(dir)
  .filter((f) => f.endsWith(".md"))
  .sort()
  .map(parseDraft);
// Parents first, so children can link to them in the same run.
drafts.sort((a, b) => Number(Boolean(a.parent)) - Number(Boolean(b.parent)));

const repo = gh("repo", "view", "--json", "nameWithOwner", "--jq", ".nameWithOwner");
const owner = repo.split("/")[0];
const projectNumber = gh(
  "project",
  "list",
  "--owner",
  owner,
  "--format",
  "json",
  "--jq",
  `.projects[] | select(.title == "${PROJECT_TITLE}") | .number`,
);

// Exact-title lookup over every issue. Not --search: its index lags behind new issues.
const byTitle = new Map(
  ghJson("issue", "list", "--repo", repo, "--state", "all", "--limit", "1000", "--json", "number,title,url").map(
    (i) => [i.title, i],
  ),
);

const tmp = mkdtempSync(join(tmpdir(), "rrc-issues-"));
let created = 0;
for (const d of drafts) {
  if (byTitle.has(d.title)) continue;
  console.log(`create: ${d.title}`);
  created++;
  if (dryRun) continue;
  const bodyFile = join(tmp, d.file);
  writeFileSync(bodyFile, d.body);
  const args = ["issue", "create", "--repo", repo, "--title", d.title, "--body-file", bodyFile];
  for (const l of d.labels) args.push("--label", l);
  if (d.milestone) args.push("--milestone", d.milestone);
  const url = gh(...args);
  const number = Number(url.split("/").pop());
  byTitle.set(d.title, { number, title: d.title, url });
  if (projectNumber) gh("project", "item-add", projectNumber, "--owner", owner, "--url", url);
}

let linked = 0;
for (const d of drafts.filter((x) => x.parent)) {
  const parent = byTitle.get(d.parent);
  const child = byTitle.get(d.title);
  const parentIsDraft = drafts.some((x) => x.title === d.parent);
  if (!parent && !parentIsDraft) throw new Error(`${d.file}: parent "${d.parent}" not found`);
  if (!parent || !child) {
    // Dry run: one of the two is not created yet.
    console.log(`link: "${d.title}" under "${d.parent}"`);
    linked++;
    continue;
  }
  const existing = ghJson(
    "api",
    `repos/${repo}/issues/${parent.number}/sub_issues?per_page=100`,
    "--jq",
    "[.[].number]",
  );
  if (existing.includes(child.number)) continue;
  console.log(`link: #${child.number} under #${parent.number}`);
  linked++;
  if (dryRun) continue;
  const childId = gh("api", `repos/${repo}/issues/${child.number}`, "--jq", ".id");
  gh("api", "-X", "POST", `repos/${repo}/issues/${parent.number}/sub_issues`, "-F", `sub_issue_id=${childId}`);
}

console.log(`${dryRun ? "would create" : "created"} ${created}, ${dryRun ? "would link" : "linked"} ${linked}`);
