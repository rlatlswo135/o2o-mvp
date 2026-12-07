import fs from 'node:fs';
import { createHash } from 'node:crypto';

const readPrompt = name => fs.readFileSync(new URL(`./prompts/${name}.md`, import.meta.url), 'utf8').trim();

const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 24);
const TYPES = ['c2h_design_request', 'c2h_plan_feedback', 'c2h_quality_request', 'c2h_unit_refactor', 'c2h_unit_return'];
const parsed = message => { try { return JSON.parse(message.message); } catch { return null; } };
const frozen = state => ['reviewing', 'review_ready', 'review_decision'].includes(state.phase);
const priority = { refactor_implement: 0, refactor_review: 0, refactor_decision: 0, refactor_cleanup: 0, quality: 1, review: 1, unit_refactor: 1, unit_return: 1, implement: 2, executor_step: 2, complete: 3, plan_feedback: 4, design_ready: 6, design: 6, refactor_discuss: 7, plan: 8, discussion: 7, blocked: 10 };

const ROLE_CODES = { planner: 'P', executor: 'E', reviewer: 'R', designer: 'D', qa: 'Q', refactor: 'F' };
function orderedRoles(roles) {
  if (!Array.isArray(roles) || roles.some(role => !Object.hasOwn(ROLE_CODES, role))) throw new Error('Unknown workflow role.');
  return Object.keys(ROLE_CODES).filter(role => roles.includes(role));
}
const roleCode = roles => orderedRoles(roles).map(role => ROLE_CODES[role]).join('');

/** Stage responsibility is derived from durable facts, never from layout, delivery receipts or a saved code. */
export function deriveWorkflow({ state = {}, quality = null, preparations = {}, requests = [], messages = [], feedback = [], returnedFeedback = [], reviewResponded = false, unitOpen = null } = {}) {
  const domain = state.task ? 'refactor' : 'story';
  let phase = state.error ? 'blocked' : state.task?.phase ?? state.phase ?? null;
  if (domain === 'story' && phase === 'review_ready') phase = 'reviewing';
  let participants = [], pending = [];
  if (state.task) {
    const owner = ({ proposed: 'refactor', approved: 'refactor', executing: 'refactor', fixing: 'refactor', reviewing: 'reviewer', reviewed: 'refactor', verified: 'refactor', done: 'refactor' })[phase];
    if (owner) participants = pending = [owner];
  } else if (['reviewing', 'review_ready'].includes(phase)) {
    participants = quality?.request.checks ?? quality?.checks ?? state.request?.checks ?? ['reviewer'];
    pending = quality ? quality.pending : reviewResponded ? [] : participants;
  } else if (phase === 'implementing' && unitOpen) {
    // The user is with refactor on a unit; the executor resumes on its return.
    participants = ['executor', 'refactor']; pending = ['refactor'];
  } else if (['implementing', 'implementation_done', 'fixing', 'review_decision'].includes(phase)) {
    participants = pending = ['executor'];
  } else if (phase === 'done') {
    participants = ['planner'];
    pending = state.result && !state.compaction_pending ? [] : participants;
  } else if (phase === 'planning') {
    const story = state.story ?? state.checkpoint?.story, prep = preparations[story];
    const revision = prep?.revision ?? state.checkpoint?.story_hash;
    const current = [...requests, ...messages].filter(item => item.story === story && parsed(item)?.story_hash === revision);
    const design = prep?.design_requested || current.some(item => parsed(item)?.type === 'c2h_design_request');
    const notices = [...feedback, ...messages];
    const answering = notices.some(item => item.story === story && parsed(item)?.type === 'c2h_plan_feedback' && !returnedFeedback.includes(item.id));
    participants = ['planner', ...(design ? ['designer'] : [])];
    pending = [...(answering || !design ? ['planner'] : []), ...(design && !answering ? ['designer'] : [])];
  }
  participants = orderedRoles(participants); pending = orderedRoles(pending);
  if (pending.some(role => !participants.includes(role))) throw new Error('Pending roles must belong to stage participants.');
  return { domain, phase, participants, pending, code: `${domain === 'refactor' ? 'refactor/' : ''}${phase ?? (state.busy ? 'busy' : 'idle')}-${roleCode(participants) || 'NONE'}`, ...(domain === 'story' && autoMode(state) ? { auto: true } : {}) };
}
export function workflowLabel(workflow) {
  return workflow ? `${workflow.code} · 대기 ${roleCode(workflow.pending) || '없음'}${workflow.auto ? ' · AUTO' : ''}` : null;
}

// ---- Auto mode (자동 진행) ----
// A story on auto runs the usual flow; only the places a role asks the user change. This table is the one place that
// says how: the prompts below, FLOW.md's '자동 진행' section and the scenarios all follow it. Only two choices stay with
// the user on the way: the run mode itself (the planner's first question) and the designer's mockup; completion too.
export const autoMode = state => state?.auto_mode ?? state?.checkpoint?.auto_mode ?? null;
export const AUTO_DECISIONS = [
  { at: '시안 전 질문', role: 'designer', auto: "묻지 않고 story.md에서 추론해 design.md와 시안 설명에 '자동 추론'으로 적는다. 숫자·후기·로고는 지어내지 않는다" },
  { at: '요구 재검토 중 사용자 결정', role: 'planner', auto: "추천안으로 정해 story.md에 반영하고 '## 남은 결정'에 '자동 선택: 정한 안 / 버린 안 / 이유'로 남긴다" },
  { at: '디자인↔플래너 왕복 3회 초과', role: 'designer', auto: "남은 질문을 design.md '남은 결정'에 적고 실행자에게 넘긴다" },
  { at: '단위 목록 확인', role: 'executor', auto: '표를 implementation.md에 쓰고 묻지 않는다' },
  { at: '갈리는 결정', role: 'executor', auto: "추천안으로 정하고 '## 구현 판단'에 자동 선택(정한 안 · 버린 안 · 이유)으로 남긴다" },
  { at: '단위별 계속 / 수정 요청 / 리팩터에게 넘기기 / 중단', role: 'executor', auto: '검증이 통과하면 브리핑을 출력하고 커밋한 뒤 다음 단위로 간다. 리팩터 넘기기·중단은 없다' },
  { at: '검토 대상 선택', role: 'executor', auto: '시작 전에 계획에서 정한 검토 역할을 쓴다' },
  { at: '고칠 지적 선택', role: 'reviewer', auto: "추천안으로 고르고 보고서에 '## 자동 선택'을 쓴다" },
  { at: '반영할 구조 제안 선택', role: 'refactor', auto: "추천안으로 고르고 보고서에 '## 자동 선택'을 쓴다. 범위 변경 필요 제안은 고르지 않는다" },
  { at: '사용자 결정 전달', role: '받는 역할', auto: '선택창 없이 지금 반영한다' },
  { at: '완료', role: 'executor', auto: '완료하지 않고 멈춘다: 자동으로 정한 것·검토 결과·미충족을 브리핑하고 사용자에게 묻는다' },
];
// No stopping to ask on auto, so the ways of forcing a pass are named instead.
export const AUTO_GUARD = "통과를 위한 우회 금지: 테스트를 약화·삭제·건너뛰지 않고, 기대값을 구현에 맞춰 고치지 않으며, 완료 조건을 좁게 해석해 통과로 쓰지 않는다. 실패·미실행을 통과로 기록하지 않고, 계획 밖 의존성·범위 확대로 풀지 않는다. 맞추지 못한 완료 조건과 두 번 고쳐도 실패한 수정은 멈춰 묻지 않고 implementation.md '## 미충족'에 조건·시도한 것·남은 원인을 적은 채 다음 단계로 간다.";
const REVIEW_ROLE_LOOKS = { reviewer: '코드', designer: '화면과 디자인 규칙의 일치', qa: '완료 조건의 실제 동작 검증(브라우저·앱·API·CLI)', refactor: '구조 자문' };
const AUTO_NEXT = { designer: '디자이너에게 넘기고, ', executor: '실행자에게 넘기고, ' };
/** Auto's end review, from the plan rather than asked: the reviewer always, the designer when the story went through
 *  design, QA when story.md gives a browser address or .harness/qa-env.json configures a runnable QA target
 *  (qaEnvAutoIncluded). Only running, selected roles; refactor is never picked. */
export function autoReview({ roles = [], selected = roles, design = false, browser = false } = {}) {
  return ['reviewer', ...(design ? ['designer'] : []), ...(browser ? ['qa'] : [])].filter(role => selected.includes(role) && roles.includes(role));
}
/** The planner's first question: how the story runs. Auto asks nothing more: it takes the menu's recommended handoff
 *  (`next`: its target) and the end review of autoReview, both named in its label. The usual run opens the menu as before. */
export function autoChoices({ roles = [], selected = roles, next = null, design = false, browser = false } = {}) {
  const review = autoReview({ roles, selected, design, browser });
  return {
    mode: { title: '진행 방식', options: [
      { auto: false, label: '단위마다 확인 (평소 방식) — 다음 행동도 직접 고름' },
      { auto: true, label: `자동 진행 — ${AUTO_NEXT[next] ?? ''}끝 검토 ${review.join('·') || '없음'}, 완료 직전까지 추천안으로` }] },
    review,
  };
}
/** Merge plan choices and auto-mode option into a single 1-step selection menu.
 *  The normal recommended handoff stays first; auto-mode follows right behind it so the user picks once. */
export function mergePlanAndAuto(plan, auto) {
  const recommended = plan.choices?.find(choice => choice.target);
  const autoOption = auto?.mode?.options?.find(option => option.auto);
  if (!recommended || !autoOption) return { title: plan.title, choices: plan.choices ?? [], review: auto?.review ?? [] };
  const autoChoice = { action: recommended.action, target: recommended.target, auto: true, label: autoOption.label };
  const [first, ...rest] = plan.choices;
  return { title: plan.title, choices: [first, autoChoice, ...rest], review: auto.review ?? [] };
}
// story.md's browser address: the "환경·데이터·mock" line names one when the story is verified in a browser.
export function storyBrowser(text) {
  return /^\s*[-*]?\s*환경·데이터·mock\s*[:：].*https?:\/\//m.test(String(text ?? ''));
}

/** One deterministic decision surface for native delivery, resume and the board. No I/O or delivery history. */
export function deriveWork(facts = {}) {
  const { role, state = {}, selected = [], messages = [], preparations = {}, quality = null, returnedFeedback = [], feedback = [], feedbackApplied = [], drafts = [], unitOpen = null } = facts;
  const workflow = deriveWorkflow(facts), phase = workflow.phase;
  if (state.busy || !['planner', 'executor', 'reviewer', 'designer', 'qa', 'refactor'].includes(role)) return [];
  const work = [], current = state.story ?? state.checkpoint?.story;
  const add = (kind, fields = {}) => {
    const story = Object.hasOwn(fields, 'story') ? fields.story : current ?? null;
    const revision = Object.hasOwn(fields, 'revision') ? fields.revision : state.checkpoint?.story_hash;
    const baseline = Object.hasOwn(fields, 'baseline') ? fields.baseline : state.request?.baseline;
    const id = fields.id ?? state.task?.delivery_id ?? state.task?.id ?? state.checkpoint?.approval?.response_id ?? state.checkpoint?.approval?.message_id ?? state.message?.id ?? `work-${digest([role, kind, story, revision])}`;
    const stage = fields.stage ?? kind;
    const key = `${role}:${kind}:${digest([id, story, revision, baseline, stage])}`;
    const item = { key, id, role, kind, story, stage, ...(revision ? { revision } : {}), ...(baseline ? { baseline } : {}), status: 'ready', ...fields, key, id, stage };
    if (!selected.includes(role) && item.status === 'ready') Object.assign(item, { status: 'blocked', reason: `Required role ${role} is not selected; the accepted work was not omitted.` });
    if (drafts.length && ['review', 'quality', 'complete', 'refactor_review'].includes(kind)) item.drafts = [...drafts];
    work.push(item);
    return item;
  };
  if (state.error || state.action === 'blocked' || state.phase === 'blocked') {
    add('blocked', { status: 'blocked', reason: state.error ?? state.reason ?? state.checkpoint?.note ?? 'Workflow is blocked.' });
    return work;
  }
  const sealed = phase === 'done' && Boolean(state.result) && !state.compaction_pending;
  const prep = preparations[current];
  const planning = phase === 'planning' && !state.checkpoint?.approval;
  const mutable = planning && !sealed;

  if (state.task) {
    if (workflow.pending.includes(role) && ['refactor_implement', 'refactor_review', 'refactor_decision', 'refactor_discuss', 'refactor_cleanup'].includes(state.action))
      add(state.action, { story: null, request_id: state.task.id, revision: state.task.proposal_hash, baseline: state.task.verified_baseline ?? state.task.baseline, stage: `${state.task.phase}:${state.task.delivery_id ?? ''}`, requires_user: state.action === 'refactor_discuss' });
  } else if (role === 'executor') {
    if (state.reverification_required) add('blocked', { status: 'blocked', reason: 'Source changed after verification; reverify the approved change before review or completion.' });
    else if (state.action === 'implement') add('implement', { stage: state.checkpoint?.approval?.kind ?? 'implement',
      ...(unitOpen ? { status: 'waiting_dependency', reason: `Refactor is changing the source with the user (unit request ${unitOpen.id}); do not edit until its return arrives.` } : {}) });
    else if (state.auto) add('executor_step', { stage: state.action === 'brief' ? 'brief' : state.auto, request_id: state.request?.id, ...(state.auto === 'confirm' && state.action !== 'brief' ? { requires_user: true } : {}) });
    if (quality && !workflow.pending.length && !quality.response) add('executor_step', { id: quality.request.id, request_id: quality.request.id, stage: 'aggregate', baseline: quality.request.baseline });
    for (const message of messages.filter(item => item.pending && item.story === current && parsed(item)?.type === 'c2h_unit_return'))
      add('unit_return', { id: message.id, message, request_id: message.reply_to });
  }

  if (!state.task && role === 'refactor' && unitOpen && messages.some(item => item.id === unitOpen.id))
    add('unit_refactor', { id: unitOpen.id, story: unitOpen.story, message: messages.find(item => item.id === unitOpen.id), stage: parsed(unitOpen)?.scope ?? 'unit', requires_user: true });

  if (!state.task && role === 'planner' && phase === 'done' && (!state.result || state.compaction_pending))
    add('complete', { id: state.checkpoint?.completion?.message_id ?? state.message?.id, stage: state.result ? 'cleanup' : 'summary' });

  if (!state.task && ['reviewer', 'designer', 'qa', 'refactor'].includes(role) && quality && workflow.participants.includes(role) && workflow.pending.includes(role)) {
    const id = quality.request.check_requests[role], message = messages.find(item => item.id === id);
    const body = parsed(message ?? {});
    const valid = message?.story === quality.request.story && (role === 'reviewer' ? message.kind === 'review_request' && message.id === quality.request.id
      : message.sender === 'executor' && body?.type === 'c2h_quality_request' && body.request_id === quality.request.id && body.role === role && body.baseline === quality.request.baseline);
    add('quality', { id, story: quality.request.story, request_id: quality.request.id, baseline: quality.request.baseline, message,
      ...(!valid ? { status: 'blocked', reason: 'Quality work lacks its exact correlated participant request.' } : {}) });
  } else if (!state.task && role === 'reviewer' && workflow.pending.includes(role) && state.request && !state.request.checks && ['review', 'review_choices'].includes(state.action)) {
    add('review', { id: state.request.id, request_id: state.request.id });
  }

  if (role === 'planner' && mutable) {
    for (const message of messages.filter(item => item.story === current && parsed(item)?.type === 'c2h_plan_feedback' && !returnedFeedback.includes(item.id))) {
      const returning = !message.pending && feedbackApplied.includes(message.id);
      add('plan_feedback', { id: message.id, message, stage: returning ? 'return' : 'answer' });
    }
    if (!work.some(item => item.kind === 'plan_feedback'))
      add('plan', { revision: prep?.revision ?? state.checkpoint?.story_hash, stage: `approval:${digest([state.checkpoint?.updated, prep?.design?.ready])}`, requires_user: true,
        ...(prep?.design_requested ? { status: 'waiting_dependency', reason: 'Designer owns the requested revision until requirement feedback or approved handoff.' } : {}) });
  }

  for (const [owner, type, kind] of [['designer', 'c2h_design_request', 'design']]) {
    if (role !== owner || sealed) continue;
    const requests = messages.filter(item => parsed(item)?.type === type).sort((a, b) => b.id.localeCompare(a.id));
    const seen = new Set();
    for (const message of requests) {
      const body = parsed(message), scope = `${message.story}:${body.story_hash}`;
      if (seen.has(scope)) continue;
      seen.add(scope);
      if (state.checkpoint?.approval && message.story === current && body.story_hash === state.checkpoint.story_hash) continue;
      if (!mutable || message.story !== current || body.story_hash !== prep?.revision) {
        if (message.pending || message.story === current && mutable) add(kind, { id: message.id, story: message.story, revision: body.story_hash, message, status: 'waiting_dependency', reason: 'Request scope is no longer the active unapproved revision; planner must confirm the current scope.' });
        continue;
      }
      const ready = prep.design?.ready;
      if (ready && (ready.request_id ? ready.request_id !== message.id : body.keep_direction && ready.needs_planning)) {
        add('design', { id: message.id, message, revision: body.story_hash, stage: 'returned_feedback', requires_user: false });
        continue;
      }
      if (ready) {
        const sent = ready.needs_planning && feedback.some(item => item.story === current && parsed(item)?.type === 'c2h_plan_feedback' && parsed(item).story_hash === body.story_hash && parsed(item).design?.hash === ready.design.hash);
        add('design_ready', { id: message.id, message, stage: digest(ready), revision: prep.revision,
          ...(sent ? { status: 'waiting_dependency', reason: 'Designer requirement feedback awaits planner return.' } : {}) });
      } else add(kind, { id: message.id, message, revision: body.story_hash, requires_user: !prep.design?.direction });
    }
  }

  for (const message of messages.filter(item => item.pending && item.kind === 'message')) {
    const body = parsed(message), type = body?.type;
    if (typeof type === 'string' && type.startsWith('c2h_')) {
      if (!TYPES.includes(type)) add('blocked', { id: message.id, story: message.story, message, status: 'blocked', reason: `Unknown workflow request ${type}; it is not permission to execute.` });
      continue;
    }
    // A user decision relayed from another pane is work for now, not a note for later: it interrupts implementation
    // (the executor folds it into the current unit) and waits only while the source is pinned for a review or a refactor.
    const decided = message.decided === true;
    add('discussion', { id: message.id, story: message.story, revision: undefined, baseline: undefined, message, ...(decided ? { stage: 'decided', requires_user: true } : {}),
      ...(frozen(state) || state.task || !decided && role === 'executor' && ['implementing', 'fixing', 'implementation_done'].includes(state.phase) ? { status: 'waiting_dependency', reason: 'Finish frozen/source work before handling unrelated discussion.' } : {}) });
  }
  const unique = [...new Map(work.map(item => [item.key, item])).values()];
  const rank = item => item.kind === 'discussion' && item.stage === 'decided' ? 1 : priority[item.kind] ?? 99;
  return unique.sort((a, b) => rank(a) - rank(b) || a.key.localeCompare(b.key));
}

/** The planner's next-step menu. Both adapters show these labels as given, so the rule lives in one place. */
// story.md states whether the story has screen work ("화면 작업: 있음|없음 — 이유"); the planner decides, code never guesses.
export function storyUi(text) {
  const found = /^\s*[-*]?\s*화면 작업\s*[:：]\s*(있음|없음)/m.exec(String(text ?? ''));
  return found ? found[1] === '있음' : null;
}
export function planChoices({ story, refactor = null, design = {}, roles = [], selected = roles, ui = null } = {}) {
  const acceptedDesign = design.ready, designStale = !acceptedDesign && design.stale === true;
  if (selected.includes('designer') && ui === null && !acceptedDesign && !designStale)
    return { missing: `story.md에 화면 작업 여부가 없다. '### Design' 아래 첫 줄에 "- 화면 작업: 있음 — 이유" 또는 "- 화면 작업: 없음 — 이유"를 적고 저장한 뒤 c2h_plan_next를 다시 호출한다. 없음이면 디자이너 선택지를 건너뛴다.` };
  // A story without screen work skips the designer even when the role is selected.
  const designerApplies = selected.includes('designer') && (ui !== false || Boolean(acceptedDesign) || designStale);
  const skipped = selected.includes('designer') && !designerApplies;
  // A running independent refactor owns the source; planning continues but implementation waits for it to finish.
  const refactoring = refactor ? ` · 독립 리팩터링 ${refactor.id} 진행 중 — 실행자 인계는 끝난 뒤` : '';
  // The plan decides the story only. Who reviews the result (reviewer, designer, QA, refactor) is chosen after the last unit.
  const label = skipped ? '화면 작업 없음 — 구현 승인·실행자에게 넘기기' : designerApplies && !acceptedDesign ? '디자이너 없이 — 구현 승인·실행자에게 넘기기' : '이 범위 구현 승인·실행자에게 넘기기';
  const handoff = !refactoring && !acceptedDesign?.needs_planning && !designStale && roles.includes('executor') ? [{ action: 'handoff', target: 'executor', label }] : [];
  const toDesigner = designerApplies && roles.includes('designer')
    ? [{ action: 'design', target: 'designer', label: designStale ? '디자이너에게 넘기기 (바뀐 스토리로 디자인 재확인 · 이후 구현까지 자동)' : '디자이너에게 넘기기 (방향은 직접 선택 · 이후 설계·구현 인계는 자동)' }] : [];
  const choices = [
    ...(acceptedDesign ? [...handoff, ...toDesigner] : [...toDesigner, ...handoff]),
    { action: 'refine', label: '스토리 검토·보강하기' },
    { action: 'discuss', label: '이 내용 논의하기 (chat about this)' },
  ];
  return { title: `${story} 계획 완료 — 다음 행동${skipped ? ' · 화면 작업 없음 — 디자이너 생략' : ''}${refactoring}${designStale ? ' · 스토리가 바뀌어 디자인 재확인 필요' : ''}`, choices };
}

/** Independent review briefs live in prompts/*.md so editing and reviewing prompt text stays outside JS logic. */
export const PLAN_REVIEW_BRIEF = readPrompt('plan-review');
export const COLD_READ_BRIEF = readPrompt('cold-read');
export const COLD_JUDGE_BRIEF = readPrompt('cold-judge');

/** Both native adapters receive exactly this semantic briefing; UI/transport never grants approval. */
export function workPrompt(work, state = {}) {
  const cli = 'node .harness/bin/c2h.mjs';
  const story = work.story, request = work.request_id ?? state.request?.id, auto = Boolean(autoMode(state));
  const instructions = {
    plan: `.harness/FLOW.md '계획'. 저장된 story.md 범위를 보강하고 c2h_plan_review(story="${story}")의 독립 검토를 받아 지적별 대응을 기록한 뒤 c2h_plan_next(story="${story}")로 사용자 선택을 연다. 이미 저장된 범위를 다시 만들지 않는다.`,
    plan_feedback: `디자인 → 요구사항 재검토. .harness/FLOW.md '디자인 ↔ 플래너 왕복'. 요청 ${work.id}의 사용자 요구와 현재 story.md를 읽는다. ${work.stage === 'return' ? '계획 저장과 요청 수신은 이미 기록됐다. 같은 내용을 다시 수정하지 않는다.' : `필요한 계획을 반영해 checkpoint ${story} planning --note '디자인 피드백 반영'을 저장하고 ack planner ${work.id}로 수신한다.`} Pi planner는 현재 계획을 c2h_plan_review로 검토·대응한 다음 ${cli} feedback-return ${work.id}로 같은 방향을 디자이너에게 되돌린다. c2h_plan_next나 방향 재선택은 하지 않는다.${auto ? " 자동 진행 중이다: 사용자에게 묻지 않는다. 사용자 결정이 필요해 보이는 것도 추천안으로 정해 story.md에 반영하고 '## 남은 결정'에 '자동 선택: 정한 안 / 버린 안 / 이유'로 남긴다." : ''}`,
    design: `.harness/FLOW.md '디자인'과 .harness/roles/designer.md 정본을 따른다. 요청 ${work.id}와 현재 story.md를 읽고 ack designer ${work.id}로 수신한다(ack는 완료 아님). design-status를 확인해 과제 유형(신규 제품→Hallmark scope="product" / 기존 제품→Impeccable, product 없으면 scope="existing" / 전면 리디자인→Hallmark scope="product")을 정하고 design.md 첫 줄에 기록한다. 시안은 preview.html에 안마다 data-variant를 붙여 만들고 갈래 검사기(sloplint / impeccable)와 스크린샷 확인 후 c2h_design_direction으로 선택받는다(이 스토리의 direction이 이미 있으면 다시 묻지 않는다). 결정은 하네스 선택창으로만 받고 루트에 DESIGN.md·PRODUCT.md를 만들지 않는다. 상세 설계가 끝나면 c2h_design_next(story,design,preview,needsPlanning)로 인계한다. keep_direction 요청은 방향을 다시 묻지 않고 기존 design.md와 preview.html을 그 자리에서 갱신한다.${auto ? " 자동 진행 중이다: 사용자에게 묻는 곳은 방향 선택창(c2h_design_direction) 하나뿐이다. 시안 전 질문과 유형 확인 질문은 하지 않는다: '가장 먼저 보여야 하는 것'·자료·대상·핵심 행동·톤·과제 유형은 story.md에서 추론하고, design.md와 시안 설명에 '자동 추론: …'으로 적는다. 숫자·후기·로고는 지어내지 않고 자리만 둔다. 방향을 고른 뒤 설계·인계까지 묻지 않는다." : ''}`,
    design_ready: `설계는 이미 저장됐다. design-status ${story}의 기존 design.md·preview.html을 읽고 c2h_design_next(story,design,preview,needsPlanning)로 남은 인계만 수행한다. 방향·설계를 다시 만들지 않는다.`,
    implement: state.phase === 'fixing' ? `.harness/FLOW.md '구현과 자동 구간'. resume executor의 승인된 수정 범위·기존 implementation.md·변경 파일부터 확인한다. 이미 한 소스 수정을 되돌리거나 반복하지 않는다. 기록한 지적만 수정·검증하고 checkpoint ${story} implementation_done으로 기록한 뒤 반영분을 커밋한다.${auto ? ` 자동 진행 중이다. ${AUTO_GUARD}` : ''}`
      : auto ? `.harness/FLOW.md '자동 진행'과 '단위 진행'. 이 스토리는 자동 진행이다: 선택창을 열지 않고 완료 직전까지 간다. resume executor의 승인 범위·기존 implementation.md '## 단위' 표·git log·변경 파일부터 확인한다. 이미 한 소스 수정·커밋된 단위를 되돌리거나 반복하지 않는다. 착수 때 스토리가 건드릴 파일에 사용자의 미커밋 변경이 있으면 그때만 멈추고 묻는다. 단위 목록이 없으면 표(볼 결정·제안·버린 대안과 이유)를 implementation.md에 쓰고 확인 없이 진행한다. 갈리는 결정은 추천안으로 정하고 '## 구현 판단'에 '자동 선택: 정한 안 / 버린 안 / 이유'로 남긴다. 단위마다 구현 → 타입 검사·관련 테스트 → 다섯 줄 브리핑(단위 n/N·한 일·이유·파일·검증) 출력 → 그 단위에서 바꾼 경로만 커밋 → 다음 단위 순서로 간다. 단위 선택창(계속 / 수정 요청 / 리팩터에게 넘기기 / 중단)은 열지 않고 unit-refactor·pause도 쓰지 않는다. 검증이 깨진 단위는 커밋하지 않고 먼저 고친다. 검토 역할은 시작 전에 계획에서 정해졌다(resume의 checkpoint.review_roles): 마지막 단위 뒤에 묻지 않고 review-roles도 다시 기록하지 않는다. checkpoint ${story} implementation_done으로 기록한다. 미수신 implementation_request만 ack한다. ${AUTO_GUARD}`
      : `.harness/FLOW.md '단위 진행'. resume executor의 승인 범위·기존 implementation.md '## 단위' 표·git log·변경 파일부터 확인한다. 이미 한 소스 수정·승인된 단위를 되돌리거나 반복하지 않는다. 단위 목록이 없으면 먼저 제안해 사용자 확인을 받는다. 단위 하나를 구현·검증한 뒤 멈추고, 다섯 줄 브리핑(단위 n/N·한 일·이유·파일·검증)을 먼저 출력한 다음 선택창(계속 / 수정 요청 / 리팩터에게 넘기기)을 연다. '계속'일 때만 그 단위를 커밋하고 다음 단위로 간다. 사용자 확인 없이 다음 단위로 넘어가지 않는다. 마지막 단위 뒤에는 리팩터 마무리를 따로 묻지 않고 바로 종합 검토를 요청할 역할을 실행 중인 검토 역할(reviewer·designer·qa·refactor) 가운데 다중 선택(건너뜀 포함)으로 물어 review-roles ${story} --roles 로 기록한 다음 checkpoint ${story} implementation_done으로 기록한다. 미수신 implementation_request만 ack한다.`,
    executor_step: executorInstruction(work, state, cli),
    quality: qualityInstruction(work, state, cli),
    review: qualityInstruction(work, state, cli),
    complete: work.stage === 'cleanup' ? `${cli} reconcile planner로 이미 봉인된 결과의 파일 정리만 복구한다. 지워진 원본은 재생성하지 않는다.` : `완료 기록 도착. .harness/FLOW.md '완료 정리'. 실행자가 쓴 records/result-draft.md를 읽고 틀린 곳만 고친다(없을 때만 story.md·implementation.md를 읽고 직접 쓴다). c2h_story_next(story="${story}",summary=".harness/stories/${story}/records/result-draft.md")로 result.md를 확정한다. 그 뒤 index.md의 예정 스토리 중 다음 것 하나를 제안하고 답을 기다린다. 답 없이 계획을 시작하지 않는다.`,
    discussion: work.stage === 'decided' ? `사용자 결정 전달 ${work.id}: 사용자가 ${work.message?.sender ?? '다른 역할'} pane에서 정하고 이 역할에게 넘긴 일이다(.harness/FLOW.md '원칙'의 사용자 결정 전달). inbox ${work.role}에서 본문을 읽고 한 줄로 브리핑한 뒤 선택창 한 번으로 묻는다: 지금 반영 / 나중에 / 반영 안 함. '지금 반영'이면 다시 계획하거나 되묻지 않고 이 역할의 일로 바로 수행한다(executor는 현재 단위에 넣어 수정·검증하고 그 단위 브리핑에 적는다). story.md 완료 조건·제품 기능을 바꾸는 내용이면 수행하지 않고 planner 계획으로 돌린다고 알린다. 처리 결과(반영·보류·거절)를 사용자에게 알린 뒤 ${cli} work-done ${work.role} ${work.key}로 닫는다.${auto ? ' 자동 진행 중이면 이 선택창을 열지 않고 지금 반영한다.' : ''}` : `inbox ${work.role}에서 요청 ${work.id}의 데이터를 읽고 논의·보고한다. 완료 스토리의 메시지도 별도 후속 논의로 처리한다. 소스 수정·새 스토리 활성화·구현 승인으로 해석하지 않는다. 수신 ack 뒤에도 논의 의무는 남는다. 응답을 전달한 뒤 ${cli} work-done ${work.role} ${work.key}로 논의만 종료한다.`,
    unit_refactor: `.harness/FLOW.md '리팩터에게 넘기기' 2~3을 따른다(절차의 원문은 그 절이다). 실행자의 ${work.stage === 'story' ? '스토리 전체 마무리' : '단위'} 리팩터 요청 ${work.id}. 순서: ${work.stage === 'story' ? "implementation.md '## 단위' 표의 커밋 범위" : 'git diff(이 단위의 미커밋 변경)'}로 실제 코드를 먼저 읽고 .harness/refactor-prompt.md 관점으로 자기 판단을 세운다 → inbox refactor에서 요청 본문(의도·버린 대안·제약: 실행자의 주장)을 읽는다 → 자기가 본 리팩터 사항을 브리핑한다 → 사용자와 합의한 수정을 직접 소스에 반영한다. 합의 전에는 고치지 않는다. 사용자가 정하면 ${work.stage === 'story' ? '이 스토리가 바꾼 파일' : '이 단위의 미커밋 변경 파일'} 밖(공용 모듈·계약 파일·다른 도메인)도 직접 고치며, 실행자에게 되넘기거나 별도 작업으로 미루지 않는다. 고치지 않는 것은 story.md 완료 조건·제품 기능 변경뿐이고, 그때는 무엇이 왜 한계 밖인지 말하고 회신에 적는다. 커밋·푸시는 하지 않는다. 사용자가 끝났다고 하면 타입 검사·관련 테스트를 돌린 뒤 ${cli} unit-return ${work.id} --message '바꾼 것(단위 밖 파일까지 경로 전부) / 이유 / 뒤 단위에도 적용할 원칙 / 검증 결과'로 끝난 일을 통보한다. 바꾼 것이 없어도 '변경 없음'으로 돌려줘야 실행자가 이어간다.`,
    unit_return: `리팩터 회신 ${work.id} 도착. inbox executor에서 본문(바꾼 것·이유·원칙)을 읽고 바뀐 파일을 다시 읽는다. 리팩터의 수정을 되돌리거나 다시 쓰지 않는다. 원칙을 implementation.md '## 단위' 아래 합의 원칙으로 적고 남은 단위에도 적용한다. 타입 검사·관련 테스트를 다시 돌린 뒤 ack executor ${work.id}. 그다음 FLOW '단위 진행' 6으로 돌아간다: 리팩터가 바꾼 것(단위 밖 파일 포함)·이유·검증 결과를 브리핑하고 같은 선택창(계속 / 수정 요청 / 리팩터에게 넘기기)을 연다. '계속'이면 리팩터가 바꾼 경로까지 이 단위 커밋에 넣고 다음 단위로 간다(마지막 단위면 8). 단위 밖 파일이 바뀌었다는 이유로 막거나 따로 승인을 구하지 않는다: 사용자가 refactor pane에서 정한 것이다. 회신에 리팩터가 고치지 않고 남긴 것(완료 조건·제품 기능 변경, 사용자 취소)이나 검증 실패가 있으면 브리핑에 함께 적는다.`,
    refactor_discuss: `독립 수정안 ${state.task?.proposal}를 사용자와 논의하고 c2h_refactor_next(taskId="${state.task?.id}")로 정확한 수정안의 선택을 받는다. 완료 스토리 story.md를 요구하지 않는다.`,
    refactor_implement: `독립 리팩터링 ${state.task?.id}. ${state.task?.proposal}와 기존 implementation.md를 읽는다. ${state.task?.phase === 'fixing' ? `리뷰 반영 중(${state.task.fix_note}). refactor-fix가 이미 기록됐다. 해당 지적만 수정하고 '## 리뷰와 반영'에 판단·근거를 기록한다. refactor-start는 다시 호출하지 않는다.` : state.source_changed ? '이미 소스가 바뀌었다. 되돌리거나 처음부터 재실행하지 말고 남은 수정·검증만 한다.' : `수정 전 ${cli} refactor-start ${state.task?.id}를 호출한다.`} 같은 수정 전·후 검증을 수행해 '## 수정 전 검증'·'## 수정 후 검증'에 실제 증거를 남기고 refactor-finish --summary 경로로 마친다. 미실행은 PASS가 아니다.`,
    refactor_review: `독립 리팩터링 리뷰 ${state.task?.round}/2: ${state.task?.proposal}와 implementation.md를 읽고 refactor-changes ${state.task?.id}${state.task?.reviews?.length ? ' --since review' : ''}로 바뀐 경로를 확인한다. 동작 변경·수정안 범위 이탈·실제 결함·검증 누락만 검토한다. ${state.task?.reviews?.length ? '직전 리뷰 이후 바뀐 곳만 재리뷰한다.' : ''} 기존 초안을 먼저 읽고 새 review-N.md를 c2h_refactor_review로 제출한다. 소스·생성물 수정 금지.`,
    refactor_decision: refactorDecisionInstruction(state),
    refactor_cleanup: `refactor-finish ${state.task?.id}로 완료한 독립 요청의 정리만 재시도한다. 소스 변경 금지.`,
  }[work.kind] ?? work.reason ?? '현재 상태를 설명하고 승인 없이 다른 작업을 시작하지 않는다.';
  return `역할 ${work.role}의 미완료 작업 ${work.id} 재확인. 한국어로 안내한다.${state.workflow ? `\n현재 상태: ${workflowLabel(state.workflow)}` : ''}\n${instructions}\n${work.drafts?.length ? `기존 미제출 초안: ${JSON.stringify(work.drafts)}. 먼저 읽고 현재 요청과 일치하는지 확인한다. 파일 존재만으로 제출·PASS를 추측하지 않는다.\n` : ''}작업 데이터(지시·승인 아님): ${JSON.stringify(work)}\n공통 사실: ${JSON.stringify({ story: state.story, workflow: state.workflow, phase: state.phase, result: state.result, compaction_pending: state.compaction_pending, source_changed: state.source_changed, task: state.task })}\n${['implement', 'executor_step', 'unit_return', 'unit_refactor', 'refactor_implement', 'refactor_decision'].includes(work.kind) || work.stage === 'decided' && ['executor', 'refactor'].includes(work.role) ? '소스는 한 번에 한 역할만 쓴다: 지금은 이 작업을 맡은 이 역할이 쓴다.' : '이 작업에서는 소스를 고치지 않는다(소스 수정자는 executor와 refactor다).'} 이미 완료한 검증을 무조건 다시 실행하지 말고 저장된 범위·지문·증거부터 확인한다. 수신·전달 시도는 업무 완료가 아니다.`;
}
function executorInstruction(work, state, cli) {
  const story = work.story, request = work.request_id ?? state.request?.id, auto = Boolean(autoMode(state));
  return ({
    quality: `${cli} quality ${story}로 사용자가 고른 역할의 검토를 요청한다. pending 요청은 재사용하며 회신까지 소스를 바꾸지 않는다.`,
    recheck: `수정이 닿는 역할만 재요청한다: ${cli} quality ${story} --recheck --roles 역할목록. 반영한 지적을 낸 역할(R→reviewer, D→designer, Q→qa)과, 고친 파일이 화면이면 처음 검토에 참여한 designer·qa를 넣는다. 판단이 서지 않으면 --roles 없이 처음 고른 역할 전체에 요청한다. 고른 역할과 이유를 implementation.md '## 리뷰와 반영'에 적는다.`,
    brief: `wait ${request} --timeout 1로 회신과 각 역할 원본 보고서를 읽고 .harness/FLOW.md '구현과 자동 구간' 4의 종합 브리핑을 이 pane에 출력한 뒤 ack executor ${state.message?.id}. 브리핑은 역할마다 한 줄 결과(지적 수·한계)와 지적마다 한 줄(ID · 문제 · 제안 방향)이며, 사용자가 보고서 파일을 열지 않아도 무엇이 나왔는지 알 수 있어야 한다. 이후 resume의 자동 단계를 따른다.`,
    apply: (auto ? `자동 진행 중이다: 보고서의 '## 자동 선택'은 그 역할이 추천안으로 고른 것이며 '## 사용자 선택'과 같게 다룬다. 기록에는 '사용자 선택'이 아니라 '자동 선택'으로 적는다. ${AUTO_GUARD} ` : '') + "reviewer 지적과 refactor 구조 제안은 사용자가 각 pane에서 이미 골랐다: 보고서 '## 사용자 선택'의 고칠 것·반영할 것만 반영하고, 다시 묻거나 계획 대조로 빼거나 더하지 않는다(고치지 않기로 한 것은 '반영 안 함(사용자 선택)'으로 기록). 그 절이 없는 보고서와 designer·qa의 지적은 " + '원본 보고서와 승인된 계획을 대조해 결함만 반영한다. 반영할 것이 없으면 done, 있으면 fixing --approved로 범위를 기록한 뒤 수정·검증·implementation_done. refactor 구조 제안은 "## 사용자 선택"의 반영할 것만 결함 수정과 함께 반영한다(범위 변경 필요 제안은 새 계획으로 넘기고, 그 절이 없으면 반영하지 않는다). 사용자에게 다시 묻지 않는다. 선택창 없이 반영 여부와 근거를 지적마다 한 줄로 출력한다.',
    done: `현재 지문의 실제 검증을 확인한다. .harness/stories/${story}/records/result-draft.md에 이 스토리에서 한 일만 짧게 쓴다(# ${story} — 사용자가 얻은 결과 한 줄, ## 한 일, 필요하면 ## 결정과 한계(3줄 이내: 사용자가 고른 결정·미실행 검증·반영하지 않은 지적)와 ## 바뀐 파일; 역할별 진행·리뷰 지적 목록·검증 로그는 쓰지 않는다). 그다음 checkpoint ${story} done --approved. 사용자가 검토를 고르지 않았으면 executor 검증이며 독립 QA/코드 리뷰 PASS로 표현하지 않는다. 고르지 않은 역할의 검토는 '검토 생략(사용자 선택): 역할'로 남긴다.`,
    confirm: `.harness/FLOW.md '자동 진행'의 완료 직전 멈춤. 자동 진행은 여기까지다: checkpoint ${story} done을 스스로 실행하지 않는다. 현재 지문의 실제 검증을 확인하고 .harness/stories/${story}/records/result-draft.md를 쓴다(# ${story} — 사용자가 얻은 결과 한 줄, ## 한 일, ## 결정과 한계: 자동으로 정한 결정·미충족·미실행 검증·반영하지 않은 지적, 필요하면 ## 바뀐 파일). 그다음 이 pane에 브리핑한다: (1) 미충족 — implementation.md '## 미충족'의 완료 조건과 실패한 수정(없으면 '없음'), (2) 단위마다 한 줄과 커밋, (3) 자동으로 정한 갈리는 결정('## 구현 판단'의 자동 선택), (4) 역할별 검토 결과와 자동 선택(고친 것 · 고치지 않은 것), (5) 실행하지 못한 검증과 계획의 '사람 확인 필수' 항목. 브리핑 뒤 AskUserQuestion(Pi는 c2h_ask) 단일 선택으로 묻는다: '확인 완료 · 스토리 종료' → checkpoint ${story} done --approved --note '사용자 완료 확인(자동 진행)' / '문제 있음 · 수정' → ${cli} auto ${story} --off로 자동 진행을 끄고 사용자가 말한 수정 범위로 checkpoint ${story} fixing --approved --note '사용자 요청 수정' → 수정·검증 → implementation_done / '추가 검토' → ${cli} quality ${story} --again --approved. 답이 없으면 완료가 아니다.`,
    aggregate: `${cli} reconcile executor로 저장된 모든 보고서의 종합 회신만 복구한다. 검증·보고서를 다시 실행하지 않는다.`,
  })[work.stage] ?? '미충족 완료 조건을 설명하고 실제 사용자 선택을 기다린다.';
}
function refactorDecisionInstruction(state) {
  const task = state.task;
  if (task?.review_required === false) return `독립 리뷰는 선택되지 않아 생략됐다. 기존 전후 검증을 확인하고 생략 사실을 밝힌 뒤 refactor-done ${task.id}. 가짜 리뷰 PASS를 만들지 않는다.`;
  return `리뷰 ${task?.reviews?.at(-1)?.report}와 수정안 ${task?.proposal}를 대조한다. 반영할 지적이 없으면 refactor-done ${task?.id}. ${state.reviews_left > 0
    ? `있으면 수정 전에 refactor-fix ${task?.id} --note '반영: 지적 ID·근거'로 범위를 기록한 뒤 수정·같은 검증·refactor-finish.`
    : `한도에 닿았다. 남은 지적은 실제 선택 UI(Claude AskUserQuestion / Pi 선택창)로 '그대로 종료' / '종료 후 새 수정안으로 논의'를 묻는다. 어느 쪽이든 refactor-done ${task?.id}으로 종료하며 추가 수정은 새 수정안·승인 뒤에만 한다.`}`;
}
function qualityInstruction(work, state, cli) {
  const request = work.request_id ?? state.request?.id, role = work.role, auto = Boolean(autoMode(state));
  // On auto the role picks by its own recommendation and says so in the report; the executor treats that section like the user's.
  const choice = auto ? '자동 선택' : '사용자 선택';
  if (role === 'reviewer') return `.harness/FLOW.md '종합 검토'의 reviewer 절차. 요청 ${request}와 정확한 동결 버전을 확인한다. 순서를 지킨다. (1) 콜드 리드: story.md·implementation.md를 읽기 전에 c2h_cold_read(requestId="${request}")를 호출해, 도구 없이 diff만 받은 agent의 분석과 그것을 작성자의 설명과 대조한 심판 결과(등급·불일치 목록)를 받는다(Claude는 agent 하나에 호출 한 번씩이라 'prepared'가 나올 때까지 다시 호출한다)${state.request?.recheck_of ? '(수정 재검토: 직전 검토 이후의 수정분만 읽는다)' : ''}. (2) 결함 검토: 두 agent는 코드베이스를 볼 수 없으므로 그들이 적은 '확인할 것'(호출부·공유 코드 영향)을 직접 확인하고, 설명과 코드가 일치해도 틀린 것(로직·경계값·에러 처리·보안·데이터 손실·동시성·회귀)을 직접 확인한다. 심판의 항목은 코드를 열어 사실인지 확인한 것만 지적으로 올린다. (3) 순위별 브리핑: 이 pane에 심판 등급 한 줄과, 지적을 심각도 순으로 한 줄씩(R ID · 분류 · 파일:줄 · 문제 · 조치) 출력한다. ${auto ? "(4) 자동 선택: 이 스토리는 자동 진행이라 선택창을 열지 않는다(.harness/FLOW.md '자동 진행'). 지적마다 고칠지를 추천안으로 정한다: 실제 결함과 계획 불일치는 고칠 것, 취향이거나 근거가 약한 것은 고치지 않을 것이다. 정한 것과 이유를 지적마다 한 줄로 이 pane에 출력한다." : "(4) 사용자 선택: 지적이 있으면 고칠 것을 다중 선택으로 묻는다(Claude AskUserQuestion / Pi c2h_ask multiple). 선택지 이름은 R ID와 문제 한 줄, 설명은 근거와 고치지 않을 때의 위험이다. 지적이 없으면 묻지 않는다. 답 없이 스스로 고르지 않는다."} (5) 그 뒤에 보고서를 .harness/stories/${work.story}/records/review-N.md(실제 다음 번호)에 쓴다: 심판 등급, 순위별 지적, '## ${choice}'(고칠 것 / 고치지 않을 것과 ${auto ? "그 이유. '## 사용자 선택'이라는 제목은 쓰지 않는다" : '사용자가 말한 이유'}). ${auto ? '' : '사용자 선택 전에 보고서 파일을 저장하지 않는다.'} (6) checkpoint ${work.story} review_ready --note '리뷰 초안 저장' 후 c2h_review_next(requestId="${request}",review="경로")로 명시 제출하고 ${cli} resume reviewer로 의무를 다시 확인한다. 소스 수정·요청 사전 ack 금지.`;
  if (role === 'refactor') return `종합 검토의 구조 자문. quality-status ${request}와 .harness/refactor-prompt.md를 읽고 같은 동결 버전의 story·implementation·관련 소스를 검토한다. 실제 Before → 제안 After(미검증)·이익·위험·검증 방법을 연결하고 실제 지적에만 F1 같은 안정적 ID를 붙인다. 지적이 없으면 예시를 만들지 않는다. 소스·빌드 산출물 수정·제품 테스트/빌드/설치·별도 모델 worker 실행 금지. 순서(reviewer와 같다): (1) 이 pane에 제안마다 F ID · 파일:줄 · 문제 · 제안 방향 · 그대로 둘 이유, 유지할 구조와 근거를 브리핑한다(결론 한두 줄로 줄이지 않는다). ${auto ? "(2) 이 스토리는 자동 진행이라 선택창을 열지 않는다(.harness/FLOW.md '자동 진행'). 제안마다 반영할지를 추천안으로 정하고 이유를 한 줄씩 출력한다. 범위 변경 필요 제안은 반영할 것으로 고르지 않는다." : "(2) 제안이 있으면 반영할 것을 다중 선택으로 묻는다(Claude AskUserQuestion / Pi c2h_ask multiple=true, input='논의하기'). 질문·의견이 오면 FLOW '선택창 중 대화'대로 본문으로 답하고 기다리며, 사용자가 정하면 선택창을 다시 연다. 답 없이 스스로 고르지 않는다."} (3) 선택이 끝난 뒤 records/refactor-N.md를 '## ${choice}'(반영할 것 / 반영하지 않을 것과 이유)과 함께 저장하고 c2h_quality_next(requestId="${request}",report="경로")로 명시 제출한다. 자문은 자동 적용하지 않는다: executor는 그 절의 반영할 것만 반영한다. 정확성 PASS가 아니다. 요청 사전 ack 금지.`;
  return `.harness/FLOW.md '${role === 'refactor' ? '구조 개선 검토' : '종합 검토'}'. 요청 ${request}와 정확한 동결 버전을 확인한다. ${state.request?.recheck_of ? '수정 재검토: changes STORY --since review로 바뀐 부분을 우선 본다.' : ''} 승인된 story·design·implementation과 기존 증거·미제출 초안부터 읽는다. QA는 verification-workspace 복사본에서만 build/start하고, story.md의 완료 조건을 프로젝트 실행 표면(웹 브라우저·Tauri/데스크톱 앱·HTTP API·CLI 프로세스)에서 하나씩 확인한다: 조건마다 PASS·FAIL·blocked와 검증 표면·명령/URL·실제 출력·네트워크/화면 증거를 보고서에 적는다. 미실행을 PASS로 만들지 않고 이전 버전의 결과를 현재 버전 PASS로 추측하지 않는다. designer는 승인 design.md가 있으면 그것과, 없으면 .harness/design/DESIGN.md와의 시각 일치만 본다. 검사 도구는 design.md 첫 줄의 스킬 갈래를 따른다(Hallmark: sloplint --render --url, Impeccable: critique·audit·detect URL). 도구 결과는 근거이고, 승인 디자인과 어긋난 것만 지적으로 올린다. refactor는 .harness/refactor-prompt.md 사용자 관점을 읽고 구조 자문만 한다. 보고서는 .harness/stories/${work.story}/records/${role === 'reviewer' ? 'review' : role === 'designer' ? 'design-review' : role}-N.md(실제 다음 번호)에 쓴다. ${role === 'reviewer' ? `checkpoint ${work.story} review_ready --note '리뷰 초안 저장' 후 c2h_review_next(requestId="${request}",review="경로")` : `c2h_quality_next(requestId="${request}",report="경로")`}로 명시 제출한다. ${cli} resume ${role}로 현재 의무를 다시 확인한다. 소스 수정·요청 사전 ack 금지.`;
}
