import { db } from '@/db/db';

/**
 * API keys are encrypted with AES-GCM using a NON-EXTRACTABLE device key stored in IndexedDB.
 * The key material can never be read out by script or included in a backup, so an exported
 * file (or a peek at the database) reveals only ciphertext.
 */
async function deviceKey(): Promise<CryptoKey> {
  const row = await db.keys.get('device');
  if (row) return row.key;
  const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  await db.keys.put({ id: 'device', key });
  return key;
}
const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export async function encryptSecret(plain: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await deviceKey(), new TextEncoder().encode(plain)));
  return `${b64(iv)}.${b64(ct)}`;
}
export async function decryptSecret(cipher: string) {
  const [iv, ct] = cipher.split('.');
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(iv) }, await deviceKey(), unb64(ct));
  return new TextDecoder().decode(pt);
}
