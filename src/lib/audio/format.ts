export const RECORDING_EXTENSION = "mp3";
export const RECORDING_MIME_TYPE = "audio/mpeg";

export function sanitizeFilenamePart(value: string): string {
  return value.replace(/[\\/:*?"<>|]/g, "").trim();
}

function formatRecordedTime12h(date: Date): string {
  const hours24 = date.getHours();
  const minutes = date.getMinutes();
  const suffix = hours24 >= 12 ? "p" : "a";
  let hours12 = hours24 % 12;
  if (hours12 === 0) hours12 = 12;
  return `${hours12}${String(minutes).padStart(2, "0")}${suffix}`;
}

export function buildRecordingFilename(
  prefix: string,
  workType: string,
  duration: number,
  recordedAt: Date = new Date(),
): string {
  const mo = String(recordedAt.getMonth() + 1).padStart(2, "0");
  const d = String(recordedAt.getDate()).padStart(2, "0");
  const y = recordedAt.getFullYear();
  const recordedTime = formatRecordedTime12h(recordedAt);
  const lengthSeconds = `${Math.max(0, Math.round(duration))}secs`;
  const safePrefix = sanitizeFilenamePart(prefix) || "PCDictate";
  const safeWorkType = sanitizeFilenamePart(workType) || "Recording";
  return `${safePrefix}_${safeWorkType}_${mo}_${d}_${y}_${recordedTime}_${lengthSeconds}.${RECORDING_EXTENSION}`;
}
