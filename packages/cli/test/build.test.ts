import { afterAll, expect, test } from 'bun:test';
import { join } from 'node:path';
import { cleanUp, folder, motty, starter } from './project.ts';

afterAll(cleanUp);

test.each([
  ['a default export that is not a motty', 'export default 42;\n'],
  ['no default export', 'export const answer = 42;\n'],
])('a source with %s fails the build', async (_case, source) => {
  const project = await folder();
  await Bun.write(join(project, 'src/motty.ts'), source);

  const { code, err } = await motty(['build'], project);

  expect([code, err]).toEqual([
    1,
    'src/motty.ts has no default export that is a motty. Export one with export default motty({ name }).\n',
  ]);
});

test('a source that does not bundle fails with what the bundler says', async () => {
  const project = await folder();
  await Bun.write(join(project, 'src/motty.ts'), 'import "./gone.ts";\n');

  const { code, err } = await motty(['build'], project);

  expect(code).toBe(1);
  expect(err).toStartWith('Could not bundle src/motty.ts.\n');
  expect(err).toContain('./gone.ts');
});

test('a motty bundled past the 5 MiB the Hub takes is built with a warning', async () => {
  const project = await starter();
  await Bun.write(
    join(project, 'src/motty.ts'),
    `import { motty } from "@mottyjs/core";
const padding = "${'x'.repeat(5 * 1024 * 1024)}";
export default motty({ name: padding.length > 0 ? "big" : "small" });
`,
  );

  const { code, out, err } = await motty(['build'], project);

  expect([code, out, err]).toEqual([
    0,
    expect.stringMatching(/^Built dist\/motty\.js, 5\.\d MiB\n$/),
    'dist/motty.js is over the 5.0 MiB the Hub takes, so a deploy will be refused.\n',
  ]);
});
