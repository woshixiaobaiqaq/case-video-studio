#!/usr/bin/env node
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=path.dirname(fileURLToPath(import.meta.url));
const sha256=(bytes)=>createHash('sha256').update(bytes).digest('hex');
const manifest=JSON.parse(await readFile(path.join(root,'standalone-manifest.json'),'utf8'));
const errors=[];
for(const ref of manifest.files){try{const bytes=await readFile(path.join(root,ref.path));if(sha256(bytes)!==ref.sha256)errors.push('HASH_MISMATCH:'+ref.path)}catch{errors.push('MISSING:'+ref.path)}}
const registry=JSON.parse(await readFile(path.join(root,'assets/shotcraft-atomic-motion-registry.json'),'utf8'));
const atoms=registry.effects.flatMap((effect)=>effect.atoms);
if(registry.effects.length!==161)errors.push('STYLE_COUNT');
if(atoms.length!==758)errors.push('ATOM_COUNT');
if(registry.policy.aiMayGenerateStyleOrAtomId!==false)errors.push('AI_ID_POLICY');
console.log(JSON.stringify({ok:errors.length===0,snapshotId:manifest.snapshotId,styles:registry.effects.length,atoms:atoms.length,files:manifest.files.length,errors}));
process.exitCode=errors.length?1:0;
