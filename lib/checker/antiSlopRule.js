import fs from 'node:fs';
import path from 'node:path';

const UI_EXTS = new Set(['.jsx', '.tsx', '.vue', '.svelte', '.html', '.css', '.scss', '.astro']);

const SLOP_PATTERNS = [
  {
    regex: /bg-gradient-to-[a-z]+\s+(from-purple-500\s+(via-[a-z0-9]+-[0-9]+\s+)?to-pink-500|from-pink-500\s+to-purple-500)/i,
    message: 'Generic AI-slop gradient detected (`purple-500 -> pink-500`). Use intentional, modern brand tokens.',
    suggestion: 'Replace with modern aesthetic palettes: slate/zinc monochrome, deep midnight, or electric indigo with subtle warmth.',
    level: 'error',
  },
  {
    regex: /linear-gradient\([^)]*#8b5cf6[^)]*#ec4899[^)]*\)/i,
    message: 'Generic AI-slop HEX gradient detected (#8b5cf6 -> #ec4899).',
    suggestion: 'Switch to a curated color system or subtle gradient with matching luminance.',
    level: 'error',
  },
  {
    regex: /shadow-2xl\s+shadow-(purple|indigo|pink|violet)-(500|600)(\/\d+)?/i,
    message: 'Aggressive bloated colored shadow detected. Violates high-end visual design guidelines.',
    suggestion: 'Use subtle border rings (`ring-1 ring-border`) or soft elevation (`shadow-sm`, `shadow-md`) instead of harsh neon glows.',
    level: 'warn',
  },
  {
    regex: /onClick=\{\(\)\s*=>\s*\{\s*\}\}/,
    message: 'Dead interactive control detected (`onClick={() => {}}`). Every control must perform real work or be removed (antislop R-26).',
    suggestion: 'Wire a real handler or remove the dead control.',
    level: 'warn',
  },
  {
    regex: /<a\s+[^>]*href=["']#["'][^>]*>/i,
    message: 'Placeholder anchor (`href="#"`) detected. Navigation links must point to real destinations (antislop R-24).',
    suggestion: 'Use a real route/section ID or a `<button type="button">` for actions.',
    level: 'warn',
  },
  {
    regex: />\s*(AI[- ]Powered|Revolutionary|Cutting[- ]Edge|Next[- ]Generation)\b/i,
    message: 'AI marketing buzzword detected in UI copy (antislop R-16).',
    suggestion: 'Replace vague hype with concrete product behavior and verifiable facts.',
    level: 'warn',
  },
];

/**
 * Scan UI files for AI Slop patterns and visual anti-patterns
 */
export function scanAntiSlop(files, cwd = process.cwd()) {
  const violations = [];

  for (const filePath of files) {
    const ext = path.extname(filePath).toLowerCase();
    if (!UI_EXTS.has(ext)) continue;

    let content = '';
    try {
      content = fs.readFileSync(filePath, 'utf8');
    } catch {
      continue;
    }

    const lines = content.split('\n');
    lines.forEach((line, index) => {
      for (const pattern of SLOP_PATTERNS) {
        if (pattern.regex.test(line)) {
          violations.push({
            file: filePath,
            line: index + 1,
            rule: 'anti-slop',
            level: pattern.level,
            message: pattern.message,
            snippet: line.trim(),
            suggestion: pattern.suggestion,
          });
        }
      }

      // Check bare buttons with bg color but no hover/focus states
      if (line.includes('<button') && line.includes('className=') && /bg-(blue|indigo|emerald|purple|red|amber)-[5-7]00/.test(line)) {
        if (!line.includes('hover:') && !line.includes('focus:') && !line.includes('transition')) {
          violations.push({
            file: filePath,
            line: index + 1,
            rule: 'anti-slop-interaction',
            level: 'warn',
            message: 'Button element has background styling but lacks interactive states (`hover:`, `focus:`, `active:`).',
            snippet: line.trim(),
            suggestion: 'Add hover transitions and focus ring indicators (e.g. `hover:opacity-90 transition-all focus-visible:ring-2`).',
          });
        }
      }

      // Check icon-only button missing accessible name (antislop R-39)
      if (/<button\b[^>]*>\s*<svg\b/i.test(line) && !/aria-label=|aria-labelledby=|title=/i.test(line)) {
        violations.push({
          file: filePath,
          line: index + 1,
          rule: 'anti-slop-a11y',
          level: 'warn',
          message: 'Icon-only `<button>` lacks an accessible name (`aria-label` or `aria-labelledby`).',
          snippet: line.trim(),
          suggestion: 'Add `aria-label="..."` on the `<button>` and `aria-hidden="true"` on the `<svg>`.',
        });
      }

      // Check inline color + background hex pair for WCAG AA 4.5:1 contrast (antislop R-25)
      const fgMatch = line.match(/(?:^|[;\s"'])color:\s*(#[0-9a-fA-F]{6})\b/);
      const bgMatch = line.match(/background(?:-color)?:\s*(#[0-9a-fA-F]{6})\b/);
      if (fgMatch && bgMatch) {
        const ratio = computeContrastRatio(fgMatch[1], bgMatch[1]);
        if (ratio < 4.5) {
          violations.push({
            file: filePath,
            line: index + 1,
            rule: 'anti-slop-contrast',
            level: 'warn',
            message: `Inline color pair ${fgMatch[1]} on ${bgMatch[1]} has contrast ${ratio.toFixed(2)}:1 (< 4.5:1 WCAG AA).`,
            snippet: line.trim(),
            suggestion: 'Darken the foreground or lighten the background to achieve at least 4.5:1 contrast.',
          });
        }
      }
    });
  }

  return violations;
}

function relativeLuminance(hex) {
  const clean = hex.replace('#', '');
  const rgb = [0, 2, 4].map(i => {
    const c = parseInt(clean.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
}

function computeContrastRatio(hex1, hex2) {
  const l1 = relativeLuminance(hex1);
  const l2 = relativeLuminance(hex2);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}
