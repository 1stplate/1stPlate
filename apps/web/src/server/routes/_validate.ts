import { zValidator } from "@hono/zod-validator";

/** Where a validator's schema is kept, so the API description can be read off the routes. */
export const SCHEMA = Symbol("schema");

/**
 * `zValidator` that remembers what it checks. `server/openapi.ts` reads this
 * to describe every endpoint's inputs, so the docs can't drift from the code.
 */
export const validate = ((target: Parameters<typeof zValidator>[0], schema: Parameters<typeof zValidator>[1], hook?: Parameters<typeof zValidator>[2]) =>
  Object.assign(zValidator(target, schema, hook), { [SCHEMA]: { target, schema } })) as typeof zValidator;
