import { readdir } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';
import { version } from '../package.json' with { type: 'json' };
import { checkName } from './name.ts';
import { starter } from './starter.ts';

async function isEmpty(folder: string): Promise<boolean> {
  try {
    return (await readdir(folder)).length === 0;
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
      return true;
    }
    throw error;
  }
}

export async function init(folder: string): Promise<void> {
  const name = basename(resolve(folder));
  checkName(name);
  if (!(await isEmpty(folder))) {
    throw new Error(`${folder} is not empty. Give a new or empty folder.`);
  }
  for (const [path, text] of Object.entries(starter(name, version))) {
    await Bun.write(join(folder, path), text);
  }
  const steps = [
    'bun install',
    'bun test',
    'bunx motty login',
    'bun run deploy',
  ];
  if (resolve(folder) !== process.cwd()) steps.unshift(`cd ${folder}`);
  console.log(
    `Created the motty ${name}. Next:\n\n${steps.map((step) => `  ${step}`).join('\n')}`,
  );
}
