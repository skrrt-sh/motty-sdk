import { randomBytes } from 'node:crypto';
import { mkdir, open, readFile, rm, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { json } from './hub.ts';

export type Credentials = { token: string; handle: string; name: string };

export function credentials(body: unknown): Credentials | undefined {
  if (
    typeof body === 'object' &&
    body !== null &&
    'token' in body &&
    typeof body.token === 'string' &&
    'handle' in body &&
    typeof body.handle === 'string' &&
    'name' in body &&
    typeof body.name === 'string'
  ) {
    return { token: body.token, handle: body.handle, name: body.name };
  }
  return undefined;
}

export function credentialsFile(configHome: string | undefined): string {
  return join(
    configHome || join(homedir(), '.config'),
    'motty',
    'credentials.json',
  );
}

export async function readCredentials(
  file: string,
): Promise<Credentials | undefined> {
  let text: string;
  try {
    text = await readFile(file, 'utf8');
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
      return undefined;
    }
    throw error;
  }
  const saved = credentials(json(text));
  if (saved === undefined) {
    throw new Error(
      `${file} is not a saved sign-in. Run bun motty login to sign in again.`,
    );
  }
  return saved;
}

export async function saveCredentials(
  file: string,
  saved: Credentials,
): Promise<void> {
  await mkdir(dirname(file), { recursive: true, mode: 0o700 });
  const handle = await open(file, 'w', 0o600);
  try {
    // The mode given to open applies only to a new file, and an old one may be readable by others.
    await handle.chmod(0o600);
    await handle.writeFile(`${JSON.stringify(saved, null, 2)}\n`);
  } finally {
    await handle.close();
  }
}

export async function forgetCredentials(file: string): Promise<void> {
  await rm(file, { force: true });
}

// The Hub names the token `cli-` and the machine, in at most 40 characters, so the tag that ends
// the name always fits.
const MACHINE_MAX = 36;
const TAG = /^[0-9a-f]{4}$/;

/**
 * This install's name on the Hub: the host name and a tag kept beside the credentials file. A
 * login replaces the token of the same name, so two computers with one host name keep one each.
 * Logging out keeps the tag, and the next login here takes the same name.
 */
export async function machineName(host: string, file: string): Promise<string> {
  const tagFile = join(dirname(file), 'machine');
  let tag = (await readFile(tagFile, 'utf8').catch(() => '')).trim();
  if (!TAG.test(tag)) {
    tag = randomBytes(2).toString('hex');
    await mkdir(dirname(file), { recursive: true, mode: 0o700 });
    await writeFile(tagFile, `${tag}\n`);
  }
  const name = host.trim().slice(0, MACHINE_MAX - tag.length - 1);
  return name ? `${name}-${tag}` : tag;
}
