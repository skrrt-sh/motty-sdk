#!/usr/bin/env bun
import { hostname } from 'node:os';
import { parseArgs } from 'node:util';
import { openBrowser } from './browser.ts';
import { build } from './build.ts';
import {
  credentialsFile,
  machineName,
  readCredentials,
} from './credentials.ts';
import { deploy, packageName } from './deploy.ts';
import { Refused } from './hub.ts';
import { init } from './init.ts';
import { login, logout } from './login.ts';
import { checkName } from './name.ts';

const origins = {
  api: { variable: 'MOTTY_API_ORIGIN', fallback: 'https://api.motty.sh' },
  app: { variable: 'MOTTY_APP_ORIGIN', fallback: 'https://motty.sh' },
} as const;

function origin(which: keyof typeof origins, given: string | undefined) {
  const { variable, fallback } = origins[which];
  return given ?? Bun.env[variable] ?? fallback;
}

const { XDG_CONFIG_HOME, MOTTY_DEPLOY_TOKEN } = Bun.env;
const credentials = credentialsFile(XDG_CONFIG_HOME);

const usage = {
  motty: `Create, build and deploy a motty to the Motty Hub.

Usage
  motty init [folder]    Write a starter motty into a new or empty folder
  motty build [entry]    Bundle src/motty.ts, or entry, into dist/motty.js
  motty deploy [name]    Build and deploy dist/motty.js to the Hub
  motty login            Sign in and save a deploy token on this machine
  motty logout           Revoke that token and delete it

Run motty <command> --help for more.`,
  init: `Usage: motty init [folder]

Writes a starter motty into folder, by default this one, which must be new or
empty. The motty is named after the folder.`,
  build: `Usage: motty build [entry]

Bundles entry, by default src/motty.ts, into dist/motty.js as the Hub takes it.
The default export of entry must be a motty.`,
  deploy: `Usage: motty deploy [name] [--no-build] [--api origin]

Builds dist/motty.js and deploys it to the Hub as name, by default the package
name without its scope. The deploy token is MOTTY_DEPLOY_TOKEN, else the one
motty login saved. For CI create one at https://motty.sh/deploy-tokens

  --no-build      Deploy dist/motty.js as it is
  --api origin    The Hub's API, by default ${origins.api.variable} or ${origins.api.fallback}`,
  login: `Usage: motty login [--app origin]

Signs you in in the browser and saves a deploy token for this machine in
${credentials}

  --app origin    The Hub, by default ${origins.app.variable} or ${origins.app.fallback}`,
  logout: `Usage: motty logout [--app origin]

Revokes the deploy token motty login saved and deletes it from this machine.

  --app origin    The Hub, by default ${origins.app.variable} or ${origins.app.fallback}`,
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
      // CI sets the token, so the saved one is read only on a machine without it.
      const saved = MOTTY_DEPLOY_TOKEN
        ? undefined
        : await readCredentials(credentials);
      const token = MOTTY_DEPLOY_TOKEN || saved?.token;
      if (!token) {
        throw new Error(
          'Run bun motty login, or set MOTTY_DEPLOY_TOKEN for CI.',
        );
      }
      if (values.build) await build('src/motty.ts');
      try {
        return await deploy({ name, token, origin: origin('api', values.api) });
      } catch (error) {
        if (
          saved !== undefined &&
          error instanceof Refused &&
          (error.code === 'deploy_token_revoked' ||
            error.code === 'deploy_token_unknown')
        ) {
          throw new Error(
            `${error.message}\nRun bun motty login to sign in again.`,
          );
        }
        throw error;
      }
    }
    case 'login':
    case 'logout': {
      const { values, positionals } = parseArgs({
        args,
        options: {
          help: { type: 'boolean', short: 'h' },
          app: { type: 'string' },
        },
        allowPositionals: true,
      });
      if (values.help) return console.log(usage[command]);
      if (positionals.length > 0) throw new Error(usage[command]);
      const app = origin('app', values.app);
      return command === 'login'
        ? login({
            app,
            machine: await machineName(hostname(), credentials),
            file: credentials,
            open: openBrowser,
            sleep: Bun.sleep,
          })
        : logout({ app, file: credentials });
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
