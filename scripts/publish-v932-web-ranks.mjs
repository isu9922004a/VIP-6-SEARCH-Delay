import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import { appendFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { expectedSession, getWebStrategyRank, taipei } from '../telegram-bot/core.mjs';
import release from '../version-v50.js';

const archiveVersion=release.webRankArchiveVersion??release.displayCode;
const strategies = [1, 2, 3, 4, 5, 6];
const filename = (strategy) => `strategy-${strategy}.json`;
const root = 'data/web-strategy-ranks';
const site = 'https://isu9922004a.github.io/VIP-6-SEARCH-Delay/';
const archivePath = (date, strategy) => `${root}/${date}/${filename(strategy)}`;
const manifestPath = (date) => `${root}/${date}/manifest.json`;
const archivePattern = /^data\/web-strategy-ranks\/\d{4}-\d{2}-\d{2}\/strategy-[1-6]\.json$/;

async function localFetch(url, archiveDirectory) {
  const path = new URL(url).pathname.replace(/^\/VIP-6-SEARCH-Delay\//, '');
  const file = archiveDirectory && archivePattern.test(path) ? join(archiveDirectory, basename(path)) : path;
  try {
    return new Response(await readFile(file));
  } catch (error) {
    if (error.code === 'ENOENT') return new Response(null, {status: 404});
    throw error;
  }
}

async function verifiedArchives(date, directory) {
  const verified = [];
  for (const strategy of strategies) {
    const response = await localFetch(new URL(archivePath(date, strategy), site), directory);
    if (!response.ok) return null;
    const raw = await response.text();
    const report = JSON.parse(raw);
    if (report.testedVersion !== archiveVersion || report.coverage?.failed !== 0 || report.coverage?.pending !== 0 || report.coverage?.unparsed !== 0) return null;
    if (strategy === 2 && report.coverage.fullDataReady !== true) return null;
    if (directory && strategy === 6 && report.sourceMetadata?.macdEvidenceSha256) {
      const evidence = await readFile('data/enhanced-macd/latest.json');
      if (createHash('sha256').update(evidence).digest('hex') !== report.sourceMetadata.macdEvidenceSha256) return null;
    }
    const rank = await getWebStrategyRank(strategy, date, (url) => localFetch(url, directory));
    if (!rank.ready) return null;
    verified.push(raw);
  }
  const first=JSON.parse(verified[0]);
  const manifest=JSON.stringify({schema:'WEB_STRATEGY_RANK_MANIFEST_V1',date,version:archiveVersion,
    snapshotHash:first.snapshotHash,historyManifestHash:first.historyManifestHash,
    ranks:Object.fromEntries(strategies.map((strategy,i)=>[strategy,createHash('sha256').update(verified[i]).digest('hex')]))})+'\n';
  if (!directory) {
    const response=await localFetch(new URL(manifestPath(date),site));
    if (!response.ok || await response.text()!==manifest) return null;
  }
  return [...verified,manifest];
}

async function publishedMatches(date, archives) {
  const paths=[...strategies.map(strategy=>archivePath(date,strategy)),manifestPath(date)];
  const checks = await Promise.all(paths.map(async (path, index) => {
    const url = new URL(path, site);
    url.searchParams.set('verify', String(Date.now()));
    try {
      const response = await fetch(url, {cache: 'no-store', signal: AbortSignal.timeout(10000)});
      return response.ok && await response.text() === archives[index];
    } catch {
      return false;
    }
  }));
  return checks.every(Boolean);
}

async function plan(event) {
  assert.match(release.displayCode, /^V9\.(?:3[2-9]|[4-9]\d|\d{3,})$/, 'The production archive workflow requires release V9.32 or later');
  const now = new Date();
  const index = JSON.parse(await readFile('data/index/TAIEX.json', 'utf8'));
  const date = expectedSession(index, now);
  const session = taipei(now);
  if (event === 'schedule' && (date !== session.date || session.minute < 18 * 60)) return {mode: 'production', scan: false, date};
  assert.equal(index.closeDate, date, 'Completed index snapshot has not reached the target session');
  const calendar = JSON.parse(await readFile('data/market/research-calendar.json', 'utf8'));
  assert.equal(calendar.sourceSnapshotDate, date, 'Market snapshot has not reached the target session');
  const archives = await verifiedArchives(date);
  if (!archives) {
    const macd = JSON.parse(await readFile('data/enhanced-macd/latest.json', 'utf8'));
    if (macd.date !== date || macd.snapshotHash !== calendar.sourceSnapshotHash || macd.result?.complete !== true) {
      console.log('Waiting for the verified current-session MACD archive', date);
      return {mode:'production',scan:false,republish:false,date};
    }
  }
  return {mode: 'production', scan: !archives, republish: Boolean(archives && !(await publishedMatches(date, archives))), date};
}

const [command, first, second] = process.argv.slice(2);
if (command === 'plan') {
  const result = first === 'candidate' ? {mode: 'candidate', scan: true} : await plan(second);
  await appendFile(process.env.GITHUB_OUTPUT, Object.entries(result).map(([key,value]) => `${key}=${value}\n`).join(''));
  console.log('Rank publication plan', result);
} else if (command === 'publish') {
  const [date, directory] = [first, second];
  assert.match(date, /^\d{4}-\d{2}-\d{2}$/);
  assert.ok(directory, 'Missing verified artifact directory');
  const archives = await verifiedArchives(date, directory);
  assert.ok(archives, 'Six production archives with verified same-session sources and no failed, pending or unparsed rows are required');
  await mkdir(`${root}/${date}`, {recursive: true});
  for (const [index, strategy] of strategies.entries()) {
    await writeFile(archivePath(date, strategy), archives[index]);
  }
  await writeFile(manifestPath(date),archives.at(-1));
} else if (command === 'verify-live') {
  const date = first;
  assert.match(date, /^\d{4}-\d{2}-\d{2}$/);
  const archives = await verifiedArchives(date);
  assert.ok(archives, 'Checked out release archives do not validate');
  let matched = false;
  for (let attempt = 0; attempt < 12; attempt++) {
    matched = await publishedMatches(date, archives);
    if (matched) break;
    await delay(5000);
  }
  assert.ok(matched, 'Production Pages did not serve all six verified rank files');
  console.log('Verified production Pages strategy archives for', date);
} else {
  throw new Error('Expected plan, publish or verify-live');
}
