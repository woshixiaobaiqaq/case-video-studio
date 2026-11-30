import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {canonicalHash} from '../template-lock/canonicalize.mjs';

const bytesHash = (value) => createHash('sha256').update(value).digest('hex');
const inside = (root, relative) => {
  const absolute = path.resolve(root, relative);
  if (absolute !== path.resolve(root) && !absolute.startsWith(`${path.resolve(root)}${path.sep}`)) throw Object.assign(new Error('atomic program path escapes skill root'), {code: 'SHOTCRAFT_ATOMIC_PATH_ESCAPE'});
  return absolute;
};

export async function loadAtomicMotionProgram({skillRoot, atomId, allowReviewOnly = false}) {
  const manifestBytes = await readFile(path.join(skillRoot, 'assets/shotcraft-atomic-motion-library/manifest.json'));
  const manifest = JSON.parse(manifestBytes);
  const {libraryHash, ...manifestWithoutHash} = manifest;
  if (canonicalHash(manifestWithoutHash) !== libraryHash || manifest.effectRefs.length !== 161) throw Object.assign(new Error('atomic motion library manifest mismatch'), {code: 'SHOTCRAFT_ATOMIC_LIBRARY_INVALID'});
  const indexBytes = await readFile(inside(skillRoot, manifest.indexRef.path));
  if (bytesHash(indexBytes) !== manifest.indexRef.sha256) throw Object.assign(new Error('atomic motion search index drifted'), {code: 'SHOTCRAFT_ATOMIC_INDEX_INVALID'});
  for (const ref of manifest.effectRefs) {
    const programBytes = await readFile(inside(skillRoot, ref.path));
    if (bytesHash(programBytes) !== ref.sha256) throw Object.assign(new Error(`atomic effect bytes drifted: ${ref.styleId}`), {code: 'SHOTCRAFT_ATOMIC_EFFECT_HASH_MISMATCH'});
    const effect = JSON.parse(programBytes);
    const atom = effect.atoms.find((item) => item.atomId === atomId);
    if (!atom) continue;
    const {effectHash, ...effectWithoutHash} = effect;
    if (canonicalHash(effectWithoutHash) !== effectHash) throw Object.assign(new Error(`atomic effect seal drifted: ${ref.styleId}`), {code: 'SHOTCRAFT_ATOMIC_EFFECT_HASH_MISMATCH'});
    if (!atom.productionEligible && !allowReviewOnly) throw Object.assign(new Error(`atomic program still requires parity and layer proof: ${atom.atomId}`), {code: 'SHOTCRAFT_ATOMIC_PROGRAM_REVIEW_REQUIRED'});
    const parameters = JSON.parse(atom.programRef.parametersJson);
    if (canonicalHash(parameters) !== atom.programRef.parametersHash) throw Object.assign(new Error(`atomic program parameters drifted: ${atom.atomId}`), {code: 'SHOTCRAFT_ATOMIC_PROGRAM_HASH_MISMATCH'});
    const {programHash, ...portableWithoutHash} = atom.portableProgram ?? {};
    if (!programHash || canonicalHash(portableWithoutHash) !== programHash || atom.portableProgram.abiVersion !== 'shotcraft-portable-atomic-abi-v1'
      || atom.portableProgram.templateImportsAllowed !== false || atom.portableProgram.fixtureImportsAllowed !== false
      || atom.portableProgram.contentPolicy !== 'CURRENT_RUN_BINDING_ONLY' || atom.independentlyCallable !== true) {
      throw Object.assign(new Error(`portable atomic ABI drifted: ${atom.atomId}`), {code: 'SHOTCRAFT_PORTABLE_ATOMIC_PROGRAM_INVALID'});
    }
    const sourceBytes = await readFile(inside(skillRoot, atom.codeRef.sourcePath));
    if (bytesHash(sourceBytes) !== atom.codeRef.sourceSha256) throw Object.assign(new Error(`atomic source code drifted: ${atom.atomId}`), {code: 'SHOTCRAFT_ATOMIC_SOURCE_HASH_MISMATCH'});
    return {libraryRef: {id: manifest.libraryId, sha256: manifest.libraryHash}, effectRef: {id: effect.styleId, sha256: effect.effectHash}, atom, parameters};
  }
  throw Object.assign(new Error(`unknown Shotcraft atom: ${atomId}`), {code: 'SHOTCRAFT_ATOM_NOT_FOUND'});
}
