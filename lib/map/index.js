import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { loadBaton } from '../session/batonManager.js';
import { colors } from '../utils/colors.js';

const SKIP_DIRS = new Set([
  'node_modules', '.git', '.next', '.nuxt', 'dist', 'build', 'out',
  '.turbo', 'coverage', '.dart_tool', 'target', '.venv', '__pycache__', '.orchestra',
]);

function collectKeyFiles(rootDir, maxDepth = 3) {
  const entrypoints = [];
  const routes = [];
  const schemas = [];

  function walk(dir, depth) {
    if (depth > maxDepth) return;
    let entries = [];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }

    for (const entry of entries) {
      if (SKIP_DIRS.has(entry.name)) continue;
      const full = path.join(dir, entry.name);
      const rel = path.relative(rootDir, full).replace(/\\/g, '/');

      if (entry.isDirectory()) {
        walk(full, depth + 1);
      } else {
        if (/^(bin\/index\.js|src\/index\.\w+|src\/main\.\w+|app\/layout\.\w+|lib\/main\.dart|main\.go|src\/main\.rs)$/i.test(rel)) {
          entrypoints.push(rel);
        }
        if (/(\/api\/|routes\/|app\/.*\/page\.\w+|pages\/.*\.\w+)/i.test(rel)) {
          routes.push(rel);
        }
        if (/(schema\.prisma|schema\.ts|schema\.js|\.sql$|migrations\/)/i.test(rel)) {
          schemas.push(rel);
        }
      }
    }
  }

  walk(rootDir, 0);
  return {
    entrypoints: entrypoints.slice(0, 15),
    routes: routes.slice(0, 20),
    schemas: schemas.slice(0, 15),
  };
}

export function buildRepoMapData(cwd = process.cwd()) {
  let rootEntries = [];
  try {
    rootEntries = fs.readdirSync(cwd, { withFileTypes: true })
      .filter(d => !SKIP_DIRS.has(d.name) && !d.name.startsWith('.antislop'))
      .map(d => (d.isDirectory() ? `${d.name}/` : d.name))
      .sort();
  } catch {}

  let pkgInfo = null;
  const pkgPath = path.join(cwd, 'package.json');
  if (fs.existsSync(pkgPath)) {
    try {
      const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
      pkgInfo = {
        name: pkg.name || path.basename(cwd),
        version: pkg.version || '0.0.0',
        scripts: Object.keys(pkg.scripts || {}),
        dependencies: Object.keys(pkg.dependencies || {}).slice(0, 20),
        devDependencies: Object.keys(pkg.devDependencies || {}).slice(0, 15),
      };
    } catch {}
  }

  const keyFiles = collectKeyFiles(cwd);
  const baton = loadBaton(cwd);

  const localSkillsDir = path.join(cwd, '.agents', 'skills');
  const globalSkillsDir = path.join(os.homedir(), '.agents', 'skills');
  const localSkills = fs.existsSync(localSkillsDir)
    ? fs.readdirSync(localSkillsDir, { withFileTypes: true }).filter(d => d.isDirectory()).map(d => d.name)
    : [];
  const globalSkillsCount = fs.existsSync(globalSkillsDir)
    ? fs.readdirSync(globalSkillsDir, { withFileTypes: true }).filter(d => d.isDirectory()).length
    : 0;

  return {
    generatedAt: new Date().toISOString(),
    workspace: cwd,
    package: pkgInfo,
    topLevel: rootEntries.slice(0, 30),
    entrypoints: keyFiles.entrypoints,
    routes: keyFiles.routes,
    schemas: keyFiles.schemas,
    baton: baton
      ? {
          sessionId: baton.sessionId,
          activeGoal: baton.activeGoal,
          holder: baton.baton?.holder || 'none',
          status: baton.baton?.status || 'idle',
        }
      : null,
    skills: {
      local: localSkills,
      globalCount: globalSkillsCount,
    },
  };
}

export function renderRepoMapMarkdown(data) {
  const lines = [
    '# Orchestra Compressed Repository Map',
    '',
    `Generated: ${data.generatedAt}`,
    `Workspace: \`${data.workspace}\``,
    '',
  ];

  if (data.package) {
    lines.push('## Package');
    lines.push(`- Name: \`${data.package.name}\` (v${data.package.version})`);
    if (data.package.scripts.length > 0) {
      lines.push(`- Scripts: ${data.package.scripts.map(s => `\`${s}\``).join(', ')}`);
    }
    if (data.package.dependencies.length > 0) {
      lines.push(`- Dependencies: ${data.package.dependencies.map(d => `\`${d}\``).join(', ')}`);
    }
    lines.push('');
  }

  if (data.topLevel.length > 0) {
    lines.push('## Top-Level Structure');
    lines.push(data.topLevel.map(e => `- \`${e}\``).join('\n'));
    lines.push('');
  }

  if (data.entrypoints.length > 0) {
    lines.push('## Entrypoints');
    lines.push(data.entrypoints.map(e => `- \`${e}\``).join('\n'));
    lines.push('');
  }

  if (data.routes.length > 0) {
    lines.push('## Routes / Endpoints');
    lines.push(data.routes.map(r => `- \`${r}\``).join('\n'));
    lines.push('');
  }

  if (data.schemas.length > 0) {
    lines.push('## Data Schemas');
    lines.push(data.schemas.map(s => `- \`${s}\``).join('\n'));
    lines.push('');
  }

  if (data.baton) {
    lines.push('## Active Baton Session');
    lines.push(`- Session: \`${data.baton.sessionId}\` (${data.baton.status})`);
    lines.push(`- Goal: ${data.baton.activeGoal}`);
    lines.push(`- Holder: \`${data.baton.holder}\``);
    lines.push('');
  }

  lines.push('## Skills');
  lines.push(`- Local project skills: ${data.skills.local.length > 0 ? data.skills.local.map(s => `\`${s}\``).join(', ') : 'none'}`);
  lines.push(`- Global hub skills: ${data.skills.globalCount}`);
  lines.push('');

  return lines.join('\n');
}

export function runMapCommand(options = {}, cwd = process.cwd()) {
  const data = buildRepoMapData(cwd);
  if (options.json) {
    console.log(JSON.stringify(data, null, 2));
    return 0;
  }

  const markdown = renderRepoMapMarkdown(data);
  if (options.stdout) {
    console.log(markdown);
    return 0;
  }

  const agentsDir = path.join(cwd, '.agents');
  fs.mkdirSync(agentsDir, { recursive: true });
  const mapPath = path.join(agentsDir, 'REPO_MAP.md');
  fs.writeFileSync(mapPath, markdown, 'utf8');

  console.log(`\n${colors.green}✔ Generated compressed repository map:${colors.reset} ${colors.cyan}${mapPath}${colors.reset}`);
  console.log(`  ${colors.dim}Top-level items: ${data.topLevel.length} | Entrypoints: ${data.entrypoints.length} | Routes: ${data.routes.length}${colors.reset}\n`);
  return 0;
}
