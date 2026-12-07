import fs from 'node:fs';
import path from 'node:path';
import { buildRepoMapData, renderRepoMapMarkdown } from '../map/index.js';
import { loadBaton } from '../session/batonManager.js';
import { getRegistrySkills } from '../skills/registry.js';

export const ORCHESTRA_MCP_RESOURCES = [
  {
    uri: 'orchestra://repo-map',
    name: 'Orchestra Compressed Repo Map',
    description: 'Compact architectural summary of project structure, entrypoints, routes, schemas, and skills.',
    mimeType: 'text/markdown',
  },
  {
    uri: 'orchestra://baton',
    name: 'Active Baton Session State',
    description: 'Current .agents/BATON.json state including holder, roadmap, roleScopes, and touched files.',
    mimeType: 'application/json',
  },
  {
    uri: 'orchestra://adr',
    name: 'Architectural Decision Records',
    description: 'Recorded architectural decisions from docs/ADR.md.',
    mimeType: 'text/markdown',
  },
  {
    uri: 'orchestra://skills',
    name: 'Orchestra Skill Registry',
    description: 'JSON catalog of registered skills with categories and tags.',
    mimeType: 'application/json',
  },
];

export async function handleReadResource(uri, cwd = process.cwd()) {
  switch (uri) {
    case 'orchestra://repo-map': {
      const md = renderRepoMapMarkdown(buildRepoMapData(cwd));
      return {
        contents: [{ uri, mimeType: 'text/markdown', text: md }],
      };
    }

    case 'orchestra://baton': {
      const baton = loadBaton(cwd);
      return {
        contents: [
          {
            uri,
            mimeType: 'application/json',
            text: baton ? JSON.stringify(baton, null, 2) : JSON.stringify({ active: false }, null, 2),
          },
        ],
      };
    }

    case 'orchestra://adr': {
      const adrPath = path.join(cwd, 'docs', 'ADR.md');
      const text = fs.existsSync(adrPath)
        ? fs.readFileSync(adrPath, 'utf8')
        : '# Architectural Decision Records\n\nNo ADRs recorded yet.\n';
      return {
        contents: [{ uri, mimeType: 'text/markdown', text }],
      };
    }

    case 'orchestra://skills': {
      const skills = await getRegistrySkills({ offline: true });
      return {
        contents: [{ uri, mimeType: 'application/json', text: JSON.stringify(skills, null, 2) }],
      };
    }

    default:
      return null;
  }
}
