import type { BrowserContext } from "@playwright/test";

const rand = () => Math.floor(Math.random() * 254) + 1;

/** Signs a new account in on `context`. Its own address keeps auth's sign-up limit out of the way. */
export async function signUp(context: BrowserContext, baseURL: string) {
  const address = `10.${rand()}.${rand()}.${rand()}`;
  await context.setExtraHTTPHeaders({ "x-forwarded-for": address });
  const res = await context.request.post("/api/auth/sign-up/email", {
    headers: { origin: baseURL },
    data: { name: "E2E Test", email: `e2e-${crypto.randomUUID()}@example.com`, password: "correct-horse-9" },
  });
  if (!res.ok()) throw new Error(`sign-up failed: ${res.status()}`);
}
