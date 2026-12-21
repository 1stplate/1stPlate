/**
 * A signed-in API client for the API tests. They run against a live server:
 * API_URL, or http://localhost:3000. Each test file signs up its own account.
 */
export const origin = process.env.API_URL ?? "http://localhost:3000";

export type Client = {
  /** Calls `/api/v1<path>`; a body makes it JSON, or multipart when it is FormData. Returns the status and the parsed JSON (or null). */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- the tests check response shapes with asserts
  call: (method: string, path: string, body?: unknown) => Promise<{ status: number; body: any }>;
  /** Like `call`, but returns the response unread, for streams. */
  raw: (method: string, path: string, body?: unknown) => Promise<Response>;
  email: string;
};

async function request(cookie: string, method: string, url: string, body?: unknown, address = "203.0.113.1") {
  const json = body !== undefined && !(body instanceof FormData);
  const response = await fetch(origin + url, {
    method,
    // Each client gets its own address, so auth's per-address sign-up limit doesn't trip between tests.
    headers: { origin, cookie, "x-forwarded-for": address, ...(json && { "content-type": "application/json" }) },
    body: json ? JSON.stringify(body) : (body as FormData | undefined),
  });
  const text = await response.text();
  let parsed: unknown = null;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    parsed = text;
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- as above
  return { status: response.status, body: parsed as any, cookies: response.headers.getSetCookie() };
}

const rand = () => Math.floor(Math.random() * 254) + 1;

/** A new account, signed in. */
export async function signUp(): Promise<Client> {
  const email = `api-test-${crypto.randomUUID()}@example.com`;
  const address = `10.${rand()}.${rand()}.${rand()}`;
  const res = await request("", "POST", "/api/auth/sign-up/email", { name: "API Test", email, password: "correct-horse-9" }, address);
  if (res.status !== 200) throw new Error(`sign-up failed: ${res.status} ${JSON.stringify(res.body)}`);
  const cookie = res.cookies.map((c) => c.split(";")[0]).join("; ");
  return {
    email,
    call: async (method, path, body) => {
      const { status, body: parsed } = await request(cookie, method, `/api/v1${path}`, body, address);
      return { status, body: parsed };
    },
    raw: (method, path, body) =>
      fetch(`${origin}/api/v1${path}`, {
        method,
        headers: { origin, cookie, "x-forwarded-for": address, ...(body !== undefined && { "content-type": "application/json" }) },
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
  };
}

/** Calls without signing in. */
export const anonymous = (method: string, path: string, body?: unknown) => request("", method, `/api/v1${path}`, body);
