import { schema } from "@1stplate/db";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { adminOrigin } from "@/lib/admin-origin";
import { db } from "./db";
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

export const auth = betterAuth({
  database: drizzleAdapter(db, { provider: "pg", schema }),
  emailAndPassword: {
    enabled: true,
    // Only when the instance can send email; self-hosts without it keep signing up directly.
    requireEmailVerification: emailEnabled,
    resetPasswordTokenExpiresIn: 60 * 60,
    revokeSessionsOnPasswordReset: true,
    // Without email, reset is switched off and the endpoint answers RESET_PASSWORD_DISABLED.
    sendResetPassword: emailEnabled
      ? async ({ user, url }) => sendPasswordResetEmail(user.email, user.name, url)
      : undefined,
    onPasswordReset: async ({ user }) => sendPasswordChangedEmail(user.email, user.name, appUrl("/sign-in")),
    // Sign-up answers the same for a taken address, so tell the owner instead.
    onExistingUserSignUp: async ({ user }) => sendExistingAccountEmail(user.email, user.name, appUrl("/sign-in")),
  },
  emailVerification: {
    sendOnSignUp: emailEnabled,
    // Accounts made before verification existed get a link the first time they sign in.
    sendOnSignIn: emailEnabled,
    autoSignInAfterVerification: true,
    expiresIn: 60 * 60,
    sendVerificationEmail: async ({ user, url }) => {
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
  },
  // The admin area can have its own origin (ADMIN_URL), which signs in separately.
  trustedOrigins: admin ? [admin.origin] : [],
  // Sign-in attempts are rate limited per client address. Behind a proxy that
  // address comes from a header, and X-Forwarded-For is only believed when it
  // holds a single value; otherwise every visitor shares one bucket and a few
  // requests lock sign-in for everybody. CLIENT_IP_HEADER names a header the
  // proxy itself sets, e.g. "fly-client-ip" on Fly.io.
  advanced: {
    ipAddress: {
      ipAddressHeaders: [process.env.CLIENT_IP_HEADER?.trim().toLowerCase() || "x-forwarded-for"],
    },
  },
});
