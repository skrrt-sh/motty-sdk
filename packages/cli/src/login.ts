import {
  credentials,
  forgetCredentials,
  readCredentials,
  saveCredentials,
} from './credentials.ts';
import { ask, postJson, Refused } from './hub.ts';

function started(body: unknown) {
  if (
    typeof body === 'object' &&
    body !== null &&
    'device_code' in body &&
    typeof body.device_code === 'string' &&
    'user_code' in body &&
    typeof body.user_code === 'string' &&
    'verification_uri' in body &&
    typeof body.verification_uri === 'string' &&
    'verification_uri_complete' in body &&
    typeof body.verification_uri_complete === 'string' &&
    'expires_in' in body &&
    typeof body.expires_in === 'number' &&
    'interval' in body &&
    typeof body.interval === 'number'
  ) {
    return {
      deviceCode: body.device_code,
      userCode: body.user_code,
      uri: body.verification_uri,
      uriComplete: body.verification_uri_complete,
      expiresIn: body.expires_in * 1000,
      interval: body.interval * 1000,
    };
  }
  return undefined;
}

function revoked(body: unknown) {
  if (
    typeof body === 'object' &&
    body !== null &&
    'revoked' in body &&
    typeof body.revoked === 'boolean'
  ) {
    return body.revoked;
  }
  return undefined;
}

const expired = 'The code expired. Run bun motty login again.';

export async function login(options: {
  app: string;
  machine: string;
  file: string;
  open: (url: string) => Promise<boolean>;
  sleep: (ms: number) => Promise<void>;
}): Promise<void> {
  const hub = { origin: options.app, what: 'sign-in' };
  const request = await ask(
    { ...hub, path: '/api/cli/login' },
    postJson({ machine: options.machine.trim().slice(0, 40) }),
    started,
  );
  if (await options.open(request.uriComplete)) {
    console.log(`Opening ${request.uriComplete}`);
    console.log(`Check the browser shows ${request.userCode}, then approve.`);
  } else {
    console.log(`Open ${request.uri} and enter ${request.userCode}`);
  }
  let interval = request.interval;
  // Time is counted in the waits alone, and the Hub has the last word on expiry.
  for (let waited = interval; waited <= request.expiresIn; waited += interval) {
    await options.sleep(interval);
    try {
      const signedIn = await ask(
        { ...hub, path: '/api/cli/token' },
        postJson({ device_code: request.deviceCode }),
        credentials,
      );
      await saveCredentials(options.file, signedIn);
      console.log(
        `Signed in as ${signedIn.handle}. Token ${signedIn.name} saved.`,
      );
      return;
    } catch (error) {
      if (!(error instanceof Refused)) throw error;
      switch (error.code) {
        case 'authorization_pending':
          break;
        case 'slow_down':
          interval += 5000;
          break;
        case 'access_denied':
          throw new Error('The sign-in was denied in the browser.');
        case 'expired_token':
          throw new Error(expired);
        default:
          throw error;
      }
    }
  }
  throw new Error(expired);
}

export async function logout(options: {
  app: string;
  file: string;
}): Promise<void> {
  const saved = await readCredentials(options.file);
  if (saved === undefined) return console.log('Not signed in.');
  const wasLive = await ask(
    { origin: options.app, path: '/api/cli/logout', what: 'sign-out' },
    postJson({}, saved.token),
    revoked,
  );
  await forgetCredentials(options.file);
  console.log(
    wasLive
      ? `Signed out. Token ${saved.name} revoked.`
      : `Signed out. Token ${saved.name} was already revoked.`,
  );
}
