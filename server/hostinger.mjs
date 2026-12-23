import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const tsxCli = fileURLToPath(new URL('../node_modules/tsx/dist/cli.mjs', import.meta.url));
const entry = fileURLToPath(new URL('./index.ts', import.meta.url));

let child;
let stopping = false;
let restarts = 0;

function scheduleRestart(reason) {
  if (stopping) {
    process.exit(0);
  }
  if (restarts < 5) {
    restarts += 1;
    console.error(`Server exited (${reason}); restarting in 2s (${restarts}/5)`);
    setTimeout(start, 2000);
  } else {
    process.exit(1);
  }
}

function start() {
  child = spawn(process.execPath, [tsxCli, entry, '--prod'], {
    cwd: root,
    stdio: 'inherit',
    env: process.env,
  });
  let handled = false;
  child.on('error', (error) => {
    if (!handled) {
      handled = true;
      console.error(error);
      scheduleRestart(error.code ?? error.message);
    }
  });
  child.on('exit', (code, signal) => {
    if (!handled) {
      handled = true;
      if (stopping) {
        process.exit(code ?? 0);
      }
      scheduleRestart(signal ?? code);
    }
  });
}

for (const signal of ['SIGTERM', 'SIGINT']) {
  process.on(signal, () => {
    stopping = true;
    child?.kill(signal);
  });
}

start();
