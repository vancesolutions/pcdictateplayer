import crypto from "node:crypto";

const MAGIC = Buffer.from("PCD1", "ascii");
const KEY_DERIVATION_SALT = "PCDictate.v1";

function deriveAesKey(alphanumericKey: string): Buffer {
  return crypto.scryptSync(alphanumericKey, KEY_DERIVATION_SALT, 32);
}

export function parsePcdEmbeddedKey(pcdData: Buffer): string | null {
  if (pcdData.length < 6 || !pcdData.subarray(0, 4).equals(MAGIC)) {
    return null;
  }

  const keyLength = pcdData.readUInt16BE(4);
  const keyEnd = 6 + keyLength;
  if (keyEnd > pcdData.length - 28) {
    return null;
  }

  return pcdData.subarray(6, keyEnd).toString("utf8");
}

export function decryptPcdBuffer(
  pcdData: Buffer,
  decryptionKeys: string[],
): { mp3: Buffer; matchedKey: string } | null {
  const embeddedKey = parsePcdEmbeddedKey(pcdData);
  if (!embeddedKey) {
    throw new Error("Invalid .pcd file format.");
  }

  const matchedKey = decryptionKeys.find((key) => key === embeddedKey);
  if (!matchedKey) {
    return null;
  }

  const keyLength = pcdData.readUInt16BE(4);
  const ivStart = 6 + keyLength;
  const iv = pcdData.subarray(ivStart, ivStart + 12);
  const authTag = pcdData.subarray(pcdData.length - 16);
  const ciphertext = pcdData.subarray(ivStart + 12, pcdData.length - 16);
  const aesKey = deriveAesKey(matchedKey);
  const decipher = crypto.createDecipheriv("aes-256-gcm", aesKey, iv);
  decipher.setAuthTag(authTag);
  const mp3 = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return { mp3, matchedKey };
}

export function decryptedFilenameFromPcd(remoteName: string): string {
  return remoteName.toLowerCase().endsWith(".pcd")
    ? remoteName.slice(0, -4)
    : remoteName;
}
