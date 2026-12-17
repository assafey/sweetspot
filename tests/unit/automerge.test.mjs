// scripts/auto-merge.sh: the owner's own pull requests merge when green, anyone else's wait for the
// owner's approval of the current commit. `gh` is replaced by a stub that answers from a scenario.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { ROOT } from './helpers.mjs';

const SCRIPT = path.join(ROOT, 'scripts/auto-merge.sh');

function run(scn, args = ['7'], env = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'automerge-'));
  const log = path.join(dir, 'calls.log');
  const s = { author: 'assafey', sha: 'abc', headrepo: 'assafey/sweetspot', draft: false, state: 'open', labels: [], reviews: [], gate: 'success', ...scn };
  // the stub prints what the real `gh api … --jq` would print for the routes the script uses
  fs.writeFileSync(path.join(dir, 'gh'), `#!/usr/bin/env bash
echo "$*" >> "${log}"
case "$*" in
  *"pulls/7/reviews"*) printf '%s' '${s.reviews.length ? s.reviews[s.reviews.length - 1].state : ''}'; ;;
  *"check-runs"*) printf '%s' '${s.gate}' ;;
  *"-X PUT"*|*"-X DELETE"*|"workflow run"*) ;;
  *"pulls/7"*) printf '%s\\t%s\\t%s\\t%s\\t%s\\t%s\\t%s\\n' '${s.author}' '${s.sha}' '${s.headrepo}' '${s.draft}' 'claude/x' '${s.state}' '${s.labels.join(',')}' ;;
  *"default_branch"*) echo main ;;
esac
`, { mode: 0o755 });
  const r = spawnSync('bash', [SCRIPT, ...args], {
    env: { ...process.env, PATH: `${dir}:${process.env.PATH}`, GITHUB_REPOSITORY: 'assafey/sweetspot', GITHUB_REPOSITORY_OWNER: 'assafey', GH_TOKEN: 'x', ...env },
    encoding: 'utf8',
  });
  const calls = fs.existsSync(log) ? fs.readFileSync(log, 'utf8') : '';
  return { out: r.stdout + r.stderr, status: r.status, merged: calls.includes('-X PUT'), calls };
}

test('the owner’s own pull request merges and starts the release', () => {
  const r = run({});
  assert.equal(r.status, 0); assert.ok(r.merged, r.out); assert.match(r.calls, /workflow run ci\.yml/);
  assert.match(r.calls, /merge_method=squash/); assert.match(r.calls, /sha=abc/);
});

test('someone else’s pull request waits when the owner has not approved', () => {
  for (const reviews of [[], [{ state: 'COMMENTED' }], [{ state: 'CHANGES_REQUESTED' }]]) {
    const r = run({ author: 'someone', reviews: reviews.map((x) => ({ ...x })) });
    assert.equal(r.status, 0); assert.equal(r.merged, false, r.out); assert.match(r.out, /waiting for assafey/);
  }
});

test('someone else’s pull request merges once the owner approved this commit', () => {
  const r = run({ author: 'someone', reviews: [{ state: 'APPROVED' }] });
  assert.ok(r.merged, r.out); assert.match(r.out, /approved by assafey/);
});

test('review runs also need a green CI gate', () => {
  const red = run({ author: 'someone', reviews: [{ state: 'APPROVED' }], gate: 'failure' }, ['7'], { REQUIRE_GATE: '1' });
  assert.equal(red.merged, false); assert.match(red.out, /CI gate is 'failure'/);
  const green = run({ author: 'someone', reviews: [{ state: 'APPROVED' }] }, ['7'], { REQUIRE_GATE: '1' });
  assert.ok(green.merged, green.out);
});

test('forks, drafts, closed pull requests, the no-auto-merge label and a moved branch never merge', () => {
  assert.equal(run({ headrepo: 'someone/sweetspot' }).merged, false);
  assert.equal(run({ draft: true }).merged, false);
  assert.equal(run({ state: 'closed' }).merged, false);
  assert.equal(run({ labels: ['no-auto-merge'] }).merged, false);
  assert.equal(run({}, ['7', 'oldsha']).merged, false);
  assert.ok(run({}, ['7', 'abc']).merged);
});
