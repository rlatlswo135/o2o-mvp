// Low-level filesystem, path safety, JSON encoding and lock primitives shared across runtime domains.
import * as fs from 'node:fs';
import path from 'node:path';
import { createHash, randomBytes } from 'node:crypto';
import { ROLES } from '../layout.mjs';

export const ID = /^\d{8}T\d{12}Z-[a-f0-9]{12}$/;
export const STORY = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;
export const HASH = /^[a-f0-9]{64}$/;
export const MAX_FILE = 131072;

export const fail = message => { throw new Error(message); };
export const check = (condition, message) => { if (!condition) fail(message); };
export const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
export const matches = (pattern, value) => typeof value === 'string' && pattern.test(value);
export const hash = value => createHash('sha256').update(value).digest('hex');
export const roleCheck = role => check(ROLES.includes(role), 'Invalid role.');
export const idCheck = id => check(matches(ID, id), 'Invalid message ID.');
export const storyCheck = story => check(matches(STORY, story), 'Invalid story ID.');
export const textCheck = (value, max, label) => check(typeof value === 'string' && value.trim() && [...value].length <= max, `${label} must contain 1–${max} characters.`);
export const exists = file => { try { fs.lstatSync(file); return true; } catch (error) { if (error.code === 'ENOENT') return false; throw error; } };
export const encode = data => JSON.stringify(data, null, 2) + '\n';

export function projectRoot(root) {
  const resolved = fs.realpathSync(root);
  check(fs.statSync(resolved).isDirectory(), 'Project must be a directory.');
  return resolved;
}

// Protocol paths never traverse symlinks, even symlinks pointing inside the project.
export function safe(root, ...parts) {
  root = projectRoot(root);
  const file = path.resolve(root, ...parts);
  const rel = path.relative(root, file);
  check(rel !== '..' && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel), 'Path must stay inside the project.');
  let current = root;
  for (const part of rel.split(path.sep).filter(Boolean)) {
    current = path.join(current, part);
    if (exists(current)) check(!fs.lstatSync(current).isSymbolicLink(), `Symlink not allowed: ${current}`);
  }
  return file;
}

export function bytes(file, max = MAX_FILE) {
  const stat = fs.lstatSync(file);
  check(stat.isFile() && stat.size <= max, `Invalid or oversized file: ${file}`);
  const fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
  try {
    const current = fs.fstatSync(fd);
    check(current.isFile() && current.size <= max, `Invalid file: ${file}`);
    const data = fs.readFileSync(fd);
    check(data.length <= max, `Oversized file: ${file}`);
    return data;
  } finally { fs.closeSync(fd); }
}

export function json(file, max = MAX_FILE) {
  const data = JSON.parse(bytes(file, max).toString('utf8'));
  check(object(data), `Message must be a JSON object: ${path.basename(file)}`);
  return data;
}

export function syncDirectory(folder) {
  const fd = fs.openSync(folder, 'r');
  try { fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
}

export function atomic(root, file, data) {
  file = safe(root, file);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temp = safe(root, `${file}.${randomBytes(6).toString('hex')}.tmp`);
  const fd = fs.openSync(temp, 'wx', 0o600);
  try { fs.writeFileSync(fd, data); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  try {
    fs.renameSync(temp, file);
    syncDirectory(path.dirname(file));
  } finally { if (exists(temp)) fs.unlinkSync(temp); }
}

// Per-record lock for display-only telemetry files: skips the protocol lock and steals stale locks after 2s.
export function displayLock(root, record, operation) {
  const file = record.replace(/\.json$/, '.lock'), pause = new Int32Array(new SharedArrayBuffer(4));
  fs.mkdirSync(path.dirname(file), { recursive: true }); safe(root, path.relative(root, file));
  for (let attempt = 0; ; attempt++) {
    let fd;
    try { fd = fs.openSync(file, 'wx', 0o600); }
    catch (error) {
      if (error.code !== 'EEXIST') throw error;
      try { if (Date.now() - fs.lstatSync(file).mtimeMs > 2000) { fs.unlinkSync(file); continue; } } catch {}
      check(attempt < 400, 'Display record busy.'); Atomics.wait(pause, 0, 0, 5); continue;
    }
    try { return operation(); } finally { fs.closeSync(fd); try { fs.unlinkSync(file); } catch {} }
  }
}
