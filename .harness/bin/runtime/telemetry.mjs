// Display-only telemetry and session-liveness records for the console and hooks.
// None of these records grant approval or change workflow authority.
import * as fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { ROLES, readLayout } from '../layout.mjs';
import {
  STORY, check, object, matches, roleCheck, storyCheck, exists, encode, projectRoot, safe, json, atomic, displayLock,
} from './store.mjs';

const activityFile = (root, role) => { roleCheck(role); check(readLayout(root).roles.includes(role), 'Role not selected.'); return safe(root, '.harness/activity', `${role}.json`); };
const ACTIVITY_SOURCES = ['pi-assistant', 'claude-assistant'];

export function appendActivity(root, role, text, { source = 'pi-assistant' } = {}) {
  check(typeof text === 'string' && text.length > 0, 'Activity text required.');
  check(ACTIVITY_SOURCES.includes(source), 'Invalid activity source.');
  const clipped = [...text].length > 16000;
  root = projectRoot(root);
  const file = activityFile(root, role);
  return displayLock(root, file, () => {
    const messages = roleActivity(root, role).messages;
    const entry = { text: [...text].slice(0, 16000).join(''), ...(clipped ? { clipped: true } : {}), source, at: new Date().toISOString() };
    messages.push(entry);
    while (messages.length > 20 || Buffer.byteLength(encode({ messages })) > 1_000_000) messages.shift();
    atomic(root, file, encode({ messages })); return entry;
  });
}

export function roleActivity(root, role) {
  const file = activityFile(root, role);
  if (!exists(file)) return { messages: [] };
  const data = json(file, 2_000_000);
  check(Array.isArray(data.messages) && data.messages.length <= 20 && data.messages.every(m => object(m) && typeof m.text === 'string' && [...m.text].length <= 16000 && ACTIVITY_SOURCES.includes(m.source) && typeof m.at === 'string' && Number.isFinite(Date.parse(m.at)) && (m.clipped === undefined || typeof m.clipped === 'boolean')), 'Invalid activity log.');
  return data;
}

function viewFile(root) { return safe(root, '.harness/console/view.json'); }
export function consoleView(root) {
  const roles = readLayout(root).roles, file = viewFile(root);
  if (!exists(file)) return { role: roles[0], seen: {}, cleared: null };
  const v = json(file, 4096), seen = v.seen ?? {}, cleared = v.cleared ?? null;
  check(roles.includes(v.role) && object(seen) && Object.entries(seen).every(([role, at]) => ROLES.includes(role) && Number.isSafeInteger(at) && at >= 0) && (cleared === null || matches(STORY, cleared)), 'Invalid console view.');
  return { role: v.role, seen: Object.fromEntries(Object.entries(seen).filter(([role]) => roles.includes(role))), cleared };
}
function saveView(root, view) { atomic(root, viewFile(root), encode(view)); return view; }
function seenAt(view, role, at) { check(Number.isSafeInteger(at) && at >= 0, 'Invalid seen time.'); return { ...view.seen, [role]: Math.max(at, view.seen[role] ?? 0) }; }
export function selectConsoleRole(root, role, at = Date.now()) { check(readLayout(root).roles.includes(role), 'Role not selected.'); const v = consoleView(root); return saveView(root, { ...v, role, seen: seenAt(v, role, at) }); }
export function markSeen(root, role, at = Date.now()) { check(readLayout(root).roles.includes(role), 'Role not selected.'); const v = consoleView(root); return saveView(root, { ...v, seen: seenAt(v, role, at) }); }
export function clearCompletion(root, story) { storyCheck(story); return saveView(root, { ...consoleView(root), cleared: story }); }

const CONTEXT_SOURCES = ['pi', 'claude-statusline'];
const contextFile = (root, role) => { roleCheck(role); check(readLayout(root).roles.includes(role), 'Role not selected.'); return safe(root, '.harness/context', `${role}.json`); };
const validContext = (percent, at, source) => typeof percent === 'number' && Number.isFinite(percent) && percent >= 0 && percent <= 100 && Number.isSafeInteger(at) && at > 0 && CONTEXT_SOURCES.includes(source);
export function contextState(root, role) {
  const file = contextFile(root, role); if (!exists(file)) return null;
  const v = json(file, 4096);
  check(Object.keys(v).every(key => ['role', 'percent', 'at', 'source'].includes(key)) && v.role === role && validContext(v.percent, v.at, v.source), 'Invalid context state.');
  return v;
}
export function setContext(root, role, percent, { at = Date.now(), source } = {}) {
  const file = contextFile(root, role);
  check(validContext(percent, at, source), 'Invalid context usage.');
  let current = null; try { current = contextState(root, role); } catch {}
  if (current && current.at > at) return current;
  const record = { role, percent, at, source };
  atomic(root, file, encode(record)); return record;
}

const LIVE_STATES = ['working', 'idle', 'native', 'failed'], LIVE_SOURCES = ['pi', 'claude-hook'], LIVE_TOOL = /^[A-Za-z0-9_.:-]{1,80}$/;
const liveFile = (root, role) => { roleCheck(role); check(readLayout(root).roles.includes(role), 'Role not selected.'); return safe(root, '.harness/live', `${role}.json`); };
export function liveState(root, role) {
  const file = liveFile(root, role); if (!exists(file)) return null;
  const v = json(file, 4096);
  check(Object.keys(v).every(key => ['role', 'state', 'tool', 'at', 'source'].includes(key)) && v.role === role && LIVE_STATES.includes(v.state) && LIVE_SOURCES.includes(v.source) && Number.isSafeInteger(v.at) && v.at > 0 && (v.tool === undefined || matches(LIVE_TOOL, v.tool)), 'Invalid live state.');
  return v;
}
export function setLive(root, role, state, { tool, at = Date.now(), source } = {}) {
  check(LIVE_STATES.includes(state), 'Invalid live state.'); check(LIVE_SOURCES.includes(source), 'Invalid live source.');
  check(tool === undefined || matches(LIVE_TOOL, tool), 'Invalid live tool.'); check(Number.isSafeInteger(at) && at > 0, 'Invalid live time.');
  return displayLock(root, liveFile(root, role), () => {
    let current = null; try { current = liveState(root, role); } catch {}
    if (current && current.at > at) return current;
    const record = { role, state, ...(tool ? { tool } : {}), at, source };
    atomic(root, liveFile(root, role), encode(record)); return record;
  });
}

const discussionFile = (root, role) => { roleCheck(role); return safe(root, '.harness/live', `${role}-discussion.json`); };
export function discussionState(root, role) {
  const file = discussionFile(root, role); if (!exists(file)) return null;
  const v = json(file, 8192);
  check(v.role === role && typeof v.question === 'string' && v.question.length <= 2000 && Number.isSafeInteger(v.at) && v.at > 0 && LIVE_SOURCES.includes(v.source), 'Invalid discussion state.');
  return v;
}
export function setDiscussion(root, role, question, { at = Date.now(), source } = {}) {
  check(LIVE_SOURCES.includes(source), 'Invalid live source.'); check(Number.isSafeInteger(at) && at > 0, 'Invalid discussion time.');
  const file = discussionFile(root, role);
  return displayLock(root, file, () => {
    let current = null; try { current = discussionState(root, role); } catch {}
    if (current && current.at > at) return current;
    if (question === null) { fs.rmSync(file, { force: true }); return null; }
    check(typeof question === 'string' && question.trim(), 'Discussion question required.');
    const record = { role, question: current?.question ?? question.trim().slice(0, 1000), at: current?.at ?? at, source };
    atomic(root, file, encode(record)); return record;
  });
}

const waiterFile = (root, role) => { roleCheck(role); return safe(root, '.harness/live', `${role}-waiter.json`); };
export function registerWaiter(root, role, pid = process.pid) { atomic(root, waiterFile(root, role), encode({ pid })); }
export function releaseWaiter(root, role, pid = process.pid) {
  const file = waiterFile(root, role);
  try { if (json(file, 256).pid === pid) fs.rmSync(file, { force: true }); } catch {}
}
export function waiterAlive(root, role) {
  let pid; try { pid = json(waiterFile(root, role), 256).pid; } catch { return false; }
  if (!Number.isSafeInteger(pid) || pid <= 0) return false;
  try { process.kill(pid, 0); } catch (error) { if (error.code !== 'EPERM') return false; }
  try { return execFileSync('ps', ['-p', String(pid), '-o', 'command='], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 3000 }).includes(`listen ${role}`); }
  catch { return false; }
}

const turnFile = (root, role) => { roleCheck(role); check(readLayout(root).roles.includes(role), 'Role not selected.'); return safe(root, '.harness/live', `${role}-turn.json`); };
export function setTurn(root, role, bootstrap) { atomic(root, turnFile(root, role), encode({ bootstrap: bootstrap === true })); }
export function bootstrapTurn(root, role) { const file = turnFile(root, role); return exists(file) && json(file, 256).bootstrap === true; }
