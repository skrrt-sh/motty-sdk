import { bundle } from './build.ts';
import { ask } from './hub.ts';

function deployed(body: unknown) {
  if (
    typeof body === 'object' &&
    body !== null &&
    'motty' in body &&
    typeof body.motty === 'string' &&
    'version' in body &&
    typeof body.version === 'number' &&
    'created' in body &&
    typeof body.created === 'boolean'
  ) {
    return { motty: body.motty, version: body.version, created: body.created };
  }
  return undefined;
}

export async function packageName(): Promise<string> {
  const manifest: unknown = await Bun.file('package.json')
    .json()
    .catch(() => undefined);
  if (
    typeof manifest === 'object' &&
    manifest !== null &&
    'name' in manifest &&
    typeof manifest.name === 'string'
  ) {
    return manifest.name.replace(/^@[^/]+\//, '');
  }
  throw new Error(
    'There is no package name to deploy as. Give one: motty deploy <name>',
  );
}

export async function deploy(options: {
  name: string;
  token: string;
  origin: string;
}): Promise<void> {
  const file = Bun.file(bundle);
  if (!(await file.exists())) {
    throw new Error(`There is no ${bundle}. Run motty build first.`);
  }
  const done = await ask(
    {
      origin: options.origin,
      path: `/v1/deploy/${options.name}`,
      what: 'deploy',
    },
    {
      method: 'PUT',
      headers: {
        authorization: `Bearer ${options.token}`,
        'content-type': 'text/javascript; charset=utf-8',
      },
      body: await file.bytes(),
    },
    deployed,
  );
  console.log(
    done.created
      ? `Deployed ${done.motty}, version ${done.version}.`
      : `${done.motty} is unchanged, version ${done.version} already has this bundle.`,
  );
  console.log(
    'Next: write its listing, set a markup and list it at https://motty.sh/my-motties',
  );
}
