// A refusal the Hub explained with its error code.
export class Refused extends Error {
  constructor(
    readonly code: string,
    message: string,
    what: string,
  ) {
    super(`The Hub refused the ${what}: ${message} (${code})`);
  }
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
    return { code: body.error.code, message: body.error.message };
  }
  return undefined;
}

export function json(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/**
 * The Hub's answer as `read` takes it. Throws Refused when the Hub says why it
 * will not, and a plain Error when it cannot be reached or answers otherwise.
 */
export async function ask<T>(
  hub: { origin: string; path: string; what: string },
  init: {
    method: string;
    headers: { [name: string]: string };
    body: string | Uint8Array;
  },
  read: (body: unknown) => T | undefined,
): Promise<T> {
  let reply: Response;
  try {
    reply = await fetch(new URL(hub.path, hub.origin), init);
  } catch (error) {
    throw new Error(
      `Could not reach the Hub at ${hub.origin}: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  const body = json(await reply.text());
  const answer = reply.ok ? read(body) : undefined;
  if (answer !== undefined) return answer;
  const refused = refusal(body);
  if (refused !== undefined) {
    throw new Refused(refused.code, refused.message, hub.what);
  }
  throw new Error(
    `The Hub answered with status ${reply.status}, which is not a ${hub.what}.`,
  );
}

export function postJson(body: object, token?: string) {
  return {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(token === undefined ? {} : { authorization: `Bearer ${token}` }),
    },
    body: JSON.stringify(body),
  };
}
