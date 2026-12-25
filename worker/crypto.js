const encoder = new TextEncoder();

export const randomBytes = (length) => crypto.getRandomValues(new Uint8Array(length));
export const toHex = (bytes) => Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
export const toBase64 = (bytes) => btoa(String.fromCharCode(...bytes));
const fromBase64 = (text) => Uint8Array.from(atob(text), (character) => character.charCodeAt(0));

export async function sha256(text) {
  return toHex(new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(text))));
}

async function hmac(hash, secret, message) {
  const key = await crypto.subtle.importKey('raw', secret, { name: 'HMAC', hash }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', key, message));
}

export const hmacHex = async (secret, text) =>
  toHex(await hmac('SHA-256', encoder.encode(secret), encoder.encode(text)));

// Takes the same time wherever the first difference is.
export function safeEqual(a, b) {
  const [left, right] = [encoder.encode(a), encoder.encode(b)];
  if (left.length !== right.length) return false;
  return left.reduce((difference, byte, i) => difference | (byte ^ right[i]), 0) === 0;
}

// shortcut: 20,000 rounds fit into the CPU time of the free Workers plan; the one-time code
// and the login lock are the main defence. More rounds need a paid plan.
const PBKDF2_ROUNDS = 20_000;

// "pbkdf2$<rounds>$<salt>$<hash>", salt and hash in base64
export async function hashPassword(password, rounds = PBKDF2_ROUNDS, salt = randomBytes(16)) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations: rounds },
    key,
    256,
  );
  return `pbkdf2$${rounds}$${toBase64(salt)}$${toBase64(new Uint8Array(bits))}`;
}

export async function checkPassword(password, stored) {
  const [kind, rounds, salt, hash] = stored.split('$');
  if (kind !== 'pbkdf2' || !hash) return false;
  return safeEqual(await hashPassword(password, Number(rounds), fromBase64(salt)), stored);
}

const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function toBase32(bytes) {
  const bits = Array.from(bytes, (byte) => byte.toString(2).padStart(8, '0')).join('');
  return bits.replace(/.{1,5}/g, (group) => BASE32[parseInt(group.padEnd(5, '0'), 2)]);
}

function fromBase32(text) {
  const bits = Array.from(text, (character) => BASE32.indexOf(character).toString(2).padStart(5, '0')).join(
    '',
  );
  return Uint8Array.from(bits.match(/.{8}/g), (group) => parseInt(group, 2));
}

// One-time codes as in RFC 6238: six digits, a new one every 30 seconds.
export const totpStep = (now) => Math.floor(now / 30_000);

export async function totpCode(secret, step) {
  const counter = new DataView(new ArrayBuffer(8));
  counter.setBigUint64(0, BigInt(step));
  const mac = await hmac('SHA-1', fromBase32(secret), counter);
  const number = new DataView(mac.buffer).getUint32(mac.at(-1) & 15) & 0x7fffffff;
  return String(number % 1_000_000).padStart(6, '0');
}

// The step a code belongs to, or null. Clocks may differ by one step.
export async function findTotpStep(secret, code, now) {
  const current = totpStep(now);
  for (const step of [current, current - 1, current + 1])
    if (safeEqual(await totpCode(secret, step), code)) return step;
  return null;
}
