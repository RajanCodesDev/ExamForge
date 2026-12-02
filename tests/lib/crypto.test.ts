import { afterEach, describe, expect, it, vi } from 'vitest';
import { canonicalJson, sha256Hex } from '@/lib/hash';
import { uuid } from '@/lib/id';
import { hashPassword, verifyPassword } from '@/lib/password';

function fakeCrypto(seed: number[]): Crypto {
  return {
    subtle: undefined,
    randomUUID: undefined,
    getRandomValues<T extends ArrayBufferView | null>(array: T): T {
      if (array && 'set' in array) {
        (array as unknown as Uint8Array).set(
          seed.slice(0, (array as unknown as Uint8Array).length),
        );
      }
      return array;
    },
  } as unknown as Crypto;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('hashing', () => {
  it('produces the standard SHA-256 vector', async () => {
    expect(await sha256Hex('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
  });

  it('keeps hashing available without Web Crypto for plain-HTTP LAN use', async () => {
    vi.stubGlobal('crypto', fakeCrypto([0, 1, 2, 3]));
    expect(await sha256Hex('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
  });

  it('canonicalizes object keys recursively', () => {
    expect(canonicalJson({ b: 1, a: { d: 4, c: 3 } })).toBe('{"a":{"c":3,"d":4},"b":1}');
  });
});

describe('identifiers', () => {
  it('creates RFC 4122 version 4 identifiers', () => {
    expect(uuid()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(new Set(Array.from({ length: 50 }, () => uuid())).size).toBe(50);
  });

  it('derives a version 4 identifier without crypto.randomUUID', () => {
    vi.stubGlobal('crypto', fakeCrypto([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15]));
    expect(uuid()).toBe('00010203-0405-4607-8809-0a0b0c0d0e0f');
  });
});

describe('password hashing', () => {
  it('hashes and verifies with the PBKDF2 fallback when subtle crypto is unavailable', async () => {
    vi.stubGlobal('crypto', fakeCrypto([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15]));
    const stored = await hashPassword('LanPass123!');
    expect(stored).toMatch(/^pbkdf2_sha256\$600000\$[A-Za-z0-9+/=]+\$[A-Za-z0-9+/=]+$/);
    expect(stored).not.toContain('LanPass123!');
    expect(await verifyPassword('LanPass123!', stored)).toBe(true);
    expect(await verifyPassword('wrong-password', stored)).toBe(false);
  });
});
