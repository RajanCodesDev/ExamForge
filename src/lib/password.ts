import { pbkdf2Async } from '@noble/hashes/pbkdf2.js';
import { sha256 } from '@noble/hashes/sha2.js';

const ITERATIONS = 600_000;
const KEY_LENGTH_BITS = 256;
const SALT_BYTES = 16;
const ALGORITHM = 'PBKDF2';
const PREFIX = 'pbkdf2_sha256';

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function base64ToBytes(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

async function derive(password: string, salt: Uint8Array, iterations: number): Promise<Uint8Array> {
  if (typeof globalThis.crypto?.subtle?.deriveBits === 'function') {
    const key = await globalThis.crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(password),
      ALGORITHM,
      false,
      ['deriveBits'],
    );
    const bits = await globalThis.crypto.subtle.deriveBits(
      { name: ALGORITHM, salt: salt as BufferSource, iterations, hash: 'SHA-256' },
      key,
      KEY_LENGTH_BITS,
    );
    return new Uint8Array(bits);
  }

  // Plain-HTTP LAN development is not a secure context, so Web Crypto's PBKDF2 is
  // unavailable. The audited JS implementation keeps the same parameters and hash.
  return pbkdf2Async(sha256, new TextEncoder().encode(password), salt, {
    c: iterations,
    dkLen: KEY_LENGTH_BITS / 8,
    asyncTick: 40,
  });
}

export async function hashPassword(password: string): Promise<string> {
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  const derived = await derive(password, salt, ITERATIONS);
  return `${PREFIX}$${ITERATIONS}$${bytesToBase64(salt)}$${bytesToBase64(derived)}`;
}

function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let index = 0; index < a.length; index += 1) {
    diff |= (a[index] ?? 0) ^ (b[index] ?? 0);
  }
  return diff === 0;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split('$');
  if (parts.length !== 4 || parts[0] !== PREFIX) return false;
  const iterations = Number(parts[1]);
  if (!Number.isInteger(iterations) || iterations < 10_000) return false;
  try {
    const salt = base64ToBytes(parts[2] ?? '');
    const expected = base64ToBytes(parts[3] ?? '');
    const derived = await derive(password, salt, iterations);
    return timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}
