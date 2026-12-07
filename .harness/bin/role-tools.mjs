// Shared read-only inspection and validation helpers for both Claude (claude-role.mjs) and Pi (integrations/reviewer.ts) adapters.
// Keeps typed-message parsing, report draft scanning and feedback round counting in one place.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

export const STORY_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;
export const SHA = /^[a-f0-9]{64}$/;
export const REQUEST_ID = /^\d{8}T\d{12}Z-[a-f0-9]{12}$/;
export const MAX_FEEDBACK_ROUNDS = 3;

export const hashFile = file => createHash('sha256').update(fs.readFileSync(file)).digest('hex');

export const storyId = value => {
  if (typeof value !== 'string' || !STORY_ID.test(value)) throw new Error('Invalid story ID. Pass only the ID, e.g. S001.');
  return value;
};

export function storyFile(root, story) {
  const file = path.join(root, '.harness/stories', storyId(story), 'story.md');
  if (fs.realpathSync(file) !== file) throw new Error('Symlinked story not allowed.');
  return file;
}

// Fixed path: compaction deletes story.md, so this must not go through storyFile.
export const resultDraft = story => `.harness/stories/${story}/records/result-draft.md`;

// ---- Typed role messages (JSON inside a plain message). ----
export function typed(message, sender, target, type) {
  if (message?.kind !== 'message' || message.sender !== sender || (target && message.target !== target)) return;
  let data;
  try { data = JSON.parse(message.message ?? ''); } catch { return; }
  return data?.type === type ? data : undefined;
}

export function pinned(data, keys, label) {
  if (keys.some(key => typeof data[key] !== 'string' || !SHA.test(data[key]))) throw new Error(label);
  return data;
}

export const planningFeedback = message => {
  const data = typed(message, 'designer', 'planner', 'c2h_plan_feedback');
  return data && pinned(data, ['story_hash'], 'Invalid planning feedback scope.');
};

export const reportPattern = role => new RegExp(`^${role === 'reviewer' ? 'review' : role === 'designer' ? 'design-review' : role === 'refactor' ? 'refactor' : 'qa'}-[1-9][0-9]*\\.md$`);

export function draftFiles(root, story, role) {
  const folder = path.dirname(storyFile(root, story));
  return Object.fromEntries([folder, path.join(folder, 'records')].filter(dir => fs.existsSync(dir)).flatMap(dir =>
    fs.readdirSync(dir).filter(name => reportPattern(role).test(name)).map(name => {
      const file = path.join(dir, name);
      if (fs.realpathSync(file) !== file || !fs.lstatSync(file).isFile()) throw new Error('Invalid report draft path.');
      return [path.relative(root, file), hashFile(file)];
    })));
}

export function refactorDrafts(root, task) {
  if (typeof task !== 'string' || !REQUEST_ID.test(task)) throw new Error('Invalid refactor task ID.');
  const dir = path.join(root, '.harness/refactor', task);
  if (!fs.existsSync(dir)) return {};
  return Object.fromEntries(fs.readdirSync(dir).filter(name => reportPattern('reviewer').test(name)).map(name => {
    const file = path.join(dir, name);
    if (fs.realpathSync(file) !== file || !fs.lstatSync(file).isFile()) throw new Error('Invalid report draft path.');
    return [path.relative(root, file), hashFile(file)];
  }));
}

export function feedbackRounds(root, story) {
  storyId(story);
  let rounds = 0;
  for (const folder of ['.harness/inbox/planner', '.harness/inbox/planner/processed']) {
    const dir = path.join(root, folder);
    if (!fs.existsSync(dir)) continue;
    for (const name of fs.readdirSync(dir)) {
      if (!/^\d{8}T\d{12}Z-[a-f0-9]{12}\.json$/.test(name)) continue;
      try {
        const message = JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8'));
        if (message.story === story && planningFeedback(message)) rounds++;
      } catch { /* unreadable records are not rounds */ }
    }
  }
  return rounds;
}
