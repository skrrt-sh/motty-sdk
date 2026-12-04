import { bundle } from './build.ts';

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

function refusal(body: unknown) {
  if (
    typeof body === 'object' &&
    body !== null &&
    'error' in body &&
    typeof body.error === 'object' &&
    body.error !== null &&
    'message' in body.error &&
    typeof body.error.message === 'string' &&
    'code' in body.error &&
    typeof body.error.code === 'string'
  ) {
    return `${body.error.message} (${body.error.code})`;
  }
  return undefined;
}

function json(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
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
  let reply: Response;
  try {
    reply = await fetch(new URL(`/v1/deploy/${options.name}`, options.origin), {
      method: 'PUT',
      headers: {
        authorization: `Bearer ${options.token}`,
        'content-type': 'text/javascript; charset=utf-8',
      },
      body: await file.bytes(),
    });
  } catch (error) {
    throw new Error(
      `Could not reach the Hub at ${options.origin}: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  const body = json(await reply.text());
  const done = reply.ok ? deployed(body) : undefined;
  if (done === undefined) {
    const refused = refusal(body);
    throw new Error(
      refused === undefined
        ? `The Hub answered with status ${reply.status}, which is not a deploy.`
        : `The Hub refused the deploy: ${refused}`,
    );
  }
  console.log(
    done.created
      ? `Deployed ${done.motty}, version ${done.version}.`
      : `${done.motty} is unchanged, version ${done.version} already has this bundle.`,
  );
  console.log(
    'Next: write its listing, set a markup and list it at https://motty.sh/my-motties',
  );
}
