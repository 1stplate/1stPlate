import { schema } from "@1stplate/db";
import { cimd } from "@better-auth/cimd";
import { fetchClientMetadataResource } from "@better-auth/cimd/node";
import { mcp } from "@better-auth/mcp";
import { betterAuth } from "better-auth";
import { jwt } from "better-auth/plugins";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError, createAuthMiddleware, getSessionFromCtx } from "better-auth/api";
import { adminOrigin } from "@/lib/admin-origin";
import { accountState, accountStateByEmail, accountStateById } from "./account-deletion";
import { revokeAllAccess } from "./api-tokens";
import { db } from "./db";
import { clientAddress, limiter } from "./routes/_rate-limit";
import { MCP_SCOPES, mcpResource } from "./mcp-config";
import {
  emailEnabled,
  sendExistingAccountEmail,
  sendPasswordChangedEmail,
  sendPasswordResetEmail,
  sendSignupAlert,
  sendVerificationEmail,
} from "./email";

const admin = adminOrigin();
const appUrl = (path: string) => new URL(path, process.env.BETTER_AUTH_URL).toString();

/**
 * What sign-in answers for an account that doesn't exist. An account past its
 * deletion grace period answers the same, whether or not a legal hold has kept
 * its data, so nobody can tell the difference.
 */
const noSuchAccount = () =>
  APIError.from("UNAUTHORIZED", { message: "Invalid email or password", code: "INVALID_EMAIL_OR_PASSWORD" });

/**
 * Better Auth endpoints that change or reveal account details. A closed
 * account (deleted, inside its grace period) may sign in and out and restore
 * itself through /api/v1/account, nothing else.
 */
const closedAccountBlocked = new Set([
  "/update-user",
  "/change-email",
  "/change-password",
  "/set-password",
  "/delete-user",
  "/link-social",
  "/unlink-account",
  "/list-accounts",
  "/account-info",
  "/get-access-token",
  "/refresh-token",
  "/list-sessions",
  "/revoke-session",
  "/revoke-sessions",
  "/revoke-other-sessions",
  "/send-verification-email",
]);

/**
 * Sign-in attempts per email address, whatever address they come from, so a
 * password can't be guessed by spreading requests over many IP addresses (or
 * forged X-Forwarded-For values on a server with no proxy in front).
 */
const SIGN_IN_ATTEMPTS = 10;
const signInsByEmail = limiter(SIGN_IN_ATTEMPTS, 15 * 60_000);

const isGone = async (userId: string) => (await accountStateById(userId)) === "gone";

const resource = mcpResource();

/**
 * OAuth sign-in for MCP clients (Claude and others), so people can connect
 * without copying a token. Needs an https address (or localhost); elsewhere
 * MCP clients use personal access tokens only.
 */
const oauthPlugins = resource
  ? [
      jwt({ disableSettingJwtHeader: true }),
      mcp({
        resource,
        loginPage: "/sign-in",
        consentPage: "/connect",
        scopes: ["openid", "profile", "offline_access", ...MCP_SCOPES],
        // Claude and most MCP clients still register themselves (DCR). They only get the MCP scopes.
        allowDynamicClientRegistration: true,
        allowUnauthenticatedClientRegistration: true,
        clientRegistrationDefaultApplicationType: "infer",
        clientRegistrationDefaultScopes: ["openid", "profile", "offline_access", ...MCP_SCOPES],
        refreshTokenReuseInterval: 0,
      }),
      cimd({ fetchClientMetadataResource, metadataProfile: "mcp-2026-07-28" }),
    ]
  : [];

export const auth = betterAuth({
  // The JWT plugin's session-token route would hand out tokens signed with the OAuth key.
  disabledPaths: resource ? ["/token"] : [],
  plugins: oauthPlugins,
  database: drizzleAdapter(db, { provider: "pg", schema }),
  emailAndPassword: {
    enabled: true,
    // Only when the instance can send email; self-hosts without it keep signing up directly.
    requireEmailVerification: emailEnabled,
    resetPasswordTokenExpiresIn: 60 * 60,
    revokeSessionsOnPasswordReset: true,
    // Without email, reset is switched off and the endpoint answers RESET_PASSWORD_DISABLED.
    // A closed account may reset its password to get back in and restore; a gone one gets nothing.
    sendResetPassword: emailEnabled
      ? async ({ user, url }) => {
          if (!(await isGone(user.id))) sendPasswordResetEmail(user.email, user.name, url);
        }
      : undefined,
    // Whoever knew the old password may have made tokens or connected an app; those go too.
    onPasswordReset: async ({ user }) => {
      await revokeAllAccess(user.id);
      sendPasswordChangedEmail(user.email, user.name, appUrl("/sign-in"));
    },
    // Sign-up answers the same for a taken address, so tell the owner instead.
    onExistingUserSignUp: async ({ user }) => {
      if (!(await isGone(user.id))) sendExistingAccountEmail(user.email, user.name, appUrl("/sign-in"));
    },
  },
  user: {
    additionalFields: {
      // Ours, not Better Auth's: see server/account-deletion.ts. Read-only through Better Auth.
      deletionRequestedAt: { type: "date", required: false, input: false },
    },
  },
  emailVerification: {
    sendOnSignUp: emailEnabled,
    // Accounts made before verification existed get a link the first time they sign in.
    sendOnSignIn: emailEnabled,
    autoSignInAfterVerification: true,
    expiresIn: 60 * 60,
    sendVerificationEmail: async ({ user, url }) => {
      if (await isGone(user.id)) return;
      // Land on our page whatever the client asked for, so an expired link can explain itself.
      const link = new URL(url);
      link.searchParams.set("callbackURL", "/verify-email");
      sendVerificationEmail(user.email, user.name, link.toString());
    },
  },
  databaseHooks: {
    user: {
      create: {
        // Once per new account, before it is verified. Signing up again with a taken address doesn't get here.
        after: async (user) => sendSignupAlert(user.name, user.email, admin?.toString() ?? appUrl("/admin")),
      },
    },
    session: {
      create: {
        // Backstop for every way of signing in: an account past its grace period gets no session.
        before: async (session) => {
          if (await isGone(session.userId)) throw noSuchAccount();
        },
      },
    },
  },
  hooks: {
    before: createAuthMiddleware(async (ctx) => {
      if (ctx.path === "/sign-in/email") {
        // Before the password check, so a gone, unconfirmed account isn't sent a confirmation link either.
        const email: unknown = ctx.body?.email;
        if (typeof email !== "string") return;
        if (signInsByEmail(email.trim().toLowerCase())) {
          throw APIError.from("TOO_MANY_REQUESTS", { message: "Too many attempts. Try again later.", code: "TOO_MANY_ATTEMPTS" });
        }
        if ((await accountStateByEmail(email)) === "gone") {
          // Hash anyway, as Better Auth does for an unknown address, so the answer takes as long.
          const password: unknown = ctx.body?.password;
          await ctx.context.password.hash(typeof password === "string" ? password : "");
          throw noSuchAccount();
        }
        return;
      }
      if (closedAccountBlocked.has(ctx.path)) {
        const current = await getSessionFromCtx(ctx);
        if (current && accountState(current.user as { deletionRequestedAt?: Date | null }) !== "active") {
          throw APIError.from("FORBIDDEN", { message: "This account is closed", code: "ACCOUNT_CLOSED" });
        }
      }
    }),
  },
  // The admin area can have its own origin (ADMIN_URL), which signs in separately.
  trustedOrigins: admin ? [admin.origin] : [],
  // Sign-in attempts are rate limited per client address. Behind a proxy that
  // address comes from a header, and X-Forwarded-For is only believed when it
  // holds a single value; otherwise every visitor shares one bucket and a few
  // requests lock sign-in for everybody. CLIENT_IP_HEADER names a header the
  // proxy itself sets, e.g. "fly-client-ip" on Fly.io.
  // With no usable address (no proxy in front, nothing in the header), Better
  // Auth would put every visitor in one shared bucket, so a few requests from
  // anyone would lock sign-in for all. Skip its limit then; sign-in is still
  // limited per email address above.
  rateLimit: {
    customRules: { "/**": (request, current) => (clientAddress(request.headers) ? current : false) },
  },
  advanced: {
    ipAddress: {
      ipAddressHeaders: [process.env.CLIENT_IP_HEADER?.trim().toLowerCase() || "x-forwarded-for"],
    },
  },
});
