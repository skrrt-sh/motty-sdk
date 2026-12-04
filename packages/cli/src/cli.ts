#!/usr/bin/env bun
import { parseArgs } from 'node:util';
import { build } from './build.ts';
import { deploy, packageName } from './deploy.ts';
import { init } from './init.ts';
import { checkName } from './name.ts';

const usage = {
  motty: `Create, build and deploy a motty to the Motty Hub.

Usage
  motty init [folder]    Write a starter motty into a new or empty folder
  motty build [entry]    Bundle src/motty.ts, or entry, into dist/motty.js
  motty deploy [name]    Build and deploy dist/motty.js to the Hub

Run motty <command> --help for more.`,
  init: `Usage: motty init [folder]

Writes a starter motty into folder, by default this one, which must be new or
empty. The motty is named after the folder.`,
  build: `Usage: motty build [entry]

Bundles entry, by default src/motty.ts, into dist/motty.js as the Hub takes it.
The default export of entry must be a motty.`,
  deploy: `Usage: motty deploy [name] [--no-build] [--api origin]

Builds dist/motty.js and deploys it to the Hub as name, by default the package
name without its scope. The deploy token is read from MOTTY_DEPLOY_TOKEN.
Create one at https://motty.sh/deploy-tokens

  --no-build      Deploy dist/motty.js as it is
  --api origin    The Hub's API, by default MOTTY_API_ORIGIN or https://api.motty.sh`,
};

function atMostOne(positionals: string[], command: keyof typeof usage) {
  if (positionals.length > 1) throw new Error(usage[command]);
  return positionals[0];
}

async function main([command, ...args]: string[]): Promise<void> {
  switch (command) {
    case 'init': {
      const { values, positionals } = parseArgs({
        args,
        options: { help: { type: 'boolean', short: 'h' } },
        allowPositionals: true,
      });
      if (values.help) return console.log(usage.init);
      return init(atMostOne(positionals, 'init') ?? '.');
    }
    case 'build': {
      const { values, positionals } = parseArgs({
        args,
        options: { help: { type: 'boolean', short: 'h' } },
        allowPositionals: true,
      });
      if (values.help) return console.log(usage.build);
      return build(atMostOne(positionals, 'build') ?? 'src/motty.ts');
    }
    case 'deploy': {
      const { values, positionals } = parseArgs({
        args,
        options: {
          help: { type: 'boolean', short: 'h' },
          build: { type: 'boolean', default: true },
          api: { type: 'string' },
        },
        allowPositionals: true,
        allowNegative: true,
      });
      if (values.help) return console.log(usage.deploy);
      const name = atMostOne(positionals, 'deploy') ?? (await packageName());
      checkName(name);
      const { MOTTY_DEPLOY_TOKEN: token, MOTTY_API_ORIGIN } = Bun.env;
      if (!token) {
        throw new Error(
          'Set MOTTY_DEPLOY_TOKEN, in .env or the environment, to a deploy token from https://motty.sh/deploy-tokens',
        );
      }
      if (values.build) await build('src/motty.ts');
      return deploy({
        name,
        token,
        origin: values.api ?? MOTTY_API_ORIGIN ?? 'https://api.motty.sh',
      });
    }
    case '--help':
    case '-h':
      return console.log(usage.motty);
    default:
      throw new Error(usage.motty);
  }
}

try {
  await main(Bun.argv.slice(2));
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
