import { cp, mkdir, mkdtemp, readdir, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { $ } from 'bun';

const root = join(import.meta.dir, '../../..');
const cli = join(import.meta.dir, '../src/cli.ts');

const made: string[] = [];

export async function folder() {
  const path = await mkdtemp(join(tmpdir(), 'motty-cli-'));
  made.push(path);
  return path;
}

// The user's own token, sign-in or Hub must never reach a test.
const { PATH, HOME, TMPDIR } = Bun.env;

export async function motty(
  args: string[],
  cwd: string,
  env: { [name: string]: string } = {},
) {
  const ran = await $`${process.execPath} ${cli} ${args}`
    .cwd(cwd)
    .env({ PATH, HOME, TMPDIR, XDG_CONFIG_HOME: await folder(), ...env })
    .nothrow()
    .quiet();
  return {
    code: ran.exitCode,
    out: ran.stdout.toString(),
    err: ran.stderr.toString(),
  };
}

let compiled: Promise<string> | undefined;

export async function cleanUp() {
  compiled = undefined;
  await Promise.all(
    made.splice(0).map((path) => rm(path, { recursive: true, force: true })),
  );
}

// The JavaScript and declarations a pack builds, compiled once for every test.
function compile() {
  compiled ??= folder().then(async (built) => {
    await $`bun tsc -p tsconfig.build.json --outDir ${built}`.cwd(root).quiet();
    return built;
  });
  return compiled;
}

// Installed as from the registry, with the bundler's and the compiler's view
// of a package its JavaScript and declarations, not the workspace's sources.
export async function install(project: string) {
  const built = await compile();
  const modules = join(project, 'node_modules');
  for (const name of await readdir(join(root, 'packages'))) {
    const installed = join(modules, '@mottyjs', name);
    await cp(join(root, 'packages', name, 'src'), join(installed, 'src'), {
      recursive: true,
    });
    await cp(join(built, name, 'src'), join(installed, 'dist'), {
      recursive: true,
    });
    await cp(
      join(root, 'packages', name, 'package.json'),
      join(installed, 'package.json'),
    );
  }
  await mkdir(join(modules, '.bin'));
  await symlink(
    join(modules, '@mottyjs', 'cli', 'src', 'cli.ts'),
    join(modules, '.bin', 'motty'),
  );
  await mkdir(join(modules, '@types'));
  await symlink(
    join(root, 'node_modules', '@types', 'bun'),
    join(modules, '@types', 'bun'),
  );
}

export async function starter() {
  const project = join(await folder(), 'demo');
  await motty(['init', project], tmpdir());
  await install(project);
  return project;
}

// A config folder holding the sign-in motty login saves.
export async function signedIn(saved: {
  token: string;
  handle: string;
  name: string;
}) {
  const config = await folder();
  await Bun.write(
    join(config, 'motty', 'credentials.json'),
    JSON.stringify(saved),
  );
  return config;
}
