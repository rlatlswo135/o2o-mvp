// Declarative state transition tables for stories and independent refactors.
// Keeping allowed transitions in one inspectable table prevents drift across runtime handlers.

export const STORY_PHASES = Object.freeze([
  'planning', 'implementing', 'implementation_done',
  'reviewing', 'review_ready', 'review_decision',
  'fixing', 'done', 'blocked',
]);

export const STORY_TRANSITIONS = Object.freeze({
  planning: Object.freeze(['planning', 'implementing', 'blocked']),
  implementing: Object.freeze(['implementing', 'implementation_done', 'blocked']),
  implementation_done: Object.freeze(['implementing', 'fixing', 'implementation_done', 'done', 'blocked']),
  reviewing: Object.freeze(['reviewing', 'review_ready', 'blocked']),
  review_ready: Object.freeze(['reviewing', 'review_ready', 'blocked']),
  review_decision: Object.freeze(['review_decision', 'fixing', 'done', 'blocked']),
  fixing: Object.freeze(['fixing', 'implementation_done', 'blocked']),
  done: Object.freeze(['done']),
  blocked: STORY_PHASES,
});

export function canStoryTransition(from, to) {
  if (!STORY_PHASES.includes(to)) return false;
  if (!from) return true;
  return Boolean(STORY_TRANSITIONS[from]?.includes(to));
}

export function assertStoryTransition(from, to) {
  if (!STORY_PHASES.includes(to)) throw new Error('Invalid checkpoint phase.');
  if (from && !STORY_TRANSITIONS[from]?.includes(to)) {
    throw new Error(`Invalid checkpoint transition: ${from} → ${to}.`);
  }
}

export const REFACTOR_PHASES = Object.freeze([
  'proposed', 'approved', 'executing', 'reviewing', 'reviewed', 'fixing', 'verified', 'done',
]);

export const REFACTOR_TRANSITIONS = Object.freeze({
  proposed: Object.freeze(['proposed', 'approved', 'done']),
  approved: Object.freeze(['executing', 'done']),
  executing: Object.freeze(['executing', 'reviewing', 'verified']),
  reviewing: Object.freeze(['reviewed', 'done']),
  reviewed: Object.freeze(['fixing', 'done']),
  fixing: Object.freeze(['fixing', 'reviewing', 'verified']),
  verified: Object.freeze(['done']),
  done: Object.freeze(['done']),
});

export function canRefactorTransition(from, to) {
  if (!REFACTOR_PHASES.includes(to)) return false;
  if (!from) return to === 'proposed';
  return Boolean(REFACTOR_TRANSITIONS[from]?.includes(to));
}

export function assertRefactorTransition(from, to, message) {
  if (!canRefactorTransition(from, to)) {
    throw new Error(message ?? `Invalid refactor transition: ${from ?? 'none'} → ${to}.`);
  }
}
