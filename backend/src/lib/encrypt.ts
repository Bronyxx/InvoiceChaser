import 'dotenv/config';
import crypto from 'node:crypto';
const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12;
const AUTH_TAG_LENGTH = 16;

function getEncryptionKey(): Buffer {
    const key = process.env.TOKEN_ENCRYPTION_KEY;
    if (!key) {
        throw new Error('Encryption key is not set');
    }
      const buffer = Buffer.from(key, 'base64');
      if(buffer.length!==32){
        console.log("encryption key must be 32 bytes")
      }
      return buffer;
}

export function encryptToken(plainText: string):string {
     const key= getEncryptionKey();
     const iv= crypto.randomBytes(IV_LENGTH);
     const cipher= crypto.createCipheriv(ALGORITHM,key,iv);
      const encrypted = Buffer.concat([
    cipher.update(plainText, 'utf8'),
    cipher.final(),
     ]);
     const authTag = cipher.getAuthTag();
     return [
    iv.toString('base64'),
    authTag.toString('base64'),
    encrypted.toString('base64'),
  ].join('.');

}

export function decryptToken(encryptedToken: string): string {
  const key = getEncryptionKey();

  const [ivBase64, authTagBase64, encryptedBase64] =
    encryptedToken.split('.');

  if (!ivBase64 || !authTagBase64 || !encryptedBase64) {
    throw new Error('Invalid encrypted token format');
  }

  const iv = Buffer.from(ivBase64, 'base64');
  const authTag = Buffer.from(authTagBase64, 'base64');
  const encrypted = Buffer.from(encryptedBase64, 'base64');

  if (iv.length !== IV_LENGTH) {
    throw new Error('Invalid initialization vector');
  }

  if (authTag.length !== AUTH_TAG_LENGTH) {
    throw new Error('Invalid authentication tag');
  }

  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);

  decipher.setAuthTag(authTag);

  const decrypted = Buffer.concat([
    decipher.update(encrypted),
    decipher.final(),
  ]);

  return decrypted.toString('utf8');
}