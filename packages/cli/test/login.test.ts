import { afterAll, beforeEach, expect, spyOn, test } from 'bun:test';
import { chmod, stat } from 'node:fs/promises';
import { hostname } from 'node:os';
import { join } from 'node:path';
import { machineName } from '../src/credentials.ts';
import { login } from '../src/login.ts';
import { cleanUp, folder, motty, signedIn } from './project.ts';

const token = `md_${'cd'.repeat(24)}`;

const requests: {
  path: string;
  type: string | null;
  authorization: string | null;
  body: unknown;
}[] = [];
let started = () => new Response();
let polls: (() => Response)[] = [];
let signedOut = () => new Response();

function refuse(status: number, code: string, message = `Said ${code}.`) {
  return () => Response.json({ error: { code, message } }, { status });
}

const pending = refuse(400, 'authorization_pending');

// Stands in for the Hub's sign-in endpoints.
const hub = Bun.serve({
  hostname: '127.0.0.1',
  port: 0,
  async fetch(request) {
    const path = new URL(request.url).pathname;
    requests.push({
      path,
      type: request.headers.get('content-type'),
      authorization: request.headers.get('authorization'),
      body: await request.json(),
    });
    if (path === '/api/cli/login') return started();
    if (path === '/api/cli/token') return (polls.shift() ?? pending)();
    if (path === '/api/cli/logout') return signedOut();
    return new Response(null, { status: 404 });
  },
});
const origin = hub.url.origin;

afterAll(async () => {
  hub.stop(true);
  await cleanUp();
});

beforeEach(() => {
  requests.length = 0;
  polls = [];
  started = () =>
    Response.json(
      {
        device_code: 'device-1',
        user_code: 'WDJB-MJHT',
        verification_uri: `${origin}/cli`,
        verification_uri_complete: `${origin}/cli?code=WDJB-MJHT`,
        expires_in: 600,
        interval: 5,
      },
      { status: 201 },
    );
  signedOut = () => Response.json({ revoked: true });
});

const approved = () =>
  Response.json({ token, handle: 'ada', name: 'ada-laptop' });

async function signIn({ opens = true, file = '' } = {}) {
  const saved = file || join(await folder(), 'motty', 'credentials.json');
  const lines: unknown[] = [];
  const waits: number[] = [];
  const opened: string[] = [];
  const log = spyOn(console, 'log').mockImplementation((line) => {
    lines.push(line);
  });
  try {
    const error = await login({
      app: origin,
      machine: `  ${'m'.repeat(45)}\n`,
      file: saved,
      open: async (url) => {
        opened.push(url);
        return opens;
      },
      sleep: async (ms) => {
        waits.push(ms);
      },
    }).then(
      () => undefined,
      (failed: unknown) => (failed instanceof Error ? failed.message : failed),
    );
    return { error, lines, waits, opened, file: saved };
  } finally {
    log.mockRestore();
  }
}

test('login opens the browser, waits out pending and slow_down, then saves the token for the owner alone and says who signed in', async () => {
  polls = [pending, refuse(400, 'slow_down'), approved];

  const { error, lines, waits, opened, file } = await signIn();

  expect(error).toBeUndefined();
  expect(opened).toEqual([`${origin}/cli?code=WDJB-MJHT`]);
  expect(lines).toEqual([
    `Opening ${origin}/cli?code=WDJB-MJHT`,
    'Check the browser shows WDJB-MJHT, then approve.',
    'Signed in as ada. Token ada-laptop saved.',
  ]);
  expect(waits).toEqual([5000, 5000, 10000]);
  expect(requests).toEqual([
    {
      path: '/api/cli/login',
      type: 'application/json',
      authorization: null,
      body: { machine: 'm'.repeat(40) },
    },
    ...Array(3).fill({
      path: '/api/cli/token',
      type: 'application/json',
      authorization: null,
      body: { device_code: 'device-1' },
    }),
  ]);
  expect(await Bun.file(file).json()).toEqual({
    token,
    handle: 'ada',
    name: 'ada-laptop',
  });
  expect((await stat(file)).mode & 0o777).toBe(0o600);
  expect((await stat(join(file, '..'))).mode & 0o777).toBe(0o700);
});

test('a new login replaces the saved sign-in, and a file others could read ends up the owner’s alone', async () => {
  const file = join(
    await signedIn({ token: 'md_old', handle: 'ada', name: 'old' }),
    'motty',
    'credentials.json',
  );
  await chmod(file, 0o644);
  polls = [approved];

  const { error } = await signIn({ file });

  expect(error).toBeUndefined();
  expect(await Bun.file(file).json()).toEqual({
    token,
    handle: 'ada',
    name: 'ada-laptop',
  });
  expect((await stat(file)).mode & 0o777).toBe(0o600);
});

test('when the browser cannot be opened, the author is told where to enter the code, and the sign-in still completes', async () => {
  polls = [approved];

  const { error, lines } = await signIn({ opens: false });

  expect(error).toBeUndefined();
  expect(lines).toEqual([
    `Open ${origin}/cli and enter WDJB-MJHT`,
    'Signed in as ada. Token ada-laptop saved.',
  ]);
});

test.each([
  [
    'denied in the browser',
    refuse(400, 'access_denied'),
    'The sign-in was denied in the browser.',
  ],
  [
    'expired on the Hub',
    refuse(400, 'expired_token'),
    'The code expired. Run bun motty login again.',
  ],
  [
    'refused as an invalid grant',
    refuse(400, 'invalid_grant', 'The code is not one the Hub issued.'),
    'The Hub refused the sign-in: The code is not one the Hub issued. (invalid_grant)',
  ],
  [
    'refused for an account that is not an author',
    refuse(403, 'not_an_author', 'Only authors can deploy.'),
    'The Hub refused the sign-in: Only authors can deploy. (not_an_author)',
  ],
  [
    'answered with something other than the Hub JSON',
    () => new Response('<html>Bad gateway</html>', { status: 502 }),
    'The Hub answered with status 502, which is not a sign-in.',
  ],
])(
  'a sign-in %s stops polling, is told in one line, and saves nothing',
  async (_case, answer, message) => {
    polls = [pending, answer];

    const { error, file } = await signIn();

    expect(error).toBe(message);
    expect(
      requests.filter(({ path }) => path === '/api/cli/token'),
    ).toHaveLength(2);
    expect(await Bun.file(file).exists()).toBe(false);
  },
);

test('a code that runs out of time while polling, slow_down counted in, expires without another poll', async () => {
  started = () =>
    Response.json(
      {
        device_code: 'device-1',
        user_code: 'WDJB-MJHT',
        verification_uri: `${origin}/cli`,
        verification_uri_complete: `${origin}/cli?code=WDJB-MJHT`,
        expires_in: 12,
        interval: 5,
      },
      { status: 201 },
    );
  polls = [refuse(400, 'slow_down')];

  const { error, waits, file } = await signIn();

  expect(error).toBe('The code expired. Run bun motty login again.');
  expect(waits).toEqual([5000]);
  expect(await Bun.file(file).exists()).toBe(false);
});

test('a sign-in the Hub will not start is told with its message and code, and opens nothing', async () => {
  started = refuse(429, 'rate_limited', 'Too many sign-ins.');

  const { error, opened } = await signIn();

  expect(error).toBe(
    'The Hub refused the sign-in: Too many sign-ins. (rate_limited)',
  );
  expect(opened).toEqual([]);
});

test('motty login with a Hub that cannot be reached is told, and fails', async () => {
  const { code, err } = await motty(
    ['login', '--app', 'http://127.0.0.1:1'],
    await folder(),
  );

  expect([code, err]).toEqual([
    1,
    expect.stringContaining('Could not reach the Hub at http://127.0.0.1:1: '),
  ]);
});

test('an install is named after the host and a tag it keeps, so a login replaces only its own token', async () => {
  const file = join(await folder(), 'motty', 'credentials.json');
  const name = await machineName(' ada-laptop ', file);

  expect(name).toMatch(/^ada-laptop-[0-9a-f]{4}$/);
  expect(await machineName('ada-laptop', file)).toBe(name);
  expect(await machineName('m'.repeat(45), file)).toBe(
    `${'m'.repeat(31)}-${name.slice(-4)}`,
  );
  expect(await machineName('  ', file)).toBe(name.slice(-4));

  await Bun.write(join(file, '..', 'machine'), 'not a tag\n');
  expect(await machineName('ada-laptop', file)).toMatch(
    /^ada-laptop-[0-9a-f]{4}$/,
  );
});

test('motty login sends the install’s name, and keeps it after a logout', async () => {
  started = refuse(429, 'rate_limited');
  const config = await folder();
  const run = () =>
    motty(['login'], config, {
      MOTTY_APP_ORIGIN: origin,
      XDG_CONFIG_HOME: config,
    });

  await run();
  await motty(['logout'], config, { XDG_CONFIG_HOME: config });
  await run();

  const machines = requests.map(
    (sent) => (sent.body as { machine: string }).machine,
  );
  expect(machines).toHaveLength(2);
  expect(machines[0]).toMatch(/-[0-9a-f]{4}$/);
  expect(machines[0]?.startsWith(hostname().trim().slice(0, 31))).toBe(true);
  expect(machines[1]).toBe(machines[0]);
});

const saved = { token, handle: 'ada', name: 'ada-laptop' };

test('motty logout with no sign-in says so and succeeds', async () => {
  const { code, out } = await motty(['logout'], await folder(), {
    MOTTY_APP_ORIGIN: origin,
  });

  expect([code, out]).toEqual([0, 'Not signed in.\n']);
  expect(requests).toEqual([]);
});

test.each([
  [true, 'Signed out. Token ada-laptop revoked.\n'],
  [false, 'Signed out. Token ada-laptop was already revoked.\n'],
])(
  'motty logout revokes the saved token on the Hub and deletes it, revoked %p',
  async (revoked, told) => {
    signedOut = () => Response.json({ revoked });
    const config = await signedIn(saved);

    const { code, out } = await motty(['logout'], await folder(), {
      MOTTY_APP_ORIGIN: origin,
      XDG_CONFIG_HOME: config,
    });

    expect([code, out]).toEqual([0, told]);
    expect(requests).toEqual([
      {
        path: '/api/cli/logout',
        type: 'application/json',
        authorization: `Bearer ${token}`,
        body: {},
      },
    ]);
    expect(
      await Bun.file(join(config, 'motty', 'credentials.json')).exists(),
    ).toBe(false);
  },
);

test.each([
  [
    'refuses',
    origin,
    'The Hub refused the sign-out: Said internal_error. (internal_error)\n',
  ],
  [
    'cannot be reached',
    'http://127.0.0.1:1',
    expect.stringContaining('Could not reach the Hub at http://127.0.0.1:1: '),
  ],
])(
  'when the Hub %s, motty logout keeps the sign-in, says why, and fails',
  async (_case, app, told) => {
    signedOut = refuse(500, 'internal_error');
    const config = await signedIn(saved);

    const { code, err } = await motty(['logout'], await folder(), {
      MOTTY_APP_ORIGIN: app,
      XDG_CONFIG_HOME: config,
    });

    expect([code, err]).toEqual([1, told]);
    expect(
      await Bun.file(join(config, 'motty', 'credentials.json')).json(),
    ).toEqual(saved);
  },
);
