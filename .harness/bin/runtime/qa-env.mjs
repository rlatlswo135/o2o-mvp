// Project-level default QA verification environment (.harness/qa-env.json).
// Avoids repeating target type, start command, URL and seed instructions in every story.md (and avoids avoidable QA blocked runs).
import * as fs from 'node:fs';
import { check, object, exists, encode, safe, json, atomic } from './store.mjs';

const QA_ENV_FILE = '.harness/qa-env.json';
export const QA_TARGETS = Object.freeze(['web', 'tauri', 'desktop', 'api', 'cli']);
const FIELDS = ['target', 'command', 'url', 'seed', 'notes'];
const MAX_FIELD = 1000;

function validateEntry(data) {
  check(object(data), 'Invalid .harness/qa-env.json: expected a JSON object.');
  const keys = Object.keys(data);
  check(keys.every(key => FIELDS.includes(key)), `Invalid .harness/qa-env.json keys; allowed: ${FIELDS.join(', ')}.`);
  const cleaned = {};
  for (const key of FIELDS) {
    if (data[key] === undefined || data[key] === null || data[key] === '') continue;
    check(typeof data[key] === 'string' && [...data[key].trim()].length <= MAX_FIELD, `Invalid qa-env ${key}: must be a string up to ${MAX_FIELD} chars.`);
    cleaned[key] = data[key].trim();
  }
  if (cleaned.target) {
    cleaned.target = cleaned.target.toLowerCase();
    check(QA_TARGETS.includes(cleaned.target), `Invalid qa-env target: use one of ${QA_TARGETS.join(', ')}.`);
  }
  if (cleaned.url) check(/^https?:\/\/\S+$/i.test(cleaned.url), 'Invalid qa-env url: must start with http:// or https://.');
  return cleaned;
}

export function qaEnv(root) {
  const file = safe(root, QA_ENV_FILE);
  if (!exists(file)) return null;
  const parsed = validateEntry(json(file, 8192));
  return Object.keys(parsed).length ? parsed : null;
}

export function setQaEnv(root, { target, command, url, seed, notes, clear = false } = {}) {
  const file = safe(root, QA_ENV_FILE);
  if (clear) {
    fs.rmSync(file, { force: true });
    return { cleared: true };
  }
  const current = qaEnv(root) ?? {};
  const next = validateEntry({
    ...current,
    ...(target !== undefined ? { target } : {}),
    ...(command !== undefined ? { command } : {}),
    ...(url !== undefined ? { url } : {}),
    ...(seed !== undefined ? { seed } : {}),
    ...(notes !== undefined ? { notes } : {}),
  });
  check(Object.keys(next).length > 0, 'Provide at least one of --target, --command, --url, --seed, --notes (or --clear).');
  atomic(root, file, encode(next));
  return next;
}

export function hasQaEnvUrl(root) {
  try { return Boolean(qaEnv(root)?.url); } catch { return false; }
}

export function qaEnvAutoIncluded(root, { ui = null } = {}) {
  let env;
  try { env = qaEnv(root); } catch { return false; }
  if (!env) return false;
  if (env.target === 'api' || env.target === 'cli') return Boolean(env.command || env.url);
  if (env.target === 'tauri' || env.target === 'desktop') return ui !== false && Boolean(env.command || env.url);
  return ui !== false && Boolean(env.url);
}

export function qaEnvNote(root) {
  let env;
  try { env = qaEnv(root); } catch { return ''; }
  if (!env) return '';
  const parts = [
    env.target ? `유형: ${env.target}` : null,
    env.command ? `기동/실행 명령: ${env.command}` : null,
    env.url ? `주소: ${env.url}` : null,
    env.seed ? `시드: ${env.seed}` : null,
    env.notes ? `참고: ${env.notes}` : null,
  ].filter(Boolean);
  return `\n프로젝트 기본 QA 환경(.harness/qa-env.json): ${parts.join(' / ')} — story.md에 별도 지정이 없으면 이 기본값을 따른다.`;
}
