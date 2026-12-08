#!/usr/bin/env node
// Create GitHub issues from reviewed drafts and link each to its parent epic.
// Then rewrites each "### Blocked by" list so titles become issue numbers.
// Idempotent: a second run creates nothing, adds no link and edits no body.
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
  const text = readFileSync(join(dir, file), "utf8").replace(/\r\n/g, "\n");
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

if (!projectNumber) console.warn(`warning: project "${PROJECT_TITLE}" not found, issues are not added to it`);

// Exact-title lookup over every issue. Not --search: its index lags behind new issues.
const byTitle = new Map(
  ghJson("issue", "list", "--repo", repo, "--state", "all", "--limit", "1000", "--json", "number,title,url").map(
    (i) => [i.title, i],
  ),
);

const tmp = mkdtempSync(join(tmpdir(), "rrc-issues-"));
let created = 0;
for (const d of drafts) {
  const found = byTitle.get(d.title);
  if (found) {
    // item-add is idempotent, so this repairs an add that failed on an earlier run.
    if (projectNumber && !dryRun) gh("project", "item-add", projectNumber, "--owner", owner, "--url", found.url);
    continue;
  }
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

// Blocked by: replace each line that is exactly another issue's title with its number.
const SECTION_HEADING = /^###\s+Blocked by\s*$/i;
const ANY_HEADING = /^#{1,3}\s/;

function findSection(body) {
  const lines = body.replace(/\r\n/g, "\n").split("\n");
  const start = lines.findIndex((l) => SECTION_HEADING.test(l));
  if (start < 0) return null;
  let end = lines.findIndex((l, i) => i > start && ANY_HEADING.test(l));
  if (end < 0) end = lines.length;
  return { lines, start, end, items: lines.slice(start + 1, end).filter((l) => l.trim()) };
}

function resolveItem(line) {
  const bullet = line.match(/^(\s*[-*]\s+)?(.*)$/);
  const found = byTitle.get(bullet[2].trim());
  return found ? `${bullet[1] ?? ""}#${found.number}` : line;
}

let rewritten = 0;
for (const d of drafts) {
  const issue = byTitle.get(d.title);
  const draftSection = findSection(d.body);
  if (!issue || !draftSection) continue;
  const next = draftSection.items.map(resolveItem);
  const live = findSection(
    gh("issue", "view", String(issue.number), "--repo", repo, "--json", "body", "--jq", ".body"),
  );
  if (!live) continue;
  if (live.items.map((l) => l.trim()).join("\n") === next.map((l) => l.trim()).join("\n")) continue;
  console.log(`blocked-by: #${issue.number} ${live.items.join(", ")} -> ${next.join(", ")}`);
  rewritten++;
  if (dryRun) continue;
  const lines = [...live.lines.slice(0, live.start + 1), "", ...next, "", ...live.lines.slice(live.end)];
  const bodyFile = join(tmp, `blocked-by-${issue.number}.md`);
  writeFileSync(bodyFile, lines.join("\n").replace(/\n+$/, "\n"));
  gh("issue", "edit", String(issue.number), "--repo", repo, "--body-file", bodyFile);
}

console.log(`${dryRun ? "would rewrite" : "rewrote"} ${rewritten} blocked-by sections`);
