import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export const bundle = 'dist/motty.js';

const hubLimit = 5 * 1024 * 1024;

// The core's mark is a registry symbol, so any copy of the SDK sets this one.
const mark = Symbol.for('@mottyjs/core');

function isMotty(value: unknown): boolean {
  return (
    ((typeof value === 'object' && value !== null) ||
      typeof value === 'function') &&
    mark in value
  );
}

const size = (bytes: number) =>
  bytes < 1024 * 1024
    ? `${(bytes / 1024).toFixed(1)} KiB`
    : `${(bytes / 1024 / 1024).toFixed(1)} MiB`;

// As the Hub's docs build it: no source condition, which only the SDK's own
// workspace knows.
export async function build(entry: string): Promise<void> {
  const built = await Bun.build({
    entrypoints: [entry],
    target: 'node',
    throw: false,
  });
  const [output] = built.outputs;
  if (!built.success || output === undefined) {
    throw new Error(
      [`Could not bundle ${entry}.`, ...built.logs.map(String)].join('\n'),
    );
  }
  await Bun.write(bundle, output);
  const loaded: unknown = await import(pathToFileURL(resolve(bundle)).href);
  if (
    typeof loaded !== 'object' ||
    loaded === null ||
    !('default' in loaded) ||
    !isMotty(loaded.default)
  ) {
    throw new Error(
      `${entry} has no default export that is a motty. Export one with export default motty({ name }).`,
    );
  }
  console.log(`Built ${bundle}, ${size(output.size)}`);
  if (output.size > hubLimit) {
    console.warn(
      `${bundle} is over the ${size(hubLimit)} the Hub takes, so a deploy will be refused.`,
    );
  }
}
