import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

import { loadBaton, saveBaton, ensureAgentsDir } from '../session/batonManager.js';
import { createInitialBaton } from '../session/schema.js';
import { scanTruncation } from '../checker/truncationRule.js';
import { scanAntiSlop } from '../checker/antiSlopRule.js';
import { scanBatonScope } from '../checker/batonScopeRule.js';
import { getRegistrySkills } from '../skills/registry.js';
import { getSkillMetadata } from '../skills/manifest.js';
import { getTargetFiles } from '../utils/git.js';

function getSkillPath(skillName, cwd = process.cwd()) {
  const local = path.join(cwd, '.agents', 'skills', skillName);
  if (fs.existsSync(local)) return local;

  const globalDir = path.join(os.homedir(), '.agents', 'skills', skillName);
  if (fs.existsSync(globalDir)) return globalDir;

  return null;
}

export async function handleResolveSkill(args, cwd = process.cwd()) {
  const desc = (args.task_description || '').toLowerCase();
  const files = (args.files_involved || []).join(' ').toLowerCase();
  const contextText = `${desc} ${files}`;

  const resolved = [];

  // Keyword to Skill resolution mapping
  const mappings = [
    { keywords: ['ui', 'landing', 'css', 'tailwind', 'component', 'frontend', 'layout', 'header', 'card'], skill: 'antislop-ui' },
    { keywords: ['ui', 'landing', 'css', 'tailwind', 'component', 'frontend', 'layout', 'header', 'card'], skill: 'design-taste-frontend' },
    { keywords: ['a11y', 'accessibility', 'wcag', 'contrast', 'keyboard', 'focus', 'aria', 'button', 'form', 'ui', 'frontend'], skill: 'antislop-human' },
    { keywords: ['responsive', 'mobile', 'breakpoint', 'screen', 'drawer', 'navbar', 'grid', 'overflow'], skill: 'antislop-layoutmobile' },
    { keywords: ['responsive', 'mobile', 'breakpoint', 'screen', 'drawer', 'navbar'], skill: 'responsive-craft' },
    { keywords: ['copy', 'headline', 'cta', 'text', 'marketing', 'hero', 'readme', 'landing'], skill: 'antislop-copywriting' },
    { keywords: ['comment', 'jsdoc', 'docstring', 'refactor', 'cleanup', 'hygiene'], skill: 'antislop-code' },
    { keywords: ['pixel', 'screenshot', 'clone', '1:1', 'recording', 'design.md', 'mockup'], skill: 'antislop-pixel' },
    { keywords: ['brutalist', 'swiss', 'industrial', 'raw'], skill: 'industrial-brutalist-ui' },
    { keywords: ['minimalist', 'clean', 'monochrome'], skill: 'minimalist-ui' },
    { keywords: ['brand', 'logo', 'palette', 'token'], skill: 'brandkit' },
    { keywords: ['browser', 'playwright', 'scraping', 'e2e'], skill: 'browser-use' },
    { keywords: ['mcp', 'protocol', 'tool'], skill: 'mcp-integration' },
    { keywords: ['refactor', 'redesign', 'upgrade'], skill: 'redesign-existing-projects' },
    { keywords: ['image', 'mockup', 'screenshot', 'figma'], skill: 'image-to-code' },
    { keywords: ['research', 'citation', 'valyu', 'data'], skill: 'valyu-best-practices' },
  ];

  for (const map of mappings) {
    if (map.keywords.some(k => contextText.includes(k))) {
      resolved.push(map.skill);
    }
  }

  // Dynamic skill discovery from registry + installed local/global skills
  const queryTokens = contextText.split(/[^a-z0-9-]+/).filter(t => t.length >= 3);
  if (queryTokens.length > 0) {
    const candidates = new Map();
    const registrySkills = await getRegistrySkills({ offline: true });
    for (const s of registrySkills) {
      candidates.set(s.name, s);
    }

    for (const baseDir of [path.join(cwd, '.agents', 'skills'), path.join(os.homedir(), '.agents', 'skills')]) {
      if (!fs.existsSync(baseDir)) continue;
      try {
        for (const entry of fs.readdirSync(baseDir, { withFileTypes: true })) {
          if (!entry.isDirectory() || candidates.has(entry.name)) continue;
          const meta = getSkillMetadata(path.join(baseDir, entry.name));
          candidates.set(entry.name, meta);
        }
      } catch {}
    }

    const scored = [];
    for (const [name, meta] of candidates.entries()) {
      const hay = `${name} ${(meta.tags || []).join(' ')} ${meta.description || ''}`.toLowerCase();
      const score = queryTokens.reduce((acc, tok) => acc + (hay.includes(tok) ? 1 : 0), 0);
      if (score >= 2 || hay.includes(name) && queryTokens.includes(name)) {
        scored.push({ name, score });
      }
    }

    scored.sort((a, b) => b.score - a.score).slice(0, 4).forEach(item => {
      resolved.push(item.name);
    });
  }

  // Load antislop core whenever any antislop sub-skill is matched
  if (resolved.some(s => s.startsWith('antislop-'))) {
    resolved.unshift('antislop');
  }

  // Always include full-output-enforcement for significant code edits
  resolved.push('full-output-enforcement');

  const uniqueSkills = [...new Set(resolved)];
  let output = `🎻 Orchestra Skill Resolution:\nIdentified ${uniqueSkills.length} relevant skill guideline(s):\n\n`;

  for (const skillName of uniqueSkills) {
    const skillDir = getSkillPath(skillName, cwd);
    if (skillDir) {
      const skillMd = path.join(skillDir, 'SKILL.md');
      if (fs.existsSync(skillMd)) {
        try {
          const content = fs.readFileSync(skillMd, 'utf8');
          output += `══════ SKILL: ${skillName.toUpperCase()} ══════\n${content.slice(0, 3000)}\n\n`;
        } catch {}
      }
    } else {
      output += `• Skill '${skillName}' recommended. (Install with: npx orchestra skill add ${skillName})\n`;
    }
  }

  return {
    content: [{ type: 'text', text: output }],
  };
}

export async function handleAcquireBaton(args, cwd = process.cwd()) {
  let session = loadBaton(cwd);
  const now = new Date().toISOString();
  const requestedRole = args.agent_role || 'conductor';

  if (!session) {
    session = createInitialBaton(args.task_intent || 'Autonomous Engineering Session', {
      role: requestedRole,
    });
  } else {
    const isLockedByOther =
      session.baton &&
      session.baton.status === 'in_progress' &&
      session.baton.holder &&
      session.baton.holder !== requestedRole;

    if (isLockedByOther && !args.force) {
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                granted: false,
                conflict: true,
                currentHolder: session.baton.holder,
                requestedRole,
                acquiredAt: session.baton.acquiredAt,
                message: `Baton is currently held by '${session.baton.holder}' (in_progress). Call orchestra_release_baton first or pass force: true.`,
              },
              null,
              2
            ),
          },
        ],
      };
    }

    session.baton = {
      holder: requestedRole,
      acquiredAt: now,
      status: 'in_progress',
    };
    if (args.task_intent) {
      session.activeGoal = args.task_intent;
    }
  }

  if (args.target_files && Array.isArray(args.target_files)) {
    session.touchedFiles = [...new Set([...(session.touchedFiles || []), ...args.target_files])];
  }

  saveBaton(cwd, session);

  return {
    content: [
      {
        type: 'text',
        text: JSON.stringify(
          {
            granted: true,
            sessionId: session.sessionId,
            batonHolder: session.baton.holder,
            activeGoal: session.activeGoal,
            currentPhase: session.currentPhase,
            roadmap: session.roadmap,
          },
          null,
          2
        ),
      },
    ],
  };
}

export async function handleReleaseBaton(args, cwd = process.cwd()) {
  const session = loadBaton(cwd);
  if (!session) {
    return {
      content: [{ type: 'text', text: JSON.stringify({ error: 'No active session found.' }) }],
    };
  }

  if (args.step_completed) {
    const targetStep = session.roadmap.find(s => s.step === args.step_completed);
    if (targetStep) {
      targetStep.status = 'completed';
      targetStep.verified = true;
      const nextStep = session.roadmap.find(s => s.step === args.step_completed + 1);
      if (nextStep && nextStep.status === 'pending') {
        nextStep.status = 'in_progress';
      }
    }
  }

  if (args.modified_files && Array.isArray(args.modified_files)) {
    session.touchedFiles = [...new Set([...(session.touchedFiles || []), ...args.modified_files])];
  }

  if (args.architectural_decisions && Array.isArray(args.architectural_decisions)) {
    session.architecturalDecisions = [
      ...(session.architecturalDecisions || []),
      ...args.architectural_decisions,
    ];
  }

  session.baton.status = 'idle';
  session.baton.releasedAt = new Date().toISOString();
  saveBaton(cwd, session);

  return {
    content: [
      {
        type: 'text',
        text: JSON.stringify(
          {
            released: true,
            batonStatus: 'idle',
            sessionId: session.sessionId,
            summary: args.summary_of_work || 'Baton released.',
          },
          null,
          2
        ),
      },
    ],
  };
}

export async function handleVerifyDiff(args, cwd = process.cwd()) {
  const targetFiles = args.files && args.files.length > 0
    ? args.files.map(f => path.resolve(cwd, f))
    : getTargetFiles(cwd, { fast: true });

  const truncationViolations = scanTruncation(targetFiles, cwd);
  const antiSlopViolations = scanAntiSlop(targetFiles, cwd);
  const batonScopeViolations = scanBatonScope(targetFiles, cwd);

  const errors = [
    ...truncationViolations.filter(v => v.level === 'error'),
    ...antiSlopViolations.filter(v => v.level === 'error'),
    ...batonScopeViolations.filter(v => v.level === 'error'),
  ];

  const warnings = [
    ...truncationViolations.filter(v => v.level === 'warn'),
    ...antiSlopViolations.filter(v => v.level === 'warn'),
    ...batonScopeViolations.filter(v => v.level === 'warn'),
  ];

  const result = {
    passed: errors.length === 0,
    filesAnalyzed: targetFiles.length,
    totalErrors: errors.length,
    totalWarnings: warnings.length,
    errors: errors.map(e => ({ file: path.relative(cwd, e.file), line: e.line, rule: e.rule, message: e.message })),
    warnings: warnings.map(w => ({ file: path.relative(cwd, w.file), line: w.line, rule: w.rule, message: w.message })),
  };

  return {
    content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
  };
}

export async function handleSessionStatus(args, cwd = process.cwd()) {
  const session = loadBaton(cwd);
  return {
    content: [
      {
        type: 'text',
        text: session ? JSON.stringify(session, null, 2) : 'No active Baton session in progress.',
      },
    ],
  };
}

export async function handleListSkills(args) {
  const allSkills = await getRegistrySkills();
  let filtered = allSkills;

  if (args.query) {
    const q = args.query.toLowerCase().trim();
    filtered = allSkills.filter(s =>
      s.name.includes(q) ||
      (s.description && s.description.toLowerCase().includes(q)) ||
      (s.tags && s.tags.some(t => t.includes(q)))
    );
  }

  return {
    content: [{ type: 'text', text: JSON.stringify(filtered, null, 2) }],
  };
}
