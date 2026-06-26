import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execSync } from "node:child_process";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");
const releaseDir = path.join(root, "release");
const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
const version = pkg.version;

function formatBytes(bytes) {
  if (bytes >= 1_000_000) return `${(bytes / 1_000_000).toFixed(2)} MB`;
  return `${Math.round(bytes / 1000)} KB`;
}

function listFiles(dir, prefix = "") {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const lines = [];

  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      lines.push(...listFiles(fullPath, `${prefix}${entry.name}/`));
      continue;
    }

    const stat = fs.statSync(fullPath);
    lines.push({
      path: `${prefix}${entry.name}`,
      size: stat.size,
    });
  }

  return lines;
}

const webDir = path.join(releaseDir, "web");
const webZip = path.join(releaseDir, `PC-Dictate-Web-${version}.zip`);

if (fs.existsSync(webDir)) {
  if (fs.existsSync(webZip)) fs.unlinkSync(webZip);
  execSync(
    `powershell -NoProfile -Command "Compress-Archive -Path '${webDir}\\*' -DestinationPath '${webZip}' -Force"`,
    { stdio: "inherit" },
  );
}

const artifacts = fs
  .readdirSync(releaseDir)
  .filter((name) =>
    !name.startsWith("RELEASE-")
    && name !== "web"
    && name !== "win-unpacked"
    && name !== "builder-debug.yml"
    && !name.endsWith(".blockmap")
    && !name.startsWith("__"))
  .map((name) => {
    const fullPath = path.join(releaseDir, name);
    if (!fs.statSync(fullPath).isFile()) return null;
    return { name, size: fs.statSync(fullPath).size };
  })
  .filter(Boolean);

const lines = [
  "PC Dictate Release Package",
  `Version: ${version}`,
  `Built: ${new Date().toISOString()}`,
  "",
  "Distribution files:",
  ...artifacts.map((file) => `- ${file.name} (${formatBytes(file.size)})`),
  "",
  "Desktop (Windows)",
  "  Install PC-Dictate-{version}-x64.exe on Windows 10/11.",
  "  Or unzip PC-Dictate-{version}-x64.zip for a portable copy.",
  "  Includes recording, MP3 export, FTP upload, and encryption.",
  "",
  "Web (static hosting)",
  "  Upload the contents of release/web/ or PC-Dictate-Web-{version}.zip",
  "  to any static web host (HTTPS required for microphone access).",
  "  Best experience in Chrome or Edge.",
  "",
  "Web bundle contents:",
];

if (fs.existsSync(webDir)) {
  for (const file of listFiles(webDir)) {
    lines.push(`  ${file.path} (${formatBytes(file.size)})`);
  }
}

lines.push("");
lines.push("From the creators at https://vance.solutions");

fs.writeFileSync(path.join(releaseDir, "RELEASE-NOTES.txt"), `${lines.join("\n")}\n`, "utf8");
console.log(`Release notes written to release/RELEASE-NOTES.txt`);

for (const file of artifacts) {
  console.log(`${file.name} (${formatBytes(file.size)})`);
}
