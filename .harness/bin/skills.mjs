// Unified skill registry for role-scoped external agent skills.
// - designer: Hallmark (new direction / redesign) + Impeccable (existing design refinement)
// - executor: Google Modern Web Guidance (web projects only by default, progressive-disclosure SKILL.md)
// - qa: TestDino Playwright Skill (web / Tauri / desktop UI projects by default, QA-scoped payload only)
// All skills are version-pinned so a harness version reproduces the same guidance across machines.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

export const DESIGN_SKILLS = Object.freeze({
  hallmark: Object.freeze({ repo: 'Nutlope/hallmark', ref: '04977e15f3dfd6ee4b74c887dac3eb52665d6c92', dir: 'skills/hallmark', payload: ['SKILL.md', 'LICENSE', 'references', 'scripts', 'agents'] }),
  impeccable: Object.freeze({ version: '4.13.0' }),
});

export const WEB_GUIDANCE_SKILL = Object.freeze({
  name: 'modern-web-guidance',
  package: 'modern-web-guidance',
  repo: 'GoogleChrome/modern-web-guidance',
  version: '1.0.3',
  dir: 'skills/modern-web-guidance',
});

export const QA_SKILLS = Object.freeze({
  'playwright-skill': Object.freeze({
    name: 'playwright-skill',
    repo: 'testdino-hq/playwright-skill',
    ref: '301af1e4f068147251832e9c8c85935c1a23d46a',
    dir: '.',
    // Exclude pom/ci/migration/frontend: QA verifies frozen copies and never authors project test suites.
    payload: ['SKILL.md', 'LICENSE', 'core', 'playwright-cli', 'qa'],
  }),
});

export const SKILL_REGISTRY = Object.freeze({
  hallmark: { role: 'designer', kind: 'github-archive', ...DESIGN_SKILLS.hallmark },
  impeccable: { role: 'designer', kind: 'impeccable-cli', ...DESIGN_SKILLS.impeccable },
  'modern-web-guidance': { role: 'executor', kind: 'npm-skill-pack', webOnly: true, ...WEB_GUIDANCE_SKILL },
  'playwright-skill': { role: 'qa', kind: 'github-archive', browserOnly: true, ...QA_SKILLS['playwright-skill'] },
});

const SKILL_FOLDER = { claude: '.claude/skills', pi: '.pi/skills' };
const DESIGN_RECORD = '.harness/design-skills.json';
const WEB_RECORD = '.harness/web-skills.json';
const QA_RECORD = '.harness/qa-skills.json';

const DESIGN_EXCLUDE = ['/.claude/skills/hallmark/', '/.claude/skills/impeccable/', '/.claude/agents/impeccable-*.md', '/.pi/skills/hallmark/', '/.pi/skills/impeccable/'];
const DESIGN_MARK = '# c2kim harness design skills';

const WEB_EXCLUDE = ['/.claude/skills/modern-web-guidance/', '/.pi/skills/modern-web-guidance/'];
const WEB_MARK = '# c2kim harness web skills';

const QA_EXCLUDE = ['/.claude/skills/playwright-skill/', '/.pi/skills/playwright-skill/'];
const QA_MARK = '# c2kim harness qa skills';

const WEB_DEPS = new Set([
  'react', 'react-dom', 'next', 'vue', 'nuxt', 'svelte', '@sveltejs/kit', 'astro', 'solid-js', 'vite',
  '@angular/core', 'tailwindcss', 'webpack', 'parcel', 'remix', '@remix-run/react', 'lit', 'preact',
  'qwik', '@builder.io/qwik', 'gatsby', 'ember-source', 'htmx.org',
]);

const WEB_FILES = [
  'index.html', 'public/index.html', 'src/index.html',
  'vite.config.js', 'vite.config.ts', 'vite.config.mjs',
  'next.config.js', 'next.config.ts', 'next.config.mjs',
  'nuxt.config.ts', 'nuxt.config.js', 'svelte.config.js',
  'astro.config.mjs', 'astro.config.ts', 'angular.json',
  'tailwind.config.js', 'tailwind.config.ts',
];

const TAURI_DEPS = new Set(['@tauri-apps/api', '@tauri-apps/cli', '@tauri-apps/plugin-shell', '@tauri-apps/plugin-fs']);
const TAURI_FILES = ['src-tauri/tauri.conf.json', 'tauri.conf.json', 'src-tauri/Cargo.toml'];
const ELECTRON_DEPS = new Set(['electron', 'electron-builder', '@electron-forge/cli', '@electron-forge/core']);
const API_DEPS = new Set(['express', 'fastify', 'koa', 'hono', '@nestjs/core', '@hapi/hapi', '@apollo/server', 'graphql-yoga', 'elysia']);

function readSmallText(file, limit = 65536) {
  try {
    if (!fs.existsSync(file) || !fs.statSync(file).isFile()) return '';
    return fs.readFileSync(file, 'utf8').slice(0, limit);
  } catch { return ''; }
}

function readRecord(root, relative) {
  try {
    const record = JSON.parse(fs.readFileSync(path.join(root, relative), 'utf8'));
    return record && typeof record === 'object' ? record : null;
  } catch { return null; }
}

function run(command, args, options) {
  const result = spawnSync(command, args, { encoding: 'utf8', timeout: 300000, ...options });
  if (result.error || result.status !== 0) {
    throw new Error(`${command} ${args[0] ?? ''} failed: ${(result.error?.message ?? result.stderr ?? '').trim().split('\n').at(-1) || `exit ${result.status}`}`);
  }
  return result;
}

function copyTree(source, target) {
  fs.mkdirSync(target, { recursive: true });
  for (const entry of fs.readdirSync(source, { withFileTypes: true })) {
    if (entry.isSymbolicLink() || ['.DS_Store', 'node_modules', '.hallmark', '.git'].includes(entry.name)) continue;
    const from = path.join(source, entry.name), to = path.join(target, entry.name);
    if (entry.isDirectory()) copyTree(from, to); else fs.copyFileSync(from, to);
  }
}

function exclude(root, mark, entries) {
  const file = path.join(root, '.git', 'info', 'exclude');
  if (!fs.existsSync(path.join(root, '.git')) || !fs.statSync(path.join(root, '.git')).isDirectory()) return;
  const current = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  if (current.includes(mark)) return;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${current}${current && !current.endsWith('\n') ? '\n' : ''}${mark}\n${entries.join('\n')}\n`);
}

// ---- Project type detection for environment-scoped skills and QA targets ----
export function detectProjectTargets(root) {
  let pkg = null;
  let depNames = [];
  const pkgPath = path.join(root, 'package.json');
  if (fs.existsSync(pkgPath)) {
    try {
      pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
      const deps = { ...(pkg.dependencies ?? {}), ...(pkg.devDependencies ?? {}), ...(pkg.peerDependencies ?? {}) };
      depNames = Object.keys(deps);
    } catch { /* unreadable package.json falls through to file signals */ }
  }

  const reasons = {};

  // Web frontend surface
  const matchedWeb = depNames.filter(name => WEB_DEPS.has(name));
  const webFile = WEB_FILES.find(rel => fs.existsSync(path.join(root, rel)));
  const web = Boolean(matchedWeb.length || webFile);
  if (matchedWeb.length) reasons.web = `package.json (${matchedWeb.slice(0, 3).join(', ')})`;
  else if (webFile) reasons.web = webFile;

  // Tauri / desktop surface
  const tauriFile = TAURI_FILES.find(rel => fs.existsSync(path.join(root, rel)));
  const matchedTauri = depNames.filter(name => TAURI_DEPS.has(name));
  const tauri = Boolean(tauriFile || matchedTauri.length);
  if (tauriFile) reasons.tauri = tauriFile;
  else if (matchedTauri.length) reasons.tauri = `package.json (${matchedTauri.slice(0, 3).join(', ')})`;

  const matchedElectron = depNames.filter(name => ELECTRON_DEPS.has(name));
  const desktop = Boolean(tauri || matchedElectron.length);
  if (!tauri && matchedElectron.length) reasons.desktop = `package.json (${matchedElectron.slice(0, 3).join(', ')})`;

  // HTTP API / backend surface
  const matchedApi = depNames.filter(name => API_DEPS.has(name));
  const cargoText = readSmallText(path.join(root, 'Cargo.toml'));
  const pyText = readSmallText(path.join(root, 'pyproject.toml')) || readSmallText(path.join(root, 'requirements.txt'));
  const goText = readSmallText(path.join(root, 'go.mod'));
  let api = false;
  if (matchedApi.length) { api = true; reasons.api = `package.json (${matchedApi.slice(0, 3).join(', ')})`; }
  else if (/\b(axum|actix-web|rocket|warp)\b/.test(cargoText)) { api = true; reasons.api = 'Cargo.toml'; }
  else if (/\b(fastapi|flask|django|starlette)\b/i.test(pyText)) { api = true; reasons.api = fs.existsSync(path.join(root, 'pyproject.toml')) ? 'pyproject.toml' : 'requirements.txt'; }
  else if (/(gin-gonic\/gin|labstack\/echo|gofiber\/fiber)/.test(goText)) { api = true; reasons.api = 'go.mod'; }

  // CLI binary / command surface
  const hasPkgBin = Boolean(pkg && (typeof pkg.bin === 'string' && pkg.bin.trim() || pkg.bin && typeof pkg.bin === 'object' && Object.keys(pkg.bin).length));
  const hasCargoBin = Boolean(cargoText && !tauri && (/\[\[bin\]\]/.test(cargoText) || fs.existsSync(path.join(root, 'src/main.rs'))));
  const hasPyCli = /\[(project\.scripts|tool\.poetry\.scripts)\]/.test(pyText);
  const cli = Boolean(hasPkgBin || hasCargoBin || hasPyCli);
  if (hasPkgBin) reasons.cli = 'package.json (bin)';
  else if (hasCargoBin) reasons.cli = 'Cargo.toml (bin)';
  else if (hasPyCli) reasons.cli = 'pyproject.toml (scripts)';

  const targets = [
    ...(tauri ? ['tauri'] : desktop ? ['desktop'] : []),
    ...(web ? ['web'] : []),
    ...(api ? ['api'] : []),
    ...(cli ? ['cli'] : []),
  ];
  if (!targets.length) targets.push('generic');

  return {
    targets,
    primary: targets[0],
    browser: Boolean(web || desktop),
    web,
    tauri,
    desktop,
    api,
    cli,
    reasons,
  };
}

export function isWebProject(root) {
  const detected = detectProjectTargets(root);
  return detected.web
    ? { web: true, reason: detected.reasons.web }
    : { web: false, reason: 'no web framework or HTML/bundler entry detected' };
}

// ---- Installers per strategy ----
function installHallmark(root, agent, env) {
  const spec = DESIGN_SKILLS.hallmark;
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'c2h-hallmark-'));
  try {
    let checkout = env.C2H_HALLMARK_SOURCE;
    if (!checkout) {
      const archive = path.join(scratch, 'hallmark.tgz'), unpacked = path.join(scratch, 'src');
      run('curl', ['-fsSL', '--max-time', '180', '-o', archive, `https://codeload.github.com/${spec.repo}/tar.gz/${spec.ref}`], { env });
      fs.mkdirSync(unpacked);
      run('tar', ['-xzf', archive, '-C', unpacked], { env });
      const [top] = fs.readdirSync(unpacked);
      checkout = path.join(unpacked, top);
    }
    const skill = path.join(checkout, spec.dir);
    if (!fs.existsSync(path.join(skill, 'SKILL.md'))) throw new Error(`Hallmark skill not found in ${checkout}`);
    const target = path.join(root, SKILL_FOLDER[agent], 'hallmark'), staged = `${target}.c2h-install`;
    fs.rmSync(staged, { recursive: true, force: true });
    for (const item of spec.payload) {
      const from = path.join(skill, item);
      if (!fs.existsSync(from)) continue;
      if (fs.statSync(from).isDirectory()) copyTree(from, path.join(staged, item));
      else { fs.mkdirSync(staged, { recursive: true }); fs.copyFileSync(from, path.join(staged, item)); }
    }
    fs.rmSync(target, { recursive: true, force: true });
    fs.renameSync(staged, target);
  } finally { fs.rmSync(scratch, { recursive: true, force: true }); }
}

function installImpeccable(root, agent, env) {
  const staging = fs.mkdtempSync(path.join(os.tmpdir(), 'c2h-impeccable-'));
  try {
    run('npx', ['-y', `impeccable@${DESIGN_SKILLS.impeccable.version}`, 'install', '--yes', `--providers=${agent}`, '--scope=project', '--no-hooks', '--force'], { cwd: staging, env });
    const base = path.dirname(SKILL_FOLDER[agent]), built = path.join(staging, base);
    if (!fs.existsSync(path.join(staging, SKILL_FOLDER[agent], 'impeccable', 'SKILL.md'))) throw new Error('Impeccable installer finished without a skill folder.');
    fs.rmSync(path.join(root, SKILL_FOLDER[agent], 'impeccable'), { recursive: true, force: true });
    copyTree(built, path.join(root, base));
  } finally { fs.rmSync(staging, { recursive: true, force: true }); }
}

function installModernWebGuidance(root, agent, env) {
  const spec = WEB_GUIDANCE_SKILL;
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'c2h-web-guidance-'));
  try {
    let sourceDir;
    if (env.C2H_WEB_GUIDANCE_SOURCE) {
      const direct = env.C2H_WEB_GUIDANCE_SOURCE;
      sourceDir = fs.existsSync(path.join(direct, 'SKILL.md')) ? direct : path.join(direct, spec.dir);
    } else {
      // Non-interactive pinned download via npm pack: works identically for both Claude and Pi without mutating project config.
      const packed = run('npm', ['pack', `${spec.package}@${spec.version}`, '--silent'], { cwd: scratch, env });
      const tgz = packed.stdout.trim().split('\n').at(-1);
      if (!tgz || !fs.existsSync(path.join(scratch, tgz))) throw new Error(`npm pack did not produce a tarball for ${spec.package}@${spec.version}.`);
      const unpacked = path.join(scratch, 'unpacked');
      fs.mkdirSync(unpacked);
      run('tar', ['-xzf', path.join(scratch, tgz), '-C', unpacked], { env });
      sourceDir = path.join(unpacked, 'package', spec.dir);
    }
    if (!fs.existsSync(path.join(sourceDir, 'SKILL.md'))) throw new Error(`Modern Web Guidance skill not found in ${sourceDir}`);
    const target = path.join(root, SKILL_FOLDER[agent], spec.name), staged = `${target}.c2h-install`;
    fs.rmSync(staged, { recursive: true, force: true });
    copyTree(sourceDir, staged);
    fs.rmSync(target, { recursive: true, force: true });
    fs.renameSync(staged, target);
  } finally { fs.rmSync(scratch, { recursive: true, force: true }); }
}

function installPlaywrightSkill(root, agent, env) {
  const spec = QA_SKILLS['playwright-skill'];
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'c2h-playwright-skill-'));
  try {
    let checkout = env.C2H_PLAYWRIGHT_SKILL_SOURCE;
    if (!checkout) {
      const archive = path.join(scratch, 'playwright-skill.tgz'), unpacked = path.join(scratch, 'src');
      run('curl', ['-fsSL', '--max-time', '180', '-o', archive, `https://codeload.github.com/${spec.repo}/tar.gz/${spec.ref}`], { env });
      fs.mkdirSync(unpacked);
      run('tar', ['-xzf', archive, '-C', unpacked], { env });
      const [top] = fs.readdirSync(unpacked);
      checkout = path.join(unpacked, top);
    }
    const skill = spec.dir === '.' ? checkout : path.join(checkout, spec.dir);
    if (!fs.existsSync(path.join(skill, 'SKILL.md'))) throw new Error(`Playwright skill not found in ${checkout}`);
    const target = path.join(root, SKILL_FOLDER[agent], spec.name), staged = `${target}.c2h-install`;
    fs.rmSync(staged, { recursive: true, force: true });
    for (const item of spec.payload) {
      const from = path.join(skill, item);
      if (!fs.existsSync(from)) continue;
      if (fs.statSync(from).isDirectory()) copyTree(from, path.join(staged, item));
      else { fs.mkdirSync(staged, { recursive: true }); fs.copyFileSync(from, path.join(staged, item)); }
    }
    fs.rmSync(target, { recursive: true, force: true });
    fs.renameSync(staged, target);
  } finally { fs.rmSync(scratch, { recursive: true, force: true }); }
}

// ---- Design skills (Hallmark + Impeccable) ----
export const designSkillStatus = root => readRecord(root, DESIGN_RECORD);

export function designSkillProblem(root) {
  const record = designSkillStatus(root);
  if (!record) return '디자인 스킬 미설치 — setup 다시 실행';
  const missing = Object.keys(DESIGN_SKILLS).filter(name => !record[name]?.ok);
  return missing.length ? `디자인 스킬 미설치: ${missing.join(', ')} — 기본 방식으로 진행` : null;
}

export function installDesignSkills(root, agent, { env = process.env } = {}) {
  if (!SKILL_FOLDER[agent]) throw new Error(`Unknown designer agent: ${agent}`);
  const previous = designSkillStatus(root) ?? {};
  const record = { agent, at: new Date().toISOString() };
  const steps = {
    hallmark: { pin: { ref: DESIGN_SKILLS.hallmark.ref }, install: () => installHallmark(root, agent, env) },
    impeccable: { pin: { version: DESIGN_SKILLS.impeccable.version }, install: () => installImpeccable(root, agent, env) },
  };
  for (const [name, step] of Object.entries(steps)) {
    const present = fs.existsSync(path.join(root, SKILL_FOLDER[agent], name, 'SKILL.md'));
    const same = previous.agent === agent && previous[name]?.ok && Object.entries(step.pin).every(([key, value]) => previous[name][key] === value);
    if (present && same) { record[name] = previous[name]; continue; }
    if (env.C2H_DESIGN_SKILLS === 'off') { record[name] = { ...step.pin, ok: false, error: 'C2H_DESIGN_SKILLS=off' }; continue; }
    try { step.install(); record[name] = { ...step.pin, ok: true }; }
    catch (error) { record[name] = { ...step.pin, ok: false, error: String(error.message ?? error).slice(0, 300) }; }
  }
  if (Object.keys(DESIGN_SKILLS).some(name => record[name].ok)) exclude(root, DESIGN_MARK, DESIGN_EXCLUDE);
  fs.mkdirSync(path.join(root, '.harness'), { recursive: true });
  fs.writeFileSync(path.join(root, DESIGN_RECORD), `${JSON.stringify(record, null, 2)}\n`);
  return record;
}

// ---- Web guidance skill (Google Modern Web Guidance) ----
export const webGuidanceStatus = root => readRecord(root, WEB_RECORD);

export function webGuidanceProblem(root) {
  const record = webGuidanceStatus(root);
  if (!record || record.skipped) return null;
  const entry = record[WEB_GUIDANCE_SKILL.name];
  if (entry?.ok) return null;
  return `웹 가이던스 미설치: ${WEB_GUIDANCE_SKILL.name} — 기본 방식으로 진행`;
}

export function normalizeWebGuidanceMode(value, env = process.env) {
  const raw = value ?? env.C2H_WEB_GUIDANCE ?? 'auto';
  if (!['auto', 'on', 'off'].includes(raw)) throw new Error(`Invalid --web-guidance value: ${raw}; use auto, on, or off.`);
  return raw;
}

export function installWebGuidance(root, agent, { mode, env = process.env } = {}) {
  if (!SKILL_FOLDER[agent]) throw new Error(`Unknown executor agent: ${agent}`);
  const resolvedMode = normalizeWebGuidanceMode(mode, env);
  const spec = WEB_GUIDANCE_SKILL;
  const detection = isWebProject(root);
  if (resolvedMode === 'off') {
    const skipped = { agent, mode: 'off', web: detection.web, skipped: true, reason: 'disabled', at: new Date().toISOString() };
    fs.mkdirSync(path.join(root, '.harness'), { recursive: true });
    fs.writeFileSync(path.join(root, WEB_RECORD), `${JSON.stringify(skipped, null, 2)}\n`);
    return skipped;
  }
  if (resolvedMode === 'auto' && !detection.web) {
    const skipped = { agent, mode: 'auto', web: false, skipped: true, reason: detection.reason, at: new Date().toISOString() };
    fs.rmSync(path.join(root, WEB_RECORD), { force: true });
    return skipped;
  }
  const previous = webGuidanceStatus(root) ?? {};
  const pin = { version: spec.version };
  const present = fs.existsSync(path.join(root, SKILL_FOLDER[agent], spec.name, 'SKILL.md'));
  const same = previous.agent === agent && previous[spec.name]?.ok && previous[spec.name]?.version === spec.version;
  let entry;
  if (present && same) {
    entry = previous[spec.name];
  } else {
    try { installModernWebGuidance(root, agent, env); entry = { ...pin, ok: true }; }
    catch (error) { entry = { ...pin, ok: false, error: String(error.message ?? error).slice(0, 300) }; }
  }
  const record = { agent, mode: resolvedMode, web: detection.web, reason: detection.reason, at: new Date().toISOString(), [spec.name]: entry };
  if (entry.ok) exclude(root, WEB_MARK, WEB_EXCLUDE);
  fs.mkdirSync(path.join(root, '.harness'), { recursive: true });
  fs.writeFileSync(path.join(root, WEB_RECORD), `${JSON.stringify(record, null, 2)}\n`);
  return record;
}

// ---- QA skills (TestDino Playwright Skill for web/Tauri/desktop UI projects) ----
export const qaSkillStatus = root => readRecord(root, QA_RECORD);

export function qaSkillProblem(root) {
  const record = qaSkillStatus(root);
  if (!record || record.skipped) return null;
  const missing = Object.keys(QA_SKILLS).filter(name => !record[name]?.ok);
  return missing.length ? `QA 스킬 미설치: ${missing.join(', ')} — 기본 방식으로 진행` : null;
}

export function normalizeQaSkillsMode(value, env = process.env) {
  const raw = value ?? env.C2H_QA_SKILLS ?? 'auto';
  if (!['auto', 'on', 'off'].includes(raw)) throw new Error(`Invalid --qa-skills value: ${raw}; use auto, on, or off.`);
  return raw;
}

export function installQaSkills(root, agent, { mode, env = process.env } = {}) {
  if (!SKILL_FOLDER[agent]) throw new Error(`Unknown qa agent: ${agent}`);
  const resolvedMode = normalizeQaSkillsMode(mode, env);
  const spec = QA_SKILLS['playwright-skill'];
  const detection = detectProjectTargets(root);
  if (resolvedMode === 'off') {
    const skipped = { agent, mode: 'off', targets: detection.targets, browser: detection.browser, skipped: true, reason: 'disabled', at: new Date().toISOString() };
    fs.mkdirSync(path.join(root, '.harness'), { recursive: true });
    fs.writeFileSync(path.join(root, QA_RECORD), `${JSON.stringify(skipped, null, 2)}\n`);
    return skipped;
  }
  if (resolvedMode === 'auto' && !detection.browser) {
    const skipped = { agent, mode: 'auto', targets: detection.targets, browser: false, skipped: true, reason: `non-browser project (${detection.targets.join(', ')})`, at: new Date().toISOString() };
    fs.rmSync(path.join(root, QA_RECORD), { force: true });
    return skipped;
  }
  const previous = qaSkillStatus(root) ?? {};
  const pin = { ref: spec.ref };
  const present = fs.existsSync(path.join(root, SKILL_FOLDER[agent], spec.name, 'SKILL.md'));
  const same = previous.agent === agent && previous[spec.name]?.ok && previous[spec.name]?.ref === spec.ref;
  let entry;
  if (present && same) {
    entry = previous[spec.name];
  } else {
    try { installPlaywrightSkill(root, agent, env); entry = { ...pin, ok: true }; }
    catch (error) { entry = { ...pin, ok: false, error: String(error.message ?? error).slice(0, 300) }; }
  }
  const record = { agent, mode: resolvedMode, targets: detection.targets, browser: detection.browser, at: new Date().toISOString(), [spec.name]: entry };
  if (entry.ok) exclude(root, QA_MARK, QA_EXCLUDE);
  fs.mkdirSync(path.join(root, '.harness'), { recursive: true });
  fs.writeFileSync(path.join(root, QA_RECORD), `${JSON.stringify(record, null, 2)}\n`);
  return record;
}

export function syncSkills(root, layout, { webGuidance, qaSkills, env = process.env } = {}) {
  const result = {};
  if (layout.roles.includes('designer')) result.designSkills = installDesignSkills(root, layout.agents.designer, { env });
  if (layout.roles.includes('executor')) result.webGuidance = installWebGuidance(root, layout.agents.executor, { mode: webGuidance, env });
  if (layout.roles.includes('qa')) result.qaSkills = installQaSkills(root, layout.agents.qa, { mode: qaSkills, env });
  return result;
}
