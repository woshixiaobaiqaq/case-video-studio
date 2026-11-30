import {createHash} from 'node:crypto';

export const canonicalizeValue = (value) => {
  if (Array.isArray(value)) return value.map(canonicalizeValue);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map((key) => [key, canonicalizeValue(value[key])]));
  }
  return value;
};

export const canonicalJson = (value) => `${JSON.stringify(canonicalizeValue(value))}\n`;
export const sha256Text = (value) => createHash('sha256').update(value, 'utf8').digest('hex');
export const canonicalHash = (value) => sha256Text(canonicalJson(value));
