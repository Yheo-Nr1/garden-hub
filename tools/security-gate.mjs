#!/usr/bin/env node
// Pass/fail gate for security scans. It prints only a count, never a finding,
// so public CI logs carry no vulnerability details.
//
//   security-gate.mjs sarif <file-or-dir> [--expect-findings] [--since <sha>] [--report]
//   security-gate.mjs npm-audit <audit.json> [--expect-findings]
//
// --since <sha>: count only findings located on lines added or changed since
// <sha> (git diff <sha>...HEAD), so a pull request gates on new code while
// pre-existing findings stay tracked as code scanning alerts.
// --report: print the count and exit 0 (default-branch and schedule runs).
//
// Exit 0: no findings (or, with --expect-findings, at least one finding).
// Exit 1: the opposite. Exit 2: unreadable input or git failure.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

// Map of file path -> sorted [start, end] added/changed line ranges from a
// unified diff.
export function parseUnifiedDiff(text) {
  const ranges = {};
  let file = null;
  for (const line of text.split("\n")) {
    if (line.startsWith("+++ ")) {
      const p = line.slice(4).trim();
      file = p === "/dev/null" ? null : p.replace(/^b\//, "");
      continue;
    }
    const m = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/.exec(line);
    if (!m || file === null) continue;
    const start = Number(m[1]);
    const count = m[2] === undefined ? 1 : Number(m[2]);
    if (count === 0) continue; // pure deletion: no new line to blame
    (ranges[file] ??= []).push([start, start + count - 1]);
  }
  return ranges;
}

export function diffRanges(base, rev = "HEAD") {
  const out = execFileSync(
    "git",
    ["diff", "--unified=0", "--no-color", "--no-ext-diff", `${base}...${rev}`],
    { encoding: "utf8", maxBuffer: 32 * 1024 * 1024 },
  );
  return parseUnifiedDiff(out);
}

export function inRanges(ranges, uri, line) {
  const list = ranges[uri];
  return Array.isArray(list) && list.some(([a, b]) => line >= a && line <= b);
}

export function countSarif(path, ranges = null) {
  const files = statSync(path).isDirectory()
    ? readdirSync(path).filter((f) => f.endsWith(".sarif")).map((f) => join(path, f))
    : [path];
  if (files.length === 0) throw new Error("no sarif files");
  let n = 0;
  for (const f of files) {
    const doc = JSON.parse(readFileSync(f, "utf8"));
    for (const run of doc.runs ?? []) {
      for (const r of run.results ?? []) {
        if (ranges) {
          const loc = r.locations?.[0]?.physicalLocation;
          const uri = loc?.artifactLocation?.uri;
          const line = loc?.region?.startLine;
          if (typeof uri !== "string" || typeof line !== "number" || !inRanges(ranges, uri, line)) continue;
        }
        n += 1;
      }
    }
  }
  return n;
}

export function countNpmAudit(path) {
  const doc = JSON.parse(readFileSync(path, "utf8"));
  if (doc.error) throw new Error("audit failed");
  const v = doc.metadata?.vulnerabilities;
  if (!v) throw new Error("no audit metadata");
  return (v.moderate ?? 0) + (v.high ?? 0) + (v.critical ?? 0);
}

export function verdict(count, expectFindings) {
  return expectFindings ? count > 0 : count === 0;
}

function main(argv) {
  const [kind, path, ...flags] = argv;
  const expect = flags.includes("--expect-findings");
  const report = flags.includes("--report");
  const sinceAt = flags.indexOf("--since");
  const since = sinceAt === -1 ? null : flags[sinceAt + 1];
  let count;
  try {
    if (sinceAt !== -1 && !since) throw new Error("missing sha");
    const ranges = since ? diffRanges(since) : null;
    count = kind === "sarif" ? countSarif(path, ranges) : kind === "npm-audit" ? countNpmAudit(path) : NaN;
    if (Number.isNaN(count)) throw new Error("unknown kind");
  } catch {
    console.log(`${kind ?? "scan"}: could not read results`);
    return 2;
  }
  if (report) {
    console.log(`${kind}: ${count} finding(s), report only`);
    return 0;
  }
  const ok = verdict(count, expect);
  const scope = since ? " new" : "";
  console.log(`${kind}: ${count}${scope} finding(s), ${ok ? "pass" : "fail"}${expect ? " (negative control)" : ""}`);
  return ok ? 0 : 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) process.exit(main(process.argv.slice(2)));
