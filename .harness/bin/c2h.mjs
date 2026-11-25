#!/usr/bin/env node
import fs from 'node:fs';
import os from 'node:os';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import * as runtime from './runtime.mjs';
import { start, runRole, liveRoles, findBrowser, NO_BROWSER } from './launch.mjs';
import { validateLayout, readLayout, parseAgents, saveModels } from './layout.mjs';
import { boardState, showBoard, focusRole } from './board.mjs';
import { codexUsage, recordUsage } from './usage.mjs';
import { runTool, nextPrompt } from './claude-role.mjs';
import { workflowLabel, planChoices, storyUi, PLAN_REVIEW_BRIEF } from './workflow.mjs';

// Protocol writers hold the lock only inside synchronous transactions. With a listener registered, a termination signal
// is handled after the running transaction has released the lock; without one the process can die holding it.
// Interactive commands keep the default signal behavior.
const INTERACTIVE = ['start', 'run', 'board', 'focus-role'];

export async function main(argv = process.argv.slice(2), { signals = false } = {}) {
  // Nested helpers must retain the host rather than owning work as an intermediate CLI process.
  process.env.C2H_HOST_PID ??= String(process.ppid);
  const { values, positionals } = parseArgs({ args: argv, allowPositionals: true, options: {
    project: { type: 'string' }, help: { type: 'boolean', short: 'h' },
    owner: { type: 'string' }, pid: { type: 'string' }, token: { type: 'string' },
    from: { type: 'string' }, to: { type: 'string' }, story: { type: 'string' }, message: { type: 'string' }, scope: { type: 'string' },
    summary: { type: 'string' }, 'summary-hash': { type: 'string' }, 'proposal-hash': { type: 'string' }, baseline: { type: 'string' }, 'refactor-prompt': { type: 'string' },
    answers: { type: 'string' }, contract: { type: 'string' }, 'qa-hash': { type: 'string' }, criterion: { type: 'string' }, outcome: { type: 'string' }, evidence: { type: 'string' },
    review: { type: 'string' }, qa: { type: 'string' }, 'story-hash': { type: 'string' }, timeout: { type: 'string' }, note: { type: 'string' },
    approved: { type: 'boolean', default: false }, again: { type: 'boolean', default: false }, recheck: { type: 'boolean', default: false }, attach: { type: 'boolean', default: false }, since: { type: 'string' },
    'needs-planning': { type: 'boolean', default: false }, carry: { type: 'boolean', default: false }, watch: { type: 'boolean', default: false }, console: { type: 'boolean', default: false },
    roles: { type: 'string' }, agents: { type: 'string' }, agent: { type: 'string' }, state: { type: 'string' }, tool: { type: 'string' }, at: { type: 'string' }, choice: { type: 'string' }, percent: { type: 'string' }, args: { type: 'string' }, request: { type: 'string' }, explicit: { type: 'boolean', default: false }, headers: { type: 'string' }, design: { type: 'string' }, preview: { type: 'string' }, count: { type: 'string' }, 'design-hash': { type: 'string' }, 'preview-hash': { type: 'string' },
  } });
  // activity-append, live-set, context-set and usage-record are hook/extension plumbing and stay out of the help list:
  // role models read this list and must not write the console's display records themselves.
  if (values.help || !positionals.length) return { usage: 'node .harness/bin/c2h.mjs [--project ROOT] COMMAND', commands: ['start [--attach] [--roles LIST] [--agents ROLE=claude|pi[:MODEL[:EFFORT]],...] [--refactor-prompt FILE]', 'run ROLE [--agent claude|pi]', 'inbox ROLE', 'send --from ROLE --to ROLE --story ID --message TEXT', 'ack ROLE ID', 'handoff STORY --approved', 'checkpoint STORY PHASE --note TEXT [--approved]', 'resume ROLE', 'work ROLE', 'work-next ROLE [--explicit]', 'work-accept ROLE KEY --token TOKEN', 'work-release ROLE KEY --state ready|waiting_user|blocked --note REASON', 'work-done ROLE KEY', 'work-session ROLE --owner TOKEN --pid PID', 'work-session-close ROLE --owner TOKEN', 'reconcile [ROLE]', 'feedback-return REQUEST', 'roles [STORY]', 'status', 'review STORY [--again] [--approved]', 'cancel-review REQUEST --approved --note REASON', 'reply REQUEST --review PATH [--qa PATH]', 'wait REQUEST [--timeout SECONDS]', 'listen ROLE [--timeout SECONDS]', 'next ROLE [--explicit] [--request TEXT]', 'tool c2h_NAME [--args JSON | JSON on stdin]', 'design-direction STORY (--choice LABEL --note DETAILS [--scope product|existing] | --carry) --story-hash HASH', 'design-mockups STORY --count N', 'design-ready STORY --design PATH --preview PATH [--needs-planning]', 'design-status STORY', 'quality STORY [--again|--recheck] [--roles LIST] [--approved]', 'changes STORY [--since approval|review]', 'submit-check REQUEST --from ROLE --review REPORT', 'quality-status REQUEST', 'compact-story STORY --summary PATH --approved', 'qa-interview STORY --answers JSON --story-hash HASH', 'qa-ready STORY --contract PATH', 'qa-status STORY', 'qa-result REQUEST --criterion ID --outcome pass|fail|blocked --evidence PATH', 'qa-amend STORY --approved --note REASON', 'activity ROLE', 'live ROLE', 'board [--watch] [--console]', 'board-state', 'diagnose', 'unlock --approved', 'restore-approved STORY --approved', 'withdraw STORY --approved --note REASON', 'verification-workspace REQUEST', 'focus-role ROLE', 'refactor-status', 'refactor-propose --summary PATH', 'refactor-approve ID --approved --proposal-hash HASH --baseline HASH', 'refactor-start ID', 'refactor-finish ID --summary PATH', 'refactor-changes ID [--since approval|review]', 'refactor-review ID --review PATH', 'refactor-fix ID --note TEXT', 'refactor-done ID', 'refactor-close ID --approved', 'unit-refactor STORY --message TEXT [--scope unit|story]', 'unit-return REQUEST --message TEXT'] };
  const root = fs.realpathSync(values.project ?? process.cwd());
  const [command, first, second] = positionals;
  const arities = { work: 2, 'work-next': 2, 'work-accept': 3, 'work-release': 3, 'work-done': 3, 'work-session': 2, 'work-session-close': 2, 'feedback-return': 2, 'plan-options': 2, 'plan-review-brief': 1, 'design-mockups': 2, reconcile: [1, 2], 'refactor-status': 1, 'refactor-propose': 1, 'refactor-approve': 2, 'refactor-start': 2, 'refactor-finish': 2, 'refactor-changes': 2, 'refactor-review': 2, 'refactor-fix': 2, 'refactor-done': 2, 'refactor-close': 2, 'unit-refactor': 2, 'unit-return': 2, board: 1, 'live-set': 2, 'context-set': 2, 'usage-record': 2, live: 2, 'board-state': 1, 'activity-append': 2, activity: 2, diagnose: 1, unlock: 1, 'restore-approved': 2, withdraw: 2, changes: 2, 'verification-workspace': 2, 'focus-role': 2, 'qa-interview': 2, 'qa-ready': 2, 'qa-status': 2, 'qa-result': 2, 'qa-amend': 2, 'compact-story': 2, quality: 2, 'submit-check': 2, 'quality-status': 2, 'design-direction': 2, 'design-ready': 2, 'design-status': 2, start: 1, run: 2, inbox: 2, send: 1, ack: 3, handoff: 2, checkpoint: 3, resume: 2, roles: [1, 2], status: 1, review: 2, 'cancel-review': 2, reply: 2, wait: 2, listen: 2, next: 2, tool: 2 };
  if (!arities[command] || !(Array.isArray(arities[command]) ? arities[command].includes(positionals.length) : positionals.length === arities[command])) throw new Error('Unknown command or wrong arguments; use --help.');
  if (signals && !INTERACTIVE.includes(command)) for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.once(signal, () => process.exit(128 + os.constants.signals[signal]));
  const timeout = values.timeout === undefined ? undefined : Number(values.timeout);
  if (timeout !== undefined && (!Number.isFinite(timeout) || timeout < 0)) throw new Error('Invalid timeout.');
  switch (command) {
    case 'work': return runtime.roleWork(root, first, { running: liveRoles(root) });
    case 'work-next': return runtime.nextWork(root, first, { owner: values.owner, explicit: values.explicit, running: liveRoles(root) });
    case 'work-accept': return runtime.acceptWork(root, first, second, values.token, values.owner);
    case 'work-release': return runtime.releaseWork(root, first, second, { owner: values.owner, state: values.state, note: values.note });
    case 'work-done': return runtime.finishDiscussion(root, first, second, values.owner);
    case 'work-session': return runtime.openWorkSession(root, first, { owner: values.owner, ...(values.pid === undefined ? {} : { pid: Number(values.pid) }) });
    case 'work-session-close': return runtime.closeWorkSession(root, first, values.owner);
    case 'feedback-return': return runtime.feedbackReturn(root, first);
    case 'reconcile': return runtime.reconcile(root);
    case 'activity-append': return runtime.appendActivity(root, first, values.message ?? '');
    case 'activity': return runtime.roleActivity(root, first);
    case 'board': await showBoard(root, { watch: values.watch, consoleMode: values.console }); return undefined;
    case 'live-set': return runtime.setLive(root, first, values.state, { tool: values.tool, at: values.at === undefined ? undefined : Number(values.at), source: 'pi' });
    case 'live': return runtime.liveState(root, first);
    case 'board-state': return boardState(root);
    case 'context-set': {
      if (values.percent === undefined || !values.percent.trim()) throw new Error('Context percent required.');
      return runtime.setContext(root, first, Number(values.percent), { at: values.at === undefined ? undefined : Number(values.at), source: 'pi' });
    }
    // Account usage from provider response headers; only the parsed percentages and reset times are stored.
    case 'usage-record': {
      if (first !== 'codex') throw new Error('Only codex usage is recorded from headers.');
      const usage = codexUsage(JSON.parse(values.headers ?? 'null'), values.at === undefined ? Date.now() : Number(values.at));
      return { recorded: usage ? recordUsage({ ...usage, source: 'headers' }) : false };
    }
    case 'refactor-status': return runtime.refactorStatus(root);
    case 'refactor-propose': return runtime.refactorPropose(root, values.summary);
    case 'refactor-approve': return runtime.refactorApprove(root, first, { approved: values.approved, proposalHash: values['proposal-hash'], baseline: values.baseline });
    case 'refactor-start': return runtime.refactorStart(root, first);
    case 'refactor-finish': return runtime.refactorFinish(root, first, values.summary);
    case 'refactor-changes': return runtime.refactorChanges(root, first, { since: values.since });
    case 'refactor-review': return runtime.refactorReview(root, first, values.review);
    case 'refactor-fix': return runtime.refactorFix(root, first, values.note);
    case 'refactor-done': return runtime.refactorDone(root, first);
    case 'refactor-close': return runtime.refactorClose(root, first, { approved: values.approved });
    // The user follows the work: focus moves to refactor on the request and back to the executor on the return.
    case 'unit-refactor': {
      if (!liveRoles(root).includes('refactor')) throw new Error('Refactor is not running; restart it or handle the change in the executor pane. No request saved.');
      const sent = runtime.unitRefactor(root, first, values.message, { scope: values.scope });
      try { focusRole(root, 'refactor'); } catch {}
      return sent;
    }
    case 'unit-return': {
      const sent = runtime.unitReturn(root, first, values.message);
      try { focusRole(root, 'executor'); } catch {}
      return sent;
    }
    case 'diagnose': return runtime.diagnose(root);
    case 'unlock': return runtime.unlock(root, { approved: values.approved });
    case 'restore-approved': return runtime.restoreApproved(root, first, { approved: values.approved });
    case 'withdraw': return runtime.withdraw(root, first, { approved: values.approved, note: values.note });
    case 'changes': return runtime.changes(root, first, { since: values.since });
    case 'verification-workspace': return runtime.verificationWorkspace(root, first);
    case 'focus-role': return { pane: focusRole(root, first) };
    case 'qa-interview': return runtime.qaInterview(root, first, JSON.parse(values.answers ?? 'null'), { expectedStoryHash: values['story-hash'] });
    // A browser criterion with no browser on this machine is said now, while the user is still planning with QA.
    case 'qa-ready': {
      const record = runtime.qaReady(root, first, values.contract);
      return record.browser && !findBrowser() ? { ...record, warning: NO_BROWSER } : record;
    }
    case 'qa-status': return { ready: runtime.qaStatus(root, first) };
    case 'qa-result': return runtime.qaResult(root, first, values.criterion, values.outcome, values.evidence);
    case 'qa-amend': return runtime.qaAmend(root, first, { approved: values.approved, note: values.note });
    case 'compact-story': return runtime.compactStory(root, first, { summary: values.summary, approved: values.approved, expectedSummaryHash: values['summary-hash'] });
    case 'design-direction': return runtime.designDirection(root, first, { choice: values.choice, note: values.note, expectedStoryHash: values['story-hash'], carry: values.carry, product: values.scope === 'product', existing: values.scope === 'existing' });
    case 'design-mockups': return runtime.designMockups(root, first, Number(values.count));
    case 'design-ready': return runtime.designReady(root, first, { design: values.design, preview: values.preview, needsPlanning: values['needs-planning'] });
    case 'design-status': return runtime.designStatus(root, first);
    case 'start': {
      if (values['refactor-prompt'] !== undefined) runtime.setRefactorPrompt(root, values['refactor-prompt']);
      const layout = values.roles === undefined && values.agents === undefined ? undefined
        : validateLayout({ roles: values.roles === undefined ? readLayout(root).roles : values.roles.split(','), agents: values.agents === undefined ? undefined : parseAgents(values.agents) });
      if (values.agents !== undefined) saveModels(root, values.agents, readLayout(root).agents);
      return start(root, { attach: values.attach, layout, interactive: Boolean(process.stdin.isTTY && process.stdout.isTTY), pickRoles: layout === undefined });
    }
    case 'run': runRole(root, first, values.agent); return undefined;
    case 'inbox': return runtime.inbox(root, first);
    case 'send': return { id: runtime.send(root, values.from, values.to, values.story, values.message) };
    case 'ack': { const acked = runtime.ack(root, first, second); return acked.closed ? { closed: acked.closed, id: second } : { archived: second }; }
    case 'handoff': {
      const live = liveRoles(root), required = readLayout(root).roles.filter(role => ['executor', 'reviewer', 'qa', 'refactor'].includes(role) || role === 'designer' && values.design !== undefined);
      const missing = required.filter(role => !live.includes(role));
      if (missing.length) throw new Error(`Selected roles are unavailable: ${missing.join(', ')}; restart them. No handoff saved.`);
      return { id: runtime.handoff(root, first, { approved: values.approved, expectedStoryHash: values['story-hash'], sender: values.from,
        design: values.design, preview: values.preview, expectedDesignHash: values['design-hash'], expectedPreviewHash: values['preview-hash'], expectedQaHash: values['qa-hash'] }) };
    }
    case 'checkpoint': return runtime.checkpoint(root, first, second, values.note ?? '', { approved: values.approved });
    case 'resume': return runtime.resume(root, first);
    // With a story, QA drops out when that story's story.md skips it (no pinned contract).
    case 'roles': {
      if (first !== undefined && !/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(first)) throw new Error('Invalid story ID.');
      const skip = runtime.qaSkipped(root, first), drop = roles => skip ? roles.filter(role => role !== 'qa') : roles;
      return { roles: drop(liveRoles(root)), selected: drop(readLayout(root).roles), ...(skip ? { qa_skipped: true } : {}) };
    }
    // The planner's next-step menu for both adapters; reading it grants nothing.
    case 'plan-options': {
      if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(first)) throw new Error('Invalid story ID.');
      const design = runtime.designStatus(root, first);
      const qaSkipped = runtime.qaSkipped(root, first), drop = roles => qaSkipped ? roles.filter(role => role !== 'qa') : roles;
      return planChoices({ story: first, refactor: runtime.resume(root, 'planner').refactor, design, ui: storyUi(fs.readFileSync(`${root}/.harness/stories/${first}/story.md`, 'utf8')),
        verification: { ready: runtime.qaStatus(root, first) }, roles: drop(liveRoles(root)), selected: drop(readLayout(root).roles), qaSkipped });
    }
    // The independent plan reviewer's instructions, the same text for the Pi extension and the Claude planner.
    case 'plan-review-brief': return { brief: PLAN_REVIEW_BRIEF };
    case 'status': return runtime.status(root);
    case 'quality': {
      const state = runtime.resume(root, 'executor');
      if (state.busy || state.action === 'blocked') throw new Error(`Cannot request quality checks: ${JSON.stringify(state)}`);
      if (state.story !== first) throw new Error('A different story is active; quality checks must name the active story.');
      if (state.request && ['reviewing', 'review_ready', 'review_decision'].includes(state.phase) && !values.again) {
        if (state.story !== first) throw new Error('A different story review is active.');
        if (!state.request.checks) return { id: runtime.requestReview(root, first), checks: ['reviewer'], pending: state.response ? [] : ['reviewer'] };
        const quality = runtime.qualityStatus(root, state.request.id);
        return { id: quality.request.id, checks: quality.checks, pending: quality.pending, ...(quality.recovery ? { recovery: quality.recovery } : {}) };
      }
      const live = liveRoles(root), selected = readLayout(root).roles;
      // A recheck goes to every approved correctness role unless --roles names the ones the fixes concern; a QA contract
      // always keeps QA. Advisory refactor participates only in the first round.
      const subset = values.roles === undefined ? null : values.roles.split(',');
      const approved = runtime.qualityParticipants(root, state.checkpoint ?? {}, { recheck: values.recheck });
      if (subset && values.recheck) {
        const unknown = subset.filter(role => !approved.includes(role));
        if (!subset.length || unknown.length) throw new Error(`--recheck --roles takes approved correctness roles only (${approved.join(', ') || 'none'}); not ${unknown.join(', ') || 'an empty list'}.`);
        if (state.checkpoint?.verification && !subset.includes('qa')) throw new Error('The QA contract needs a PASS on the corrected version; include qa in --roles.');
      } else if (subset && (!values.again || !subset.length || subset.some(role => !['reviewer', 'designer', 'qa', 'refactor'].includes(role)))) throw new Error('--roles needs --recheck or --again and a list of reviewer, designer, qa, refactor.');
      const required = subset && values.recheck ? approved.filter(role => subset.includes(role)) : approved;
      const checks = required.filter(role => !subset || subset.includes(role));
      if (state.checkpoint?.verification && (!checks.includes('qa') || !selected.includes('qa') || !live.includes('qa'))) throw new Error('Required QA role is unavailable; restart that role explicitly. Missing QA is not PASS.');
      const missing = required.filter(role => !selected.includes(role) || !live.includes(role));
      if (missing.length) throw new Error(`Approved quality roles are unavailable: ${missing.join(', ')}; restart them. Missing checks are not PASS.`);
      if (!checks.length) {
        if (required.length || state.checkpoint?.quality_roles === undefined) throw new Error('No selected quality-check role is running; start reviewer/QA or an approved-design designer.');
        return { id: null, checks: [], skipped: 'Independent quality roles not selected; executor verification is required, not independent QA PASS.' };
      }
      return { id: runtime.requestReview(root, first, { again: values.again || values.recheck, recheck: values.recheck, extra: values.approved, checks }), checks };
    }
    case 'submit-check': return runtime.submitCheck(root, first, values.from, values.review);
    case 'quality-status': return runtime.qualityStatus(root, first);
    case 'review': return { id: runtime.requestReview(root, first, { again: values.again, extra: values.approved }) };
    case 'cancel-review': return runtime.cancelReview(root, first, { approved: values.approved, note: values.note });
    case 'reply': {
      const response = runtime.replyReview(root, first, values.review, values.qa);
      return typeof response === 'string' ? { id: response } : response;
    }
    case 'wait': return runtime.waitReview(root, first, { timeout: timeout ?? 1800 });
    case 'listen': {
      runtime.registerWaiter(root, first);
      try { return await runtime.waitInbox(root, first, { timeout: timeout ?? 0 }); }
      finally { runtime.releaseWaiter(root, first); }
    }
    // Claude roles only: the delivery prompt and c2h_* tools that the Pi extension provides (see claude-role.mjs).
    case 'next': {
      const found = nextPrompt(root, first, { explicit: values.explicit, request: values.request ?? '' });
      return found.none ? `처리할 요청 없음 (${found.action}). ${found.workflow ? `${workflowLabel(found.workflow)}. ` : ''}${found.note}` : [`[c2h next] 역할 ${found.role}${found.story ? ` · 스토리 ${found.story}` : ''}${found.message_id ? ` · 메시지 ${found.message_id}` : ''}`, ...found.instructions].join('\n');
    }
    case 'tool': {
      let given = values.args;
      if (given === undefined && !process.stdin.isTTY) { try { given = fs.readFileSync(0, 'utf8'); } catch { /* no stdin: the tool takes no arguments */ } }
      return runTool(root, first, given?.trim() ? JSON.parse(given) : {});
    }
  }
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(undefined, { signals: true }).then(result => { if (result !== undefined) console.log(typeof result === 'string' ? result : JSON.stringify(result, null, 2)); })
    .catch(error => { console.error(`Error: ${error.message}`); process.exitCode = 1; });
}
