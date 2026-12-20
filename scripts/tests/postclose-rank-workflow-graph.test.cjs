'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ids = ['update-market-snapshot', 'update-index-snapshot',
  'postclose-recovery', 'enhanced-macd-evidence', 'nextday-short-v940',
  'publish-nextday-daytrade-archive', 'n-hook-ma10',
  'independent-primary-strategy-rank', 'v929-rank-archive'];
const texts = new Map(ids.map(id => [id, fs.readFileSync(path.join(
  __dirname, '../../.github/workflows', id + '.yml'), 'utf8')]));
const name = id => texts.get(id).match(/^name: (.+)$/m)[1];
const listeners = id => {
  const workflowRun = texts.get(id).match(/^  workflow_run:\n((?:    .*?\n)+)/m);
  return [...(workflowRun?.[1].match(/workflows: \[([^\]]+)\]/)?.[1]
    .matchAll(/'([^']+)'/g) ?? [])].map(m => m[1]);
};
test('official archive recovery can fan out without a cycle or more than three workflow_run hops', () => {
  const ranks = ['enhanced-macd-evidence','nextday-short-v940',
    'publish-nextday-daytrade-archive','n-hook-ma10','independent-primary-strategy-rank'];
  const recovery = 'postclose-recovery';
  assert.match(texts.get(recovery), /schedule:\n(?:    #[^\n]*\n)*    - cron: '21,51 6-23 \* \* \*'/);
  for (const rank of ranks) {
    assert.ok(listeners(rank).includes(name(recovery)));
    const source = texts.get(rank);
    assert.match(source, /github\.event\.workflow_run\.conclusion == 'success'/);
    assert.match(source, /github\.event\.workflow_run\.head_repository\.full_name == github\.repository/);
    assert.match(source, /workflow_run:\n(?:    .+\n)*?    branches: \[main\]/);
  }
  function depth(id, ancestors = []) {
    assert.ok(!ancestors.includes(id), 'workflow_run cycle: ' + [...ancestors,id].join(' → '));
    const children = ids.filter(child => listeners(child).includes(name(id)));
    return Math.max(0, ...children.map(child => 1 + depth(child, [...ancestors,id])));
  }
  assert.ok(Math.max(...ids.map(id => depth(id))) <= 3);
});
test('long archive only deploys Pages after the verified changed archive has been pushed', () => {
  const source = texts.get('publish-nextday-daytrade-archive');
  const lines = [
    'verify-nextday-daytrade-v1.mjs; then',
    'node scripts/publish-nextday-daytrade-v1.mjs "$RECEIPTS"',
    'node scripts/verify-nextday-daytrade-v1.mjs\n',
    'git diff --cached --quiet && exit 0',
    'git rebase "origin/$TARGET_BRANCH"',
    'Market changed during rebase',
    'git push origin "HEAD:$TARGET_BRANCH"',
    'echo \'updated=true\' >> "$GITHUB_OUTPUT"'
  ];
  const positions = lines.map(line => source.indexOf(line));
  assert.ok(positions.every((position, i) => position >= 0 && (!i || position > positions[i - 1])));
  assert.match(source, /updated: \$\{\{ steps\.publish\.outputs\.updated \}\}/);
  assert.match(source, /deploy:\n    needs: archive\n    if: needs\.archive\.outputs\.updated == 'true'/);
  assert.match(source, /uses: \.\/\.github\/workflows\/deploy-data-pages\.yml/);
});
