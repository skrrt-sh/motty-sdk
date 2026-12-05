import { afterAll, beforeEach, expect, test } from 'bun:test';
import { join } from 'node:path';
import { cleanUp, folder, motty, signedIn, starter } from './project.ts';

const token = `md_${'ab'.repeat(24)}`;

const uploads: {
  method: string;
  path: string;
  authorization: string | null;
  body: Uint8Array;
}[] = [];
let answer = () => new Response();

// Stands in for the Hub's deploy endpoint.
const hub = Bun.serve({
  hostname: '127.0.0.1',
  port: 0,
  async fetch(request) {
    uploads.push({
      method: request.method,
      path: new URL(request.url).pathname,
      authorization: request.headers.get('authorization'),
      body: await request.bytes(),
    });
    return answer();
  },
});
const origin = hub.url.origin;

afterAll(async () => {
  hub.stop(true);
  await cleanUp();
});

beforeEach(() => {
  uploads.length = 0;
  answer = () =>
    Response.json(
      {
        motty: 'acme/code-review',
        version: 1,
        bundle_hash: 'f'.repeat(64),
        created: true,
      },
      { status: 201 },
    );
});

const bundle = new TextEncoder().encode('export default "héllo ✓";\n');

async function built(name = '@acme/code-review') {
  const project = await folder();
  await Bun.write(join(project, 'package.json'), JSON.stringify({ name }));
  await Bun.write(join(project, 'dist/motty.js'), bundle);
  return project;
}

const env = { MOTTY_DEPLOY_TOKEN: token, MOTTY_API_ORIGIN: origin };

test('deploy uploads the bundle as the package name without its scope, says what the Hub made and what comes next, and never prints the token', async () => {
  const { code, out, err } = await motty(
    ['deploy', '--no-build'],
    await built(),
    env,
  );

  expect([code, out, err]).toEqual([
    0,
    'Deployed acme/code-review, version 1.\nNext: write its listing, set a markup and list it at https://motty.sh/my-motties\n',
    '',
  ]);
  expect(uploads).toEqual([
    {
      method: 'PUT',
      path: '/v1/deploy/code-review',
      authorization: `Bearer ${token}`,
      body: bundle,
    },
  ]);
});

test('a bundle the Hub already holds is told as unchanged', async () => {
  answer = () =>
    Response.json({
      motty: 'acme/code-review',
      version: 3,
      bundle_hash: 'f'.repeat(64),
      created: false,
    });

  const { code, out } = await motty(
    ['deploy', '--no-build'],
    await built(),
    env,
  );

  expect([code, out]).toEqual([
    0,
    expect.stringContaining(
      'acme/code-review is unchanged, version 3 already has this bundle.\n',
    ),
  ]);
});

test('a name given wins over the package name, and --api over MOTTY_API_ORIGIN', async () => {
  const { code } = await motty(
    ['deploy', 'reviewer', '--no-build', '--api', origin],
    await built(),
    { ...env, MOTTY_API_ORIGIN: 'http://127.0.0.1:1' },
  );

  expect(code).toBe(0);
  expect(uploads.map(({ path }) => path)).toEqual(['/v1/deploy/reviewer']);
});

test.each([['abc'], ['a'.repeat(30)], ['my-motty-2']])(
  'the name %s is one the Hub takes, so it is uploaded',
  async (name) => {
    const { code } = await motty(
      ['deploy', '--no-build'],
      await built(name),
      env,
    );

    expect(code).toBe(0);
    expect(uploads.map(({ path }) => path)).toEqual([`/v1/deploy/${name}`]);
  },
);

test.each([
  ['ab'],
  ['a'.repeat(31)],
  ['Reviewer'],
  ['2reviewer'],
  ['code--review'],
  ['code-review-'],
  ['code_review'],
])('the name %s is refused before any upload', async (name) => {
  const { code, err } = await motty(
    ['deploy', '--no-build'],
    await built(name),
    env,
  );

  expect([code, err]).toEqual([
    1,
    `${name} is not a motty name. A motty name is 3 to 30 lowercase letters, digits and single hyphens, starting with a letter.\n`,
  ]);
  expect(uploads).toEqual([]);
});

test('with no token and no sign-in nothing is uploaded, and the author is told to sign in or set one', async () => {
  const { code, err } = await motty(['deploy', '--no-build'], await built(), {
    MOTTY_API_ORIGIN: origin,
  });

  expect([code, err]).toEqual([
    1,
    'Run bun motty login, or set MOTTY_DEPLOY_TOKEN for CI.\n',
  ]);
  expect(uploads).toEqual([]);
});

const saved = {
  token: `md_${'cd'.repeat(24)}`,
  handle: 'ada',
  name: 'ada-laptop',
};

test('a token in the environment wins over the saved sign-in', async () => {
  const { code } = await motty(['deploy', '--no-build'], await built(), {
    ...env,
    XDG_CONFIG_HOME: await signedIn(saved),
  });

  expect(code).toBe(0);
  expect(uploads.map(({ authorization }) => authorization)).toEqual([
    `Bearer ${token}`,
  ]);
});

test('with no token in the environment the saved sign-in deploys', async () => {
  const { code } = await motty(['deploy', '--no-build'], await built(), {
    MOTTY_API_ORIGIN: origin,
    XDG_CONFIG_HOME: await signedIn(saved),
  });

  expect(code).toBe(0);
  expect(uploads.map(({ authorization }) => authorization)).toEqual([
    `Bearer ${saved.token}`,
  ]);
});

test.each([
  ['deploy_token_revoked', '\nRun bun motty login to sign in again.'],
  ['deploy_token_unknown', '\nRun bun motty login to sign in again.'],
  ['bundle_too_large', ''],
])(
  'a saved token refused with %s is told with the Hub message and code, and a hint to sign in again only when the token is dead',
  async (code, hint) => {
    answer = () =>
      Response.json({ error: { message: 'No.', code } }, { status: 401 });

    const ran = await motty(['deploy', '--no-build'], await built(), {
      MOTTY_API_ORIGIN: origin,
      XDG_CONFIG_HOME: await signedIn(saved),
    });

    expect([ran.code, ran.err]).toEqual([
      1,
      `The Hub refused the deploy: No. (${code})${hint}\n`,
    ]);
  },
);

test('with no bundle and --no-build nothing is uploaded, and the author is told to build', async () => {
  const project = await built();
  await Bun.file(join(project, 'dist/motty.js')).delete();

  const { code, err } = await motty(['deploy', '--no-build'], project, env);

  expect([code, err]).toEqual([
    1,
    'There is no dist/motty.js. Run motty build first.\n',
  ]);
  expect(uploads).toEqual([]);
});

test('deploy builds first, so a source that is not a motty is never uploaded', async () => {
  const project = await built();
  await Bun.write(join(project, 'src/motty.ts'), 'export default 42;\n');

  const { code, err } = await motty(['deploy'], project, env);

  expect([code, err]).toEqual([
    1,
    expect.stringContaining('has no default export that is a motty'),
  ]);
  expect(uploads).toEqual([]);
});

test('deploy builds the starter and uploads the bundle it built', async () => {
  const project = await starter();

  const { code, out } = await motty(['deploy'], project, env);

  expect([code, out]).toEqual([
    0,
    expect.stringMatching(/^Built dist\/motty\.js, .*\nDeployed /),
  ]);
  expect(uploads.map(({ path }) => path)).toEqual(['/v1/deploy/demo']);
  expect(uploads[0]?.body).toEqual(
    await Bun.file(join(project, 'dist/motty.js')).bytes(),
  );
});

test.each([
  [401, 'deploy_token_unknown', 'The deploy token is not one the Hub issued.'],
  [401, 'deploy_token_revoked', 'The deploy token was revoked.'],
  [413, 'bundle_too_large', 'The bundle is over 5 MiB.'],
  [
    400,
    'bundle_not_motty',
    'The bundle has no default export that is a motty.',
  ],
])(
  'a refusal with status %i and code %s is told with the Hub message and code, and fails',
  async (status, code, message) => {
    answer = () =>
      Response.json(
        { error: { message, type: 'invalid_request_error', code } },
        { status },
      );

    const ran = await motty(['deploy', '--no-build'], await built(), env);

    expect([ran.code, ran.err]).toEqual([
      1,
      `The Hub refused the deploy: ${message} (${code})\n`,
    ]);
  },
);

test('an answer that is not the Hub JSON is told by its status, and fails', async () => {
  answer = () =>
    new Response('<html>Bad gateway</html>', {
      status: 502,
      statusText: 'Bad Gateway',
    });

  const { code, err } = await motty(
    ['deploy', '--no-build'],
    await built(),
    env,
  );

  expect([code, err]).toEqual([
    1,
    'The Hub answered with status 502, which is not a deploy.\n',
  ]);
});

test('a Hub that cannot be reached is told, and fails', async () => {
  const { code, err } = await motty(['deploy', '--no-build'], await built(), {
    ...env,
    MOTTY_API_ORIGIN: 'http://127.0.0.1:1',
  });

  expect([code, err]).toEqual([
    1,
    expect.stringContaining('Could not reach the Hub at http://127.0.0.1:1: '),
  ]);
});
