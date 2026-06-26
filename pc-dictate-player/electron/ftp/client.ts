import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Client } from "basic-ftp";

export interface FtpCredentials {
  server: string;
  login: string;
  password: string;
}

const REMOTE_DIR = "PC_Dictate";

function parseServerHost(server: string): { host: string; port: number } {
  const trimmed = server.trim().replace(/^ftp:\/\//i, "");
  const [hostPart, portPart] = trimmed.split(":");
  const port = portPart ? Number.parseInt(portPart, 10) : 21;
  return { host: hostPart, port: Number.isFinite(port) ? port : 21 };
}

async function withFtpClient<T>(
  credentials: FtpCredentials,
  timeoutMs: number,
  fn: (client: Client) => Promise<T>,
): Promise<T> {
  const client = new Client(timeoutMs);
  client.ftp.verbose = false;
  const { host, port } = parseServerHost(credentials.server);

  try {
    await client.access({
      host,
      port,
      user: credentials.login,
      password: credentials.password,
      secure: false,
    });
    // ensureDir creates PC_Dictate if needed and leaves cwd inside it.
    await client.ensureDir(REMOTE_DIR);
    return await fn(client);
  } finally {
    client.close();
  }
}

export async function testFtpConnection(credentials: FtpCredentials): Promise<void> {
  const client = new Client(30_000);
  client.ftp.verbose = false;
  const { host, port } = parseServerHost(credentials.server);

  try {
    await client.access({
      host,
      port,
      user: credentials.login,
      password: credentials.password,
      secure: false,
    });
  } finally {
    client.close();
  }
}

export async function listRemotePcdFiles(credentials: FtpCredentials): Promise<string[]> {
  return withFtpClient(credentials, 60_000, async (client) => {
    const files = await client.list();
    return files
      .filter((file) => file.isFile && file.name.toLowerCase().endsWith(".pcd"))
      .map((file) => file.name)
      .sort((a, b) => a.localeCompare(b));
  });
}

export async function downloadRemotePcdFile(
  credentials: FtpCredentials,
  remoteName: string,
): Promise<Buffer> {
  const tempPath = path.join(os.tmpdir(), `pcd-player-${Date.now()}-${remoteName}`);
  await withFtpClient(credentials, 120_000, async (client) => {
    await client.downloadTo(tempPath, remoteName);
  });

  try {
    return fs.readFileSync(tempPath);
  } finally {
    try {
      fs.unlinkSync(tempPath);
    } catch {
      // ignore temp cleanup errors
    }
  }
}

export async function deleteRemotePcdFile(
  credentials: FtpCredentials,
  remoteName: string,
): Promise<void> {
  await withFtpClient(credentials, 60_000, async (client) => {
    await client.remove(remoteName);
  });
}
