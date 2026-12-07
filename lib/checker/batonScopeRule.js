import path from 'node:path';
import { loadBaton } from '../session/batonManager.js';

function globToRegex(pattern) {
  const normalized = pattern.replace(/\\/g, '/').replace(/^\/+/, '');
  const escaped = normalized
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*\*/g, '::DOUBLE_STAR::')
    .replace(/\*/g, '[^/]*')
    .replace(/::DOUBLE_STAR::/g, '.*');
  return new RegExp(`^${escaped}$`, 'i');
}

function matchesAnyScope(relPath, patterns) {
  return patterns.some(pattern => globToRegex(pattern).test(relPath));
}

/**
 * Enforces Baton roleScopes when an active session defines allowedPaths per role.
 */
export function scanBatonScope(files, cwd = process.cwd()) {
  const session = loadBaton(cwd);
  if (!session || !session.baton || session.baton.status !== 'in_progress') {
    return [];
  }

  const roleScopes = session.roleScopes;
  if (!roleScopes || typeof roleScopes !== 'object') {
    return [];
  }

  const holder = session.baton.holder;
  const allowedPatterns = roleScopes[holder];
  if (!Array.isArray(allowedPatterns) || allowedPatterns.length === 0) {
    return [];
  }

  const violations = [];
  for (const filePath of files) {
    const relPath = path.relative(cwd, filePath).replace(/\\/g, '/');
    if (relPath.startsWith('.agents/BATON.json') || relPath.startsWith('.agents/history/')) {
      continue;
    }

    if (!matchesAnyScope(relPath, allowedPatterns)) {
      violations.push({
        file: filePath,
        line: 1,
        rule: 'baton-scope',
        level: 'error',
        message: `File '${relPath}' is outside Baton holder '${holder}' scope (${allowedPatterns.join(', ')}).`,
        snippet: `Baton holder: ${holder}`,
        suggestion: `Acquire the appropriate role via 'npx orchestra-nv session acquire <role>' or update roleScopes in .agents/BATON.json.`,
      });
    }
  }

  return violations;
}
