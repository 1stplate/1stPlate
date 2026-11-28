import { schema } from "@1stplate/db";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { adminOrigin } from "@/lib/admin-origin";
import { db } from "./db";

const admin = adminOrigin();

export const auth = betterAuth({
  database: drizzleAdapter(db, { provider: "pg", schema }),
  emailAndPassword: { enabled: true },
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
