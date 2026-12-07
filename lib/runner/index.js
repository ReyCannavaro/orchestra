import { execSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

import { isGitRepo, getGitRoot, getTargetFiles } from '../utils/git.js';
import { scanTruncation } from '../checker/truncationRule.js';
import { scanAntiSlop } from '../checker/antiSlopRule.js';
import { colors } from '../utils/colors.js';

function runCommandAsync(cmd, cwd) {
  return new Promise(resolve => {
    const child = spawn(cmd, {
      cwd,
      shell: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    let stdout = '';
    let stderr = '';
    child.stdout.on('data', d => { stdout += d.toString('utf8'); });
    child.stderr.on('data', d => { stderr += d.toString('utf8'); });

    child.on('close', code => {
      resolve({ code: code ?? 1, stdout, stderr });
    });

    child.on('error', err => {
      resolve({ code: 1, stdout, stderr: err.message });
    });
  });
}

function hasAtLeastOneCommit(root) {
  try {
    execSync('git rev-parse --verify HEAD', { cwd: root, stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

export async function runSingleWorktreeTask(taskSpec, root, options = {}) {
  const role = (taskSpec.role || 'worker').toLowerCase().replace(/[^a-z0-9-_]/g, '-');
  const taskLabel = taskSpec.task || 'Orchestrated task';
  const cmd = taskSpec.cmd;

  if (!cmd) {
    return {
      role,
      task: taskLabel,
      passed: false,
      error: 'No command specified for task (pass --cmd "<command>" or define cmd in plan).',
    };
  }

  const stamp = Date.now().toString(36);
  const branchName = `orchestra/${role}-${stamp}`;
  const wtDir = path.join(root, '.orchestra', 'worktrees', `${role}-${stamp}`);

  if (options.dryRun) {
    return {
      role,
      task: taskLabel,
      cmd,
      branchName,
      worktreePath: wtDir,
      dryRun: true,
      passed: true,
    };
  }

  fs.mkdirSync(path.dirname(wtDir), { recursive: true });
  let worktreeCreated = false;

  try {
    execSync(`git worktree add -b "${branchName}" "${wtDir}"`, { cwd: root, stdio: 'pipe' });
    worktreeCreated = true;

    const execResult = await runCommandAsync(cmd, wtDir);
    const changedFiles = getTargetFiles(wtDir, {});
    const truncErrors = scanTruncation(changedFiles, wtDir).filter(v => v.level === 'error');
    const slopErrors = scanAntiSlop(changedFiles, wtDir).filter(v => v.level === 'error');

    const gateErrors = [...truncErrors, ...slopErrors];
    const passed = execResult.code === 0 && gateErrors.length === 0;

    let merged = false;
    if (passed && options.autoMerge) {
      try {
        execSync(`git -C "${wtDir}" add -A`, { stdio: 'pipe' });
        const statusOut = execSync(`git -C "${wtDir}" status --porcelain`, { encoding: 'utf8' }).trim();
        if (statusOut) {
          execSync(`git -C "${wtDir}" commit -m "chore(orchestra): ${role} - ${taskLabel.replace(/"/g, '')}"`, { stdio: 'pipe' });
          execSync(`git merge --no-ff "${branchName}" -m "merge(orchestra): ${role}"`, { cwd: root, stdio: 'pipe' });
          merged = true;
        }
      } catch (mergeErr) {
        return {
          role,
          task: taskLabel,
          passed: false,
          merged: false,
          error: `Auto-merge failed: ${mergeErr.message}`,
        };
      }
    }

    return {
      role,
      task: taskLabel,
      branchName,
      exitCode: execResult.code,
      changedFiles: changedFiles.map(f => path.relative(wtDir, f).replace(/\\/g, '/')),
      gateErrors: gateErrors.length,
      merged,
      passed,
      stderr: execResult.code !== 0 ? execResult.stderr.trim() : '',
    };
  } catch (err) {
    return {
      role,
      task: taskLabel,
      passed: false,
      error: err.message,
    };
  } finally {
    if (worktreeCreated && !options.keepWorktree) {
      try {
        execSync(`git worktree remove --force "${wtDir}"`, { cwd: root, stdio: 'ignore' });
      } catch {}
      try {
        execSync(`git branch -D "${branchName}"`, { cwd: root, stdio: 'ignore' });
      } catch {}
    }
  }
}

export async function runWorktreeOrchestrator(taskArg, options = {}, cwd = process.cwd()) {
  if (!isGitRepo(cwd)) {
    console.log(`${colors.red}Error: 'orchestra run' requires a Git repository.${colors.reset}\n`);
    return 1;
  }

  const root = getGitRoot(cwd);
  if (!hasAtLeastOneCommit(root)) {
    console.log(`${colors.red}Error: Repository must have at least one commit before creating Git worktrees.${colors.reset}\n`);
    return 1;
  }

  let tasks = [];
  if (options.plan) {
    const planPath = path.resolve(cwd, options.plan);
    if (!fs.existsSync(planPath)) {
      console.log(`${colors.red}Error: Plan file not found at ${planPath}${colors.reset}\n`);
      return 1;
    }
    try {
      const parsed = JSON.parse(fs.readFileSync(planPath, 'utf8'));
      tasks = Array.isArray(parsed) ? parsed : parsed.tasks || [];
    } catch (err) {
      console.log(`${colors.red}Error parsing plan file:${colors.reset} ${err.message}\n`);
      return 1;
    }
  } else {
    tasks = [
      {
        role: options.role || 'worker',
        task: taskArg || 'Headless task execution',
        cmd: options.cmd,
      },
    ];
  }

  if (tasks.length === 0) {
    console.log(`${colors.yellow}No tasks to execute.${colors.reset}\n`);
    return 1;
  }

  console.log(`\n${colors.bold}${colors.cyan}═══════════════════════════════════════════════════════════════════════${colors.reset}`);
  console.log(`  ${colors.bold}🎼 ORCHESTRA HEADLESS WORKTREE RUNNER${colors.reset} (${tasks.length} task(s))`);
  console.log(`${colors.cyan}═══════════════════════════════════════════════════════════════════════${colors.reset}\n`);

  const results = await Promise.all(
    tasks.map(spec => runSingleWorktreeTask(spec, root, options))
  );

  let hasFailure = false;
  for (const res of results) {
    if (res.passed) {
      const badge = res.dryRun ? '[DRY RUN]' : res.merged ? '[MERGED]' : '[PASSED]';
      console.log(`  ${colors.green}✔ ${badge}${colors.reset} Role: ${colors.bold}${res.role}${colors.reset} — ${res.task}`);
      if (res.changedFiles && res.changedFiles.length > 0) {
        console.log(`    ${colors.dim}Changed: ${res.changedFiles.join(', ')}${colors.reset}`);
      }
    } else {
      hasFailure = true;
      console.log(`  ${colors.red}✖ [FAILED]${colors.reset} Role: ${colors.bold}${res.role}${colors.reset} — ${res.task}`);
      if (res.error) console.log(`    ${colors.red}Error:${colors.reset} ${res.error}`);
      if (res.gateErrors) console.log(`    ${colors.red}Gatekeeper errors:${colors.reset} ${res.gateErrors}`);
      if (res.stderr) console.log(`    ${colors.dim}${res.stderr.slice(0, 300)}${colors.reset}`);
    }
  }

  console.log('');
  return hasFailure ? 1 : 0;
}
