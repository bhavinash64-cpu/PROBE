import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

export interface CliCredentials {
  apiBaseUrl: string;
  token: string;
  code: string;
  machineName: string;
  approvedAt: string;
}

export function getCredentialsPath(): string {
  const baseDir = process.env.PROBE_HOME?.trim() || path.join(os.homedir(), '.probe');
  return path.join(baseDir, 'credentials.json');
}

export async function saveCliCredentials(creds: CliCredentials): Promise<string> {
  const filePath = getCredentialsPath();
  await fs.mkdir(path.dirname(filePath), { recursive: true, mode: 0o700 });
  await fs.writeFile(filePath, `${JSON.stringify(creds, null, 2)}\n`, {
    encoding: 'utf8',
    mode: 0o600,
  });
  return filePath;
}

export async function loadCliCredentials(): Promise<CliCredentials | null> {
  const filePath = getCredentialsPath();
  try {
    const raw = await fs.readFile(filePath, 'utf8');
    const parsed = JSON.parse(raw) as Partial<CliCredentials>;
    if (
      typeof parsed.token === 'string' &&
      parsed.token.length > 0 &&
      typeof parsed.apiBaseUrl === 'string'
    ) {
      return {
        apiBaseUrl: parsed.apiBaseUrl,
        token: parsed.token,
        code: typeof parsed.code === 'string' ? parsed.code : '',
        machineName: typeof parsed.machineName === 'string' ? parsed.machineName : os.hostname(),
        approvedAt: typeof parsed.approvedAt === 'string' ? parsed.approvedAt : new Date().toISOString(),
      };
    }
    return null;
  } catch {
    return null;
  }
}

export async function clearCliCredentials(): Promise<boolean> {
  const filePath = getCredentialsPath();
  try {
    await fs.unlink(filePath);
    return true;
  } catch (err) {
    if ((err as NodeJS.ErrnoException)?.code === 'ENOENT') return false;
    throw err;
  }
}
