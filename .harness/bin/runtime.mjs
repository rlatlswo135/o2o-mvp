import * as fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash, randomBytes } from 'node:crypto';
import { execFileSync, spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { ROLES, readLayout } from './layout.mjs';
import { sourceManifest, diffManifest, copyProduct } from './evidence.mjs';
import { deriveWorkflow, deriveWork, workPrompt } from './workflow.mjs';
import { STORY_PHASES as PHASES, assertStoryTransition, assertRefactorTransition } from './transitions.mjs';
import {
  ID, STORY, HASH, MAX_FILE, fail, check, object, matches, hash, roleCheck, idCheck, storyCheck, textCheck,
  exists, encode, projectRoot, safe, bytes, json, syncDirectory, atomic,
} from './runtime/store.mjs';
import { pausedHere, pausedText, notPaused, createPauseOps } from './runtime/pause.mjs';
import { createColdReadOps } from './runtime/cold-read.mjs';
import { liveState } from './runtime/telemetry.mjs';
export { ROLES };
export * from './runtime/telemetry.mjs';
export * from './runtime/qa-env.mjs';
const assistRole = role => role === 'designer' || role === 'qa' || role === 'refactor';
const QUALITY_ROLES = ['reviewer', 'designer', 'qa', 'refactor'];
const FORMATS = ['files-v1', 'files-v2', 'files-v3', 'git-v1'];
const SNAPSHOTS = ['files-v1', 'files-v2', 'files-v3']; // Formats a verified or completion baseline may use.
const WORKSPACES = ['files-v2', 'files-v3']; // Formats whose file set a verification copy reproduces exactly.
// files-v2 skips agent tooling and OS metadata: they never change product behavior.
const AGENT_ROOTS = new Set(['.claude', '.pi']);
const EXCLUDED_NAMES = new Set(['AGENTS.md', 'CLAUDE.md', '.DS_Store', 'Thumbs.db']);
const MAX_REVIEW_ROUNDS = 3; // Review requests per story (initial review plus fix rechecks); cancelled ones do not count.
// Records written before files-v2 carry bare files-v1 baselines.
const verifiedFormat = state => state.verified_fingerprint ?? 'files-v1';
const completionFormat = completion => completion.fingerprint ?? 'files-v1';
const intentFile = root => safe(root, '.harness/transition.json');

// A committed harness-only write intent survives process death; divergent files are never overwritten.
function applyIntent(root, intent) {
  check(intent.version === 1 && Array.isArray(intent.files) && intent.files.length > 0 && intent.files.length <= 16, 'Invalid workflow write intent.');
  check(object(intent.source) && SNAPSHOTS.includes(intent.source.fingerprint) && matches(HASH, intent.source.baseline), 'Write intent lacks its source guard.');
  check(Array.isArray(intent.scopes) && intent.scopes.length > 0 && intent.scopes.length <= 2, 'Write intent lacks its scope guard.');
  for (const scope of intent.scopes) check(object(scope) && matches(STORY, scope.story) && matches(HASH, scope.hash) && storyHash(root, scope.story) === scope.hash, 'Story scope changed after an interrupted transition; do not reconstruct approval.');
  check(sourceFingerprint(root, intent.source.fingerprint) === intent.source.baseline, 'Source changed after an interrupted transition; reconcile cannot invent new verification or approval.');
  const files = intent.files.map(item => {
    check(object(item) && typeof item.path === 'string' && item.path.startsWith('.harness/') && item.path !== '.harness/transition.json' && typeof item.content === 'string' && (item.before === null || matches(HASH, item.before)) && matches(HASH, item.hash), 'Invalid workflow write target.');
    check(/^\.harness\/(?:active\.json|inbox\/(?:planner|executor|reviewer|designer|qa|refactor)\/\d{8}T\d{12}Z-[a-f0-9]{12}\.json|stories\/[A-Za-z0-9][A-Za-z0-9_-]*\/(?:records\/)?(?:checkpoint\.md|design-direction\.json))$/.test(item.path), 'Unexpected workflow intent target.');
    const file = safe(root, item.path), data = Buffer.from(item.content, 'base64');
    check(data.length <= MAX_FILE && hash(data) === item.hash, 'Workflow write content changed.');
    const current = exists(file) ? hash(bytes(file)) : null;
    check(current === item.before || current === item.hash, `Interrupted workflow file diverged: ${item.path}. Inspect the recorded intent; no approval or report was regenerated.`);
    return { file, data, same: current === item.hash };
  });
  const next = intent.files.find(item => item.path === '.harness/active.json');
  if (next) {
    const state = JSON.parse(Buffer.from(next.content, 'base64'));
    check(object(state) && matches(STORY, state.story) && matches(HASH, state.story_hash) && storyHash(root, state.story) === state.story_hash, 'Checkpoint scope changed after an interrupted transition.');
    if (state.approval && state.design) validateDesign(root, state.story, state.design);
  }
  for (const { file, data, same } of files) if (!same) atomic(root, file, data);
  check(sourceFingerprint(root, intent.source.fingerprint) === intent.source.baseline && intent.scopes.every(scope => storyHash(root, scope.story) === scope.hash), 'Source or scope changed while committing workflow state; the intent remains blocked for inspection.');
  fs.unlinkSync(intentFile(root)); syncDirectory(safe(root, '.harness'));
}
function commitFiles(root, files) {
  notPaused(root);
  check(!exists(intentFile(root)), 'Interrupted workflow transition; run reconcile before another write.');
  const fingerprint = currentFormat();
  const intent = { version: 1, source: { fingerprint, baseline: sourceFingerprint(root, fingerprint) }, files: files.map(([name, content]) => {
    const file = safe(root, name), data = Buffer.from(content);
    return { path: path.relative(root, file).split(path.sep).join('/'), before: exists(file) ? hash(bytes(file)) : null, content: data.toString('base64'), hash: hash(data) };
  }) };
  const stories = new Set(intent.files.map(item => item.path.match(/^\.harness\/stories\/([^/]+)\//)?.[1]).filter(Boolean));
  intent.scopes = [...stories].map(story => ({ story, hash: storyHash(root, story) }));
  check(new Set(intent.files.map(item => item.path)).size === intent.files.length, 'Duplicate workflow write target.');
  atomic(root, intentFile(root), encode(intent));
  applyIntent(root, intent);
}

// The lock names its writer. A lock whose writer process is gone (killed mid-write) is stale; a live writer, or a lock
// just created and not yet written, is busy. pid reuse can make a stale lock look busy, never the reverse.
function lockOwner(root) {
  const file = safe(root, '.harness/.runtime.lock');
  let stat;
  try { stat = fs.lstatSync(file); } catch (error) { if (error.code === 'ENOENT') return null; throw error; }
  let pid;
  try { pid = JSON.parse(fs.readFileSync(file, 'utf8')).pid; } catch {}
  if (!Number.isSafeInteger(pid) || pid <= 0) return { file, stale: Date.now() - stat.mtimeMs > 60_000 };
  try { process.kill(pid, 0); return { file, pid, stale: false }; }
  catch (error) { return { file, pid, stale: error.code === 'ESRCH' }; }
}
const staleLock = lock => `Stale protocol lock: its writer${lock.pid ? ` (pid ${lock.pid})` : ''} stopped mid-write. Remove it with: node .harness/bin/c2h.mjs unlock --approved — then resume; an interrupted write shows up as a blocked record.`;

function transaction(root, operation, { allowIntent = false } = {}) {
  root = projectRoot(root);
  const file = safe(root, '.harness/.runtime.lock');
  // ponytail: one project lock; split only if protocol contention becomes measurable.
  // Never steal a stale lock silently: removing it is the explicit unlock command.
  let fd;
  try { fd = fs.openSync(file, 'wx', 0o600); }
  catch (error) {
    if (error.code !== 'EEXIST') throw error;
    const lock = lockOwner(root);
    if (lock?.stale) throw Object.assign(new Error(staleLock(lock)), { code: 'C2H_LOCK_STALE' });
    throw Object.assign(new Error('Protocol lock busy; retry.'), { code: 'C2H_LOCK_BUSY' });
  }
  try {
    fs.writeFileSync(fd, encode({ pid: process.pid, created: new Date().toISOString() }));
    fs.fsyncSync(fd);
    check(allowIntent || !exists(intentFile(root)), 'Interrupted workflow write intent. Run reconcile before another protocol command.');
    return operation(root);
  } finally { fs.closeSync(fd); fs.unlinkSync(file); }
}

export function unlock(root, { approved = false } = {}) {
  check(approved === true, 'Explicit approval is required to remove a protocol lock.');
  root = projectRoot(root);
  const lock = lockOwner(root);
  if (!lock) return { unlocked: false, note: 'No protocol lock.' };
  check(lock.stale, `Protocol lock is held by a running writer${lock.pid ? ` (pid ${lock.pid})` : ''}; wait instead of removing it.`);
  fs.rmSync(lock.file, { force: true });
  return { unlocked: true, ...(lock.pid ? { pid: lock.pid } : {}), next: 'Check status and resume ROLE; an interrupted multi-file write shows up there as a blocked record.' };
}

export function storyDirectory(root, story) {
  storyCheck(story);
  return safe(root, '.harness/stories', story);
}
const storyHash = (root, story) => hash(bytes(safe(root, storyDirectory(root, story), 'story.md')));
// Generated workflow records live in records/ so a story folder leads with its human documents; a story that already
// keeps a record at the top level (written before records/ existed) keeps using it there.
function recordFile(root, story, name) {
  const folder = storyDirectory(root, story), legacy = safe(root, folder, name);
  return exists(legacy) ? legacy : safe(root, folder, 'records', name);
}

// files-v3 lists the files Git would offer to add in a fresh repository, so .gitignore'd build output and caches are not
// source. An empty scratch repository supplies no index; only the project's own .gitignore files are read (no global,
// system or info/exclude rules), so every machine lists the same files. Without Git, new baselines use files-v2.
let gitScratch, gitFound;
const gitEnv = () => ({ ...Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_'))), GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: os.devNull });
function gitAvailable() {
  if (gitFound === undefined) try { execFileSync('git', ['--version'], { stdio: 'ignore', env: gitEnv() }); gitFound = true; } catch { gitFound = false; }
  return gitFound;
}
const currentFormat = () => gitAvailable() ? 'files-v3' : 'files-v2';
const v2Excluded = parts => AGENT_ROOTS.has(parts[0]) || parts[0] === '.harness' || parts.some(part => part === '.git' || part === 'node_modules') || EXCLUDED_NAMES.has(parts.at(-1));
function gitListing(root, relative = Buffer.alloc(0), depth = 0) {
  check(gitAvailable(), 'A files-v3 source baseline requires Git; restore Git, or explicitly cancel the unanswered review.');
  check(depth <= 16, 'Nested repository depth limit exceeded.');
  if (!gitScratch) {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'c2h-git-'));
    process.once('exit', () => fs.rmSync(scratch, { recursive: true, force: true }));
    execFileSync('git', ['init', '--bare', '--quiet', '--template=', scratch], { stdio: 'ignore', env: gitEnv() });
    gitScratch = scratch;
  }
  const output = execFileSync('git', ['--git-dir', gitScratch, '--work-tree', path.join(root, relative.toString()), '-c', 'core.ignoreCase=false', '-c', 'core.fsmonitor=false',
    'ls-files', '-z', '--others', '--exclude-per-directory=.gitignore', '--exclude=node_modules', ...(depth ? [] : ['--exclude=/.harness/', '--exclude=/.claude/', '--exclude=/.pi/'])],
  { env: gitEnv(), stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 256 * 1024 * 1024 });
  const names = [];
  let start = 0;
  for (let i = 0; i < output.length; i++) if (output[i] === 0) {
    const name = Buffer.concat([relative, output.subarray(start, i)]); start = i + 1;
    // A nested repository is listed as one directory entry; its files follow the same rules from its own root.
    if (name.at(-1) === 47) names.push(...gitListing(root, name, depth + 1));
    else if (!v2Excluded(name.toString().split('/'))) names.push(name);
  }
  return names;
}

// cache (read-only polling only): reuses a file's content hash while its device, inode, size, times and mode are unchanged.
// Approval and mutation gates never pass one.
export function sourceFingerprint(root, format = currentFormat(), cache) {
  root = projectRoot(root);
  check(FORMATS.includes(format), 'Unknown source fingerprint format.');
  const digest = createHash('sha256'), names = new Map();
  if (format === 'files-v3') {
    digest.update('files-v3\0');
    for (const name of gitListing(root)) names.set(name.toString('hex'), name);
  } else if (format !== 'git-v1') {
    const v2 = format === 'files-v2';
    digest.update(`${format}\0`);
    const prefix = Buffer.from(root + path.sep);
    const visit = (folder, relative = Buffer.alloc(0)) => {
      for (const entry of fs.readdirSync(folder, { encoding: 'buffer', withFileTypes: true })) {
        const label = entry.name.toString();
        // Worktrees/submodules use a regular .git file; all representations are metadata.
        if (label === '.git' || !relative.length && label === '.harness' ||
          label === 'node_modules' && (entry.isDirectory() || entry.isSymbolicLink()) ||
          v2 && (!relative.length && AGENT_ROOTS.has(label) || !entry.isDirectory() && EXCLUDED_NAMES.has(label))) continue;
        const name = Buffer.concat([relative, entry.name]);
        if (entry.isDirectory()) visit(Buffer.concat([prefix, name]), Buffer.concat([name, Buffer.from('/')]));
        else names.set(name.toString('hex'), name);
      }
    };
    visit(Buffer.from(root));
  } else {
    // Unversioned historical requests keep their exact Git baseline, never a fallback snapshot.
    const git = (...args) => {
      try { return execFileSync('git', args, { cwd: root, stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024 }); }
      catch (error) { if (error.code === 'ENOENT') fail('Legacy review requires Git; restore it or explicitly cancel the unanswered review.'); throw error; }
    };
    check(projectRoot(git('rev-parse', '--show-toplevel').toString().trim()) === root, 'Use the Git repository root as project for legacy review.');
    let head;
    try { head = git('rev-parse', '--verify', 'HEAD'); } catch { head = null; }
    digest.update(head ?? 'UNBORN\n');
    digest.update(git('diff', '--cached', '--binary', ...(head ? ['HEAD'] : []), '--', '.', ':(exclude).harness/**'));
    const listing = git('ls-files', '-z', '--cached', '--others', '--exclude-standard');
    let start = 0;
    for (let i = 0; i < listing.length; i++) if (listing[i] === 0) {
      const name = listing.subarray(start, i); names.set(name.toString('hex'), name); start = i + 1;
    }
  }
  for (const name of [...names.values()].sort(Buffer.compare)) {
    if (!name.length || name.subarray(0, 9).equals(Buffer.from('.harness/'))) continue;
    const prefix = Buffer.from(root + path.sep);
    for (let i = 0; i < name.length; i++) if (name[i] === 47) {
      const parent = Buffer.concat([prefix, name.subarray(0, i)]);
      if (exists(parent)) check(!fs.lstatSync(parent).isSymbolicLink(), 'Source path traverses a symlink directory.');
    }
    const file = Buffer.concat([prefix, name]);
    digest.update(name).update('\0');
    let stat;
    try { stat = fs.lstatSync(file); } catch (error) { if (error.code !== 'ENOENT') throw error; }
    if (!stat) digest.update('deleted');
    else if (stat.isSymbolicLink()) digest.update('link:').update(fs.readlinkSync(file, { encoding: 'buffer' }));
    else if (stat.isFile()) {
      digest.update(String(stat.mode)).update('\0');
      const key = cache && file.toString('hex'), seen = cache?.get(key), version = `${stat.dev}:${stat.ino}:${stat.size}:${stat.mtimeMs}:${stat.ctimeMs}:${stat.mode}`;
      if (seen?.version === version) digest.update(seen.hash);
      else {
        const content = createHash('sha256');
        const fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
        try {
          const chunk = Buffer.alloc(1024 * 1024);
          let n;
          while ((n = fs.readSync(fd, chunk, 0, chunk.length, null))) content.update(chunk.subarray(0, n));
        } finally { fs.closeSync(fd); }
        const result = content.digest();
        cache?.set(key, { version, hash: result });
        digest.update(result);
      }
    } else fail(`Cannot freeze directory/submodule: ${name}`);
    digest.update('\0');
  }
  return digest.digest('hex');
}

const reviewFingerprint = (root, request) => sourceFingerprint(root, request.fingerprint ?? 'git-v1');

// Per-path manifest with the same file set as the fingerprint format, so drift lists and verification copies agree with it.
const manifestFor = (root, format) => sourceManifest(root, format === 'files-v3' ? { paths: gitListing(projectRoot(root)) } : {});

function saveSourceManifest(root, baseline, name, format) {
  let files;
  try { files = manifestFor(root, format); }
  catch (error) {
    check(sourceFingerprint(root, format) === baseline, 'Source changed while recording diagnostic baseline.');
    return { unavailable: error.message };
  }
  check(sourceFingerprint(root, format) === baseline, 'Source changed while recording diagnostic baseline.');
  const file = `.harness/baselines/${name}.json`, content = encode({ fingerprint: format, baseline, files });
  if (Buffer.byteLength(content) > 64 * 1024 * 1024) return { unavailable: 'Source diagnostic manifest exceeds size limit.' };
  atomic(root, safe(root, file), content);
  return { file, hash: hash(content) };
}

function readSourceManifest(root, reference, baseline, format) {
  check(object(reference) && matches(/^\.harness\/baselines\/[A-Za-z0-9_-]+\.json$/, reference.file) && matches(HASH, reference.hash), 'Invalid diagnostic manifest reference.');
  const file = safe(root, reference.file), content = bytes(file, 64 * 1024 * 1024);
  check(hash(content) === reference.hash, 'Source diagnostic manifest changed.');
  const record = JSON.parse(content);
  check(record.fingerprint === format && record.baseline === baseline && object(record.files), 'Source manifest baseline mismatch.');
  return record.files;
}

// Source at implementation approval: the base for `changes STORY`. Diagnostic only, so a busy tree never blocks approval.
function approvalSource(root, story) {
  const fingerprint = currentFormat();
  try {
    const baseline = sourceFingerprint(root, fingerprint);
    const commit = gitHead(root);
    // commit: the Git commit the story started from, the base of the reviewer's cold-read diff.
    const source = { fingerprint, baseline, manifest: saveSourceManifest(root, baseline, `approved-${story}`, fingerprint), ...(commit ? { commit } : {}) };
    if (commit && exists(safe(root, '.git'))) try { source.dirty_paths = uncommittedPaths(storyGit(root)); } catch { /* approval remains usable without Git delivery */ }
    return source;
  } catch (error) { return { fingerprint, unavailable: error.message }; }
}
function gitHead(root) {
  if (!gitAvailable()) return null;
  try { return execFileSync('git', ['rev-parse', '--verify', '-q', 'HEAD'], { cwd: root, stdio: ['ignore', 'pipe', 'ignore'], env: gitEnv() }).toString().trim() || null; } catch { return null; }
}

function envelope(data, file) {
  idCheck(data.id); roleCheck(data.sender); roleCheck(data.target); storyCheck(data.story);
  textCheck(data.message, 16000, 'Message');
  check(!file || path.basename(file) === `${data.id}.json`, 'Mismatched envelope filename.');
  const kind = data.kind ?? 'message'; // Legacy generic notifications omitted kind.
  check(['message', 'implementation_request', 'review_request', 'review_result', 'planning_request'].includes(kind), 'Invalid message kind.');
  if (kind === 'implementation_request') {
    check(['planner', 'designer'].includes(data.sender) && data.target === 'executor', 'Implementation request must go from planner or designer to executor.');
    check(data.approved === true, 'Implementation request lacks explicit approval.');
    check(matches(HASH, data.story_hash), 'Implementation request lacks a pinned story hash.');
    if (data.sender === 'designer') check(object(data.design) && matches(HASH, data.design.hash) && matches(HASH, data.design.preview_hash), 'Designer approval requires pinned design.');
  } else if (kind === 'planning_request') {
    check(data.sender === 'executor' && data.target === 'planner', 'Planning request must go from executor to planner.');
    check(data.approved === true, 'Planning request lacks recorded completion approval.');
    check(matches(HASH, data.story_hash), 'Planning request lacks a pinned story hash.');
    check(matches(HASH, data.baseline) && SNAPSHOTS.includes(data.fingerprint), 'Planning request lacks a completion source baseline.');
  } else if (kind === 'review_request' || kind === 'review_result') {
    const [sender, target] = kind === 'review_request' ? ['executor', 'reviewer'] : ['reviewer', 'executor'];
    check(data.sender === sender && data.target === target, `A ${kind} must go from ${sender} to ${target}.`);
    check(matches(HASH, data.baseline), `A ${kind} lacks its frozen source baseline.`);
    if (kind === 'review_result') idCheck(data.reply_to);
  }
  if (data.checks !== undefined) {
    check(kind === 'review_request', 'Only review requests carry quality participants.');
    check(Array.isArray(data.checks) && data.checks.length > 0 && data.checks.length <= QUALITY_ROLES.length && new Set(data.checks).size === data.checks.length && data.checks.every(role => QUALITY_ROLES.includes(role)), 'Invalid quality participants.');
    check(object(data.check_requests) && Object.keys(data.check_requests).every(role => data.checks.includes(role)) && data.checks.every(role => matches(ID, data.check_requests[role])), 'Invalid correlated quality requests.');
    check(!data.checks.includes('reviewer') || data.check_requests.reviewer === data.id, 'The reviewer part of a quality request must be the request itself.');
  }
  if (data.recheck_of !== undefined) { check(kind === 'review_request', 'Only review requests carry a recheck reference.'); idCheck(data.recheck_of); }
  if (data.consolidation_required !== undefined) check(kind === 'planning_request' && data.consolidation_required === true, 'Invalid story consolidation requirement.');
  // Earlier versions sealed with an object ({hash}); such stories still count as finished and get the same cleanup.
  if (data.compacted !== undefined) check(kind === 'planning_request' && (data.compacted === true || object(data.compacted)), 'Invalid compacted completion envelope.');
  if (data.origin_checkpoint !== undefined) check(kind === 'message' && data.sender === 'designer' && data.target === 'planner' && matches(HASH, data.origin_checkpoint), 'Invalid planning feedback checkpoint reference.');
  // A note carrying what the user settled in the sender's pane: the receiver acts on it instead of treating it as mere discussion.
  if (data.decided !== undefined) check(kind === 'message' && data.decided === true, 'Only a plain note can carry a user decision.');
  if (data.reply_to !== undefined) idCheck(data.reply_to);
  if (data.baseline !== undefined) check(matches(HASH, data.baseline), 'Invalid baseline.');
  if (data.fingerprint !== undefined) check(FORMATS.includes(data.fingerprint), 'Unknown source fingerprint format.');
  return data;
}

export function readMessage(file) {
  file = path.resolve(file);
  check(fs.realpathSync(path.dirname(file)) === path.dirname(file), 'Symlink message directory not allowed.');
  return envelope(json(file), file);
}

function messages(root, role, archived = false) {
  roleCheck(role);
  const folder = safe(root, '.harness/inbox', role, ...(archived ? ['processed'] : []));
  if ((archived || assistRole(role)) && !exists(folder)) return [];
  return fs.readdirSync(folder).filter(name => name.endsWith('.json')).sort().map(name => {
    const data = readMessage(safe(root, folder, name));
    check(data.target === role, 'Mismatched inbox target.');
    return data;
  });
}
export function inbox(root, role) { return messages(root, role); }
const allMessages = (root, role) => [...messages(root, role), ...messages(root, role, true)];
// Unit progress for the board, read from implementation.md '## 단위' (a table the executor writes). Display only:
// a table that cannot be read gives null, never an error.
export function unitProgress(root, story) {
  try {
    const file = safe(root, storyDirectory(root, story), 'implementation.md');
    if (!exists(file)) return null;
    const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/), start = lines.findIndex(line => /^##\s*단위\s*$/.test(line));
    if (start < 0) return null;
    const units = [];
    for (const line of lines.slice(start + 1)) {
      if (/^##\s/.test(line)) break;
      const cells = line.trim().startsWith('|') ? line.trim().replace(/^\||\|$/g, '').split('|').map(cell => cell.trim()) : [];
      if (cells.length < 3 || !/^\d+$/.test(cells[0])) continue;
      units.push({ n: Number(cells[0]), title: cells[1].replace(/[`*]/g, '').slice(0, 120), done: /승인|완료/.test(cells.slice(-2).join(' ')) || /^[0-9a-f]{7,40}$/.test(cells.at(-1)) });
    }
    if (!units.length) return null;
    const current = units.find(unit => !unit.done) ?? null;
    return { total: units.length, done: units.filter(unit => unit.done).length, current: current && { n: current.n, title: current.title } };
  } catch { return null; }
}
// When this role last sent a message to another role (message ids start with their UTC send time). Display only.
export function lastSent(root, role) {
  let latest = null;
  for (const target of ROLES) {
    if (target === role) continue;
    let list = []; try { list = allMessages(root, target); } catch {}
    for (const item of list) {
      const m = item.sender === role && /^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)(\d{3})/.exec(item.id);
      if (m) latest = Math.max(latest ?? 0, Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +m[6], +m[7]));
    }
  }
  return latest;
}

function locate(root, role, id) {
  roleCheck(role); idCheck(id);
  let file = safe(root, '.harness/inbox', role, `${id}.json`);
  if (!exists(file)) file = safe(root, '.harness/inbox', role, 'processed', `${id}.json`);
  let data;
  try { data = readMessage(file); }
  catch (error) {
    if (error.code !== 'ENOENT') throw error;
    // A concurrent ack can move the pending file between lookup and read.
    data = readMessage(safe(root, '.harness/inbox', role, 'processed', `${id}.json`));
  }
  check(data.target === role, 'Mismatched inbox target.');
  return data;
}

function newMessage(sender, target, story, message, options = {}) {
  return envelope({ ...options, id: freshId(), sender, target, story, message, kind: options.kind ?? 'message' });
}
const messagePath = data => `.harness/inbox/${data.target}/${data.id}.json`;
function deliver(root, sender, target, story, message, options = {}) {
  notPaused(root);
  const data = newMessage(sender, target, story, message, options), id = data.id;
  const folder = safe(root, '.harness/inbox', target);
  check(fs.statSync(folder).isDirectory(), 'Run setup first.');
  const encoded = encode(data); check(Buffer.byteLength(encoded) <= MAX_FILE, 'Message envelope too large.');
  atomic(root, safe(root, folder, `${id}.json`), encoded);
  return id;
}

export function send(root, sender, target, story, message, options = {}) {
  roleCheck(sender); roleCheck(target); storyCheck(story); textCheck(message, 16000, 'Message');
  check(object(options), 'Invalid send options.');
  // Typed messages must pass their stateful protocol gates, not merely schema checks.
  if (options.kind === 'review_request') {
    check(sender === 'executor' && target === 'reviewer' && matches(HASH, options.baseline), 'Invalid review request envelope.');
    return requestReview(root, story, options);
  }
  if (options.kind === 'review_result') {
    const request = reviewRequest(root, options.reply_to);
    check(sender === 'reviewer' && target === 'executor' && story === request.story && options.baseline === request.baseline &&
      (options.fingerprint === undefined || options.fingerprint === (request.fingerprint ?? 'git-v1')), 'Mismatched review response envelope.');
    const reports = JSON.parse(message);
    return replyReview(root, request.id, reports.review, reports.qa);
  }
  check(!options.kind || options.kind === 'message', 'Use approved handoff for implementation requests.');
  check(Object.keys(options).every(key => ['kind', 'reply_to', 'baseline', 'decided'].includes(key)), 'Unsupported send option.');
  check(options.decided === undefined || options.decided === true && sender !== target, 'A user decision goes to another role.');
  return transaction(root, root => {
    subrequest(root, sender, target, story, message);
    let body; try { body = JSON.parse(message); } catch {}
    check(!options.decided || !(object(body) && typeof body.type === 'string' && body.type.startsWith('c2h_')), 'A user decision is a free-text note, not a typed request.');
    if (object(body) && SUBREQUESTS[body.type]) {
      const previous = allMessages(root, target).find(item => item.kind === 'message' && item.sender === sender && item.story === story && item.message === message && item.reply_to === options.reply_to);
      if (previous) return previous.id;
    }
    const metadata = body?.type === 'c2h_plan_feedback' ? { origin_checkpoint: hash(encode(loadState(root))) } : {};
    return deliver(root, sender, target, story, message, { ...options, ...metadata });
  });
}

// Typed role requests travel as JSON inside plain messages and the Pi extension acts on them, so their shape and story
// revision are checked when written instead of being skipped by the receiver. [sender, target, required, optional fields]
const SUBREQUESTS = {
  c2h_design_request: ['planner', 'designer', ['story_hash'], ['message', 'keep_direction']],
  c2h_plan_feedback: ['designer', 'planner', ['story_hash', 'design', 'message'], []],
  // The executor's unit gate hands the user's structural doubt to refactor, who edits and returns what changed and why.
  c2h_unit_refactor: ['executor', 'refactor', ['story_hash', 'message'], ['scope']],
  c2h_unit_return: ['refactor', 'executor', ['story_hash', 'message'], []],
};
const FIELDS = {
  story_hash: value => matches(HASH, value), hash: value => matches(HASH, value), keep_direction: value => value === true,
  scope: value => value === 'unit' || value === 'story',
  message: value => typeof value === 'string' && Boolean(value.trim()) && [...value].length <= 8000,
  design: value => object(value) && typeof value.file === 'string' && typeof value.preview === 'string' && matches(HASH, value.hash) && matches(HASH, value.preview_hash),
};
function subrequest(root, sender, target, story, message) {
  let body;
  try { body = JSON.parse(message); } catch { return; }
  if (!object(body) || typeof body.type !== 'string' || !body.type.startsWith('c2h_')) return;
  check(body.type !== 'c2h_quality_request', 'Quality requests are created by the quality command, not sent.');
  check(Object.hasOwn(SUBREQUESTS, body.type), `Unknown typed request ${body.type}.`);
  check(!body.type.startsWith('c2h_unit_') || unitCommand, `${body.type} is created by unit-refactor / unit-return, not sent.`);
  const [from, to, required, optional] = SUBREQUESTS[body.type];
  check(sender === from && target === to, `${body.type} must go from ${from} to ${to}.`);
  for (const key of Object.keys(body)) check(key === 'type' || required.includes(key) || optional.includes(key), `${body.type} has unknown field ${key}.`);
  for (const key of required) check(FIELDS[key](body[key]), `${body.type} has invalid or missing ${key}.`);
  for (const key of optional) if (key in body) check(FIELDS[key](body[key]), `${body.type} has invalid ${key}.`);
  check(body.story_hash === storyHash(root, story), `${body.type} names a different story revision; re-read story.md and send again.`);
}

// Unit gate → refactor: one open request at a time while the executor's story is being implemented. Refactor edits the
// source with the user in its own pane, so the executor's implementation waits until the return arrives.
let unitCommand = false;
function unitSend(root, sender, target, story, body, options = {}) {
  const message = JSON.stringify(body); textCheck(message, 16000, 'Message');
  unitCommand = true;
  try { subrequest(root, sender, target, story, message); } finally { unitCommand = false; }
  return deliver(root, sender, target, story, message, options);
}
function openUnitRequest(root, story) {
  const returned = new Set(allMessages(root, 'executor').filter(item => messageBody(item)?.type === 'c2h_unit_return').map(item => item.reply_to));
  return allMessages(root, 'refactor').find(item => item.story === story && messageBody(item)?.type === 'c2h_unit_refactor' && !returned.has(item.id)) ?? null;
}
// The user's choice, after the last unit, of who reviews this story: any of the team's review roles, or none.
// Nothing is pinned at approval; the choice is made before the first review request.
export function reviewRoles(root, story, roles) {
  storyCheck(story);
  check(Array.isArray(roles) && new Set(roles).size === roles.length && roles.every(role => QUALITY_ROLES.includes(role)), `Review roles are any of ${QUALITY_ROLES.join(', ')}, or none.`);
  return transaction(root, root => {
    const state = loadState(root);
    check(state?.story === story && ['implementing', 'implementation_done'].includes(state.phase) && state.approval && !state.request_id, 'Review roles are chosen for the approved story being implemented, before its review is requested.');
    const team = state.quality_roles ?? QUALITY_ROLES.filter(role => readLayout(root).roles.includes(role)), unknown = roles.filter(role => !team.includes(role));
    check(!unknown.length, `Only the team's review roles can be chosen (${team.join(', ') || 'none'}); not ${unknown.join(', ')}.`);
    check(!roles.includes('refactor') || !state.story_refactored, 'Refactor already reworked the whole story with the user; it gives no further advice on it.');
    saveState(root, { ...state, review_roles: roles }, state.updated);
    return { story, roles, skipped: team.filter(role => !roles.includes(role)) };
  });
}
// Auto mode (자동 진행): the user's choice, with the handoff, that this story runs to just before completion without
// asking. Who reviews is chosen here instead of after the last unit, so nothing is left to ask on the way. Set while the
// story is still planned; the handoff carries it. Turning it off returns the story to the usual flow where it stands.
export function autoSet(root, story, { roles, off = false } = {}) {
  storyCheck(story);
  return transaction(root, root => {
    const state = loadState(root);
    check(state?.story === story, 'Auto mode belongs to the active story.');
    if (off) {
      if (!state.auto_mode) return { story, auto: false };
      const { auto_mode, ...rest } = state;
      // Before approval the review choice goes with it; an approved story keeps the roles the user already chose.
      saveState(root, state.approval ? rest : { ...rest, review_roles: undefined }, state.updated);
      return { story, auto: false };
    }
    check(Array.isArray(roles) && new Set(roles).size === roles.length && roles.every(role => QUALITY_ROLES.includes(role)), `Review roles are any of ${QUALITY_ROLES.join(', ')}, or none.`);
    check(state.phase === 'planning' && !state.approval, 'Auto mode is chosen with the implementation approval, while the story is still planned.');
    const team = QUALITY_ROLES.filter(role => readLayout(root).roles.includes(role)), unknown = roles.filter(role => !team.includes(role));
    check(!unknown.length, `Only the team's review roles can be chosen (${team.join(', ') || 'none'}); not ${unknown.join(', ')}.`);
    saveState(root, { ...state, auto_mode: { scope: 'story' }, review_roles: roles }, state.updated);
    return { story, auto: true, roles, skipped: team.filter(role => !roles.includes(role)) };
  });
}
export function unitRefactor(root, story, message, { scope = 'unit' } = {}) {
  storyCheck(story);
  return transaction(root, root => {
    const state = loadState(root);
    check(state?.story === story && state.phase === 'implementing' && state.approval, 'Only the approved story being implemented can hand a unit to refactor.');
    check(readLayout(root).roles.includes('refactor'), 'Refactor is not selected; handle the change in the executor pane.');
    const open = openUnitRequest(root, story);
    check(!open, `Refactor is still working on ${open?.id}; wait for its unit-return.`);
    return { id: unitSend(root, 'executor', 'refactor', story, { type: 'c2h_unit_refactor', story_hash: state.story_hash, scope, message }), scope };
  });
}
export function unitReturn(root, id, message) {
  idCheck(id);
  return transaction(root, root => {
    const request = locate(root, 'refactor', id), state = loadState(root);
    check(messageBody(request)?.type === 'c2h_unit_refactor', 'Not a unit refactor request.');
    check(openUnitRequest(root, request.story)?.id === id, 'This unit refactor request was already returned.');
    check(state?.story === request.story && state.phase === 'implementing', 'The story is no longer being implemented; nothing to return to.');
    const sent = unitSend(root, 'refactor', 'executor', request.story, { type: 'c2h_unit_return', story_hash: state.story_hash, message }, { reply_to: id });
    archive(root, 'refactor', id);
    // Refactor already reworked this story's changes with the user, so the first review asks for no separate advice.
    if (messageBody(request).scope === 'story' && !state.story_refactored) saveState(root, { ...state, story_refactored: true }, state.updated);
    return { id: sent, reply_to: id };
  });
}

// A free-text `send` note: no protocol kind and no typed c2h_* request inside.
function plainNote(item) {
  if (item.kind !== 'message') return false;
  let body; try { body = JSON.parse(item.message); } catch { return true; }
  return !(object(body) && typeof body.type === 'string' && body.type.startsWith('c2h_'));
}

function archive(root, role, id) {
  const data = locate(root, role, id);
  const folder = safe(root, '.harness/inbox', role);
  const from = safe(root, folder, `${id}.json`);
  if (exists(from)) {
    const to = safe(root, folder, 'processed', `${id}.json`);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    check(!exists(to), 'Duplicate pending and processed message.');
    fs.renameSync(from, to);
    syncDirectory(path.dirname(to)); syncDirectory(folder);
  }
  return data;
}
export function ack(root, role, id) {
  return transaction(root, root => {
    // On another machine (the inbox is not in Git) a finished story's completion request survives only as its result.md
    // seal, so acknowledging it after the next planning checkpoint has nothing left to move.
    idCheck(id);
    if (role === 'planner' && !['', 'processed'].some(folder => exists(safe(root, '.harness/inbox/planner', folder, `${id}.json`)))) {
      const stories = safe(root, '.harness/stories');
      const story = exists(stories) && fs.readdirSync(stories).find(name => STORY.test(name) && compactedRecord(root, name)?.id === id);
      if (story) return { id, story, kind: 'planning_request', closed: 'sealed in result.md' };
    }
    const message = locate(root, role, id);
    if (message.kind === 'planning_request') {
      const current = loadState(root);
      const completed = completionCheckpoint(root, message.story);
      check(completed.completion.message_id === id, 'Mismatched planning request completion.');
      if (completed.completion.consolidation_required) {
        check(compactedRecord(root, message.story), 'Finalize story consolidation before acknowledging completion.');
        check(!compactionPending(root, message.story), 'Compaction cleanup pending; retry compact-story before acknowledgement.');
        check(current?.story !== message.story && current?.planning_from === id, 'Record the next planning checkpoint before acknowledging completion handoff.');
      }
    }
    return archive(root, role, id);
  });
}

export function reviewRequest(root, id) {
  const data = locate(root, 'reviewer', id);
  check(data.kind === 'review_request', 'Invalid review request envelope.');
  storyDirectory(root, data.story);
  return data;
}

function responses(root, request) {
  const result = allMessages(root, 'executor').filter(data => data.kind === 'review_result' && data.reply_to === request.id);
  for (const data of result) check(data.story === request.story && data.baseline === request.baseline, 'Mismatched review response envelope.');
  check(result.length <= 1, 'Duplicate review responses.');
  return result;
}
function openReviews(root) {
  return allMessages(root, 'reviewer').filter(data => data.kind === 'review_request' && !data.cancelled && !responses(root, data).length);
}

function reportInfo(root, story, filename) {
  check(typeof filename === 'string' && filename.length <= 4096, 'Report path must be a string.');
  const file = safe(root, filename);
  const rel = path.relative(storyDirectory(root, story), file);
  check(rel && rel !== '..' && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel) && path.extname(file) === '.md', 'Review and QA reports must be Markdown files inside the story directory.');
  return [path.relative(projectRoot(root), file).split(path.sep).join('/'), hash(bytes(file))];
}
function verifyResponse(root, request, response, checkSource = true) {
  if (checkSource) check(reviewFingerprint(root, request) === request.baseline, 'Source changed since the review request; ask for a new review.');
  if (compactedRecord(root, request.story)) return response; // Its reports left with the finished story.
  const reports = JSON.parse(response.message);
  check(object(reports) && object(reports.hashes), 'Invalid review report envelope.');
  if (request.checks) {
    check(reports.review === reports.combined, 'Combined quality response does not point at its combined report.');
    for (const role of request.checks) {
      const file = recordFile(root, request.story, `quality-${request.id}-${role}.json`);
      check(exists(file), `Combined quality response lacks the ${role} receipt.`);
      const receipt = json(file);
      check(receipt.request_id === request.id && receipt.role === role && receipt.baseline === request.baseline, `The ${role} quality receipt belongs to a different request.`);
      check((role === 'refactor' ? reports.advisory?.refactor : reports[role]) === receipt.report && reports.hashes[receipt.report] === receipt.hash, `Combined quality response names a different ${role} report.`);
      check(reportInfo(root, request.story, receipt.report)[1] === receipt.hash, `The ${role} quality report changed after delivery.`);
    }
    const [file, digest] = reportInfo(root, request.story, reports.combined);
    check(reports.hashes[file] === digest, 'Combined report changed after delivery.');
    return response;
  }
  for (const key of ('qa' in reports ? ['review', 'qa'] : ['review'])) {
    const [file, digest] = reportInfo(root, request.story, reports[key]);
    check(reports.hashes[file] === digest, 'Review report changed after delivery; request a new briefing.');
  }
  return response;
}

const checkpointText = state => `# c2h checkpoint\n\nScope revision, explicit approval and workflow evidence. Do not edit this generated record.\n\n\`\`\`json\n${encode(state)}\`\`\`\n`;
function loadState(root) {
  const file = safe(root, '.harness/active.json');
  if (!exists(file)) {
    const stories = safe(root, '.harness/stories');
    if (exists(stories)) for (const entry of fs.readdirSync(stories, { withFileTypes: true })) {
      if (entry.isDirectory()) check(!['checkpoint.md', 'records/checkpoint.md', 'result.md'].some(name => exists(safe(root, stories, entry.name, name))), 'Missing active.json for existing completion/checkpoint record.');
    }
    check(!ROLES.some(role => allMessages(root, role).some(data => data.kind === 'implementation_request')), 'Missing active checkpoint for recorded approval.');
    return null;
  }
  const state = json(file);
  storyCheck(state.story);
  check(PHASES.includes(state.phase) && matches(HASH, state.story_hash), 'Invalid active checkpoint.');
  textCheck(state.note, 16000, 'Checkpoint note');
  const compacted = compactedRecord(root, state.story);
  if (compacted) {
    check(state.phase === 'done' && state.completion?.message_id === compacted.id, 'Compacted completion contradicts active.json.');
    return finished(state);
  }
  check(bytes(recordFile(root, state.story, 'checkpoint.md')).toString() === checkpointText(state), 'Checkpoint Markdown contradicts active.json.');
  // An edit to an approved file blocks every role; the message names the way back.
  const pinned = operation => { try { operation(); } catch (error) { if (state.approval) error.message += approvedHint(root, state.story); throw error; } };
  if (state.phase !== 'planning' || state.approval) pinned(() => check(storyHash(root, state.story) === state.story_hash, 'Story scope revision changed after approval.'));
  if (state.design) pinned(() => validateDesign(root, state.story, state.design));
  if (state.review_roles !== undefined) check(Array.isArray(state.review_roles) && new Set(state.review_roles).size === state.review_roles.length && state.review_roles.every(role => QUALITY_ROLES.includes(role)), 'Invalid chosen review roles.');
  if (state.auto_mode !== undefined) check(object(state.auto_mode) && state.auto_mode.scope === 'story' && Array.isArray(state.review_roles), 'Invalid auto mode record.');
  if (state.quality_roles !== undefined) check(Array.isArray(state.quality_roles) && new Set(state.quality_roles).size === state.quality_roles.length && state.quality_roles.every(role => QUALITY_ROLES.includes(role)), 'Invalid recorded review team.');
  if (state.approval) {
    check(object(state.approval) && ['handoff', 'implementation', 'fix'].includes(state.approval.kind), 'Invalid recorded approval.');
    check(state.approval.story_hash === state.story_hash, 'Recorded approval is for a different story revision.');
    if (state.approval.kind === 'handoff') {
      const message = locate(root, 'executor', state.approval.message_id);
      check(message.kind === 'implementation_request' && message.story === state.story, "Approval message is not this story's implementation request.");
      check(message.story_hash === state.story_hash, 'Approval message pins a different story revision.');
      check(JSON.stringify(message.design) === JSON.stringify(state.design), 'Approval message pins a different design.');
      check(JSON.stringify(message.quality_roles) === JSON.stringify(state.quality_roles), 'Approval message records a different review team.');
    }
  }
  if (state.request_id) {
    const request = reviewRequest(root, state.request_id);
    check(request.story === state.story, 'Mismatched checkpoint review request.');
  }
  if (state.approval?.kind === 'fix') {
    const response = locate(root, 'executor', state.approval.response_id);
    const request = reviewRequest(root, response.reply_to);
    check(response.kind === 'review_result' && response.story === state.story && response.baseline === request.baseline, 'Mismatched fix approval response.');
    verifyResponse(root, request, response, false);
  }
  if (state.verified_baseline !== undefined) check(matches(HASH, state.verified_baseline), 'Invalid verified implementation baseline.');
  if (state.verified_fingerprint !== undefined) check(state.verified_baseline !== undefined && SNAPSHOTS.includes(state.verified_fingerprint), 'Invalid verified implementation baseline.');
  if (state.completion) validateCompletion(root, state);
  if (state.planning_from) {
    const message = locate(root, 'planner', state.planning_from);
    const completed = completionCheckpoint(root, message.story);
    check(completed.completion.message_id === message.id, 'Mismatched predecessor planning request.');
  }
  return state;
}
function validateCompletion(root, state) {
  check(state.phase === 'done' && object(state.completion), 'Invalid completion record.');
  check(matches(HASH, state.completion.baseline) && (state.completion.fingerprint === undefined || SNAPSHOTS.includes(state.completion.fingerprint)), 'Completion record lacks a valid source baseline.');
  // 'user_verified_fixes' is the older name of 'verified_fixes' (completed after verified fixes without a fresh review).
  check(['reviewed', 'verified_fixes', 'user_verified_fixes', 'executor_verified'].includes(state.completion.basis), 'Unknown completion basis.');
  check(state.completion.consolidation_required === undefined || state.completion.consolidation_required === true, 'Invalid story consolidation requirement.');
  const message = locate(root, 'planner', state.completion.message_id);
  check((message.consolidation_required === true) === (state.completion.consolidation_required === true), 'Planning request consolidation requirement contradicts completion checkpoint.');
  check(message.kind === 'planning_request' && message.story === state.story, "Completion message is not this story's planning request.");
  check(message.story_hash === state.story_hash, 'Completion message pins a different story revision.');
  check(message.baseline === state.completion.baseline && message.fingerprint === completionFormat(state.completion), 'Completion message pins a different source baseline.');
  if (state.completion.basis === 'executor_verified') {
    check(state.approval && state.quality_roles && qualityParticipants(root, state).every(role => role === 'refactor'), 'Executor-only completion cannot skip the chosen correctness checks.');
    check(state.verified_baseline === state.completion.baseline && verifiedFormat(state) === completionFormat(state.completion), 'Executor completion lacks matching implementation verification.');
    if (!state.request_id) { check(!qualityParticipants(root, state).length, 'Pending advisory check prevents completion.'); return; }
  }
  const request = reviewRequest(root, state.request_id), response = responses(root, request)[0];
  check(request.story === state.story && !request.cancelled, 'Completed review request is missing or cancelled.');
  check(response, 'Completed review has no result.');
  verifyResponse(root, request, response, false);
}

// At each implementation approval the exact approved story and design files are copied to records/approved/, so an
// accidental edit after approval is undone with restore-approved instead of blocking every role.
const approvedRecord = (root, story) => safe(root, storyDirectory(root, story), 'records', 'approved.json');
const approvedHint = (root, story) => exists(approvedRecord(root, story))
  ? ` Restore the approved files with: node .harness/bin/c2h.mjs restore-approved ${story} --approved (a real scope change needs a new story).`
  : ' This approval predates approved snapshots: restore the exact approved bytes by hand, or plan the change as a new story.';
function pinnedFiles(state) {
  const folder = `.harness/stories/${state.story}/`, files = { [`${folder}story.md`]: state.story_hash };
  if (state.design) Object.assign(files, { [state.design.file]: state.design.hash, [state.design.preview]: state.design.preview_hash });
  for (const [file, digest] of Object.entries(files)) check(file.startsWith(folder) && !file.split('/').includes('..') && matches(HASH, digest), 'Approved file outside the story.');
  return files;
}
const approvedCopy = (root, story, file) => { const folder = storyDirectory(root, story); return safe(root, folder, 'records', 'approved', path.relative(folder, safe(root, file))); };
function saveApproved(root, state) {
  const files = pinnedFiles(state), record = approvedRecord(root, state.story);
  if (exists(record) && JSON.stringify(json(record).files) === JSON.stringify(files)) return;
  fs.rmSync(record, { force: true });
  fs.rmSync(safe(root, storyDirectory(root, state.story), 'records', 'approved'), { recursive: true, force: true });
  for (const [file, digest] of Object.entries(files)) {
    const data = bytes(safe(root, file));
    check(hash(data) === digest, 'Approved file changed while recording its snapshot.');
    atomic(root, approvedCopy(root, state.story, file), data);
  }
  atomic(root, record, encode({ version: 1, story_hash: state.story_hash, files }));
}

// Reads active.json directly: loadState is exactly what an edited approved file breaks.
export function restoreApproved(root, story, { approved = false } = {}) {
  storyCheck(story); check(approved === true, 'Explicit approval is required to restore approved files.');
  return transaction(root, root => {
    const active = safe(root, '.harness/active.json');
    check(exists(active), 'No active story.');
    const state = json(active);
    check(state.story === story && object(state.approval), 'Only the active approved story can be restored.');
    const record = approvedRecord(root, story);
    check(exists(record), 'This approval predates approved snapshots: restore the exact approved bytes by hand, or plan the change as a new story.');
    const files = pinnedFiles(state), saved = json(record), restored = [];
    check(saved.story_hash === state.story_hash && JSON.stringify(saved.files) === JSON.stringify(files), 'The approved snapshot belongs to a different approval; restore by hand.');
    for (const [file, digest] of Object.entries(files)) {
      const data = bytes(approvedCopy(root, story, file));
      check(hash(data) === digest, `The approved snapshot of ${file} is damaged; restore by hand.`);
      let same = false;
      try { same = hash(bytes(safe(root, file))) === digest; } catch {}
      if (!same) { atomic(root, safe(root, file), data); restored.push(file); }
    }
    let remaining;
    try { loadState(root); } catch (error) { remaining = error.message; }
    return { story, restored, ...(remaining ? { remaining } : {}) };
  });
}

// A finished story keeps only result.md: what was done, in the planner's words. The planner's completion message, marked
// compacted, is the seal; closed workflow messages, baselines and verification copies go with the story.
// result.md ends with the seal too, so the record travels with the story through Git while the inbox stays machine-local
// (a clone has no planner message). Stories sealed before that carry only the message until setup marks their result.md.
const SEAL = /\n<!-- c2h:sealed (\d{8}T\d{12}Z-[a-f0-9]{12}) -->\n$/;
const sealLine = id => `\n<!-- c2h:sealed ${id} -->\n`;
function compactedRecord(root, story) {
  const sealed = allMessages(root, 'planner').filter(item => item.story === story && item.compacted);
  check(sealed.length <= 1, 'Conflicting compacted completion records.');
  const result = safe(root, storyDirectory(root, story), 'result.md'), mark = exists(result) ? bytes(result).toString().match(SEAL)?.[1] : undefined;
  if (!sealed.length) return mark ? { id: mark, story, compacted: true } : null;
  check(exists(result), 'Completed story lost its result.md.');
  check(!mark || mark === sealed[0].id, 'Conflicting compacted completion records.');
  return sealed[0];
}
// Setup: stories sealed only by their planner message get the result.md seal, so committing the project carries them.
export function markSealedResults(root) {
  const folder = safe(root, '.harness/stories');
  if (!exists(folder) || !exists(safe(root, '.harness/inbox/planner'))) return [];
  const marked = [];
  for (const message of allMessages(root, 'planner').filter(item => item.compacted)) {
    const result = safe(root, storyDirectory(root, message.story), 'result.md');
    if (!exists(result)) continue;
    const text = bytes(result).toString();
    if (SEAL.test(text)) continue;
    atomic(root, result, `${text.replace(/\n*$/, '')}\n${sealLine(message.id)}`);
    marked.push(message.story);
  }
  return marked;
}
const finished = state => ({ story: state.story, story_hash: state.story_hash, phase: 'done', note: state.note,
  completion: { message_id: state.completion.message_id, consolidation_required: true, ...(state.completion.basis === 'executor_verified' ? { basis: 'executor_verified' } : {}) }, updated: state.updated });

// A free-text note naming a sealed story (one sent after the seal, such as a next discussion handed to the planner) is
// new work for its reader, not leftover cleanup: it neither holds the next story or a refactor nor is deleted unread.
function compactionPending(root, story, sealed = compactedRecord(root, story)) {
  return Boolean(sealed) && (fs.readdirSync(storyDirectory(root, story)).some(name => name !== 'result.md') ||
    ROLES.some(role => allMessages(root, role).some(item => item.story === story && item.id !== sealed.id && !plainNote(item))));
}

// Idempotent: an interrupted cleanup is finished by running compact-story again.
function clearStory(root, story, completionId) {
  const active = safe(root, '.harness/active.json');
  if (exists(active) && json(active).story === story) atomic(root, active, encode(finished(json(active))));
  const owned = ROLES.flatMap(role => allMessages(root, role).filter(item => item.story === story && item.id !== completionId).map(item => ({ role, item })))
    .filter(({ role, item }) => !plainNote(item) || !exists(safe(root, '.harness/inbox', role, `${item.id}.json`)) && !workRecords(root, role).some(record => record.kind === 'discussion' && record.id === item.id && record.status !== 'done'));
  check(owned.every(({ role, item }) => !exists(safe(root, '.harness/inbox', role, `${item.id}.json`))), 'Unresolved pending role messages prevent consolidation.');
  for (const { item } of owned) if (item.kind === 'review_request') {
    if (matches(/^\.harness\/baselines\/[A-Za-z0-9_-]+\.json$/, item.source_manifest?.file)) fs.rmSync(safe(root, item.source_manifest.file), { force: true });
    fs.rmSync(safe(root, '.harness/verification', item.id), { recursive: true, force: true });
  }
  for (const name of [`verified-${story}.json`, `approved-${story}.json`]) fs.rmSync(safe(root, '.harness/baselines', name), { force: true });
  for (const { role, item } of owned) fs.unlinkSync(safe(root, '.harness/inbox', role, 'processed', `${item.id}.json`));
  const folder = storyDirectory(root, story);
  for (const name of fs.readdirSync(folder)) if (name !== 'result.md') fs.rmSync(safe(root, folder, name), { recursive: true, force: true });
  syncDirectory(folder);
  for (const role of ROLES) for (const record of workRecords(root, role)) if (record.story === story && record.kind !== 'discussion') fs.unlinkSync(workRecordFile(root, role, record.key));
  const index = safe(root, '.harness/stories/index.md');
  if (exists(index)) atomic(root, index, bytes(index).toString().replaceAll(`${story}/story.md`, `${story}/result.md`));
}

function storyGit(root) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')));
  return (...args) => execFileSync('git', ['--literal-pathspecs', ...args], { cwd: root, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024 });
}
const uncommittedPaths = git => [...new Set([
  ...git('diff', '--name-only', '--no-renames', '-z', 'HEAD').split('\0'),
  ...git('ls-files', '--others', '--exclude-standard', '-z').split('\0'),
].filter(Boolean))];

function prepareStoryCommit(root, state, result, text) {
  if (!exists(safe(root, '.git'))) return () => ({ commit_skipped: 'Not a Git repository.' });
  const git = storyGit(root), source = state.approved_source, completion = state.completion;
  const branch = git('branch', '--show-current').trim(), head = git('rev-parse', 'HEAD').trim();
  // The completion commit lands on whatever branch the story ran on (main included), so a finished story leaves a clean tree.
  check(branch, 'Detached HEAD: commit the completion manually.');
  const gitDir = git('rev-parse', '--absolute-git-dir').trim();
  const idle = () => check(!['MERGE_HEAD', 'CHERRY_PICK_HEAD', 'REVERT_HEAD', 'rebase-merge', 'rebase-apply', 'sequencer'].some(name => exists(path.join(gitDir, name))) && !git('diff', '--cached', '--name-only', '-z'), 'Finish the active Git operation or clear staged changes before committing.');
  idle();
  check(source?.manifest?.file && Array.isArray(source.dirty_paths), 'No recorded Git scope at story approval; commit manually.');
  const format = completionFormat(completion);
  check(sourceFingerprint(root, format) === completion.baseline, 'Source changed after completion approval; commit manually.');
  const approved = readSourceManifest(root, source.manifest, source.baseline, source.fingerprint);
  const changed = new Set(Object.values(diffManifest(approved, manifestFor(root, source.fingerprint))).flat());
  const files = uncommittedPaths(git).filter(file => changed.has(file)), dirty = new Set(source.dirty_paths);
  check(!files.some(file => dirty.has(file)), 'Story paths still contain pre-approval changes; commit manually.');
  const index = '.harness/stories/index.md';
  const paths = [...files, '.harness/active.json', path.posix.dirname(result), ...(exists(safe(root, index)) ? [index] : [])];
  const title = text.split('\n')[0].replace(/^#\s+/, '').replace(new RegExp(`^${state.story}\\s*[—–-]\\s*`), '').trim();
  return () => {
    check(git('branch', '--show-current').trim() === branch && git('rev-parse', 'HEAD').trim() === head, 'Git branch or HEAD changed during completion; commit manually.');
    idle();
    check(sourceFingerprint(root, format) === completion.baseline, 'Source changed during completion; commit manually.');
    // Story cleanup removes its baselines; committed ones go out with the story instead of lingering as deletions.
    paths.push(...git('ls-files', '--deleted', '-z', '--', '.harness/baselines').split('\0').filter(Boolean));
    try {
      git('add', '-A', '--', ...paths);
      git('commit', '--only', '-m', `chore(story): ${state.story} ${title}`, '--', ...paths);
    } catch (error) {
      try { git('restore', '--staged', '--', ...paths); } catch { error.message += '\nCheck git status: completion paths may still be staged.'; }
      throw error;
    }
    return { commit: git('rev-parse', 'HEAD').trim() };
  };
}

export function compactStory(root, story, { summary, approved = false, expectedSummaryHash } = {}) {
  storyCheck(story); check(approved === true, 'Explicit approval is required for story consolidation.');
  return transaction(root, root => {
    const result = `.harness/stories/${story}/result.md`, sealed = compactedRecord(root, story);
    if (sealed) { clearStory(root, story, sealed.id); return { story, result }; }
    const state = loadState(root);
    check(state?.story === story && state.phase === 'done' && state.completion?.consolidation_required, 'Only the active completed DONE story can be consolidated.');
    // Unfinished discussions survive source-record cleanup; only typed workflow requests hold the seal.
    const pending = ROLES.flatMap(role => messages(root, role).filter(item => item.story === story && item.id !== state.completion.message_id).map(item => ({ role, item })));
    const notes = pending.filter(({ item }) => plainNote(item));
    check(!openReviews(root).length && notes.length === pending.length, 'Unresolved pending role messages prevent consolidation.');
    const [summaryFile, summaryHash] = reportInfo(root, story, summary);
    check(summaryFile === `.harness/stories/${story}/records/result-draft.md`, 'Completion summary must be records/result-draft.md inside this story.');
    if (expectedSummaryHash !== undefined) check(matches(HASH, expectedSummaryHash) && expectedSummaryHash === summaryHash, 'Completion summary changed while choosing; ask again.');
    const text = bytes(safe(root, summaryFile)).toString(); textCheck(text, 4000, 'Completion summary');
    check(/^# \S/.test(text) && text.split('\n## 한 일\n')[1]?.split('\n## ')[0].trim(), 'Completion summary needs a "# SNNN — title" line and a "## 한 일" section.');
    // result.md with its seal line, then the planner message seal: each step leaves a state a retry can finish.
    const message = locate(root, 'planner', state.completion.message_id), folder = safe(root, '.harness/inbox/planner'), waiting = safe(root, folder, `${message.id}.json`);
    const stats = completionStats(root, state);
    const skipped = error => ({ commit_skipped: error.stderr?.trim() || error.message });
    let commit;
    try { commit = prepareStoryCommit(root, state, result, text); } catch (error) { commit = () => skipped(error); }
    atomic(root, safe(root, result), `${text.trim()}\n\n<!-- c2h:stats ${JSON.stringify(stats)} -->\n${sealLine(message.id)}`);
    atomic(root, exists(waiting) ? waiting : safe(root, folder, 'processed', `${message.id}.json`), encode({ ...message, compacted: true }));
    clearStory(root, story, message.id);
    let delivery;
    try { delivery = commit(); } catch (error) { delivery = skipped(error); }
    return { story, result, ...delivery, ...(notes.length ? { pending_discussions: notes.map(({ role, item }) => ({ role, id: item.id })) } : {}) };
  });
}

// The complete screen's record of a finished story: the result.md headline and "한 일" lines, review rounds and whether
// a QA contract ran. compact-story keeps those counts in result.md, since the messages they come from go with the story.
const STATS = /\n<!-- c2h:stats (\{[^\n]*\}) -->\n/;
const BASES = ['reviewed', 'verified_fixes', 'executor_verified'];
// What the completion rests on, kept in result.md because every other record goes with the story: `basis` tells a
// reviewed version from fixes completed without a fresh review, `checks` names the roles of the last delivered review.
function completionStats(root, state) {
  const request = state.request_id ? reviewRequest(root, state.request_id) : null;
  const basis = state.completion.basis === 'user_verified_fixes' ? 'verified_fixes' : state.completion.basis;
  return { rounds: reviewRounds(root, state.story), max: MAX_REVIEW_ROUNDS, qa: Boolean(request?.checks?.includes('qa')), basis, checks: request ? request.checks ?? ['reviewer'] : [],
    ...(basis === 'executor_verified' ? { independent: false } : {}) };
}
export function storyOutcome(root, story) {
  const folder = storyDirectory(root, story), file = safe(root, folder, 'result.md'), main = safe(root, folder, 'story.md');
  const text = exists(file) ? bytes(file).toString() : '', heading = source => source.match(/^# (.+)$/m)?.[1].replace(/^\S+\s+[—–-]\s+/, '').trim() || null;
  const done = (text.split('\n## 한 일\n')[1]?.split('\n## ')[0] ?? '').split('\n').map(line => line.match(/^\s*(?:[-*]|\d+\.)\s+(.+)/)?.[1].trim()).filter(Boolean);
  let stats = null;
  try { stats = JSON.parse(text.match(STATS)?.[1] ?? 'null'); } catch {}
  if (!stats && !text) {
    const state = loadState(root);
    stats = state?.story === story && state.completion ? completionStats(root, state) : { rounds: reviewRounds(root, story), max: MAX_REVIEW_ROUNDS, qa: false };
  }
  return { name: heading(text) ?? (exists(main) ? heading(bytes(main).toString()) : null), title: heading(text), done,
    rounds: Number.isInteger(stats?.rounds) ? stats.rounds : null, max: Number.isInteger(stats?.max) ? stats.max : MAX_REVIEW_ROUNDS, qa: stats?.qa === true,
    ...(BASES.includes(stats?.basis) ? { basis: stats.basis } : {}), ...(Array.isArray(stats?.checks) && stats.checks.every(role => QUALITY_ROLES.includes(role)) ? { checks: stats.checks } : {}),
    ...(stats?.independent === false ? { independent: false } : {}) };
}

function completionCheckpoint(root, story) {
  const sealed = compactedRecord(root, story);
  if (sealed) return { story, phase: 'done', completion: { message_id: sealed.id, consolidation_required: true } };
  const text = bytes(recordFile(root, story, 'checkpoint.md')).toString();
  const encoded = text.match(/\n```json\n([\s\S]*)```\n$/)?.[1];
  check(encoded, 'Missing generated completion checkpoint.');
  const state = JSON.parse(encoded);
  check(object(state) && state.story === story && state.story_hash === storyHash(root, story) && checkpointText(state) === text, 'Invalid generated completion checkpoint.');
  validateCompletion(root, state);
  return state;
}

function recoverCompletion(root, story) {
  // Explicit approved retry only: finish an already recorded completion, never infer approval.
  const saved = completionCheckpoint(root, story), before = json(safe(root, '.harness/active.json'));
  const expected = { ...before, phase: 'done', note: saved.note, completion: saved.completion, updated: saved.updated };
  delete expected.planning_from;
  check(before.story === story && ['implementation_done', 'review_decision'].includes(before.phase) && encode(expected) === encode(saved), 'Completion recovery does not match the preceding checkpoint.');
  check(sourceFingerprint(root, completionFormat(saved.completion)) === saved.completion.baseline, 'Source changed since recorded completion; do not recover automatically.');
  const manual = before.phase === 'implementation_done';
  check(!manual || (before.approval?.kind === 'fix' || saved.completion.basis === 'executor_verified') && before.verified_baseline === saved.completion.baseline &&
    verifiedFormat(before) === completionFormat(saved.completion), 'Missing verified fixes for completion recovery.');
  if (saved.request_id) {
    const request = reviewRequest(root, saved.request_id);
    verifyResponse(root, request, responses(root, request)[0], !manual);
  }
  check(!openReviews(root).length && !messages(root, 'executor').some(data => data.story === story && ['implementation_request', 'review_result'].includes(data.kind)), 'Unresolved messages block completion recovery.');
  return saveState(root, saved);
}

function guardStory(state, story) {
  check(!state || state.story === story || state.phase === 'done', 'Another active story must be resolved first.');
}
const completionChoices = state => state.approval?.kind === 'fix' && ['implementation_done', 'review_decision'].includes(state.phase);
// quality_roles records the team at approval; nothing is pinned. Who reviews is the user's choice after the last unit
// (review_roles). Until that choice the default is the whole team, the designer only with an approved design.
// Refactor advises on the first review only, and not at all once it reworked the whole story with the user (story_refactored).
export function qualityParticipants(root, state, { recheck = false } = {}) {
  const selected = state.quality_roles ?? (state.request_id ? reviewRequest(root, state.request_id).checks : undefined) ?? readLayout(root).roles;
  const chosen = Array.isArray(state.review_roles) ? state.review_roles : null;
  return QUALITY_ROLES.filter(role => selected.includes(role) && (chosen ? chosen.includes(role) : role !== 'designer' || state.design) &&
    (role !== 'refactor' || !recheck && !state.request_id && !state.story_refactored));
}
function saveState(root, state, updated = new Date().toISOString(), effects = []) {
  const saved = { ...state, updated };
  const markdown = checkpointText(saved), encoded = encode(saved);
  check(Buffer.byteLength(markdown) <= MAX_FILE && Buffer.byteLength(encoded) <= MAX_FILE, 'Checkpoint record too large.');
  commitFiles(root, [...effects, [recordFile(root, state.story, 'checkpoint.md'), markdown], ['.harness/active.json', encoded]]);
  return saved;
}
function baseState(root, story, state) {
  check(!compactedRecord(root, story), 'Compacted completed stories cannot be reopened; create a new story.');
  if (state?.phase === 'done') {
    const compacted = compactedRecord(root, state.story);
    if (state.story !== story && state.completion?.consolidation_required)
      check(compacted, 'Finalize story consolidation with c2h_story_next before new planning.');
    if (compacted) check(!compactionPending(root, state.story, compacted), 'Compaction cleanup pending; retry compact-story before new planning.');
  }
  guardStory(state, story);
  if (state?.story === story) return { ...state, ...(!state.approval && state.phase === 'planning' ? { story_hash: storyHash(root, story) } : {}) };
  return { story, story_hash: storyHash(root, story),
    ...(state?.completion && messages(root, 'planner').some(data => data.id === state.completion.message_id) ? { planning_from: state.completion.message_id } : {}) };
}

function designAsset(root, story, filename, ext) {
  check(typeof filename === 'string' && filename.length <= 4096, 'Invalid design asset path.');
  const file = safe(root, filename), rel = path.relative(storyDirectory(root, story), file);
  check(rel && rel !== '..' && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel) && path.extname(file) === ext, `Design ${ext} must be inside story directory.`);
  return { file: path.relative(projectRoot(root), file).split(path.sep).join('/'), hash: hash(bytes(file)) };
}
function validateDesign(root, story, design) {
  check(object(design) && matches(HASH, design.hash) && matches(HASH, design.preview_hash), 'Invalid composite design approval.');
  const d = designAsset(root, story, design.file, '.md'), p = designAsset(root, story, design.preview, '.html');
  check(d.hash === design.hash && p.hash === design.preview_hash, 'Design or preview changed since readiness/approval.');
  return design;
}
function designPlanning(root, story) {
  const state = baseState(root, story, loadState(root));
  check(!state.approval && (!state.phase || state.phase === 'planning') && !openReviews(root).length, 'Design changes require an unapproved planning scope.');
  return state;
}
// carry: the planner revised the story at the designer's request; the direction the user already chose is kept for the
// new revision instead of asking again. Only the stored choice moves forward; nothing new is approved.
// product: the first direction chosen in a project is also its product direction (look, shared frame, density). It is
// kept outside the story folder so later stories build on it and story cleanup never removes it.
const PRODUCT_DIRECTION = '.harness/design/direction.json';
function productDirection(root) {
  if (!exists(safe(root, PRODUCT_DIRECTION))) return null;
  const record = json(safe(root, PRODUCT_DIRECTION));
  textCheck(record.choice, 200, 'Design choice'); textCheck(record.note, 4000, 'Design note'); storyCheck(record.story);
  return record;
}
// existing: the product already has its look before the harness recorded any direction. Its design is kept, so the
// product record says so and only this screen's composition is the user's choice.
const EXISTING_PRODUCT = '기존 제품 디자인 유지';
export function designDirection(root, story, { choice, note, expectedStoryHash, carry = false, product = false, existing = false } = {}) {
  check([carry, product, existing].every(flag => typeof flag === 'boolean') && [carry, product, existing].filter(Boolean).length <= 1, 'Invalid direction carry flag.');
  if (!carry) { textCheck(choice, 200, 'Design choice'); textCheck(note, 4000, 'Design note'); }
  return transaction(root, root => {
    designPlanning(root, story);
    const current = storyHash(root, story), file = recordFile(root, story, 'design-direction.json');
    check(matches(HASH, expectedStoryHash) && current === expectedStoryHash, 'Story changed since direction selection.');
    if (carry) {
      check(exists(file), 'No chosen design direction to carry.');
      ({ choice, note } = json(file));
      textCheck(choice, 200, 'Design choice'); textCheck(note, 4000, 'Design note');
    }
    if (product) atomic(root, PRODUCT_DIRECTION, encode({ story, choice, note }));
    if (existing) {
      check(!productDirection(root), 'A product direction is already recorded; choose this screen with scope "story".');
      atomic(root, PRODUCT_DIRECTION, encode({ story, choice: EXISTING_PRODUCT, note: '기존 화면에서 읽은 규칙은 .harness/design/DESIGN.md에 있다.' }));
    }
    atomic(root, file, encode({ story_hash: current, choice, note }));
    return designStatus(root, story);
  });
}
// The options the user compares before choosing: one preview.html in the story folder, each option marked data-variant.
// Labels alone are not a choice between screens, so the picker opens only when the mockups and the directions match.
export function designMockups(root, story, count) {
  check(Number.isInteger(count) && count >= 2 && count <= 3, 'Mockup count must be 2 or 3.');
  const file = safe(root, storyDirectory(root, story), 'preview.html'), shown = path.relative(projectRoot(root), file).split(path.sep).join('/');
  check(exists(file), `시안이 없다: ${shown}에 방향마다 화면을 하나씩 만들고 각 화면에 서로 다른 data-variant="…"를 붙인 뒤 다시 호출한다. 글로 된 방향만으로는 선택창을 열지 않는다.`);
  const content = bytes(file), variants = [...new Set([...content.toString().matchAll(/\bdata-variant\s*=\s*["']([^"']+)["']/g)].map(match => match[1]))];
  check(variants.length === count, `${shown}의 시안은 ${variants.length}개(data-variant 값 기준)인데 방향은 ${count}개다. 방향마다 시안 하나가 있어야 사용자가 화면을 보고 고를 수 있다.`);
  return { preview: shown, hash: hash(content), variants };
}
// The user compares screens, so the mockups open in the browser when the direction picker is about to open: once per
// story. preview.html is one page whose tabs switch the options; a rebuilt version does not open another window (the
// picker says to reload the open tab instead), so redoing the mockups never stacks up tabs. C2H_OPEN_PREVIEW=off disables it; any other value is the
// opener to run instead of the platform's own (open / xdg-open / start). On macOS it opens in the background (open -g):
// the user may be talking to another role and the tab must not take the focus.
export function openDesignPreview(root, story, count, { env = process.env } = {}) {
  const mockups = designMockups(root, story, count);
  if (env.C2H_OPEN_PREVIEW === 'off') return { ...mockups, opened: false };
  const record = safe(root, '.harness/live', 'designer-preview.json');
  let last = null;
  try { last = JSON.parse(fs.readFileSync(record, 'utf8')); } catch {}
  if (last?.story === story) {
    if (last.hash === mockups.hash) return { ...mockups, opened: false };
    fs.writeFileSync(record, JSON.stringify({ ...last, hash: mockups.hash, at: Date.now() }));
    return { ...mockups, opened: false, refreshed: true };
  }
  const file = path.join(projectRoot(root), mockups.preview);
  const [command, args] = env.C2H_OPEN_PREVIEW ? [env.C2H_OPEN_PREVIEW, [file]]
    : process.platform === 'darwin' ? ['open', ['-g', file]] : process.platform === 'win32' ? ['cmd', ['/c', 'start', '', file]] : ['xdg-open', [file]];
  try {
    const child = spawn(command, args, { detached: true, stdio: 'ignore', env });
    child.on('error', () => {});
    child.unref();
  } catch { return { ...mockups, opened: false }; }
  fs.mkdirSync(path.dirname(record), { recursive: true });
  fs.writeFileSync(record, JSON.stringify({ story, hash: mockups.hash, at: Date.now() }));
  return { ...mockups, opened: true };
}
export function designReady(root, story, { design, preview, needsPlanning = false } = {}) {
  check(typeof needsPlanning === 'boolean', 'Invalid requirements-review flag.');
  return transaction(root, root => {
    designPlanning(root, story);
    const story_hash = storyHash(root, story);
    const direction = json(recordFile(root, story, 'design-direction.json'));
    check(direction.story_hash === story_hash, 'Choose design direction for current story revision first.');
    textCheck(direction.choice, 200, 'Design choice'); textCheck(direction.note, 4000, 'Design note');
    const d = designAsset(root, story, design, '.md'), p = designAsset(root, story, preview, '.html');
    const request = allMessages(root, 'designer').filter(item => item.story === story && messageBody(item)?.type === 'c2h_design_request' && messageBody(item).story_hash === story_hash).sort((a, b) => b.id.localeCompare(a.id))[0];
    const record = { story_hash, direction_hash: hash(JSON.stringify(direction)), needs_planning: needsPlanning, design: { ...d, preview: p.file, preview_hash: p.hash }, ...(request ? { request_id: request.id } : {}) };
    atomic(root, recordFile(root, story, 'design-ready.json'), encode(record));
    return designStatus(root, story);
  });
}
export function designStatus(root, story) {
  const result = {}, current = storyHash(root, story), product = productDirection(root);
  if (product) result.product = product;
  for (const [key, filename] of [['direction', 'design-direction.json'], ['ready', 'design-ready.json']]) {
    const file = recordFile(root, story, filename);
    if (exists(file)) { const record = json(file); if (record.story_hash === current) result[key] = record; else if (key === 'ready') result.stale = true; }
  }
  if (result.direction) { textCheck(result.direction.choice, 200, 'Design choice'); textCheck(result.direction.note, 4000, 'Design note'); }
  if (result.ready) {
    if (!result.direction || result.ready.direction_hash !== hash(JSON.stringify(result.direction))) delete result.ready;
    else {
      check(typeof result.ready.needs_planning === 'boolean', 'Invalid requirements-review flag.');
      if (result.ready.request_id !== undefined) idCheck(result.ready.request_id);
      // The designer revises design.md/preview.html in place; an edit after readiness reopens the design instead of failing.
      try { validateDesign(root, story, result.ready.design); } catch { delete result.ready; result.stale = true; }
    }
  }
  return result;
}

// Display only: the designer owns the current stage while a request for this exact story text has no ready design.
export function designPending(root, story) {
  const current = storyHash(root, story);
  const requested = allMessages(root, 'designer').some(data => {
    if (data.kind !== 'message' || data.sender !== 'planner' || data.story !== story) return false;
    try { const request = JSON.parse(data.message); return request?.type === 'c2h_design_request' && request.story_hash === current; } catch { return false; }
  });
  return requested && !designStatus(root, story).ready;
}

function workspaceInfo(root, request) {
  const product = safe(root, '.harness/verification', request.id, 'product');
  return { request_id: request.id, baseline: request.baseline, product, environment: { C2H_SUBJECT: product },
    limitation: 'Independent files, not an OS sandbox. No dependencies, servers or tests started. Prepare approved nonproduction credentials and environment before execution.' };
}

export function handoff(root, story, { approved = false, expectedStoryHash, design, preview, expectedDesignHash, expectedPreviewHash, sender = 'planner' } = {}) {
  check(approved === true, 'Explicit approval is required for handoff.');
  return transaction(root, root => {
    noRefactorWork(root);
    let state = baseState(root, story, loadState(root));
    if (expectedStoryHash !== undefined) check(matches(HASH, expectedStoryHash) && state.story_hash === expectedStoryHash, 'Story changed since approval selection; ask again.');
    check(!openReviews(root).length, 'A review is still open; do not change source.');
    if (state.approval?.kind === 'handoff') return state.approval.message_id;
    check(!state.phase || ['planning', 'blocked'].includes(state.phase), 'Handoff cannot restart completed or in-progress implementation.');
    const pending = messages(root, 'executor').filter(data => data.kind === 'implementation_request');
    check(pending.every(data => data.story === story && data.story_hash === state.story_hash) && pending.length <= 1, 'A different approval scope is pending.');
    roleCheck(sender);
    check(sender === 'planner' || sender === 'designer', 'Invalid handoff sender.');
    let pinned;
    const status = designStatus(root, story), prepared = status.ready;
    // A design made for an earlier story revision is not dropped silently: the designer re-confirms it first.
    check(prepared || !status.stale, 'Story changed after the design was made; the designer must re-confirm the design for this revision.');
    if (design !== undefined || preview !== undefined) {
      const ready = prepared?.design;
      check(ready && !prepared.needs_planning, 'Unresolved requirements need planning feedback before implementation approval.');
      check(ready.file === design && ready.preview === preview && ready.hash === expectedDesignHash && ready.preview_hash === expectedPreviewHash, 'Design approval does not match ready design.');
      pinned = validateDesign(root, story, ready);
    } else check(!prepared, 'Ready design requires explicit composite design/preview approval.');
    if (sender === 'designer') check(pinned, 'Designer handoff requires approved ready design.');
    // The team is recorded, not pinned: who reviews is chosen after the last unit (reviewRoles).
    const quality_roles = QUALITY_ROLES.filter(role => readLayout(root).roles.includes(role));
    const message = pending[0] ?? newMessage(sender, 'executor', story, '명시적으로 승인된 스토리 revision만 구현한다. 사용자 응답과 선택창은 한국어를 유지한다.', { kind: 'implementation_request', approved: true, story_hash: state.story_hash, quality_roles, ...(pinned ? { design: pinned } : {}) });
    const id = message.id;
    check(!pending[0] || pending[0].sender === sender && JSON.stringify(pending[0].design) === JSON.stringify(pinned), 'Pending handoff has a different approved design scope.');
    check(!pending[0] || JSON.stringify(pending[0].quality_roles) === JSON.stringify(quality_roles), 'Pending handoff records a different review team.');
    // On auto the user chose the reviewers with this approval, so that choice is kept.
    state = { ...state, review_roles: state.auto_mode ? state.review_roles : undefined, quality_roles, ...(pinned ? { design: pinned } : {}), phase: 'implementing', note: `User explicitly approved ${sender} handoff.`, approval: { kind: 'handoff', story_hash: state.story_hash, message_id: id } };
    saveApproved(root, state);
    state.approved_source ??= approvalSource(root, story);
    saveState(root, state, undefined, pending.length ? [] : [[messagePath(message), encode(message)]]);
    return id;
  });
}

// The user takes an implementation approval back before any review: the story returns to unapproved planning, where its
// scope can change and be approved again. Product source must be what it was at approval, so no half-made change is
// left without an owner; the approval, its handoff and the design request that would hand it off again are removed.
export function withdraw(root, story, { approved = false, note } = {}) {
  storyCheck(story); check(approved === true, 'Explicit user approval is required to withdraw an implementation approval.');
  textCheck(note, 16000, 'Withdrawal note');
  return transaction(root, root => {
    const before = loadState(root);
    check(before?.story === story, 'Only the active story can be withdrawn.');
    let limitation;
    if (before.approval) {
      check(['planning', 'implementing', 'implementation_done', 'blocked'].includes(before.phase) && !before.request_id && !openReviews(root).length, 'A reviewed story is finished, not withdrawn: complete it or ask the user (FLOW: 자동 완료가 막혔을 때).');
      const open = openUnitRequest(root, story);
      check(!open, `Refactor still holds unit request ${open?.id}; wait for its unit-return before withdrawing.`);
      const source = before.approved_source;
      if (matches(HASH, source?.baseline)) check(sourceFingerprint(root, source.fingerprint) === source.baseline, `Source changed since the approval; revert this story's changes first (changes ${story} lists the paths) or finish the story.`);
      else limitation = 'No approval source was recorded; confirm by hand that no change of this story remains in the source.';
      saveState(root, { story, story_hash: before.story_hash, phase: 'planning', note: `User withdrew the implementation approval: ${note}`, ...(before.planning_from ? { planning_from: before.planning_from } : {}) });
    } else check(before.phase === 'planning', 'This story has no implementation approval to withdraw.');
    // Idempotent cleanup: an interrupted withdrawal is finished by running it again.
    const removed = [];
    for (const [role, stale] of [['executor', item => item.kind === 'implementation_request'], ['designer', item => messageBody(item)?.type === 'c2h_design_request']])
      for (const item of allMessages(root, role)) if (item.story === story && stale(item)) {
        for (const folder of ['', 'processed']) fs.rmSync(safe(root, '.harness/inbox', role, folder, `${item.id}.json`), { force: true });
        removed.push(item.id);
      }
    fs.rmSync(approvedRecord(root, story), { force: true });
    fs.rmSync(safe(root, storyDirectory(root, story), 'records', 'approved'), { recursive: true, force: true });
    for (const name of [`verified-${story}.json`, `approved-${story}.json`]) fs.rmSync(safe(root, '.harness/baselines', name), { force: true });
    for (const record of workRecords(root, 'executor')) if (record.story === story && record.kind !== 'discussion') fs.unlinkSync(workRecordFile(root, 'executor', record.key));
    return { story, phase: 'planning', withdrawn: Boolean(before.approval), removed, ...(limitation ? { limitation } : {}) };
  });
}

const reviewRounds = (root, story) => allMessages(root, 'reviewer').filter(data => data.kind === 'review_request' && data.story === story && !data.cancelled).length;

// Independent refactors use their own approval, never reopen a completed story or relax story envelopes.
// Folding a story the user gave up on, wherever they said it: the planner runs it after the user's choice (a role that
// heard it relays it as a decided message). Nothing of the story is kept: its folder, messages, work receipts and
// baselines go, and the active record returns to the completed story it was planned from, so the next story can start.
// A story with an implementation approval is withdrawn first (its source reverted); a story under review is finished,
// not folded. Running it again finishes an interrupted fold.
export function dropStory(root, story, { approved = false } = {}) {
  storyCheck(story); check(approved === true, 'Explicit user approval is required to fold a story.');
  return transaction(root, root => {
    const folder = storyDirectory(root, story), active = safe(root, '.harness/active.json');
    const current = exists(active) ? json(active) : null;
    check(!compactedRecord(root, story), 'A completed story is not folded; its result.md stays.');
    let previous;
    if (current?.story === story) {
      const state = loadState(root);
      check(state.phase !== 'done', 'A completed story is not folded.');
      check(!state.approval, `This story has an implementation approval: revert its source changes (changes ${story}) and withdraw it first (withdraw ${story} --approved --note REASON).`);
      check(!state.request_id && !openReviews(root).length, 'A story under review is finished, not folded (FLOW: 자동 완료가 막혔을 때).');
      check(!openUnitRequest(root, story), 'Refactor still holds a unit request of this story; wait for its unit-return.');
      if (state.planning_from) {
        const message = locate(root, 'planner', state.planning_from), sealed = compactedRecord(root, message.story);
        if (sealed) {
          const result = bytes(safe(root, storyDirectory(root, message.story), 'result.md')).toString();
          const basis = (() => { try { return JSON.parse(result.match(STATS)?.[1] ?? '{}').basis; } catch { return undefined; } })();
          check(matches(HASH, message.story_hash), 'The completed story before this one has no recorded revision.');
          previous = { story: message.story, story_hash: message.story_hash, phase: 'done', note: `Completed. ${story} folded afterwards.`,
            completion: { message_id: sealed.id, consolidation_required: true, ...(basis === 'executor_verified' ? { basis } : {}) }, updated: new Date().toISOString() };
        } else previous = completionCheckpoint(root, message.story);
      } else {
        const others = exists(safe(root, '.harness/stories')) && fs.readdirSync(safe(root, '.harness/stories'), { withFileTypes: true }).some(entry => entry.isDirectory() && entry.name !== story);
        check(!others, 'No completed story to return to; fold by planning the next story over this one instead.');
        previous = null;
      }
    } else check(exists(folder), `${story} is not the active story and has nothing left to fold.`);
    // The active record moves first: an interrupted fold then leaves only files of a story no record points at.
    if (current?.story === story) { if (previous) atomic(root, active, encode(previous)); else fs.rmSync(active, { force: true }); }
    for (const role of ROLES) {
      for (const item of allMessages(root, role)) if (item.story === story)
        for (const sub of ['', 'processed']) fs.rmSync(safe(root, '.harness/inbox', role, sub, `${item.id}.json`), { force: true });
      for (const record of workRecords(root, role)) if (record.story === story) fs.rmSync(workRecordFile(root, role, record.key), { force: true });
    }
    for (const name of [`verified-${story}.json`, `approved-${story}.json`]) fs.rmSync(safe(root, '.harness/baselines', name), { force: true });
    const preview = safe(root, '.harness/live', 'designer-preview.json');
    try { if (json(preview).story === story) fs.rmSync(preview, { force: true }); } catch {}
    // An open "논의 중" was about this story's choices: the decision it waited for no longer exists.
    for (const role of ROLES) fs.rmSync(safe(root, '.harness/live', `${role}-discussion.json`), { force: true });
    fs.rmSync(folder, { recursive: true, force: true });
    syncDirectory(safe(root, '.harness/stories'));
    return { story, folded: true, active: previous ? { story: previous.story, phase: previous.phase } : null,
      next: `index.md에서 ${story} 줄과 ${story}만을 위해 만든 예정 스토리를 지우고, ${story}에 걸린 의존성을 원래대로 되돌린다. 기록은 남기지 않는다.` };
  });
}

const refactorFile = root => safe(root, '.harness/refactor/active.json');
const taskFolder = (root, id) => { idCheck(id); return safe(root, '.harness/refactor', id); };
const freshId = () => `${new Date().toISOString().replace(/[-:.]/g, '').replace('Z', '000Z')}-${randomBytes(6).toString('hex')}`;
export function refactorPrompt(root) {
  const file = safe(root, '.harness/refactor-prompt.md');
  return exists(file) ? bytes(file, 32000).toString('utf8') : '';
}
export function setRefactorPrompt(root, filename) {
  const input = bytes(path.resolve(filename), 32000); textCheck(input.toString(), 16000, 'Refactor viewpoint');
  return transaction(root, root => {
    const task = refactorTask(root);
    check(!task || task.phase === 'proposed', 'Independent refactor work is active; finish before changing its viewpoint.');
    check(!openReviews(root).some(item => item.checks?.includes('refactor')), 'Refactor viewpoint is frozen by a pending review.');
    atomic(root, safe(root, '.harness/refactor-prompt.md'), input);
    return { prompt: '.harness/refactor-prompt.md' };
  });
}
// An approved refactor ends only after the reviewer has read it: the review of the change plus one recheck of its fixes.
const MAX_REFACTOR_REVIEWS = 2;
const TASK_PHASES = ['proposed', 'approved', 'executing', 'reviewing', 'reviewed', 'fixing', 'verified', 'done'];
// The executor's report states the same checks run before and after the change, so a failure can be told from an old one.
const VERIFIED_SECTIONS = [/^##\s*수정 전 검증/m, /^##\s*수정 후 검증/m];
function refactorTask(root) {
  const file = refactorFile(root);
  if (!exists(file)) return null;
  let task = json(file); idCheck(task.id);
  // Tasks saved before reviews held their verified report in an optional intent check; the reviewer takes it over.
  if (task.phase === 'checking') task = { ...task, phase: 'reviewing', round: 1 };
  check(TASK_PHASES.includes(task.phase), 'Invalid independent refactor phase.');
  check(task.review_required === undefined || typeof task.review_required === 'boolean', 'Invalid independent refactor review policy.');
  check(task.phase !== 'verified' || task.review_required === false && task.round === 0 && matches(HASH, task.verified_baseline), 'Only reviewer-free refactors can finish with refactor verification.');
  check(matches(HASH, task.proposal_hash) && matches(HASH, task.baseline) && matches(HASH, task.prompt_hash) && SNAPSHOTS.includes(task.fingerprint), 'Invalid independent refactor approval.');
  if (task.delivery_id !== undefined) idCheck(task.delivery_id);
  if (task.phase === 'done') return task;
  check(task.proposal === `.harness/refactor/${task.id}/proposal.md` && hash(bytes(safe(root, task.proposal))) === task.proposal_hash, 'Refactor proposal changed; do not reuse its approval.');
  if (task.phase !== 'proposed') check(matches(ID, task.delivery_id), 'Refactor handoff lacks its delivery ID.');
  if (['reviewing', 'reviewed', 'fixing'].includes(task.phase)) check(Number.isInteger(task.round) && task.round >= 1 && task.round <= MAX_REFACTOR_REVIEWS && matches(HASH, task.verified_baseline), 'Invalid independent refactor review round.');
  // The executor rewrites its report while fixing; the reviewed version is pinned until then.
  if (['reviewing', 'reviewed', 'verified'].includes(task.phase)) check(taskReport(root, task, task.report)[1] === task.report_hash, 'Refactor implementation evidence changed.');
  if (['reviewed', 'fixing'].includes(task.phase))
    check(Array.isArray(task.reviews) && task.reviews.length === task.round && task.reviews.every(item => taskReport(root, task, item.report)[1] === item.hash), 'Sent refactor review changed.');
  return task;
}
function saveRefactor(root, task) {
  const next = { ...task, updated: new Date().toISOString() };
  atomic(root, refactorFile(root), encode(next));
  return next;
}
// One role writes source at a time, so a refactor proposal or one in progress holds story handoffs and story work.
// Planning the next story changes no source and stays open (checkpoint STORY planning).
function noRefactorWork(root) {
  const task = refactorTask(root);
  check(!task, `Independent refactor ${task?.id} is active; story planning may continue, but finish it or close it (refactor-close ID --approved) before handoff, story work or upgrades that change product files.`);
}
// A refactor starts when no approved story is in flight: the last one is finished and cleaned up, or the next is still being planned.
function settledStory(root) {
  const state = loadState(root);
  const planning = state?.phase === 'planning' && !state.approval;
  check(!state || planning || state.phase === 'done' && compactedRecord(root, state.story), 'Finish the active story and completion cleanup before an independent refactor.');
  check(!state || planning || !compactionPending(root, state.story), `${state?.story} completion cleanup is pending; retry compact-story ${state?.story} --approved before an independent refactor.`);
  check(!openReviews(root).length && !messages(root, 'executor').some(item => ['implementation_request', 'review_result'].includes(item.kind)), 'Pending story work prevents an independent refactor.');
}
function taskReport(root, task, filename) {
  check(typeof filename === 'string', 'Refactor report path required.');
  const file = safe(root, filename), rel = path.relative(taskFolder(root, task.id), file);
  check(rel && !rel.startsWith('..') && !path.isAbsolute(rel) && path.extname(file) === '.md' && file !== safe(root, task.proposal), 'Refactor evidence must be Markdown inside its request folder, not the proposal.');
  const data = bytes(file); textCheck(data.toString(), 16000, 'Refactor evidence');
  return [path.relative(projectRoot(root), file).split(path.sep).join('/'), hash(data)];
}
export function refactorStatus(root) {
  const folder = safe(root, '.harness/refactor/advice');
  const advice = !exists(folder) ? [] : fs.readdirSync(folder).filter(name => matches(ID, name.slice(0, -3)) && name.endsWith('.md')).sort().map(name => {
    const report = `.harness/refactor/advice/${name}`; bytes(safe(root, report), MAX_FILE + 4096);
    return { id: name.slice(0, -3), report };
  });
  return { task: refactorTask(root), advice };
}
export function refactorPropose(root, summary) {
  return transaction(root, root => {
    settledStory(root);
    const previous = refactorTask(root);
    assertRefactorTransition(previous?.phase ?? null, 'proposed', 'An approved refactor is already active.');
    check(typeof summary === 'string', 'Refactor proposal path required.');
    const file = safe(root, summary), rel = path.relative(safe(root, '.harness/refactor'), file);
    check(rel && !rel.startsWith('..') && !path.isAbsolute(rel) && path.extname(file) === '.md', 'Proposal must be Markdown under .harness/refactor/.');
    const content = bytes(file); textCheck(content.toString(), 16000, 'Refactor proposal');
    const id = previous?.id ?? freshId(), proposal = `.harness/refactor/${id}/proposal.md`, fingerprint = currentFormat();
    atomic(root, safe(root, proposal), content);
    return saveRefactor(root, { id, phase: 'proposed', proposal, proposal_hash: hash(content), baseline: sourceFingerprint(root, fingerprint), fingerprint, prompt_hash: hash(refactorPrompt(root)), review_required: readLayout(root).roles.includes('reviewer') });
  });
}
export function refactorApprove(root, id, { approved = false, proposalHash, baseline } = {}) {
  check(approved === true, 'Explicit approval is required for an independent refactor.');
  idCheck(id);
  return transaction(root, root => {
    const task = refactorTask(root);
    check(task?.id === id, 'Refactor proposal is no longer awaiting approval.');
    assertRefactorTransition(task.phase, 'approved', 'Refactor proposal is no longer awaiting approval.');
    settledStory(root);
    check(task.proposal_hash === proposalHash && task.baseline === baseline, 'Refactor proposal changed while choosing; ask again.');
    check(sourceFingerprint(root, task.fingerprint) === task.baseline, 'Source changed since the refactor proposal; discuss and approve a fresh proposal.');
    check(hash(refactorPrompt(root)) === task.prompt_hash, 'Refactor viewpoint changed; prepare a fresh proposal.');
    check((task.review_required !== false) === readLayout(root).roles.includes('reviewer'), 'Refactor review policy changed; prepare and approve a fresh proposal.');
    // Per-path source at approval: the reviewer's `refactor-changes ID` base. Diagnostic only, like a story's approval source.
    const approved_source = saveSourceManifest(root, task.baseline, `refactor-${id}`, task.fingerprint);
    return saveRefactor(root, { ...task, phase: 'approved', approved_source, delivery_id: freshId() });
  });
}
export function refactorStart(root, id) {
  idCheck(id);
  return transaction(root, root => {
    const task = refactorTask(root);
    check(task?.id === id, 'Refactor needs recorded approval before source editing.');
    assertRefactorTransition(task.phase, 'executing', 'Refactor needs recorded approval before source editing.');
    settledStory(root);
    if (task.phase === 'executing') return task;
    check(sourceFingerprint(root, task.fingerprint) === task.baseline && hash(refactorPrompt(root)) === task.prompt_hash, 'Source or viewpoint changed after refactor approval; do not edit.');
    return saveRefactor(root, { ...task, phase: 'executing' });
  });
}
function clearRefactor(root, task) {
  // A terminal marker makes interrupted cleanup retryable without replaying source changes.
  saveRefactor(root, { ...task, phase: 'done', delivery_id: task.delivery_id ?? freshId() });
  const draft = safe(root, '.harness/refactor/draft.md');
  if (exists(draft) && hash(bytes(draft)) === task.proposal_hash) fs.unlinkSync(draft);
  fs.rmSync(taskFolder(root, task.id), { recursive: true, force: true });
  const baselines = safe(root, '.harness/baselines');
  if (exists(baselines)) for (const name of fs.readdirSync(baselines)) if (name.startsWith(`refactor-${task.id}`)) fs.unlinkSync(path.join(baselines, name));
  fs.unlinkSync(refactorFile(root)); syncDirectory(path.dirname(refactorFile(root)));
  for (const role of ROLES) for (const record of workRecords(root, role)) if (record.request_id === task.id && record.kind.startsWith('refactor_')) fs.unlinkSync(workRecordFile(root, role, record.key));
  return { id: task.id, closed: true, ...(task.review_required === false ? { reviewed: false } : {}) };
}
// Refactor's verified change (first or fixed) goes to the reviewer; the source is pinned until the review arrives.
export function refactorFinish(root, id, summary) {
  idCheck(id);
  return transaction(root, root => {
    const task = refactorTask(root); check(task?.id === id, 'A different independent refactor is active.');
    if (task.phase === 'done') return clearRefactor(root, task);
    const nextPhase = task.review_required === false ? 'verified' : 'reviewing';
    assertRefactorTransition(task.phase, nextPhase, 'Start the approved independent refactor before finishing.');
    settledStory(root);
    const [report, report_hash] = taskReport(root, task, summary);
    check(VERIFIED_SECTIONS.every(pattern => pattern.test(bytes(safe(root, report)).toString())), "Refactor report needs '## 수정 전 검증' and '## 수정 후 검증' with the same checks run before and after the change.");
    const round = task.review_required === false ? 0 : (task.round ?? 0) + 1, verified_baseline = sourceFingerprint(root, task.fingerprint);
    const verified_source = saveSourceManifest(root, verified_baseline, `refactor-${id}-${round}`, task.fingerprint);
    return saveRefactor(root, { ...task, phase: task.review_required === false ? 'verified' : 'reviewing', round, report, report_hash, verified_baseline, verified_source, delivery_id: freshId() });
  });
}
// Reviewer: the report is immutable once sent; refactor then fixes against the proposal or finishes.
export function refactorReview(root, id, review) {
  idCheck(id);
  return transaction(root, root => {
    const task = refactorTask(root);
    check(task?.id === id, 'No matching independent refactor review is pending.');
    assertRefactorTransition(task.phase, 'reviewed', 'No matching independent refactor review is pending.');
    check(sourceFingerprint(root, task.fingerprint) === task.verified_baseline, 'Source changed after the refactor was verified; restore the verified source or close the refactor.');
    const [report, digest] = taskReport(root, task, review);
    const reviews = task.reviews ?? [];
    check(report !== task.report && !reviews.some(item => item.report === report), 'Write the review as a new Markdown file in the refactor folder, not over the implementation report or an earlier review.');
    return saveRefactor(root, { ...task, phase: 'reviewed', reviews: [...reviews, { report, hash: digest }],
      reviewed_baseline: task.verified_baseline, reviewed_source: task.verified_source, delivery_id: freshId() });
  });
}
// Refactor: apply reviewed findings that the proposal backs (behavior change, defect, scope drift), then finish again.
export function refactorFix(root, id, note) {
  idCheck(id); textCheck(note, 16000, 'Refactor fix note');
  return transaction(root, root => {
    const task = refactorTask(root);
    check(task?.id === id, 'No reviewed independent refactor awaits fixes.');
    assertRefactorTransition(task.phase, 'fixing', 'No reviewed independent refactor awaits fixes.');
    if (task.phase === 'fixing') return task;
    check(task.round < MAX_REFACTOR_REVIEWS, `Refactor review limit reached (${MAX_REFACTOR_REVIEWS}); ask the user to finish as is (refactor-done) or to finish and discuss a new proposal.`);
    check(sourceFingerprint(root, task.fingerprint) === task.verified_baseline, 'Source changed after the reviewed version; restore it before fixing.');
    return saveRefactor(root, { ...task, phase: 'fixing', fix_note: note });
  });
}
export function refactorDone(root, id) {
  idCheck(id);
  return transaction(root, root => {
    const task = refactorTask(root);
    check(task?.id === id && (task.phase === 'reviewed' || task.phase === 'verified' && task.review_required === false), 'Only a reviewed or explicitly reviewer-free verified independent refactor can finish.');
    check(sourceFingerprint(root, task.fingerprint) === task.verified_baseline, 'Source changed after the reviewed version; fix, verify and review it again.');
    return clearRefactor(root, task);
  });
}
// Paths changed since approval or since the version the last review read (diagnostic, not a diff).
export function refactorChanges(root, id, { since = 'approval' } = {}) {
  idCheck(id); check(['approval', 'review'].includes(since), 'Use --since approval or --since review.');
  root = projectRoot(root);
  const task = refactorTask(root);
  check(task?.id === id && task.phase !== 'proposed', 'Only the approved active refactor has recorded change bases.');
  const [reference, baseline] = since === 'approval' ? [task.approved_source, task.baseline] : [task.reviewed_source, task.reviewed_baseline];
  const base = { task: id, since, fingerprint: task.fingerprint };
  if (!reference?.file) return { ...base, available: false, limitation: reference?.unavailable ?? (since === 'review' ? 'No review is recorded for this refactor yet.' : 'No per-path manifest was recorded for this base.') };
  return { ...base, available: true, ...diffManifest(readSourceManifest(root, reference, baseline, task.fingerprint), manifestFor(root, task.fingerprint)) };
}
export function refactorClose(root, id, { approved = false } = {}) {
  idCheck(id); check(approved === true, 'Explicit approval is required to close a refactor request.');
  return transaction(root, root => {
    const task = refactorTask(root);
    if (task?.id === id) {
      check(!['executing', 'fixing'].includes(task.phase), 'Refactor is editing source; finish and verify before closing.');
      return clearRefactor(root, task);
    }
    const file = safe(root, '.harness/refactor/advice', `${id}.md`);
    check(exists(file), 'Unknown refactor request or advice.');
    fs.unlinkSync(file); syncDirectory(path.dirname(file));
    return { id, closed: true };
  });
}

// recheck: a review of the verified fixes only (recheck_of names the review whose findings were applied).
// extra: the user's explicit choice of another review beyond the per-story round limit.
export function requestReview(root, story, expected = {}) {
  check(object(expected) && ['again', 'recheck', 'extra'].every(key => expected[key] === undefined || typeof expected[key] === 'boolean') && (expected.checks === undefined || Array.isArray(expected.checks) && expected.checks.length > 0 && expected.checks.every(role => QUALITY_ROLES.includes(role)) && new Set(expected.checks).size === expected.checks.length), 'Invalid review options.');
  const checkExpected = request => {
    if ('baseline' in expected) check(expected.baseline === request.baseline &&
      (expected.fingerprint === undefined || expected.fingerprint === (request.fingerprint ?? 'git-v1')), 'Invalid review request envelope.');
  };
  return transaction(root, root => {
    noRefactorWork(root);
    const state = baseState(root, story, loadState(root));
    bytes(safe(root, storyDirectory(root, story), 'implementation.md'));
    if (state.request_id && ['reviewing', 'review_ready', 'review_decision'].includes(state.phase)) {
      const request = reviewRequest(root, state.request_id);
      check(!request.cancelled, 'Review request was cancelled; inspect interrupted cancellation.');
      check(reviewFingerprint(root, request) === request.baseline, 'Source changed during pending review.');
      const response = responses(root, request)[0];
      if (response) verifyResponse(root, request, response);
      check(state.phase !== 'review_decision' || response, 'Missing review result envelope.');
      checkExpected(request);
      if (expected.checks && (!expected.again || state.phase !== 'review_decision')) check(JSON.stringify(request.checks) === JSON.stringify(expected.checks), 'Review retry must preserve exact participants.');
      if (!expected.again || state.phase !== 'review_decision') return request.id;
      check(completionChoices(state), 'Only post-fix completion choices allow another review of a delivered result.');
      check(!messages(root, 'executor').some(data => data.id === response.id), 'Brief and acknowledge the previous result before another review.');
    }
    check(!state.phase || state.phase === 'implementation_done' || expected.again && completionChoices(state), 'Complete implementation before requesting review.');
    if (state.quality_roles && !expected.checks) check(qualityParticipants(root, state).includes('reviewer') && qualityParticipants(root, state).every(role => role === 'reviewer'), 'Use quality for the chosen participant set; a reviewer-only request cannot skip chosen roles.');
    if (expected.checks) {
      check(expected.checks.some(role => role !== 'refactor') || qualityParticipants(root, state).every(role => role === 'refactor'), 'Refactor advice cannot replace the existing quality checks.');
      if (state.quality_roles) {
        // A fix recheck goes to the correctness roles the fixes concern; every other request needs the whole chosen set.
        const approved = qualityParticipants(root, state, { recheck: expected.recheck });
        check(expected.recheck ? expected.checks.every(role => approved.includes(role)) : approved.every(role => expected.checks.includes(role)), 'Review cannot omit chosen quality roles.');
      }
      check(state.approval && state.verified_baseline && sourceFingerprint(root, verifiedFormat(state)) === state.verified_baseline, 'Verify the approved implementation before requesting combined checks.');
    }
    if (expected.recheck) check(state.phase === 'implementation_done' && completionChoices(state) && state.request_id, 'A recheck reviews verified fixes; apply and verify fixes from a delivered review first.');
    const pending = openReviews(root);
    check(pending.length <= 1 && pending.every(data => data.story === story), 'A review request is still pending for another story.');
    if (!pending.length) check(reviewRounds(root, story) < MAX_REVIEW_ROUNDS || expected.extra === true,
      `Review round limit reached: ${MAX_REVIEW_ROUNDS} review requests for this story. Stop and ask the user (FLOW: 자동 완료가 막혔을 때); only the user's extra-review choice runs quality ${story} --again --approved.`);
    const format = currentFormat(), baseline = pending.length ? reviewFingerprint(root, pending[0]) : sourceFingerprint(root, format);
    if (pending.length) check(pending[0].baseline === baseline, 'Source changed during pending review.');
    const snapshot = pending[0] ?? { kind: 'review_request', baseline, fingerprint: format, source_manifest: saveSourceManifest(root, baseline, `review-${randomBytes(12).toString('hex')}`, format),
      ...(expected.recheck ? { recheck_of: state.request_id } : {}),
      ...(expected.checks?.includes('refactor') ? { refactor_prompt_hash: hash(refactorPrompt(root)) } : {}) };
    checkExpected(snapshot);
    if (expected.checks) {
      if (pending.length) check(JSON.stringify(snapshot.checks) === JSON.stringify(expected.checks), 'Review retry must preserve exact participants.');
      for (const role of new Set(['reviewer', ...expected.checks])) check(fs.statSync(safe(root, '.harness/inbox', role)).isDirectory(), 'Run setup first.');
    }
    let request = pending[0] ?? newMessage('executor', 'reviewer', story, 'Review the frozen implementation; save draft before explicit reply.', snapshot);
    const effects = [];
    if (!pending.length) {
      if (expected.checks) {
        const checks = [...expected.checks], check_requests = checks.includes('reviewer') ? { reviewer: request.id } : {};
        for (const role of checks) if (role !== 'reviewer') {
          const child = newMessage('executor', role, story, JSON.stringify({ type: 'c2h_quality_request', request_id: request.id, role, baseline: request.baseline, fingerprint: request.fingerprint ?? 'git-v1' }));
          check_requests[role] = child.id; effects.push([messagePath(child), encode(child)]);
        }
        request = envelope({ ...request, checks, check_requests });
      }
      effects.unshift([messagePath(request), encode(request)]);
    }
    if (state.request_id !== request.id) saveState(root, { ...state, phase: 'reviewing', note: 'Frozen implementation sent for review.', request_id: request.id }, undefined, effects);
    return request.id;
  });
}

function batchStatus(root, id, validateSource = true) {
  const request = reviewRequest(root, id);
  check(Array.isArray(request.checks) && object(request.check_requests), 'Not a batch review request.');
  check(!request.cancelled, 'Review request was cancelled.');
  if (validateSource) check(reviewFingerprint(root, request) === request.baseline, 'Source changed since the review request; ask for a new review.');
  const receipts = {};
  for (const role of request.checks) {
    const message = locate(root, role, request.check_requests[role]);
    if (role !== 'reviewer') {
      check(message.kind === 'message' && message.sender === 'executor' && message.story === request.story, `The correlated ${role} request is not an executor message for this story.`);
      const payload = JSON.parse(message.message);
      check(payload.type === 'c2h_quality_request' && payload.request_id === id && payload.role === role, `The correlated ${role} request names a different quality request.`);
      check(payload.baseline === request.baseline && payload.fingerprint === (request.fingerprint ?? 'git-v1'), `The correlated ${role} request pins a different source baseline.`);
    }
    const file = recordFile(root, request.story, `quality-${id}-${role}.json`);
    if (exists(file)) {
      const receipt = json(file), info = reportInfo(root, request.story, receipt.report);
      check(receipt.request_id === id && receipt.role === role && receipt.baseline === request.baseline, `The ${role} quality receipt belongs to a different request.`);
      check(receipt.report === info[0] && receipt.hash === info[1], `The ${role} quality report changed after submission.`);
      receipts[role] = receipt;
    }
  }
  const response = responses(root, request)[0];
  if (response) verifyResponse(root, request, response, validateSource);
  return { request, checks: request.checks, reports: receipts, pending: request.checks.filter(role => !receipts[role]), ...(response ? { response } : {}) };
}
export function qualityStatus(root, id) {
  const status = batchStatus(root, id), state = loadState(root);
  check(state?.request_id === id && state.story === status.request.story, 'A different quality request is active.');
  return { ...status, workflow: deriveWorkflow({ state, quality: status }), ...(!status.pending.length && !status.response ? { recovery: 'All reports saved but aggregate undelivered; retry submit-check with the original request, role and report.' } : {}) };
}
function submitCheckLocked(root, id, role, report) {
  const status = batchStatus(root, id), state = loadState(root);
  check(state?.request_id === id && state.story === status.request.story && ['reviewing', 'review_ready', 'review_decision'].includes(state.phase), 'A different quality request is active or source editing has started.');
  check(status.checks.includes(role), 'Role is not a participant in this review.');
  if (role === 'refactor' && status.request.refactor_prompt_hash) check(hash(refactorPrompt(root)) === status.request.refactor_prompt_hash, 'Refactor viewpoint changed during the frozen review.');
  const info = reportInfo(root, status.request.story, report), current = status.reports[role];
  if (current) check(current.report === info[0] && current.hash === info[1], 'Submitted report is immutable.');
  else atomic(root, recordFile(root, status.request.story, `quality-${id}-${role}.json`), encode({ request_id: id, role, baseline: status.request.baseline, report: info[0], hash: info[1] }));
  archive(root, role, status.request.check_requests[role]);
  const refreshed = batchStatus(root, id);
  if (refreshed.pending.length) { saveState(root, state, state.updated); return { pending: refreshed.pending }; }
  let response = refreshed.response;
  if (!response) {
    const combined = recordFile(root, status.request.story, `quality-${id}-combined.md`);
    const advisory = refreshed.reports.refactor;
    if (advisory) {
      const saved = safe(root, '.harness/refactor/advice', `${id}.md`);
      if (!exists(saved)) atomic(root, saved, `# 구조 개선 자문 — ${status.request.story}\n\n- 검토 소스: ${status.request.baseline}\n- 원본 요청: ${id}\n- 자동 수정 대상 아님. 적용 전 현재 코드에서 다시 확인한다.\n\n${bytes(safe(root, advisory.report)).toString()}`);
    }
    const actionable = status.checks.filter(key => key !== 'refactor');
    const text = `# 종합 검토\n\n- 요청: ${id}\n- 고정 소스: ${status.request.baseline}\n- 참여 역할: ${status.checks.join(', ')}\n\n실행자는 아래 원본을 읽고 계획(story.md·design.md)과 대조해 반영할 지적을 고른 뒤 자동으로 수정한다. 계획 밖 취향 제안과 틀린 지적은 이유와 함께 implementation.md에 남긴다.\n${advisory ? `\nrefactor 구조 제안은 자동 반영 대상에서 제외된다. .harness/refactor/advice/${id}.md에 독립 보관됐다. 사용자가 refactor pane에서 고른 것(원본의 '## 사용자 선택' 반영할 것)만 결함 수정과 함께 반영하고 다시 묻지 않는다. 그 절이 없으면 반영하지 않는다.\n` : ''}\n` + actionable.map(key => `## ${key}\n\n- 원본: [${path.basename(refreshed.reports[key].report)}](${path.relative(path.dirname(combined), safe(root, refreshed.reports[key].report)).split(path.sep).join('/')})\n- SHA-256: ${refreshed.reports[key].hash}\n`).join('\n');
    atomic(root, combined, text);
    const reportPath = path.relative(projectRoot(root), combined).split(path.sep).join('/');
    const paths = { ...Object.fromEntries(Object.entries(refreshed.reports).filter(([key]) => key !== 'refactor').map(([key, value]) => [key, value.report])), review: reportPath, combined: reportPath };
    const hashes = Object.fromEntries([...Object.values(paths), ...(advisory ? [advisory.report] : [])].map(file => [file, hash(bytes(safe(root, file)))]));
    const responseId = deliver(root, 'reviewer', 'executor', status.request.story, JSON.stringify({ ...paths, hashes, ...(advisory ? { advisory: { refactor: advisory.report } } : {}) }), { kind: 'review_result', reply_to: id, baseline: status.request.baseline });
    response = locate(root, 'executor', responseId);
  }
  if (['reviewing', 'review_ready'].includes(state.phase)) saveState(root, { ...state, phase: 'review_decision', note: 'All requested quality reports sent; apply plan-backed findings automatically.' });
  archive(root, 'reviewer', id);
  return { id: response.id, pending: [] };
}
export function submitCheck(root, id, role, report) {
  roleCheck(role);
  return transaction(root, root => submitCheckLocked(root, id, role, report));
}
export function replyReview(root, id, review, qa) {
  const request = reviewRequest(root, id);
  if (request.checks) return submitCheck(root, id, 'reviewer', review);
  return transaction(root, root => {
    const request = reviewRequest(root, id);
    check(!request.cancelled, 'Review request was cancelled.');
    const state = baseState(root, request.story, loadState(root));
    check(!state.request_id || state.request_id === id, 'A different review request is active.');
    const reports = { review: reportInfo(root, request.story, review) };
    if (qa !== undefined && qa !== null) reports.qa = reportInfo(root, request.story, qa);
    let response = responses(root, request)[0];
    if (response) {
      verifyResponse(root, request, response);
      const sent = JSON.parse(response.message);
      check(Object.entries(reports).every(([key, [file]]) => sent[key] === file) && ('qa' in sent) === ('qa' in reports), 'Sent reports are immutable; retry with original report paths.');
    } else {
      check(reviewFingerprint(root, request) === request.baseline, 'Source changed during review; request a new review.');
      const message = JSON.stringify({ ...Object.fromEntries(Object.entries(reports).map(([key, info]) => [key, info[0]])), hashes: Object.fromEntries(Object.values(reports)) });
      const responseId = deliver(root, 'reviewer', 'executor', request.story, message, { kind: 'review_result', reply_to: id, baseline: request.baseline });
      response = locate(root, 'executor', responseId);
    }
    if (!state.request_id || ['reviewing', 'review_ready'].includes(state.phase)) saveState(root, { ...state, phase: 'review_decision', note: 'Review sent; brief findings and wait for explicit fix selection.', request_id: id });
    archive(root, 'reviewer', id);
    return response.id;
  });
}

export function cancelReview(root, id, { approved = false, note } = {}) {
  check(approved === true, 'Explicit approval is required to cancel review.');
  textCheck(note, 16000, 'Cancellation note');
  return transaction(root, root => {
    const request = reviewRequest(root, id);
    const state = baseState(root, request.story, loadState(root));
    check(state.request_id === id && !responses(root, request).length, 'Only the active unanswered review can be cancelled.');
    const record = { ...request, cancelled: true, cancel_note: note };
    const folder = safe(root, '.harness/inbox/reviewer');
    const pending = safe(root, folder, `${id}.json`);
    atomic(root, exists(pending) ? pending : safe(root, folder, 'processed', `${id}.json`), encode(record));
    archive(root, 'reviewer', id);
    if (request.checks) for (const role of request.checks) if (role !== 'reviewer') archive(root, role, request.check_requests[role]);
    const { request_id, ...rest } = state;
    // Cancelling re-review must not discard or broaden the preceding selected-fix approval.
    if (state.approval?.kind === 'fix') rest.request_id = locate(root, 'executor', state.approval.response_id).reply_to;
    return saveState(root, { ...rest, phase: state.approval ? 'implementation_done' : 'blocked', note });
  });
}

export function checkpoint(root, story, phase, note, options = {}) {
  check(object(options), 'Invalid checkpoint options.');
  const { approved = false } = options;
  check(PHASES.includes(phase), 'Invalid checkpoint phase.'); textCheck(note, 16000, 'Checkpoint note');
  check(typeof approved === 'boolean', 'Approval must be a boolean.');
  return transaction(root, root => {
    // Planning changes no source, so the next story can be planned while a refactor runs; everything after waits.
    if (phase !== 'planning') noRefactorWork(root);
    let state;
    const effects = [];
    try {
      const current = loadState(root);
      if (phase === 'done' && current?.story === story && compactedRecord(root, story)) {
        check(approved, 'Explicit approval is required for completion.'); return current;
      }
      state = baseState(root, story, current);
    }
    catch (error) {
      if (phase === 'done' && approved && error.message === 'Checkpoint Markdown contradicts active.json.') return recoverCompletion(root, story);
      throw error;
    }
    assertStoryTransition(state.phase, phase);
    if (phase === 'planning') check(!state.approval, `The approved story cannot return to planning with its approval; the user withdraws it with: node .harness/bin/c2h.mjs withdraw ${story} --approved --note 'reason'.`);
    if (state.phase === 'implementing' && phase === 'implementation_done') check(!openUnitRequest(root, story), 'Refactor still holds a unit request; wait for its unit-return before finishing the implementation.');
    if (phase === 'done' || state.phase === 'blocked' && phase !== 'blocked') check(approved, 'Explicit approval is required for completion or blocked recovery.');
    const open = openReviews(root);
    check(!open.length || (open.length === 1 && open[0].story === story && ['reviewing', 'review_ready', 'blocked'].includes(phase)), 'An open review prevents this transition.');
    if (['implementing', 'fixing'].includes(phase)) {
      let continuingFix = false;
      check(!['reviewing', 'review_ready'].includes(state.phase), 'Review states do not allow source changes.');
      if (phase === 'fixing') {
        check(state.request_id, 'Fix approval requires a recorded review.');
        const request = reviewRequest(root, state.request_id);
        const response = responses(root, request)[0];
        check(response, 'Fix approval requires a review result.');
        const sameFix = state.approval?.kind === 'fix' && state.approval.response_id === response.id;
        continuingFix = ['fixing', 'blocked'].includes(state.phase) && sameFix;
        const completedFix = state.phase === 'implementation_done' && sameFix;
        check(approved || continuingFix, 'Explicit fix approval is required.');
        if (approved && continuingFix && state.phase === 'fixing') check(note === state.approval.note, 'In-progress fix scope cannot be replaced; finish verification before approving a different scope.');
        if (completedFix) check(state.verified_baseline && sourceFingerprint(root, verifiedFormat(state)) === state.verified_baseline, 'Source changed since implementation verification; verify before approving new fixes.');
        verifyResponse(root, request, response, !continuingFix && !completedFix);
      } else {
        check(!state.request_id && state.approval?.kind !== 'fix', 'After review use explicit fix approval, not implementing.');
        check(approved || state.approval, 'Recorded implementation approval is required.');
        if (!state.approval) { const design = designStatus(root, story); check(!design.ready && !design.stale, 'Ready design requires composite handoff approval for story, design and preview.'); }
      }
      if (approved && !continuingFix) {
        if (phase === 'implementing') state = { ...state, quality_roles: qualityParticipants(root, state) };
        state = { ...state, approval: {
          kind: phase === 'fixing' ? 'fix' : 'implementation', story_hash: state.story_hash, note,
          ...(phase === 'fixing' ? { response_id: responses(root, reviewRequest(root, state.request_id))[0].id } : {}),
        } };
        saveApproved(root, state);
        if (phase === 'implementing') state.approved_source ??= approvalSource(root, story);
      }
    }
    if (['reviewing', 'review_ready', 'review_decision'].includes(phase)) {
      check(state.request_id, 'Missing review request; request review first.');
      const request = reviewRequest(root, state.request_id);
      check(reviewFingerprint(root, request) === request.baseline, 'Source changed during review.');
      if (phase === 'review_decision') check(responses(root, request).length, 'Missing review result.');
      else check(!responses(root, request).length, 'Sent review cannot return to draft.');
    }
    if (phase === 'done') {
      if (state.phase === 'done') return state;
      check(['implementation_done', 'review_decision'].includes(state.phase), 'Complete and verify implementation before final completion.');
      const participants = qualityParticipants(root, state);
      const executorOnly = state.quality_roles !== undefined && participants.every(role => role === 'refactor');
      check(state.request_id || executorOnly && !participants.length, 'Final completion requires a reviewed implementation.');
      const request = state.request_id ? reviewRequest(root, state.request_id) : null, response = request && responses(root, request)[0];
      if (request) check(response, 'Final completion requires a review result.');
      // Completion without independent correctness review still requires the exact verified source.
      const manualFixes = state.phase === 'implementation_done';
      if (manualFixes || executorOnly) {
        check(state.approval && (executorOnly || state.approval.kind === 'fix') && state.verified_baseline, 'Completion without a fresh review requires verified review-based fixes.');
        check(sourceFingerprint(root, verifiedFormat(state)) === state.verified_baseline, 'Source changed since implementation verification; verify again before completion.');
      }
      if (request) verifyResponse(root, request, response, !manualFixes);
      bytes(safe(root, storyDirectory(root, story), 'implementation.md'));
      check(!messages(root, 'executor').some(data => data.story === story && ['implementation_request', 'review_result'].includes(data.kind)), 'Brief and acknowledge all typed handoffs/results before completion.');
      const pending = allMessages(root, 'planner').filter(data => data.kind === 'planning_request' && data.story === story);
      // Manual completion reuses the verified format so recovery can compare the two baselines.
      const format = pending[0]?.fingerprint ?? (manualFixes ? verifiedFormat(state) : currentFormat());
      const baseline = sourceFingerprint(root, format);
      check(pending.length <= 1 && pending.every(data => data.story_hash === state.story_hash && data.baseline === baseline), 'Conflicting planning request; inspect interrupted completion.');
      const message = pending[0] ?? newMessage('executor', 'planner', story, '스토리 완료가 기록됐다. 실행자가 쓴 records/result-draft.md를 읽고 그대로 c2h_story_next로 확정한다(틀린 곳만 고치고, 파일이 없을 때만 직접 쓴다: # 제목은 사용자가 얻은 결과 한 줄, ## 한 일, 필요하면 ## 결정과 한계(3줄 이내)·## 바뀐 파일). 확정하면 result.md만 남고 나머지 스토리 파일은 지워진다. 그 뒤 index.md의 예정 스토리 중 다음 것 하나를 제안하고 사용자의 답을 기다린다. 답 없이 계획을 시작하지 않는다.', { kind: 'planning_request', approved: true, consolidation_required: true, story_hash: state.story_hash, baseline, fingerprint: format });
      if (!pending.length) effects.push([messagePath(message), encode(message)]);
      state = { ...state, completion: { baseline, fingerprint: format, message_id: message.id, basis: executorOnly ? 'executor_verified' : manualFixes ? 'verified_fixes' : 'reviewed',
        ...(message.consolidation_required ? { consolidation_required: true } : {}) } };
      delete state.planning_from;
    }
    if (phase === 'implementation_done') {
      check(state.approval, 'Recorded implementation approval is required.');
      const format = currentFormat(), baseline = sourceFingerprint(root, format);
      state = { ...state, verified_baseline: baseline, verified_fingerprint: format, verified_manifest: saveSourceManifest(root, baseline, `verified-${story}`, format) };
    }
    return saveState(root, { ...state, phase, note }, undefined, effects);
  });
}

// Which role acts on each independent refactor phase. Refactor proposes, edits and decides with the user (the discussion's
// context lives in its pane); the executor waits it out because one role writes source at a time. The planner,
// designer, QA and an idle reviewer keep their story view (the next story may be planned meanwhile) with a refactor note.
const TASK_ACTIONS = {
  refactor: { proposed: 'refactor_discuss', approved: 'refactor_implement', executing: 'refactor_implement', fixing: 'refactor_implement', reviewed: 'refactor_decision', verified: 'refactor_decision', done: 'refactor_cleanup' },
  reviewer: { reviewing: 'refactor_review' },
};
function resumed(root, role, fingerprint = sourceFingerprint) {
  roleCheck(role);
  const task = refactorTask(root), action = task && TASK_ACTIONS[role]?.[task.phase];
  // A resumed refactor that finds its edits already made finishes them; it never rolls them back to start over.
  const edited = task?.phase === 'executing' && action && fingerprint(root, task.fingerprint) !== task.baseline;
  if (action) return { story: null, phase: task.phase, action, checkpoint: null, task, ...(action === 'refactor_decision' ? { reviews_left: task.review_required === false ? 0 : MAX_REFACTOR_REVIEWS - task.round } : {}), ...(edited ? { source_changed: true } : {}) };
  if (task && (role === 'executor' || role === 'refactor')) return { story: null, phase: task.phase, action: 'wait', checkpoint: null, task };
  const state = storyResumed(root, role, fingerprint);
  return task ? { ...state, refactor: { id: task.id, phase: task.phase } } : state;
}

function storyResumed(root, role, fingerprint) {
  if (assistRole(role)) {
    // Assist messages carry no workflow approval; keep existing integrity gates authoritative.
    const current = storyResumed(root, 'executor', fingerprint);
    if (current.action === 'blocked') return { ...current, message: undefined };
    const message = messages(root, role)[0];
    return { ...current, action: message ? 'assist' : 'wait', message };
  }
  const state = loadState(root);
  const pending = messages(root, role);
  if (!state) return { story: null, phase: null, action: role === 'planner' ? 'plan' : role === 'reviewer' ? 'wait' : 'select_story', checkpoint: null };
  let request, response;
  if (state.request_id) {
    request = reviewRequest(root, state.request_id);
    response = responses(root, request)[0];
    const frozen = ['reviewing', 'review_ready', 'review_decision'].includes(state.phase);
    if (frozen) check(fingerprint(root, request.fingerprint ?? 'git-v1') === request.baseline, 'Source changed since the review request.');
    if (response) verifyResponse(root, request, response, false);
    if (state.phase === 'review_decision') check(response, 'Missing review result envelope.');
  }
  const open = openReviews(root);
  check(open.length <= 1 && open.every(item => item.id === state.request_id && ['reviewing', 'review_ready', 'blocked'].includes(state.phase)), 'Open review contradicts checkpoint.');
  let action = 'wait';
  if (state.phase === 'blocked') action = 'blocked';
  else if (state.phase === 'done') action = role === 'planner' && state.completion && pending.some(data => data.id === state.completion.message_id) ? 'plan_next' : 'done';
  else if (state.phase === 'planning') action = role === 'planner' ? (state.planning_from && pending.some(data => data.id === state.planning_from) ? 'plan_next' : 'plan') : 'select_story';
  else if (role === 'executor') {
    if (['implementing', 'fixing'].includes(state.phase)) {
      check(state.approval, 'Missing recorded approval.'); action = 'implement';
    } else if (state.phase === 'implementation_done') action = completionChoices(state) ? 'completion_choices' : 'implementation_choices';
    else if (response) action = pending.some(data => data.id === response.id) ? 'brief' : completionChoices(state) ? 'completion_choices' : 'review_decision';
  } else if (role === 'reviewer') {
    if (state.phase === 'implementation_done' && !completionChoices(state) || state.phase === 'reviewing' && !response) action = 'review';
    if (state.phase === 'review_ready' && !response) action = 'review_choices';
    if (request?.checks && (!request.checks.includes('reviewer') || !batchStatus(root, request.id, false).pending.includes('reviewer'))) action = 'wait';
  }
  // The executor's automatic next step from implementation to completion; the user is asked only when it fails.
  // Every delivered result is applied against the plan; verified fixes get a fix-only recheck until the round limit.
  const verifiedFixes = role === 'executor' && action === 'completion_choices' && state.phase === 'implementation_done';
  const roundsLeft = verifiedFixes && reviewRounds(root, state.story) < MAX_REVIEW_ROUNDS;
  const participants = role === 'executor' ? qualityParticipants(root, state, { recheck: verifiedFixes }) : [];
  const auto = role !== 'executor' ? undefined : action === 'implementation_choices' ? (participants.length || state.quality_roles === undefined ? 'quality' : 'done')
    : ['brief', 'review_decision', 'completion_choices'].includes(action) && !verifiedFixes ? 'apply'
    : verifiedFixes ? (roundsLeft && participants.length ? 'recheck' : 'done') : undefined;
  // On auto the run ends one step short: the executor briefs the user and waits instead of completing.
  const step = auto === 'done' && state.auto_mode ? 'confirm' : auto;
  const message = action === 'plan_next' ? pending.find(data => data.id === (state.completion?.message_id ?? state.planning_from)) : action === 'brief' ? response : pending.find(data => data.kind === 'implementation_request' && data.story === state.story && data.story_hash === state.story_hash);
  const completedStory = action === 'plan_next' ? message.story : state.story;
  const result = compactedRecord(root, completedStory) ? `.harness/stories/${completedStory}/result.md` : undefined;
  const cleanupPending = result && compactionPending(root, completedStory);
  return { story: state.story, phase: state.phase, action, ...(step ? { auto: step } : {}), ...(state.auto_mode ? { auto_mode: state.auto_mode } : {}), checkpoint: state, ...(result ? { result, ...(cleanupPending ? { compaction_pending: true } : {}) } : {}), ...(request ? { request } : {}), ...(message ? { message } : {}),
    ...(['blocked', 'implementation_done'].includes(state.phase) && state.verified_baseline && fingerprint(root, verifiedFormat(state)) !== state.verified_baseline
      ? { reverification_required: true } : {}) };
}

const workRecordFile = (root, role, key) => { roleCheck(role); textCheck(key, 1000, 'Work key'); return safe(root, '.harness/work', role, `${hash(key)}.json`); };
const sessionFile = (root, role) => { roleCheck(role); return safe(root, '.harness/work/sessions', `${role}.json`); };
const processAlive = pid => { try { process.kill(pid, 0); return true; } catch (error) { return error.code !== 'ESRCH'; } };
function workRecord(root, role, key) {
  const file = workRecordFile(root, role, key);
  if (!exists(file)) return null;
  const record = json(file);
  check(record.key === key && record.role === role && typeof record.id === 'string' && typeof record.kind === 'string' && typeof record.owner === 'string' && /^[A-Za-z0-9_.:-]{1,200}$/.test(record.owner) && /^[a-f0-9]{24}$/.test(record.token) && Number.isSafeInteger(record.attempt) && record.attempt > 0 && Number.isSafeInteger(record.offered_at) && record.offered_at > 0 && ['offered', 'running', 'ready', 'waiting_user', 'blocked', 'done'].includes(record.status), 'Invalid durable work receipt.');
  if (record.kind === 'discussion') idCheck(record.id);
  return record;
}
function workRecords(root, role) {
  const folder = safe(root, '.harness/work', role);
  if (!exists(folder)) return [];
  return fs.readdirSync(folder).filter(name => /^[a-f0-9]{64}\.json$/.test(name)).map(name => {
    const record = json(safe(root, folder, name));
    check(record.role === role && workRecordFile(root, role, record.key) === safe(root, folder, name), 'Mismatched durable work receipt.');
    return workRecord(root, role, record.key);
  });
}
function currentSession(root, role) {
  const file = sessionFile(root, role);
  if (!exists(file)) return null;
  const session = json(file);
  check(typeof session.owner === 'string' && /^[A-Za-z0-9_.:-]{1,200}$/.test(session.owner) && Number.isSafeInteger(session.pid) && session.pid > 0 && typeof session.base === 'string', 'Invalid work session.');
  return session;
}
export function workSession(root, role) { return currentSession(root, role); }
export function openWorkSession(root, role, { owner, pid = Number(process.env.C2H_HOST_PID) || process.ppid } = {}) {
  roleCheck(role); check(typeof owner === 'string' && /^[A-Za-z0-9_.:-]{1,200}$/.test(owner) && Number.isSafeInteger(pid) && pid > 0, 'Invalid work session owner.');
  return transaction(root, root => {
    const current = currentSession(root, role);
    check(!current || current.pid === pid || !processAlive(current.pid), 'Another live session owns this role; stop it before replacing the work consumer.');
    const session = { owner, pid, base: process.env.C2H_SESSION ?? `pid:${pid}` };
    atomic(root, sessionFile(root, role), encode(session));
    return session;
  }, { allowIntent: true });
}
export function closeWorkSession(root, role, owner) {
  return transaction(root, root => {
    const current = currentSession(root, role);
    if (!current || current.owner !== owner) return { closed: false };
    fs.unlinkSync(sessionFile(root, role));
    return { closed: true };
  });
}
function consumer(root, role, owner) {
  const current = currentSession(root, role);
  const base = process.env.C2H_SESSION ?? `pid:${Number(process.env.C2H_HOST_PID) || process.ppid}`;
  if (current) {
    if (processAlive(current.pid)) {
      check(owner ? owner === current.owner : base === current.base, 'Work belongs to a different role session; rejoin through the current native session.');
      return current;
    }
  }
  const session = { owner: owner ?? base, pid: Number(process.env.C2H_HOST_PID) || process.ppid, base };
  check(/^[A-Za-z0-9_.:-]{1,200}$/.test(session.owner), 'Invalid work owner.');
  atomic(root, sessionFile(root, role), encode(session));
  return session;
}
function messageBody(message) { try { return JSON.parse(message.message); } catch { return null; } }
function feedbackAnswered(state, message) {
  if (message.origin_checkpoint) return message.origin_checkpoint !== hash(encode(state));
  const id = message.id;
  const sent = `${id.slice(0, 4)}-${id.slice(4, 6)}-${id.slice(6, 8)}T${id.slice(9, 11)}:${id.slice(11, 13)}:${id.slice(13, 15)}.${id.slice(15, 18)}Z`;
  return state?.story_hash !== messageBody(message)?.story_hash || Date.parse(state?.updated) > Date.parse(sent);
}
function savedDrafts(root, role, state) {
  if (state.result && !state.compaction_pending) return [];
  const folder = state.task ? taskFolder(root, state.task.id) : state.story ? storyDirectory(root, state.story) : null;
  if (!folder || !exists(folder)) return [];
  if (role === 'planner') return exists(safe(root, folder, 'records/result-draft.md')) ? [path.relative(root, safe(root, folder, 'records/result-draft.md'))] : [];
  const prefix = role === 'reviewer' ? 'review' : role === 'designer' ? 'design-review' : role === 'refactor' ? 'refactor' : 'qa';
  const used = new Set((state.task?.reviews ?? []).map(item => item.report));
  for (const dir of [folder, safe(root, folder, 'records')].filter(exists)) for (const name of fs.readdirSync(dir)) {
    if (/^quality-.*-(?:reviewer|designer|qa|refactor)\.json$/.test(name)) used.add(json(safe(root, dir, name)).report);
  }
  return [folder, safe(root, folder, 'records')].filter(exists).flatMap(dir => fs.readdirSync(dir)
    .filter(name => new RegExp(`^${prefix}-[1-9][0-9]*\\.md$`).test(name))
    .map(name => path.relative(root, safe(root, dir, name))).filter(file => !used.has(file)));
}
function projectWork(root, role, state, { running } = {}) {
  if (state.busy || state.action === 'blocked') return { ...state, workflow: deriveWorkflow({ state }), work: state.action === 'blocked' ? { key: `blocked:${role}`, id: `blocked:${role}`, role, kind: 'blocked', status: 'blocked', reason: state.error ?? state.reason } : null, obligations: [] };
  const records = workRecords(root, role), pending = new Set(messages(root, role).map(item => item.id));
  const ownMessages = allMessages(root, role).map(item => ({ ...item, pending: pending.has(item.id) || records.some(record => record.id === item.id && record.kind === 'discussion' && record.status !== 'done') }))
    .filter(item => !records.some(record => record.id === item.id && record.kind === 'discussion' && record.status === 'done'));
  const preparations = {};
  if (state.story && state.phase === 'planning') {
    const revision = storyHash(root, state.story);
    preparations[state.story] = { revision, design: designStatus(root, state.story),
      design_requested: allMessages(root, 'designer').some(item => item.story === state.story && messageBody(item)?.type === 'c2h_design_request' && messageBody(item).story_hash === revision) };
  }
  const returnedFeedback = allMessages(root, 'designer').filter(item => messageBody(item)?.keep_direction && item.reply_to).map(item => item.reply_to);
  const plannerPending = new Set(messages(root, 'planner').map(item => item.id));
  const feedback = allMessages(root, 'planner').map(item => ({ ...item, pending: plannerPending.has(item.id) }));
  const requests = ['designer', 'qa'].flatMap(target => allMessages(root, target));
  const feedbackApplied = ownMessages.filter(item => messageBody(item)?.type === 'c2h_plan_feedback' && !item.pending && feedbackAnswered(state.checkpoint, item)).map(item => item.id);
  const quality = ['reviewing', 'review_ready', 'review_decision'].includes(state.phase) && state.checkpoint?.request_id && state.request?.checks ? batchStatus(root, state.checkpoint.request_id, false) : null;
  const unitOpen = state.story && state.phase === 'implementing' ? openUnitRequest(root, state.story) : null;
  const facts = { role, state, selected: readLayout(root).roles, unitOpen, messages: ownMessages, preparations, quality, returnedFeedback, feedback, feedbackApplied, requests, reviewResponded: Boolean(state.request && !state.request.checks && responses(root, state.request).length), drafts: savedDrafts(root, role, state) };
  const workflow = deriveWorkflow(facts);
  const session = currentSession(root, role);
  const obligations = deriveWork(facts).map(task => {
    if (task.status !== 'ready') return task;
    const receipt = workRecord(root, role, task.key);
    if (running && !running.includes(role)) return { ...task, status: 'waiting_dependency', reason: `Selected role ${role} is offline; its work was not omitted.` };
    if (receipt?.status === 'waiting_user' || receipt?.status === 'blocked') return { ...task, status: receipt.status, reason: receipt.reason, held: true };
    if (receipt && session?.owner === receipt.owner && processAlive(session.pid)) {
      if (receipt.status === 'running') return { ...task, status: 'running', owner: receipt.owner };
      if (receipt.status === 'offered' && Date.now() - receipt.offered_at < 5000) return { ...task, status: 'offered', owner: receipt.owner };
    }
    return task;
  });
  const work = obligations.find(task => task.status === 'ready') ?? obligations[0] ?? null;
  const message = work?.message ?? state.message;
  return { ...state, ...(message ? { message } : {}), workflow, work, obligations };
}
export function roleWork(root, role, options = {}) {
  const state = readResume(root, role);
  return state.busy || state.action === 'blocked' || !options.running ? state : projectWork(root, role, state, options);
}
export function nextWork(root, role, { owner, explicit = false, running } = {}) {
  const recovery = reconcile(root);
  if (recovery.blocked) return { none: true, action: 'blocked', workflow: deriveWorkflow({ state: { phase: 'blocked' } }), note: recovery.reason };
  return transaction(root, root => {
    for (const receipt of workRecords(root, role)) if (receipt.kind === 'discussion' && receipt.status === 'done' && exists(safe(root, '.harness/inbox', role, `${receipt.id}.json`))) archive(root, role, receipt.id);
    const state = projectWork(root, role, resumed(root, role), { running });
    const task = state.work;
    if (!task || task.status === 'blocked' && !(explicit && task.held) || task.status === 'waiting_dependency') return { none: true, action: task?.status ?? state.action, workflow: state.workflow, note: task?.reason ?? 'No unfinished role work.' };
    const session = consumer(root, role, owner);
    if (!explicit && task.status !== 'ready') return { none: true, action: task.status, workflow: state.workflow, note: task.reason ?? 'This session already received the work; explicit resume revalidates it.' };
    const previous = workRecord(root, role, task.key), token = randomBytes(12).toString('hex');
    const receipt = { key: task.key, id: task.id, role, kind: task.kind, story: task.story, ...(task.request_id ? { request_id: task.request_id } : {}), owner: session.owner, status: 'offered', token, offered_at: Date.now(), attempt: (previous?.attempt ?? 0) + 1 };
    atomic(root, workRecordFile(root, role, task.key), encode(receipt));
    return { ...task, workflow: state.workflow, status: 'offered', delivery: { token, owner: session.owner }, prompt: `[c2h work ${task.key} ${token}]\n${workPrompt(task, state)}` };
  });
}
export function acceptWork(root, role, key, token, owner) {
  return transaction(root, root => {
    const session = consumer(root, role, owner), receipt = workRecord(root, role, key);
    check(receipt?.owner === session.owner && receipt.token === token && ['offered', 'running'].includes(receipt.status), 'Work delivery changed; do not accept a stale offer.');
    const state = projectWork(root, role, resumed(root, role));
    check(state.obligations.some(task => task.key === key && !['blocked', 'waiting_dependency'].includes(task.status)), 'Work completed, blocked or changed before receipt; do not restart it.');
    atomic(root, workRecordFile(root, role, key), encode({ ...receipt, status: 'running' }));
    return { key, status: 'running' };
  });
}
export function releaseWork(root, role, key, { owner, state = 'waiting_user', note = 'Explicit resume is required for this unfinished work.' } = {}) {
  check(['ready', 'waiting_user', 'blocked'].includes(state), 'Invalid work hold state.'); textCheck(note, 4000, 'Work hold reason');
  return transaction(root, root => {
    const session = consumer(root, role, owner), receipt = workRecord(root, role, key);
    check(receipt?.owner === session.owner, 'Only the owning session can release its work.');
    check(receipt.status !== 'done', 'Completed work cannot be reopened.');
    atomic(root, workRecordFile(root, role, key), encode({ ...receipt, status: state, reason: note }));
    return { key, status: state };
  });
}
export function finishDiscussion(root, role, key, owner) {
  return transaction(root, root => {
    const session = consumer(root, role, owner), receipt = workRecord(root, role, key);
    check(receipt?.owner === session.owner && receipt.kind === 'discussion' && ['running', 'done'].includes(receipt.status), 'Only an accepted discussion can be completed here; workflow completion needs its real artifacts.');
    if (receipt.status === 'done') {
      if (exists(safe(root, '.harness/inbox', role, `${receipt.id}.json`))) archive(root, role, receipt.id);
      return { key, status: 'done' };
    }
    const message = locate(root, role, receipt.id);
    check(plainNote(message), 'A typed workflow request cannot be completed as discussion.');
    atomic(root, workRecordFile(root, role, key), encode({ ...receipt, status: 'done' }));
    archive(root, role, message.id);
    return { key, status: 'done' };
  });
}
export function feedbackReturn(root, id) {
  idCheck(id);
  return transaction(root, root => {
    const feedback = locate(root, 'planner', id), body = messageBody(feedback);
    check(body?.type === 'c2h_plan_feedback' && feedback.sender === 'designer', 'Not a designer planning feedback request.');
    const previous = allMessages(root, 'designer').find(item => item.reply_to === id && messageBody(item)?.keep_direction);
    if (previous) return { id: previous.id };
    const state = designPlanning(root, feedback.story);
    check(!messages(root, 'planner').some(item => item.id === id), 'Receive and acknowledge the planning feedback before returning it.');
    const saved = loadState(root);
    check(saved.story === feedback.story && saved.story_hash === state.story_hash && feedbackAnswered(saved, feedback), 'Save a planning checkpoint for the feedback before returning it.');
    const current = storyHash(root, feedback.story), direction = json(recordFile(root, feedback.story, 'design-direction.json'));
    textCheck(direction.choice, 200, 'Design choice'); textCheck(direction.note, 4000, 'Design note');
    const returned = newMessage('planner', 'designer', feedback.story, JSON.stringify({ type: 'c2h_design_request', story_hash: current, keep_direction: true, message: `플래너 재검토 반영. 메모(데이터): ${state.note ?? ''}. 기존 방향을 유지하고 현재 revision의 설계를 갱신한다.` }), { reply_to: id });
    commitFiles(root, [[recordFile(root, feedback.story, 'design-direction.json'), encode({ story_hash: current, choice: direction.choice, note: direction.note })], [messagePath(returned), encode(returned)]]);
    return { id: returned.id };
  });
}
export function reconcile(root) {
  root = projectRoot(root);
  if (exists(intentFile(root))) transaction(root, root => applyIntent(root, json(intentFile(root), 4 * 1024 * 1024)), { allowIntent: true });
  const state = resume(root, 'executor');
  if (state.busy || state.action === 'blocked') return { blocked: true, reason: state.error ?? 'Protocol writer busy.' };
  const recovered = [];
  if (state.checkpoint?.request_id && state.request?.checks && ['reviewing', 'review_ready', 'review_decision'].includes(state.phase)) {
    const batch = batchStatus(root, state.request.id, false);
    if (!batch.pending.length && (!batch.response || state.phase !== 'review_decision' || messages(root, 'reviewer').some(item => item.id === batch.request.id))) {
      const role = batch.checks.at(-1);
      submitCheck(root, batch.request.id, role, batch.reports[role].report); recovered.push('quality_result');
    }
  }
  if (state.request && !state.request.checks && ['reviewing', 'review_ready'].includes(state.phase)) {
    const response = responses(root, state.request)[0];
    if (response) {
      const reports = JSON.parse(response.message);
      replyReview(root, state.request.id, reports.review, reports.qa); recovered.push('legacy_review_result');
    }
  }
  if (state.result && state.compaction_pending) {
    compactStory(root, state.story, { summary: `.harness/stories/${state.story}/records/result-draft.md`, approved: true }); recovered.push('sealed_cleanup');
  }
  return { recovered };
}

export function resume(root, role) { return readResume(root, role); }

function readResume(root, role, fingerprint = sourceFingerprint) {
  roleCheck(role);
  // Readers must not diagnose a writer's partially installed checkpoint as corruption.
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      // A stale lock never clears by waiting; report it as blocked with its recovery command.
      const held = () => {
        const lock = lockOwner(root);
        return lock?.stale ? { story: null, phase: 'blocked', action: 'blocked', checkpoint: null, error: staleLock(lock) }
          : lock ? { story: null, phase: null, action: 'wait', checkpoint: null, busy: true } : null;
      };
      const before = held();
      if (before) return projectWork(root, role, before);
      const marker = pausedHere(root);
      if (marker) return projectWork(root, role, { story: null, phase: 'blocked', action: 'blocked', checkpoint: null, error: pausedText(marker) });
      if (exists(intentFile(root))) return projectWork(root, role, { story: null, phase: 'blocked', action: 'blocked', checkpoint: null, error: 'Interrupted workflow write intent. Run reconcile to finish the exact recorded transition; do not regenerate approval.' });
      const state = projectWork(root, role, resumed(root, role, fingerprint)), after = held();
      return after ? projectWork(root, role, after) : state;
    } catch (error) {
      if (attempt) return projectWork(root, role, { story: null, phase: 'blocked', action: 'blocked', checkpoint: null, error: error.message });
    }
  }
}

// Recheck upgrade gates under the same lock used by protocol writers.
// Harness files (.harness, .pi, .claude, AGENTS.md) are outside the source fingerprint, so an independent refactor's pinned
// baselines survive them; only a product-file change (package.json) waits for it. The new runtime must still read the task.
export function resourceUpgrade(root, apply, { changed = true, touchesSource = true } = {}) {
  fs.mkdirSync(safe(root, '.harness'), { recursive: true });
  return transaction(root, root => {
    if (changed) {
      if (touchesSource) noRefactorWork(root); else refactorTask(root);
      const hasRecords = exists(safe(root, '.harness/active.json')) || exists(safe(root, '.harness/inbox'));
      if (hasRecords) {
        // A refactor's own phases share names with story review phases; only the story's review freezes resources.
        const state = resumed(root, 'executor');
        check(state.action !== 'blocked' && (state.task || !['reviewing', 'review_ready', 'review_decision'].includes(state.phase)), 'Review/workflow state blocks resource upgrades.');
        for (const role of ['executor', 'reviewer']) check(!messages(root, role).some(item => ['review_request', 'review_result'].includes(item.kind) && !item.cancelled), 'Pending review message blocks resource upgrades.');
      }
    }
    return apply();
  }, true);
}

// Resource maintenance is not blocked recovery or implementation approval.
export function maintenanceUpgrade(root, apply) {
  return transaction(root, root => {
    const state = loadState(root);
    noRefactorWork(root);
    check(state?.phase === 'blocked' && state.approval?.kind === 'fix' && state.verified_baseline && state.request_id,
      'Maintenance requires a blocked, verified review-based implementation.');
    for (const role of ROLES) {
      resumed(root, role); // Validate envelopes, frozen scope and report integrity under the lock.
      check(messages(root, role).length === 0, 'A pending message blocks maintenance; accept it first.');
    }
    check(openReviews(root).length === 0, 'An open review blocks maintenance.');
    const format = verifiedFormat(state);
    const before = sourceFingerprint(root, format);
    check(before === state.verified_baseline, 'Unverified source changes block maintenance.');
    const receipt = recordFile(root, state.story, 'maintenance.json');
    const result = apply();
    const after = sourceFingerprint(root, format);
    const maintenance = { story: state.story, fingerprint: format, before, after_resources: after,
      reverification_required: before !== after, updated: new Date().toISOString(),
      note: 'Harness maintenance only. Existing approval/checkpoint preserved. Reverify changed source before completion; resume recomputes drift, including later document migrations. This receipt is not approval or QA evidence.' };
    atomic(root, receipt, encode(maintenance));
    return { ...result, maintenance };
  });
}

export function diagnose(root) {
  let state;
  try {
    root = projectRoot(root);
    const lock = lockOwner(root);
    if (lock?.stale) return { error: staleLock(lock), next: 'Remove the stale lock with unlock --approved, then resume.' };
    if (lock) return { busy: true, next: 'Protocol writer busy; wait and check again.' };
    const task = refactorTask(root);
    if (task) {
      const changed = ['reviewing', 'reviewed', 'verified'].includes(task.phase) && sourceFingerprint(root, task.fingerprint) !== task.verified_baseline;
      return { story: null, task: task.id, phase: task.phase, available: false,
        ...(changed ? { error: 'Source changed after the refactor was verified; restore the verified source or close the refactor. A review of another version is not reused.' } : {}),
        next: 'Use resume executor/reviewer/refactor and FLOW: 독립 리팩터링. Never reopen the completed story.' };
    }
    const active = safe(root, '.harness/active.json');
    if (!exists(active)) return { story: null, available: false, next: 'No active baseline; plan or resume the current role.' };
    state = json(active); storyCheck(state.story);
    const request = state.request_id && ['reviewing', 'review_ready', 'review_decision'].includes(state.phase) ? reviewRequest(root, state.request_id) : null;
    const baseline = request?.baseline ?? state.verified_baseline;
    const format = request?.fingerprint ?? (request ? 'git-v1' : verifiedFormat(state));
    const reference = request?.source_manifest ?? state.verified_manifest;
    if (!baseline) return { story: state.story, available: false, next: 'No implementation verification baseline yet.' };
    const current = sourceFingerprint(root, format), matched = current === baseline;
    const files = reference?.file ? readSourceManifest(root, reference, baseline, format) : null;
    return { story: state.story, baseline, current, matched, available: Boolean(files),
      drift: !matched && files ? diffManifest(files, manifestFor(root, format)) : null,
      next: matched ? 'Source matches recorded baseline; use resume for approval/workflow state.' : request
        ? `Source changed. Inspect paths; explicitly cancel-review ${request.id} if still unanswered, then reverify and request a new review. Never reset approval or repin silently.`
        : 'Source changed. Reverify the approved implementation before completion.',
      ...(!files ? { limitation: reference?.unavailable ?? 'Legacy baseline has no per-path manifest; changed paths cannot be reconstructed.' } : {}) };
  } catch (error) { return { story: matches(STORY, state?.story) ? state.story : null, error: error.message, next: 'Inspect status/inbox and recorded evidence; do not delete locks or regenerate approvals.' }; }
}

// Paths changed since implementation approval, or since the last reviewed version (a recheck compares with the review
// whose findings were applied). Read-only; reads active.json directly so it also works while a pin is broken.
export function changes(root, story, { since = 'approval' } = {}) {
  storyCheck(story); check(['approval', 'review'].includes(since), 'Use --since approval or --since review.');
  root = projectRoot(root);
  const active = safe(root, '.harness/active.json');
  check(exists(active), 'No active story.');
  const state = json(active);
  check(state.story === story, 'Only the active story has recorded change bases.');
  let request, format, baseline, reference;
  if (since === 'approval') {
    const source = state.approved_source;
    if (!object(source)) return { story, since, available: false, limitation: 'This approval predates recorded approval sources.' };
    ({ fingerprint: format, baseline } = source); reference = source.manifest ?? { unavailable: source.unavailable };
  } else {
    check(state.request_id, 'No review is recorded for this story.');
    request = reviewRequest(root, state.request_id);
    if (request.recheck_of) request = reviewRequest(root, request.recheck_of);
    format = request.fingerprint ?? 'git-v1'; baseline = request.baseline; reference = request.source_manifest;
  }
  const base = { story, since, ...(request ? { request: request.id } : {}), fingerprint: format };
  if (!reference?.file) return { ...base, available: false, limitation: reference?.unavailable ?? 'No per-path manifest was recorded for this base.' };
  return { ...base, available: true, ...diffManifest(readSourceManifest(root, reference, baseline, format), manifestFor(root, format)) };
}

export const { pause, pausedWork, continuePause } = createPauseOps({
  transaction, loadState, openUnitRequest, refactorTask, openReviews, unitProgress, intentFile, gitAvailable,
});

export const { coldRead, coldSave } = createColdReadOps({
  transaction, loadState, reviewRequest, reviewFingerprint, recordFile, storyDirectory, changes, gitEnv,
});

export function verificationWorkspace(root, id) {
  return transaction(root, root => {
    const state = loadState(root), request = reviewRequest(root, id);
    check(state?.request_id === id && !request.cancelled && ['reviewing', 'review_ready', 'review_decision'].includes(state.phase), 'No current frozen request for verification workspace.');
    check(reviewFingerprint(root, request) === request.baseline, 'Source changed since review request.');
    const format = request.fingerprint ?? 'git-v1';
    check(WORKSPACES.includes(format), 'Legacy review needs a fresh current-format request before preparing a workspace.');
    const folder = safe(root, '.harness/verification', id), product = safe(root, folder, 'product'), metadata = safe(root, folder, 'snapshot.json');
    const result = workspaceInfo(root, request);
    const manifest = () => request.source_manifest?.file ? readSourceManifest(root, request.source_manifest, request.baseline, format) : manifestFor(root, format);
    // Compare the copy with the frozen file list itself: the copy's own .gitignore files must not filter it again.
    const exact = files => Object.values(diffManifest(files, sourceManifest(product))).every(paths => !paths.length);
    if (exists(product)) {
      check(exists(metadata), 'Existing verification workspace lacks its snapshot record; inspect without overwriting.');
      const saved = json(metadata, 8 * 1024 * 1024);
      check(encode(saved) === encode(result) && exact(manifest()), 'Verification workspace or snapshot metadata changed; preserve it and request a fresh verified review.');
      return saved;
    }
    check(!exists(metadata), 'Existing snapshot metadata lacks its product copy; inspect without overwriting.');
    const files = manifest();
    let created = false;
    try {
      copyProduct(root, product, files); created = true;
      check(exact(files) && reviewFingerprint(root, request) === request.baseline, 'Source changed while preparing verification snapshot.');
      atomic(root, metadata, encode(result));
      return result;
    } catch (error) { if (created) fs.rmSync(product, { recursive: true, force: true }); throw error; }
  });
}

export function storyIndex(root) {
  const folder = safe(root, '.harness/stories');
  if (!exists(folder)) return [];
  const names = fs.readdirSync(folder);
  check(names.length <= 5000, 'Story index exceeds scan limit.');
  return names.filter(name => STORY.test(name) && fs.lstatSync(safe(root, folder, name)).isDirectory()).sort().map(id => {
    try {
      if (compactedRecord(root, id)) return { id, phase: 'done' };
      const checkpoint = recordFile(root, id, 'checkpoint.md');
      if (!exists(checkpoint)) return { id, phase: 'planning' };
      const text = bytes(checkpoint).toString(), encoded = text.match(/\n```json\n([\s\S]*)```\n$/)?.[1];
      check(encoded, 'Missing generated checkpoint.');
      const record = JSON.parse(encoded);
      check(record.story === id && PHASES.includes(record.phase) && checkpointText(record) === text, 'Invalid story checkpoint.');
      if (record.phase === 'done') completionCheckpoint(root, id);
      return { id, phase: record.phase };
    } catch (error) { return { id, phase: 'blocked', error: error.message }; }
  });
}

export function status(root) {
  const errors = [], roles = {}, queues = {}, fingerprints = new Map();
  // One read-only status snapshot shares source hashes; approval/mutation APIs never use this cache.
  const fingerprint = (project, format) => {
    if (!fingerprints.has(format)) fingerprints.set(format, sourceFingerprint(project, format));
    return fingerprints.get(format);
  };
  for (const role of ROLES) {
    roles[role] = readResume(root, role, fingerprint);
    if (roles[role].error) errors.push(`${role}: ${roles[role].error}`);
    try {
      queues[role] = inbox(root, role);
      for (const message of [...queues[role], ...messages(root, role, true)]) if (message.kind === 'review_result') {
        const request = reviewRequest(root, message.reply_to);
        responses(root, request);
        verifyResponse(root, request, message, false);
      }
    } catch (error) { queues[role] ??= []; errors.push(`${role} inbox: ${error.message}`); }
  }
  const state = roles.executor;
  let refactor;
  try { refactor = refactorStatus(root); } catch (error) { errors.push(`refactor: ${error.message}`); }
  return { story: state.story, phase: state.phase, workflow: state.workflow, checkpoint: state.checkpoint, roles, inbox: queues, errors, ...(refactor ? { refactor } : {}) };
}

function timeoutCheck(timeout, allowZero) {
  check(typeof timeout === 'number' && Number.isFinite(timeout) && (allowZero ? timeout >= 0 : timeout > 0) && timeout <= 3600, `Timeout must be ${allowZero ? 'at least 0' : 'greater than 0'} and at most 3600 seconds.`);
}
export async function waitReview(root, id, { timeout = 1800 } = {}) {
  timeoutCheck(timeout, false);
  const deadline = performance.now() + timeout * 1000;
  while (true) {
    const request = reviewRequest(root, id);
    check(!request.cancelled, 'Review request was cancelled.');
    const response = responses(root, request)[0];
    if (response) return verifyResponse(root, request, response);
    check(reviewFingerprint(root, request) === request.baseline, 'Source changed during review.');
    const remaining = deadline - performance.now();
    check(remaining > 0, 'Review wait timed out. Request remains in inbox; do not resend blindly.');
    await sleep(Math.min(500, remaining));
  }
}

// The Claude executor takes its work straight from `listen` + resume, never through `next`'s offer and accept, so its
// work stayed `ready` for the whole story: every turn that ended idle (a question answered in the user's own words)
// woke the waiter on the same handoff again, in a loop. The waiter itself now records the delivery as this session's
// running work: it is not handed to the same session twice, the session can hold it (work-release waiting_user), and
// a new session or a released hold delivers it again. Roles that take work through `next` keep its offer and accept.
function deliverListened(root, role, key, owner) {
  if (role !== 'executor' || !owner) return true;
  try { return transaction(root, root => {
    const session = currentSession(root, role);
    if (session?.owner !== owner) return false;
    const task = projectWork(root, role, resumed(root, role)).work;
    if (task?.key !== key || task.status !== 'ready') return false;
    const previous = workRecord(root, role, key);
    atomic(root, workRecordFile(root, role, key), encode({ key, id: task.id, role, kind: task.kind, story: task.story, ...(task.request_id ? { request_id: task.request_id } : {}), owner, status: 'running', token: randomBytes(12).toString('hex'), delivered: 'listen', offered_at: Date.now(), attempt: (previous?.attempt ?? 0) + 1 }));
    return true;
  }); } catch (error) { if (error.code === 'C2H_LOCK_BUSY') return false; throw error; }
}
export async function waitInbox(root, role, { timeout = 0, skip = new Set() } = {}) {
  roleCheck(role); timeoutCheck(timeout, true);
  const deadline = timeout ? performance.now() + timeout * 1000 : Infinity;
  const owner = currentSession(root, role)?.owner;
  const cache = new Map(), fingerprint = (root, format) => sourceFingerprint(root, format, cache);
  while (true) {
    check(currentSession(root, role)?.owner === owner, 'Role session changed; the new native session must open its own waiter.');
    let state;
    try {
      if (exists(intentFile(root)) && !lockOwner(root)) reconcile(root);
      state = readResume(root, role, fingerprint);
      check(state.action !== 'blocked', state.error || 'Workflow blocked; inspect status.');
    } catch (error) {
      const remaining = deadline - performance.now();
      if (remaining <= 0) throw error;
      await sleep(Math.min(500, remaining)); continue;
    }
    const task = state.work;
    if (!state.busy && task?.status === 'ready' && !skip.has(task.id)) {
      const presence = liveState(root, role);
      if ((!presence || !['working', 'native'].includes(presence.state)) && deliverListened(root, role, task.key, owner)) return task.message
        ? { ...task.message, work_key: task.key }
        : { id: task.id, kind: task.kind.startsWith('refactor_') ? 'refactor_request' : 'workflow_work', target: role, task: state.task?.id ?? task.key, work_key: task.key };
    }
    const remaining = deadline - performance.now();
    check(remaining > 0, task?.status === 'blocked' ? task.reason : 'Inbox wait timed out. Unfinished work remains available through work/explicit resume.');
    await sleep(Math.min(500, remaining));
  }
}
