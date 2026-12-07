import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

import { fetchDashboardState } from '../dashboard/state.js';
import { buildRepoMapData } from '../map/index.js';
import { colors } from '../utils/colors.js';

export function collectTelemetrySnapshot(cwd = process.cwd()) {
  const dash = fetchDashboardState(cwd);
  const repoMap = buildRepoMapData(cwd);

  const historyDir = path.join(cwd, '.agents', 'history');
  let history = [];
  if (fs.existsSync(historyDir)) {
    try {
      history = fs.readdirSync(historyDir)
        .filter(f => f.endsWith('.json'))
        .sort()
        .reverse()
        .slice(0, 12)
        .map(f => {
          try {
            const raw = JSON.parse(fs.readFileSync(path.join(historyDir, f), 'utf8'));
            return {
              sessionId: raw.sessionId,
              activeGoal: raw.activeGoal,
              holder: raw.baton?.holder || 'unknown',
              status: raw.baton?.status || 'completed',
              stepsCount: Array.isArray(raw.roadmap) ? raw.roadmap.length : 0,
              adrsCount: Array.isArray(raw.architecturalDecisions) ? raw.architecturalDecisions.length : 0,
              updatedAt: raw.updatedAt,
            };
          } catch {
            return null;
          }
        })
        .filter(Boolean);
    } catch {}
  }

  return {
    generatedAt: new Date().toISOString(),
    workspace: dash.cwd,
    stack: dash.stack,
    hasMcp: dash.hasMcp,
    agentHealth: {
      isConfigured: dash.agentHealth.isConfigured,
      validFilesCount: dash.agentHealth.validFiles.length,
      issuesCount: dash.agentHealth.issues.length,
    },
    skills: {
      globalCount: dash.globalSkillsCount,
      localCount: dash.localSkillsCount,
    },
    activeSession: dash.session,
    history,
    repoMap: {
      entrypoints: repoMap.entrypoints,
      routes: repoMap.routes,
      schemas: repoMap.schemas,
    },
  };
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function renderConsoleHtml(snapshot) {
  const session = snapshot.activeSession;
  const roadmapHtml = session && Array.isArray(session.roadmap)
    ? session.roadmap.map(step => `
        <li class="step-item step-${escapeHtml(step.status)}">
          <span class="step-num">0${escapeHtml(step.step)}</span>
          <span class="step-title">${escapeHtml(step.title)}</span>
          <span class="step-status">${escapeHtml(step.status)}</span>
        </li>
      `).join('')
    : '<li class="empty-msg">No active Baton session. Start one with <code>npx orchestra-nv session start "Goal"</code>.</li>';

  const historyHtml = snapshot.history.length > 0
    ? snapshot.history.map(h => `
        <tr>
          <td><code>${escapeHtml(h.sessionId)}</code></td>
          <td>${escapeHtml(h.activeGoal)}</td>
          <td>${escapeHtml(h.holder)}</td>
          <td>${escapeHtml(h.adrsCount)}</td>
          <td>${escapeHtml(h.status)}</td>
        </tr>
      `).join('')
    : '<tr><td colspan="5" class="empty-msg">No archived sessions in .agents/history yet.</td></tr>';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Orchestra Telemetry Console</title>
  <style>
    *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: "Segoe UI", system-ui, -apple-system, sans-serif;
      background: #FAFBFD;
      color: #0F172A;
      line-height: 1.5;
      padding: 32px 24px;
    }
    .container { max-width: 1080px; margin: 0 auto; }
    header {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      border-bottom: 2px solid #0F172A;
      padding-bottom: 16px;
      margin-bottom: 28px;
      gap: 16px;
      flex-wrap: wrap;
    }
    h1 { font-size: 26px; font-weight: 800; letter-spacing: -0.02em; }
    .accent { color: #1D4ED8; }
    .meta { font-family: "Consolas", monospace; font-size: 13px; color: #475569; }
    .refresh-btn {
      background: #0F172A;
      color: #FAFBFD;
      border: 2px solid #0F172A;
      padding: 8px 16px;
      font-weight: 600;
      border-radius: 4px;
      cursor: pointer;
    }
    .refresh-btn:hover { background: #1D4ED8; border-color: #1D4ED8; }
    .refresh-btn:focus-visible { outline: 3px solid #1D4ED8; outline-offset: 2px; }
    .summary-strip {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
      gap: 16px;
      margin-bottom: 32px;
    }
    .metric {
      background: #FFFFFF;
      border: 1px solid #CBD5E1;
      padding: 16px;
      border-radius: 4px;
    }
    .metric-label { font-size: 12px; font-weight: 700; color: #475569; text-transform: uppercase; letter-spacing: 0.04em; }
    .metric-val { font-size: 20px; font-weight: 700; margin-top: 6px; color: #0F172A; }
    section { margin-bottom: 32px; }
    h2 { font-size: 16px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.05em; margin-bottom: 12px; border-bottom: 1px solid #CBD5E1; padding-bottom: 8px; }
    .step-list { list-style: none; border: 1px solid #CBD5E1; background: #FFFFFF; border-radius: 4px; }
    .step-item { display: grid; grid-template-columns: 44px 1fr 110px; padding: 12px 16px; border-bottom: 1px solid #E2E8F0; align-items: center; }
    .step-item:last-child { border-bottom: none; }
    .step-num { font-family: "Consolas", monospace; font-weight: 700; color: #1D4ED8; }
    .step-status { font-family: "Consolas", monospace; font-size: 13px; text-align: right; color: #475569; }
    table { width: 100%; border-collapse: collapse; background: #FFFFFF; border: 1px solid #CBD5E1; }
    th, td { text-align: left; padding: 10px 14px; border-bottom: 1px solid #E2E8F0; font-size: 14px; }
    th { font-size: 12px; text-transform: uppercase; color: #475569; background: #F1F5F9; }
    .empty-msg { padding: 16px; color: #475569; font-size: 14px; }
  </style>
</head>
<body>
  <div class="container">
    <header>
      <div>
        <h1>orchestra-nv <span class="accent">Telemetry Console</span></h1>
        <p class="meta">${escapeHtml(snapshot.workspace)} | Stack: ${escapeHtml(snapshot.stack)}</p>
      </div>
      <button type="button" class="refresh-btn" onclick="window.location.reload()">Refresh State</button>
    </header>

    <main>
      <div class="summary-strip">
        <div class="metric">
          <div class="metric-label">Agent Health</div>
          <div class="metric-val">${snapshot.agentHealth.validFilesCount} files (${snapshot.agentHealth.issuesCount} issues)</div>
        </div>
        <div class="metric">
          <div class="metric-label">MCP Bridge</div>
          <div class="metric-val">${snapshot.hasMcp ? 'Configured' : 'Not Configured'}</div>
        </div>
        <div class="metric">
          <div class="metric-label">Skills Hub</div>
          <div class="metric-val">${snapshot.skills.globalCount} global / ${snapshot.skills.localCount} local</div>
        </div>
        <div class="metric">
          <div class="metric-label">Archived Sessions</div>
          <div class="metric-val">${snapshot.history.length}</div>
        </div>
      </div>

      <section aria-label="Active Baton Session">
        <h2>Active Baton Roadmap</h2>
        <ul class="step-list">${roadmapHtml}</ul>
      </section>

      <section aria-label="Session History">
        <h2>Archived Sessions</h2>
        <table>
          <thead>
            <tr>
              <th>Session ID</th>
              <th>Goal</th>
              <th>Holder</th>
              <th>ADRs</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>${historyHtml}</tbody>
        </table>
      </section>
    </main>
  </div>
</body>
</html>`;
}

export function createConsoleServer(cwd = process.cwd()) {
  return http.createServer((req, res) => {
    const snapshot = collectTelemetrySnapshot(cwd);
    if (req.url === '/api/state') {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(snapshot, null, 2));
      return;
    }

    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(renderConsoleHtml(snapshot));
  });
}

export async function startConsoleCommand(options = {}, cwd = process.cwd()) {
  if (options.snapshot) {
    console.log(JSON.stringify(collectTelemetrySnapshot(cwd), null, 2));
    return 0;
  }

  const port = Number(options.port || 4310);
  const server = createConsoleServer(cwd);

  return new Promise((resolve, reject) => {
    server.on('error', err => {
      console.error(`${colors.red}Console server error:${colors.reset} ${err.message}`);
      reject(err);
    });

    server.listen(port, '127.0.0.1', () => {
      console.log(`\n${colors.bold}${colors.cyan}🎻 Orchestra Telemetry Console running at:${colors.reset} http://127.0.0.1:${port}`);
      console.log(`  ${colors.dim}JSON API: http://127.0.0.1:${port}/api/state${colors.reset}`);
      console.log(`  ${colors.dim}Press Ctrl+C to stop.${colors.reset}\n`);
    });

    process.on('SIGINT', () => {
      server.close(() => resolve(0));
    });
  });
}
