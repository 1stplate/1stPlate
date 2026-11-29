import { oauthProviderClient } from "@better-auth/oauth-provider/client";
import { createAuthClient } from "better-auth/react";

// The OAuth client plugin carries an AI app's sign-in request through sign-in and /connect.
export const authClient = createAuthClient({ plugins: [oauthProviderClient()] });
