#!/usr/bin/env node

import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';

const home = path.dirname(fileURLToPath(import.meta.url));
const pointer = JSON.parse(await readFile(path.join(home, 'current.json'), 'utf8'));
const snapshot = path.resolve(home, pointer.snapshotPath);
if (!snapshot.startsWith(`${home}${path.sep}`)) throw new Error('SHOTCRAFT_CURRENT_POINTER_ESCAPE');
const manifest = JSON.parse(await readFile(path.join(snapshot, 'standalone-manifest.json'), 'utf8'));
if (manifest.snapshotId !== pointer.snapshotId || manifest.snapshotHash !== pointer.snapshotHash) throw new Error('SHOTCRAFT_CURRENT_POINTER_DRIFT');
await import(pathToFileURL(path.join(snapshot, 'verify.mjs')).href);

