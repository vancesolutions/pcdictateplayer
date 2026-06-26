import crypto from "node:crypto";
import fs from "node:fs";

/** PC Dictate encrypted audio container (companion player reads this format). */
const MAGIC = Buffer.from("PCD1", "ascii");
const KEY_DERIVATION_SALT = "PCDictate.v1";

export function isValidEncryptionKey(key: string): boolean {
  return key.length > 0 && /^[a-zA-Z0-9]+$/.test(key);
}

function deriveAesKey(alphanumericKey: string): Buffer {
  return crypto.scryptSync(alphanumericKey, KEY_DERIVATION_SALT, 32);
}

/**
 * Encrypt an MP3 file into a .pcd container with the key embedded in the header.
 * Output path: `{sourceMp3Path}.pcd` (e.g. recording.mp3 → recording.mp3.pcd).
 */
export function createEncryptedPcdFile(sourceMp3Path: string, encryptionKey: string): string {
  if (!isValidEncryptionKey(encryptionKey)) {
    throw new Error("Encryption key must be alphanumeric.");
  }

  const mp3Data = fs.readFileSync(sourceMp3Path);
  const iv = crypto.randomBytes(12);
  const aesKey = deriveAesKey(encryptionKey);
  const cipher = crypto.createCipheriv("aes-256-gcm", aesKey, iv);
  const ciphertext = Buffer.concat([cipher.update(mp3Data), cipher.final()]);
  const authTag = cipher.getAuthTag();

  const keyBuffer = Buffer.from(encryptionKey, "utf8");
  const keyLength = Buffer.alloc(2);
  keyLength.writeUInt16BE(keyBuffer.length, 0);

  const pcdData = Buffer.concat([MAGIC, keyLength, keyBuffer, iv, ciphertext, authTag]);
  const pcdPath = `${sourceMp3Path}.pcd`;
  fs.writeFileSync(pcdPath, pcdData);
  return pcdPath;
}
