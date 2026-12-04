import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { $, Glob } from 'bun';
import { cleanUp, folder, motty, starter } from './project.ts';

afterAll(cleanUp);

test('init writes a starter named after its folder, on the SDK packages of its own version', async () => {
  const project = join(await folder(), 'code-review');

  const { code, out } = await motty(['init', project], await folder());
  const files = await Array.fromAsync(
    new Glob('**').scan({ cwd: project, dot: true }),
  );
  const manifest = await Bun.file(join(project, 'package.json')).json();
  const { version } = await Bun.file(
    join(import.meta.dir, '../../core/package.json'),
  ).json();

  expect([code, out]).toEqual([0, expect.stringContaining('bun run deploy')]);
  expect(files.sort()).toEqual([
    '.gitignore',
    'README.md',
    'package.json',
    'src/motty.ts',
    'src/serve.ts',
    'test/motty.test.ts',
    'tsconfig.json',
  ]);
  expect(manifest.name).toBe('code-review');
  expect(
    new Set(
      Object.entries({
        ...manifest.dependencies,
        ...manifest.devDependencies,
      }).flatMap(([name, range]) =>
        name.startsWith('@mottyjs/') ? [range] : [],
      ),
    ),
  ).toEqual(new Set([version]));
  expect(await Bun.file(join(project, 'src/motty.ts')).text()).toContain(
    'motty({ name: "code-review" })',
  );
});

test('init refuses a folder that is not empty and leaves it as it was', async () => {
  const project = join(await folder(), 'demo');
  await Bun.write(join(project, 'notes.md'), 'mine');

  const { code, err } = await motty(['init'], project);

  expect([code, err]).toEqual([1, expect.stringContaining('is not empty')]);
  expect(await readdir(project)).toEqual(['notes.md']);
});

test('init refuses a folder whose name the Hub would refuse as a motty name', async () => {
  const project = join(await folder(), 'My_Motty');

  const { code, err } = await motty(['init', project], await folder());

  expect([code, err]).toEqual([
    1,
    expect.stringContaining('My_Motty is not a motty name'),
  ]);
  expect(await Bun.file(join(project, 'package.json')).exists()).toBe(false);
});

describe('the starter, installed', () => {
  let project = '';

  beforeAll(async () => {
    project = await starter();
  });

  test('passes its own test', async () => {
    const ran = await $`bun test`.cwd(project).nothrow().quiet();

    expect([ran.exitCode, ran.stderr.toString()]).toEqual([
      0,
      expect.stringContaining('1 pass'),
    ]);
  });

  test('type-checks under its own config', async () => {
    const checked = await $`bun tsc -p ${join(project, 'tsconfig.json')}`
      .cwd(join(import.meta.dir, '../../..'))
      .nothrow()
      .quiet();

    expect([checked.stdout.toString(), checked.exitCode]).toEqual(['', 0]);
  });

  test('builds, without a warning, the very bundle the Hub docs command builds', async () => {
    const docs = join(await folder(), 'motty.js');
    await $`bun build src/motty.ts --target=node --outfile=${docs}`
      .cwd(project)
      .quiet();

    const built = await $`bun run build`.cwd(project).nothrow().quiet();

    expect([built.exitCode, built.stderr.toString()]).toEqual([
      0,
      '$ motty build\n',
    ]);
    expect(await Bun.file(join(project, 'dist/motty.js')).text()).toBe(
      await Bun.file(docs).text(),
    );
  });
});
