import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { adapterConfig } from './config.mjs';

const projectRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const ngCli = join(projectRoot, 'node_modules', '@angular', 'cli', 'bin', 'ng.js');
const children = [];

function runNode(args) {
  const child = spawn(process.execPath, args, {
    cwd: projectRoot,
    stdio: 'inherit',
    windowsHide: true,
  });
  children.push(child);
  child.on('error', (error) => {
    console.error(error.message);
    shutdown(1);
  });
  child.on('exit', (code) => {
    if (code && code !== 0) {
      shutdown(code);
    }
  });
  return child;
}

async function waitForAdapter() {
  const url = `http://${adapterConfig.host}:${adapterConfig.port}/api/health`;
  for (let attempt = 0; attempt < 40; attempt += 1) {
    try {
      const response = await fetch(url);
      if (response.ok) {
        return;
      }
    } catch {
      // Adapter is still starting.
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error('TinyASR adapter did not become ready.');
}

function stopChild(child) {
  if (!child.pid || child.killed) {
    return;
  }
  if (process.platform === 'win32') {
    spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], {
      stdio: 'ignore',
      windowsHide: true,
    });
    return;
  }
  child.kill();
}

function shutdown(code = 0) {
  for (const child of children) {
    stopChild(child);
  }
  process.exit(code);
}

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));

if (!existsSync(ngCli)) {
  throw new Error('Angular CLI was not found. Run npm install first.');
}

runNode(['server/adapter.mjs']);
await waitForAdapter();
runNode([ngCli, 'serve', '--host', '127.0.0.1', '--proxy-config', 'proxy.conf.json']);
