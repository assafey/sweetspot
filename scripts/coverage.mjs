#!/usr/bin/env node
// Line coverage for the app, from raw V8 coverage, with no dependencies.
//
// Sources (all in .coverage/v8/*.json, V8's own format: { result: [{ url, functions: [{ ranges }] }] }):
//   - unit tests:        NODE_V8_COVERAGE=.coverage/v8 node --test …      (file:// URLs)
//   - browser tests:     Chrome DevTools Profiler.takePreciseCoverage     (http://host/js/… URLs)
// A line counts as covered if any run executed it. Files that never loaded count as 0%.
//
//   node scripts/coverage.mjs                 report (coverage/summary.json, coverage/lcov.info)
//   node scripts/coverage.mjs --check         … and fail if below coverage-baseline.json
//   node scripts/coverage.mjs --update        … and raise the baseline (never lowers it)

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const RAW = path.join(ROOT, '.coverage', 'v8');
const OUT = path.join(ROOT, 'coverage');
const BASELINE = path.join(ROOT, 'coverage-baseline.json');
// What counts: the app (js/**) and our Decaid plugin. Tests and scripts don't.
const INCLUDE = (rel) => (rel.startsWith('js/') || rel === 'sweetspot-visualizer-plugin/plugin.js') && rel.endsWith('.js');

export function listSources() {
  const out = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
      const rel = path.posix.join(dir, e.name);
      if (e.isDirectory()) walk(rel);
      else if (INCLUDE(rel)) out.push(rel);
    }
  };
  walk('js');
  out.push('sweetspot-visualizer-plugin/plugin.js');
  return out.sort();
}

// URL in a coverage record → repo-relative path (or null if it isn't ours)
export function relOf(url) {
  if (!url) return null;
  let p;
  if (url.startsWith('file://')) p = path.relative(ROOT, fileURLToPath(url)).split(path.sep).join('/');
  else if (/^https?:\/\//.test(url)) p = decodeURIComponent(new URL(url).pathname).replace(/^\//, '');
  else if (path.isAbsolute(url)) p = path.relative(ROOT, url).split(path.sep).join('/');
  else return null;
  return INCLUDE(p) ? p : null;
}

// Which lines hold code (not blank, not only a comment)?
export function codeLines(src) {
  const lines = src.split('\n');
  const isCode = new Array(lines.length).fill(false);
  let inBlock = false;
  lines.forEach((raw, i) => {
    let s = raw.trim();
    if (inBlock) {
      const end = s.indexOf('*/');
      if (end < 0) return;
      s = s.slice(end + 2).trim(); inBlock = false;
    }
    while (s.startsWith('/*')) {
      const end = s.indexOf('*/', 2);
      if (end < 0) { inBlock = true; s = ''; break; }
      s = s.slice(end + 2).trim();
    }
    if (!s || s.startsWith('//')) return;
    // lines that are only closing brackets carry no statement of their own
    if (/^[\])};,]+$/.test(s)) return;
    isCode[i] = true;
  });
  return isCode;
}

// Paint execution counts over the source from V8 block ranges. Ranges arrive
// outer-first; inner ranges (blocks, functions) override the outer ones.
export function charCounts(len, functions) {
  const counts = new Int32Array(len).fill(-1); // -1 = no information
  const ranges = [];
  for (const f of functions) for (const r of f.ranges) ranges.push(r);
  ranges.sort((a, b) => (a.startOffset - b.startOffset) || (b.endOffset - a.endOffset));
  for (const r of ranges) counts.fill(r.count > 0 ? 1 : 0, Math.max(0, r.startOffset), Math.min(len, r.endOffset));
  return counts;
}

// covered lines (Set of 0-based line numbers) for one source and one coverage record
export function coveredLines(src, functions, isCode) {
  const counts = charCounts(src.length, functions);
  const out = new Set();
  let pos = 0;
  const lines = src.split('\n');
  lines.forEach((line, i) => {
    if (isCode[i]) {
      const first = pos + (line.length - line.trimStart().length);
      if (counts[first] === 1) out.add(i);
    }
    pos += line.length + 1;
  });
  return out;
}

export function collect(rawDir = RAW) {
  const files = listSources();
  const srcs = Object.fromEntries(files.map((f) => [f, fs.readFileSync(path.join(ROOT, f), 'utf8')]));
  const code = Object.fromEntries(files.map((f) => [f, codeLines(srcs[f])]));
  const covered = Object.fromEntries(files.map((f) => [f, new Set()]));
  if (fs.existsSync(rawDir)) {
    for (const name of fs.readdirSync(rawDir)) {
      if (!name.endsWith('.json')) continue;
      let data;
      try { data = JSON.parse(fs.readFileSync(path.join(rawDir, name), 'utf8')); } catch { continue; }
      for (const rec of data.result || []) {
        const rel = relOf(rec.url);
        if (!rel || !srcs[rel]) continue;
        for (const l of coveredLines(srcs[rel], rec.functions || [], code[rel])) covered[rel].add(l);
      }
    }
  }
  const perFile = files.map((f) => {
    const total = code[f].filter(Boolean).length;
    const hit = covered[f].size;
    const missing = code[f].map((c, i) => (c && !covered[f].has(i) ? i + 1 : 0)).filter(Boolean);
    return { file: f, lines: total, covered: hit, pct: total ? (100 * hit) / total : 100, missing };
  });
  const lines = perFile.reduce((a, x) => a + x.lines, 0);
  const hit = perFile.reduce((a, x) => a + x.covered, 0);
  return { total: { lines, covered: hit, pct: lines ? (100 * hit) / lines : 100 }, files: perFile };
}

const ranges = (nums) => {
  const out = [];
  for (const n of nums) {
    const last = out[out.length - 1];
    if (last && n === last[1] + 1) last[1] = n; else out.push([n, n]);
  }
  return out.map(([a, b]) => (a === b ? `${a}` : `${a}-${b}`)).join(',');
};

function report(sum) {
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(path.join(OUT, 'summary.json'), JSON.stringify({
    total: { lines: { total: sum.total.lines, covered: sum.total.covered, pct: +sum.total.pct.toFixed(2) } },
    files: Object.fromEntries(sum.files.map((f) => [f.file, { lines: f.lines, covered: f.covered, pct: +f.pct.toFixed(2), missing: ranges(f.missing) }])),
  }, null, 2));
  const lcov = sum.files.map((f) => {
    const missing = new Set(f.missing);
    const code = codeLines(fs.readFileSync(path.join(ROOT, f.file), 'utf8'));
    const da = code.map((c, i) => (c ? `DA:${i + 1},${missing.has(i + 1) ? 0 : 1}` : null)).filter(Boolean);
    return `SF:${f.file}\n${da.join('\n')}\nLF:${f.lines}\nLH:${f.covered}\nend_of_record`;
  }).join('\n');
  fs.writeFileSync(path.join(OUT, 'lcov.info'), lcov + '\n');
  const w = Math.max(...sum.files.map((f) => f.file.length));
  console.log(`${'file'.padEnd(w)}   lines   cover  missing`);
  for (const f of sum.files) console.log(`${f.file.padEnd(w)}  ${String(f.lines).padStart(6)}  ${f.pct.toFixed(1).padStart(5)}%  ${ranges(f.missing).slice(0, 70)}`);
  console.log(`${'TOTAL'.padEnd(w)}  ${String(sum.total.lines).padStart(6)}  ${sum.total.pct.toFixed(2).padStart(5)}%`);
}

// The ratchet: line coverage may never drop below the committed baseline.
// A tiny tolerance absorbs one-line timing noise between machines (not a real drop).
const TOLERANCE = Number(process.env.COVERAGE_TOLERANCE || '0.02');
function ratchet(pct, update) {
  const base = fs.existsSync(BASELINE) ? JSON.parse(fs.readFileSync(BASELINE, 'utf8')).lines || 0 : 0;
  const shown = `line coverage ${pct.toFixed(2)}% (baseline ${base.toFixed(2)}%)`;
  if (update) {
    if (pct > base) {
      const next = Math.floor(pct * 100) / 100;
      fs.writeFileSync(BASELINE, JSON.stringify({ lines: next }, null, 2) + '\n');
      console.log(`${shown} → baseline raised to ${next.toFixed(2)}%`);
    } else console.log(`${shown} → baseline unchanged`);
    return 0;
  }
  if (pct + TOLERANCE < base) {
    console.log(`FAIL ${shown}\nCoverage dropped. Add tests for the code you added or changed.`);
    return 1;
  }
  console.log(`OK   ${shown}${pct > base + 0.1 ? '\nCoverage went up: raise the baseline in this change with  node scripts/coverage.mjs --update' : ''}`);
  return 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const sum = collect();
  report(sum);
  const args = process.argv.slice(2);
  if (args.includes('--check') || args.includes('--update')) process.exit(ratchet(sum.total.pct, args.includes('--update')));
}
