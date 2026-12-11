#!/usr/bin/env node

import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const usage = `Usage:
  node scripts/h9.mjs ports [--python PATH]
  node scripts/h9.mjs screenshot --port PORT --output FILE.png [--python PATH]
  node scripts/h9.mjs scan [--python PATH]
  node scripts/h9.mjs dump --device ID --output FILE [--python PATH]
  node scripts/h9.mjs report FILE [FILE ...]

Screenshots use USB serial and the screenshot bench firmware. Live RAM
dumps use Bluetooth and the s2-ram research firmware.
`;

async function main() {
  const [command, ...args] = process.argv.slice(2);
  if (!command || ['help', '--help', '-h'].includes(command)) {
    console.log(usage.trimEnd());
    return 0;
  }
  let program, childArgs;
  if (command === 'ports' || command === 'screenshot') {
    const { values } = parseArgs({ args, options: {
      python: { type: 'string', default: process.platform === 'win32' ? 'python' : 'python3' },
      help: { type: 'boolean', short: 'h' },
      port: { type: 'string' },
      output: { type: 'string' },
    } });
    program = values.python;
    const adapter = fileURLToPath(new URL('../firmware-research/screenshot/capture.py', import.meta.url));
    childArgs = [adapter, command];
    if (values.help) childArgs.push('--help');
    if (values.port !== undefined) childArgs.push('--port', values.port);
    if (values.output !== undefined) childArgs.push('--output', values.output);
  } else if (['scan', 'dump', 'report'].includes(command)) {
    program = process.execPath;
    const ram = fileURLToPath(new URL('../prototypes/ram-probe/h9-ram.mjs', import.meta.url));
    childArgs = [ram, command, ...args];
  } else {
    console.error(`Unknown command: ${command}\n${usage.trimEnd()}`);
    return 2;
  }

  return await new Promise((resolve, reject) => {
    const child = spawn(program, childArgs, { stdio: 'inherit' });
    const interrupt = () => child.kill('SIGINT');
    process.once('SIGINT', interrupt);
    child.once('error', reject);
    child.once('close', (code, signal) => {
      process.removeListener('SIGINT', interrupt);
      resolve(code ?? (signal === 'SIGINT' ? 130 : 1));
    });
  });
}

try {
  process.exitCode = await main();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
