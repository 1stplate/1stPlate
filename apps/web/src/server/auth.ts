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
});
