const { existsSync } = require('node:fs');
const { spawn } = require('node:child_process');

if (existsSync('.env')) process.loadEnvFile('.env');

const services = [
  {
    name: 'API',
    args: ['server/src/index.js'],
  },
  {
    name: 'Web',
    args: ['node_modules/@angular/cli/bin/ng.js', 'serve', '--host', '0.0.0.0', '--port', '4300'],
  },
];

let stopping = false;
const children = services.map(({ name, args }) => {
  const child = spawn(process.execPath, args, { stdio: 'inherit' });

  child.on('error', (error) => {
    console.error(`${name} failed to start:`, error);
    shutdown(1);
  });

  child.on('exit', (code, signal) => {
    if (!stopping) {
      console.error(`${name} exited unexpectedly (${signal || code}).`);
      shutdown(code || 1);
    }
  });

  return child;
});

function shutdown(code = 0) {
  if (stopping) return;
  stopping = true;
  process.exitCode = code;
  for (const child of children) {
    if (child.exitCode === null && child.signalCode === null) child.kill();
  }
}

process.on('SIGINT', () => shutdown());
process.on('SIGTERM', () => shutdown());
