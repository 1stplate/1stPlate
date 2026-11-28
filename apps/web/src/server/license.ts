import "server-only";
import { createPrivateKey, createPublicKey, type KeyObject, sign, verify } from "node:crypto";
import { type Tier, TIERS } from "@/lib/plans";

/**
 * 1stPlate licence keys: a signed statement of a plan, checked offline.
 *
 * A key reads `1sp1.<payload>.<signature>`: the payload is base64url JSON and
 * the signature is Ed25519 over `1sp1.<payload>`. The hosted instance signs
 * with `LICENSE_SIGNING_KEY`; every copy of the app checks against the public
 * key below, so a desktop app needs no network to read its key.
 *
 * What a key unlocks is hosted services used from a desktop or self-hosted
 * copy (none exist yet). It never limits or unlocks anything that runs on the
 * user's own machine: the code is open, so a local check could be patched
 * out anyway, and local features cost us nothing. Keys can't be revoked
 * offline, so they always expire.
 */
const PUBLIC_KEY = createPublicKey(`-----BEGIN PUBLIC KEY-----
MCowBQYDK2VwAyEATEBP/UJzgu+WLH+YSkkOSyOTl75shcgam1XvvvtVJHY=
-----END PUBLIC KEY-----`);

const PREFIX = "1sp1";
/** Generous for the payload we write; stops a pasted novel from being parsed. */
const MAX_KEY_LENGTH = 1024;

export type License = {
  tier: Exclude<Tier, "free">;
  /** Who it was issued to, for display. Not checked against the local account. */
  email: string;
  /** The hosted account it was issued from. */
  sub: string;
  issuedAt: Date;
  expiresAt: Date;
};

type Payload = { v: 1; tier: string; email: string; sub: string; iat: number; exp: number };

/** The signing key from `LICENSE_SIGNING_KEY` (PEM, or the PEM base64-encoded), or undefined. */
function signingKey(): KeyObject | undefined {
  const raw = process.env.LICENSE_SIGNING_KEY?.trim();
  if (!raw) return undefined;
  const pem = raw.startsWith("-----") ? raw : Buffer.from(raw, "base64").toString("utf8");
  return createPrivateKey(pem);
}

/** Whether this instance can issue keys. Only the hosted instance holds the signing key. */
export const canIssueLicenses = () => Boolean(process.env.LICENSE_SIGNING_KEY?.trim());

export function issueLicense(license: Omit<License, "issuedAt"> & { issuedAt?: Date }) {
  const key = signingKey();
  if (!key) throw new Error("LICENSE_SIGNING_KEY is not set");
  const payload: Payload = {
    v: 1,
    tier: license.tier,
    email: license.email,
    sub: license.sub,
    iat: Math.floor((license.issuedAt ?? new Date()).getTime() / 1000),
    exp: Math.floor(license.expiresAt.getTime() / 1000),
  };
  const body = `${PREFIX}.${Buffer.from(JSON.stringify(payload)).toString("base64url")}`;
  return `${body}.${sign(null, Buffer.from(body), key).toString("base64url")}`;
}

/**
 * The licence a key carries, or why it was refused. Expiry is checked against
 * `now`; a key with a bad signature, an unknown version or tier, or any other
 * damage is "invalid".
 */
export function readLicense(
  key: string,
  now = new Date(),
): { ok: true; license: License } | { ok: false; error: "invalid" | "expired" } {
  const trimmed = key.trim();
  const parts = trimmed.split(".");
  if (trimmed.length > MAX_KEY_LENGTH || parts.length !== 3 || parts[0] !== PREFIX) {
    return { ok: false, error: "invalid" };
  }
  const [prefix, body, signature] = parts;
  try {
    if (!verify(null, Buffer.from(`${prefix}.${body}`), PUBLIC_KEY, Buffer.from(signature, "base64url"))) {
      return { ok: false, error: "invalid" };
    }
    const p = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as Partial<Payload>;
    const tier = TIERS.find((t) => t !== "free" && t === p.tier) as License["tier"] | undefined;
    if (p.v !== 1 || !tier || typeof p.exp !== "number" || typeof p.iat !== "number") {
      return { ok: false, error: "invalid" };
    }
    const license: License = {
      tier,
      email: String(p.email ?? ""),
      sub: String(p.sub ?? ""),
      issuedAt: new Date(p.iat * 1000),
      expiresAt: new Date(p.exp * 1000),
    };
    if (license.expiresAt <= now) return { ok: false, error: "expired" };
    return { ok: true, license };
  } catch {
    return { ok: false, error: "invalid" };
  }
}
