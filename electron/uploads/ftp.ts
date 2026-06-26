import fs from "node:fs";
import path from "node:path";
import { Client } from "basic-ftp";

export interface FtpCredentials {
  server: string;
  login: string;
  password: string;
}

function parseServerHost(server: string): { host: string; port: number } {
  const trimmed = server.trim().replace(/^ftp:\/\//i, "");
  const [hostPart, portPart] = trimmed.split(":");
  const port = portPart ? Number.parseInt(portPart, 10) : 21;
  return { host: hostPart, port: Number.isFinite(port) ? port : 21 };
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

export async function uploadViaFtp(
  credentials: FtpCredentials,
  filePath: string,
): Promise<string> {
  const client = new Client(120_000);
  client.ftp.verbose = false;

  const { host, port } = parseServerHost(credentials.server);
  const filename = path.basename(filePath);

  try {
    await client.access({
      host,
      port,
      user: credentials.login,
      password: credentials.password,
      secure: false,
    });

    await client.ensureDir("PC_Dictate");
    await client.uploadFrom(filePath, filename);
    return `ftp://${host}:${port}/PC_Dictate/${filename}`;
  } finally {
    client.close();
  }
}
