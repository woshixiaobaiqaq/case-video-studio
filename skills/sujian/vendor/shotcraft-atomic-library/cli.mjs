#!/usr/bin/env node

import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';

const home = path.dirname(fileURLToPath(import.meta.url));
const pointer = JSON.parse(await readFile(path.join(home, 'current.json'), 'utf8'));
const snapshot = path.resolve(home, pointer.snapshotPath);
if (!snapshot.startsWith(`${home}${path.sep}`)) throw new Error('SHOTCRAFT_CURRENT_POINTER_ESCAPE');
const requestIndex = process.argv.indexOf('--request');
if (requestIndex >= 0 && process.argv[requestIndex + 1] === '@example') {
  process.argv[requestIndex + 1] = path.join(snapshot, 'examples/semantic-request.json');
}
await import(pathToFileURL(path.join(snapshot, 'cli.mjs')).href);
