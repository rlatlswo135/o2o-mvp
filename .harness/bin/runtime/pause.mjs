// Cross-machine pause and continue over a dedicated Git branch (c2h-pause/STORY).
import * as fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { readLayout } from '../layout.mjs';
import { fail, check, object, storyCheck, textCheck, exists, encode, projectRoot, safe, json, atomic } from './store.mjs';

export const PAUSE_CARRIED = ['.harness/inbox', '.harness/refactor', '.harness/verification'];
const PAUSABLE_PHASES = new Set(['planning', 'implementing', 'implementation_done', 'reviewing', 'review_ready', 'review_decision', 'fixing', 'done']);
export const pauseMarker = root => safe(root, '.harness/paused.json');
export const pauseBranch = story => `c2h-pause/${story}`;
function storyAlreadySealed(root, story) {
  if (!story || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(story)) return false;
  const resultFile = safe(root, '.harness/stories', story, 'result.md');
  if (!exists(resultFile)) return false;
  try { return /\n<!-- c2h:sealed \S+ -->\n?$/.test(fs.readFileSync(resultFile, 'utf8')); } catch { return false; }
}
export function clearCompletedPause(root) {
  const file = pauseMarker(root);
  if (!exists(file)) return null;
  let marker;
  try { marker = json(file); } catch { return null; }
  if (!storyAlreadySealed(root, marker?.story)) return null;
  fs.rmSync(file, { force: true });
  return { cleared: marker.story, reason: `${marker.story} is already completed and sealed in result.md.` };
}
export function pausedHere(root) {
  const file = pauseMarker(root);
  if (!exists(file)) return null;
  if (clearCompletedPause(root)) return null;
  try { return json(file); } catch { return { story: '?' }; }
}
export const pausedText = marker => `This machine paused ${marker.story} and handed it off${marker.at ? ` (${marker.at})` : ''}. Continue it here with: node .harness/bin/c2h.mjs continue --approved — after the other machine pauses or finishes. Roles do not work on the copy left here.`;
export function notPaused(root) { const marker = pausedHere(root); check(!marker, marker && pausedText(marker)); }

function pauseGit(root, gitAvailable, timeout = 180_000) {
  check(gitAvailable(), 'Pause and continue need Git.');
  const run = (args, env) => execFileSync('git', args, { cwd: root, env: { ...process.env, GIT_TERMINAL_PROMPT: '0', ...env }, stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 256 * 1024 * 1024, encoding: 'utf8', timeout });
  const git = (args, env) => { try { return run(args, env); } catch (error) { fail(`git ${args[0]} failed: ${String(error.stderr || error.message).trim().split('\n').slice(-3).join(' ')}`); } };
  const probe = (args, env) => { try { return run(args, env).trim(); } catch { return null; } };
  const top = probe(['rev-parse', '--show-toplevel']);
  check(top !== null && projectRoot(top) === root, 'Pause and continue need the project to be the root of a Git repository.');
  const branch = probe(['symbolic-ref', '--short', '-q', 'HEAD']), head = probe(['rev-parse', '--verify', '-q', 'HEAD']);
  check(branch && head, 'Pause and continue need a checked-out branch with at least one commit.');
  check(probe(['remote', 'get-url', 'origin']), 'Pause and continue need a remote named origin.');
  const gitDir = probe(['rev-parse', '--absolute-git-dir']);
  check(!['MERGE_HEAD', 'CHERRY_PICK_HEAD', 'REVERT_HEAD', 'rebase-merge', 'rebase-apply'].some(name => fs.existsSync(path.join(gitDir, name))), 'Finish the merge, rebase or cherry-pick in progress first.');
  return { git, probe, branch, head };
}

function pauseSnapshot(root, { git }, head, message) {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'c2h-pause-'));
  const env = { GIT_INDEX_FILE: path.join(scratch, 'index') };
  try {
    git(['read-tree', head], env);
    git(['add', '-A', '--', '.'], env);
    git(['rm', '--cached', '--quiet', '--ignore-unmatch', '--', '.harness/paused.json'], env);
    const carried = PAUSE_CARRIED.filter(folder => exists(safe(root, folder)));
    if (carried.length) git(['add', '-A', '-f', '--', ...carried], env);
    const links = tree => new Set(tree.split('\0').filter(line => line.startsWith('160000 ')).map(line => line.slice(line.indexOf('\t') + 1)));
    const before = links(git(['ls-tree', '-r', '-z', head])), nested = [...links(git(['ls-files', '-s', '-z'], env))].filter(name => !before.has(name));
    check(!nested.length, `A nested Git repository cannot be carried: ${nested.join(', ')}. Commit and push it on its own, or ignore it.`);
    const tree = git(['write-tree'], env).trim();
    const identity = { GIT_AUTHOR_NAME: 'c2h', GIT_AUTHOR_EMAIL: 'c2h@localhost', GIT_COMMITTER_NAME: 'c2h', GIT_COMMITTER_EMAIL: 'c2h@localhost' };
    const commit = git(['commit-tree', tree, '-p', head, '-m', message], identity).trim();
    const fields = git(['diff-tree', '-r', '--no-renames', '--name-status', '-z', head, commit]).split('\0').filter(Boolean), changes = [];
    for (let i = 0; i + 1 < fields.length; i += 2) changes.push({ status: fields[i], path: fields[i + 1] });
    return { commit, changes };
  } finally { fs.rmSync(scratch, { recursive: true, force: true }); }
}

const productChange = item => item.path !== '.harness' && !item.path.startsWith('.harness/');
const remotePauses = ({ probe }, pattern = pauseBranch('*')) => {
  const listed = probe(['ls-remote', '--heads', 'origin', pattern]);
  return listed === null ? null : listed.split('\n').filter(Boolean).map(line => { const [commit, ref] = line.split('\t'); return { commit, story: ref.replace('refs/heads/c2h-pause/', '') }; });
};

export function createPauseOps({ transaction, loadState, openUnitRequest, refactorTask, openReviews, unitProgress, intentFile, gitAvailable }) {
  function pause(root, story, { approved = false, note } = {}) {
    storyCheck(story);
    check(typeof approved === 'boolean', 'Approval must be a boolean.');
    return transaction(root, root => {
      notPaused(root);
      const state = loadState(root);
      check(state?.story === story && PAUSABLE_PHASES.has(state.phase), 'Pause carries an active non-blocked story (planning, implementing, implementation_done, reviewing, review_ready, review_decision, fixing, or unsealed done).');
      check(!(state.phase === 'done' && storyAlreadySealed(root, story)), `${story} is already completed and sealed in result.md; push your branch instead of pausing.`);
      check(!openUnitRequest(root, story), 'Refactor holds this unit: its discussion cannot travel. Pause after the unit return.');
      check(!refactorTask(root), 'An independent refactor is open; pause after it ends.');
      const tools = pauseGit(root, gitAvailable), { git, branch, head } = tools;
      const meta = { version: 1, story, phase: state.phase, branch, base: head, note: note ?? '', at: new Date().toISOString(), host: os.hostname() };
      const { commit, changes } = pauseSnapshot(root, tools, head, `c2h pause ${story}\n\n${JSON.stringify(meta)}`);
      const product = changes.filter(productChange);
      const unit = unitProgress(root, story);
      if (!approved) return { story, phase: state.phase, branch, pause_branch: pauseBranch(story), ...(unit ? { unit } : {}),
        files: product.map(item => `${item.status} ${item.path}`), new_files: product.filter(item => item.status === 'A').map(item => item.path),
        harness_files: changes.length - product.length,
        next: `Show the user new_files (they are pushed too), then on the user's choice: pause ${story} --approved --note '단계/단위 · 한 일 · 남은 일'` };
      textCheck(note, 500, 'Pause note');
      const listed = remotePauses(tools, pauseBranch(story));
      check(listed !== null, 'Cannot reach origin; nothing was pushed or changed.');
      check(!listed.length, `origin already holds paused work for ${story}; continue it (continue --approved) before pausing again.`);
      git(['push', '--quiet', 'origin', `${head}:refs/heads/${branch}`]);
      git(['push', '--quiet', 'origin', `${commit}:refs/heads/${pauseBranch(story)}`]);
      check(remotePauses(tools, pauseBranch(story))?.[0]?.commit === commit, 'origin does not show the pause commit; nothing was removed here. Check the remote and retry.');
      git(['update-ref', `refs/c2h/pause/${story}`, commit]);
      atomic(root, pauseMarker(root), encode({ version: 1, story, branch, commit, at: meta.at }));
      git(['restore', '--source', head, '--staged', '--worktree', '--', '.', ':(exclude).harness']);
      for (const item of product) if (item.status === 'A') {
        const file = safe(root, item.path);
        fs.rmSync(file, { force: true });
        for (let folder = path.dirname(file); folder !== root; folder = path.dirname(folder)) { try { fs.rmdirSync(folder); } catch { break; } }
      }
      return { paused: story, phase: state.phase, pushed: branch, pause_branch: pauseBranch(story), commit, files: product.length,
        next: `이 머신의 제품 파일은 ${branch} 최신 커밋 상태로 돌아갔다. 하네스를 종료한다. 다른 머신: git pull → node .harness/bin/c2h.mjs continue --approved (또는 start가 물어본다).` };
    });
  }

  function pausedWork(root) {
    const cleared = clearCompletedPause(root);
    try { return { remote: remotePauses(pauseGit(root, gitAvailable, 8000)), here: pausedHere(root), ...(cleared ? { cleared } : {}) }; } catch { return { remote: null, here: pausedHere(root), ...(cleared ? { cleared } : {}) }; }
  }

  function continuePause(root, { approved = false, story } = {}) {
    if (story !== undefined) storyCheck(story);
    check(typeof approved === 'boolean', 'Approval must be a boolean.');
    return transaction(root, root => {
      const cleared = clearCompletedPause(root);
      const tools = pauseGit(root, gitAvailable), { git, probe, branch, head } = tools;
      const listed = remotePauses(tools);
      check(listed !== null, 'Cannot reach origin; nothing was changed.');
      const found = listed.filter(item => story === undefined || item.story === story), marker = pausedHere(root);
      if (!found.length && cleared) return { cleared: cleared.cleared, ready: true, note: cleared.reason, next: '이 머신의 이전 중단 표시(.harness/paused.json)를 자동 정리했다. 하네스를 바로 시작하면 된다.' };
      check(found.length, marker ? `origin holds no paused work: another machine continued ${marker.story} and has not paused it again. Pause it there, then continue here. If the story was finished there, pull its commits (git pull) and paused.json will clear automatically.` : 'origin holds no paused work.');
      check(found.length === 1, `Several stories are paused (${found.map(item => item.story).join(', ')}); name one: continue STORY.`);
      const target = found[0]; storyCheck(target.story);
      git(['fetch', '--quiet', 'origin', `+refs/heads/${pauseBranch(target.story)}:refs/c2h/pause/${target.story}`]);
      const commit = git(['rev-parse', '--verify', `refs/c2h/pause/${target.story}`]).trim(), parent = git(['rev-parse', '--verify', `${commit}^`]).trim();
      let meta; try { const body = git(['log', '-1', '--format=%B', commit]); meta = JSON.parse(body.slice(body.indexOf('\n\n') + 2)); } catch {}
      check(object(meta) && meta.version === 1 && meta.story === target.story && typeof meta.branch === 'string', 'The pause branch does not hold a c2h pause commit.');
      const problems = [];
      if (branch !== meta.branch) problems.push(`이 머신은 ${branch} 브랜치다: git switch ${meta.branch}`);
      else if (head !== parent) problems.push(probe(['merge-base', '--is-ancestor', head, parent]) !== null ? `이 머신의 ${branch}가 중단 시점보다 뒤에 있다: git pull` : `이 머신의 ${branch}가 중단 시점과 다른 커밋이다(중단 시점 ${parent.slice(0, 9)}): 로컬 커밋을 정리하고 맞춘다`);
      const dirty = git(['status', '--porcelain', '--', '.', ':(exclude).harness']).split('\n').filter(Boolean);
      if (dirty.length) problems.push(`제품 파일에 커밋하지 않은 변경이 있다(${dirty.slice(0, 5).map(line => line.slice(3)).join(', ')}${dirty.length > 5 ? ' …' : ''}): 커밋하거나 되돌린다`);
      const summary = { story: target.story, ...(meta.phase ? { phase: meta.phase } : {}), note: meta.note, at: meta.at, host: meta.host, branch: meta.branch };
      if (!approved) return { ...summary, ready: !problems.length, problems, next: problems.length ? '문제를 해결한 뒤 다시 실행한다.' : 'continue --approved' };
      check(!problems.length, problems.join(' / '));
      const mine = pauseSnapshot(root, tools, head, 'c2h backup before continue');
      let backup = null;
      if (mine.changes.length) { backup = `refs/c2h/backup/${new Date().toISOString().replace(/[-:.]/g, '')}`; git(['update-ref', backup, mine.commit]); }
      for (const folder of [...PAUSE_CARRIED, '.harness/work']) fs.rmSync(safe(root, folder), { recursive: true, force: true });
      fs.rmSync(intentFile(root), { force: true });
      git(['restore', '--source', commit, '--worktree', '--', '.']);
      for (const role of readLayout(root).roles) fs.mkdirSync(safe(root, '.harness/inbox', role, 'processed'), { recursive: true });
      fs.rmSync(pauseMarker(root), { force: true });
      const state = loadState(root);
      check(state?.story === target.story, 'The restored harness state does not hold the paused story; inspect before working.');
      let cleanup = null;
      try { git(['push', '--quiet', 'origin', '--delete', pauseBranch(target.story)]); }
      catch (error) { cleanup = `복원은 끝났다. 원격 중단 브랜치를 지우지 못했다: git push origin --delete ${pauseBranch(target.story)} 를 직접 실행한다 (${error.message})`; }
      const nextByPhase = {
        planning: '하네스를 시작한다(start). planner가 저장된 story.md·계획 사전 검토 기록을 이어서 진행한다.',
        reviewing: '하네스를 시작한다(start). 검토 역할이 중단 시점의 요청과 검증 상태를 이어서 진행한다.',
        review_ready: '하네스를 시작한다(start). 검토 역할이 저장된 초안 제출을 이어서 진행한다.',
        done: '하네스를 시작한다(start). planner가 records/result-draft.md를 확정해 result.md로 마무리한다.',
      };
      return { continued: target.story, ...summary, ...(backup ? { backup } : {}), ...(cleanup ? { warning: cleanup } : {}),
        next: nextByPhase[state.phase] ?? '하네스를 시작한다(start). executor는 implementation.md의 \'### 중단 메모\'와 ## 단위 표를 읽고 브리핑한 뒤 이어간다.' };
    }, { allowIntent: true });
  }

  return { pause, pausedWork, continuePause };
}
