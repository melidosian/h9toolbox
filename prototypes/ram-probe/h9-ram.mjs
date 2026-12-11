#!/usr/bin/env node

import { spawn } from 'node:child_process';
import { open, writeFile } from 'node:fs/promises';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { ResourceRadio } from '../../dist/boot-logo/radio.mjs';
import { RAM_SIZE } from '../../dist/boot-logo/resource.mjs';
import { HEAP_READ_LENGTH, HEAP_READ_START, parseHeap } from './heap.mjs';

async function report(name) {
  const file = await open(name, 'r');
  const bytes = Buffer.alloc(HEAP_READ_LENGTH);
  try {
    const info = await file.stat();
    if (!info.isFile() || info.size !== RAM_SIZE)
      throw new Error('Expected a full 192 KiB TD-H9 RAM dump from the research build.');
    const { bytesRead } = await file.read(bytes, 0, bytes.length, HEAP_READ_START);
    if (bytesRead !== bytes.length) throw new Error('RAM dump ended early.');
  } finally {
    await file.close();
  }
  const heap = parseHeap(bytes);
  if (!Object.values(heap.checks).every(Boolean))
    throw new Error('The dump does not match the stock heap layout or the bitmap changed during capture.');
  console.log(JSON.stringify({
    file: name, usedBlocks: heap.used, totalBlocks: heap.total,
    freeBytes: heap.freeBytes, largestFreeRunBytes: heap.largestFreeRunBytes,
  }));
}

const adapter = fileURLToPath(new URL('./ble-link.py', import.meta.url));
const usage = `Usage:
  node prototypes/ram-probe/h9-ram.mjs scan [--python PATH]
  node prototypes/ram-probe/h9-ram.mjs dump --device ID --output FILE [--python PATH]
  node prototypes/ram-probe/h9-ram.mjs report FILE [FILE ...]

Live capture requires the TD-H9 s2-ram research firmware and Bleak.
`;

function launch(python, target, stdio) {
  const child = spawn(python, [adapter, target], { stdio });
  const done = new Promise(resolve => {
    child.once('error', resolve);
    child.once('close', code => resolve(code === 0 ? null : new Error('Bluetooth adapter exited.')));
  });
  return { child, done };
}

async function dump(python, device, output) {
  const { child, done } = launch(python, device, ['pipe', 'pipe', 'inherit']);
  const lines = createInterface({ input: child.stdout });
  let pending, error;

  function fail(cause) {
    error ??= cause;
    if (pending) {
      clearTimeout(pending.timer);
      pending.reject(error);
      pending = undefined;
    }
  }

  function expect(kind) {
    if (error) return Promise.reject(error);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => fail(new Error(`Bluetooth adapter timed out waiting for ${kind}.`)),
        kind === 'ready' ? 30000 : 5000);
      pending = { kind, resolve, reject, timer };
    });
  }

  const radio = new ResourceRadio({
    log: (message, level) => { if (level === 'warn') console.error(message); },
    write: async frame => {
      const sent = expect('sent');
      if (!error) child.stdin.write(JSON.stringify({ write: Buffer.from(frame).toString('hex') }) + '\n');
      await sent;
    },
  });
  const ready = expect('ready');
  child.stdin.on('error', fail);
  void done.then(cause => fail(cause ?? new Error('Bluetooth adapter closed.')));
  lines.on('line', line => {
    try {
      const message = JSON.parse(line);
      if (typeof message.data === 'string') {
        radio.receive(Buffer.from(message.data, 'hex'));
      } else if (pending && message[pending.kind] === true) {
        const { resolve, timer } = pending;
        clearTimeout(timer);
        pending = undefined;
        resolve();
      }
    } catch (cause) {
      fail(cause);
    }
  });

  const stop = () => { radio.stopRequested = true; };
  process.once('SIGINT', stop);
  let connected = false;
  try {
    await ready;
    connected = true;
    let nextProgress = 0.25;
    console.error('Reading live RAM…');
    const result = await radio.readRam(0, RAM_SIZE, fraction => {
      if (fraction < nextProgress) return;
      console.error(`${Math.round(fraction * 100)}% read`);
      nextProgress += 0.25;
    });
    await writeFile(output, result.bytes, { flag: 'wx', mode: 0o600 });
    console.log(`Saved ${result.bytes.length} bytes to ${output}.`);
  } catch (cause) {
    if (connected && !error) await radio.leaveProgramming();
    throw cause;
  } finally {
    process.removeListener('SIGINT', stop);
    child.stdin.end();
    if (error) child.kill();
    lines.close();
    await done;
  }
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      help: { type: 'boolean' },
      device: { type: 'string' },
      output: { type: 'string' },
      python: { type: 'string', default: process.platform === 'win32' ? 'python' : 'python3' },
    },
  });
  const [command, ...inputs] = positionals;
  if (values.help) {
    console.log(usage.trimEnd());
  } else if (command === 'report' && inputs.length && !values.device && !values.output) {
    for (const file of inputs) {
      try { await report(file); }
      catch (error) { console.error(`${file}: ${error.message}`); process.exitCode = 1; }
    }
  } else if (command === 'scan' && !inputs.length && !values.device && !values.output) {
    const { done } = launch(values.python, 'scan', 'inherit');
    const error = await done;
    if (error) throw error;
  } else if (command === 'dump' && !inputs.length && values.device && values.device !== 'scan' && values.output) {
    await dump(values.python, values.device, values.output);
  } else {
    console.error(usage.trimEnd());
    process.exitCode = 2;
  }
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
