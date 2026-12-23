import { spawn } from 'node:child_process';

let child;
let stopping = false;
let restarts = 0;

function start() {
  child = spawn('npm', ['run', 'start'], {
    stdio: 'inherit',
    env: process.env,
    shell: process.platform === 'win32',
  });
  child.on('exit', (code, signal) => {
    if (stopping) {
      process.exit(code ?? 0);
    }
    if (restarts < 5) {
      restarts += 1;
      console.error(`Server exited (${signal ?? code}); restarting in 2s (${restarts}/5)`);
      setTimeout(start, 2000);
    } else {
      process.exit(code ?? 1);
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
