// Cold-read diff preparation and blind report/verdict persistence for the reviewer role.
import * as fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { COLD_READ_BRIEF, COLD_JUDGE_BRIEF } from '../workflow.mjs';
import { check, exists, encode, projectRoot, safe, bytes, json, atomic } from './store.mjs';

const COLD_SKIP = ['.harness', '.pi', '.claude'].map(name => `:(exclude)${name}`);
const COLD_LIMIT = 240000;
const COLD_LOCKS = ['pnpm-lock.yaml', 'package-lock.json', 'npm-shrinkwrap.json', 'yarn.lock', 'bun.lockb', 'bun.lock', 'Cargo.lock', 'poetry.lock', 'uv.lock', 'Gemfile.lock', 'composer.lock', 'go.sum'];

const coldFolder = (root, id) => safe(root, '.harness/verification', id);
const coldClip = text => text.length <= COLD_LIMIT ? text : `${text.slice(0, COLD_LIMIT)}\n\n[잘림: ${text.length}자 중 앞 ${COLD_LIMIT}자만 실었다. 나머지는 읽지 못했다고 '읽은 범위'에 적는다.]\n`;

function coldTree(root, gitEnv) {
  const index = path.join(os.tmpdir(), `c2h-cold-${randomBytes(8).toString('hex')}.index`);
  const git = args => execFileSync('git', args, { cwd: root, stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 256 * 1024 * 1024, env: { ...gitEnv(), GIT_INDEX_FILE: index } });
  try {
    try { git(['read-tree', 'HEAD']); } catch { /* no commit yet: the tree is built from the files alone */ }
    git(['add', '-A', '--', '.', ...COLD_SKIP]);
    return git(['write-tree']).toString().trim();
  } finally { fs.rmSync(index, { force: true }); }
}

function coldDiff(root, base, tree, gitEnv) {
  const git = args => execFileSync('git', args, { cwd: root, stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 256 * 1024 * 1024, env: gitEnv() });
  git(['cat-file', '-e', `${base}^{tree}`]);
  const locks = COLD_LOCKS.map(name => `:(exclude,glob)**/${name}`);
  const diff = context => git(['diff', '--no-color', '--no-ext-diff', ...context, base, tree, '--', '.', ...COLD_SKIP, ...locks]).toString();
  const omitted = git(['diff', '--name-only', base, tree, '--', ...COLD_LOCKS.map(name => `:(glob)**/${name}`)]).toString().trim().split('\n').filter(Boolean);
  const note = omitted.length ? `\n[내용 생략 — 의존성 잠금 파일이 바뀌었다: ${omitted.join(', ')}]\n` : '';
  const wide = diff(['--function-context']);
  return (wide.length <= COLD_LIMIT ? wide : diff([])) + note;
}

function coldContents(root, found) {
  const parts = [];
  for (const [label, names] of [['새 파일', found.added], ['바뀐 파일 (변경 전 내용은 알 수 없음)', found.changed]]) for (const name of names) {
    const data = bytes(safe(root, name));
    parts.push(`=== ${name} — ${label} ===\n${data.includes(0) ? '(바이너리)' : data.toString()}\n`);
  }
  if (found.removed.length) parts.push(`=== 지워진 파일 ===\n${found.removed.join('\n')}\n`);
  return parts.join('\n');
}

export function createColdReadOps({ transaction, loadState, reviewRequest, reviewFingerprint, recordFile, storyDirectory, changes, gitEnv }) {
  const coldRecord = (root, story, id) => recordFile(root, story, `cold-read-${id}.json`);
  function coldRequest(root, id) {
    const state = loadState(root), request = reviewRequest(root, id);
    check(state?.request_id === id && state.story === request.story && !request.cancelled && ['reviewing', 'review_ready'].includes(state.phase) && (request.checks ?? ['reviewer']).includes('reviewer'), 'No active review request for the reviewer.');
    check(reviewFingerprint(root, request) === request.baseline, 'Source changed since the review request.');
    return { state, request };
  }

  function coldRead(root, id) {
    return transaction(root, root => {
      const { state, request } = coldRequest(root, id), story = request.story;
      const folder = coldFolder(root, id), relative = file => path.relative(projectRoot(root), file).split(path.sep).join('/');
      const record = coldRecord(root, story, id), saved = exists(record) ? json(record) : null;
      const previous = request.recheck_of && exists(coldRecord(root, story, request.recheck_of)) ? json(coldRecord(root, story, request.recheck_of)).tree : null;
      const base = saved?.base ?? previous ?? state.approved_source?.commit ?? null;
      let diff = null, tree = saved?.tree ?? null, limitation;
      if (base) try { tree ??= coldTree(root, gitEnv); diff = coldDiff(root, base, tree, gitEnv); } catch (error) { limitation = `Git diff unavailable: ${String(error.message).split('\n')[0]}.`; }
      else limitation = 'No Git commit was recorded when this story was approved.';
      if (diff === null) try { const found = changes(root, story, { since: request.recheck_of ? 'review' : 'approval' }); if (found.available) diff = coldContents(root, found); } catch {}
      check(diff !== null, `The change cannot be read for a cold read (${limitation}).`);
      const clipped = diff.length > COLD_LIMIT;
      fs.mkdirSync(folder, { recursive: true });
      const diffFile = safe(root, folder, 'cold-read.diff'), brief = safe(root, folder, 'cold-read.md');
      atomic(root, diffFile, `${limitation ? `[주의: ${limitation} 아래는 diff가 아니라 바뀐 파일의 현재 내용이다.]\n\n` : ''}${request.recheck_of ? '[직전 검토 이후의 수정분]\n\n' : ''}${coldClip(diff)}`);
      atomic(root, brief, `${COLD_READ_BRIEF}\n`);
      if (!saved) atomic(root, record, encode({ request: id, ...(base ? { base } : {}), ...(tree ? { tree } : {}), ...(limitation ? { limitation } : {}) }));
      return { request: id, story, brief: relative(brief), input: relative(diffFile), ...(limitation ? { limitation } : {}), ...(clipped ? { clipped: true } : {}),
        report: exists(recordFile(root, story, `cold-read-${id}.md`)) ? relative(recordFile(root, story, `cold-read-${id}.md`)) : null,
        judge: exists(recordFile(root, story, `cold-judge-${id}.md`)) ? relative(recordFile(root, story, `cold-judge-${id}.md`)) : null };
    });
  }

  function coldSave(root, id, kind, file) {
    check(['report', 'judge'].includes(kind), 'Cold-read text is a report or a judge verdict.');
    return transaction(root, root => {
      const { request } = coldRequest(root, id), story = request.story;
      const text = bytes(safe(root, String(file))).toString().trim();
      check(text && text.length <= 32000, 'Cold-read text must be nonempty and at most 32000 characters; run the agent again.');
      const relative = target => path.relative(projectRoot(root), target).split(path.sep).join('/');
      const report = recordFile(root, story, `cold-read-${id}.md`), verdict = recordFile(root, story, `cold-judge-${id}.md`), folder = coldFolder(root, id);
      check(exists(coldRecord(root, story, id)), 'Prepare the cold read first: cold-read REQUEST.');
      if (kind === 'report') {
        check(!exists(report) || bytes(report).toString().trim() === text, 'The cold read of this request is already saved and is not rewritten.');
        atomic(root, report, `${text}\n`);
        const brief = safe(root, folder, 'cold-judge.md'), input = safe(root, folder, 'cold-judge-input.md'), storyFolder = storyDirectory(root, story);
        const account = name => exists(safe(root, storyFolder, name)) ? bytes(safe(root, storyFolder, name)).toString() : '(없음)';
        atomic(root, brief, `${COLD_JUDGE_BRIEF}\n`);
        atomic(root, input, `[작성자의 설명 — story.md]\n${account('story.md')}\n\n[작성자의 설명 — implementation.md]\n${account('implementation.md')}\n\n[콜드 리드 결과]\n${text}\n\n[diff]\n${bytes(safe(root, folder, 'cold-read.diff')).toString()}`);
        return { request: id, saved: relative(report), brief: relative(brief), input: relative(input) };
      }
      check(exists(report), 'Save the cold read before its verdict.');
      check(!exists(verdict) || bytes(verdict).toString().trim() === text, 'The verdict of this request is already saved and is not rewritten.');
      atomic(root, verdict, `${text}\n`);
      return { request: id, saved: relative(verdict), report: relative(report) };
    });
  }

  return { coldRead, coldSave };
}
