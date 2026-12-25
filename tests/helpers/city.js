import fs from 'node:fs';
import path from 'node:path';
import { decodeNetwork } from '../../src/engine/network.js';

export const root = path.resolve(import.meta.dirname, '../..');
export const readBytes = (file) => fs.readFileSync(path.join(root, file));
export const readText = (file) => fs.readFileSync(path.join(root, file), 'utf8');
export const readJson = (file) => JSON.parse(readText(file));

export function readNetwork() {
  const network = readJson('data/city/routing/routing.json');
  const join = (files) => {
    const bytes = Buffer.concat(files.map((file) => readBytes(`data/city/${file}`)));
    return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length);
  };
  const snapIndex = Object.assign({}, ...network.snapIndex.map((file) => readJson(`data/city/${file}`)));
  return decodeNetwork(network, join(network.nodes), join(network.edges), snapIndex);
}
