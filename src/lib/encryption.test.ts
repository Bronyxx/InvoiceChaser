import { describe, expect, it } from 'vitest';
import { decryptToken, encryptToken } from './encrypt.js';

describe('token encryption', () => {
  it('encrypts and decrypts a token', () => {
    const original = 'test-stripe-token-123';

    const encrypted = encryptToken(original);
    const decrypted = decryptToken(encrypted);

    expect(encrypted).not.toBe(original);
    expect(decrypted).toBe(original);
  });

  it('produces different ciphertext each time', () => {
    const original = 'test-stripe-token-123';

    const first = encryptToken(original);
    const second = encryptToken(original);

    expect(first).not.toBe(second);
  });
});