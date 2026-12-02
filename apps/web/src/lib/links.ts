/**
 * The community Discord invite, shown in the app and in the sign-up email. The website repo
 * keeps its own copy in `src/data/links.ts`; change both if the invite is ever replaced.
 */
export const DISCORD_URL = "https://discord.gg/YAR8kU7K9c";

/**
 * The privacy policy linked from sign-up and account deletion. Defaults to the
 * hosted service's policy on the website; a self-hosted instance sets
 * NEXT_PUBLIC_PRIVACY_URL to its own, or to an empty string to hide the links.
 * Read at build time.
 */
export const PRIVACY_URL = process.env.NEXT_PUBLIC_PRIVACY_URL ?? "https://www.1stplate.com/privacy";

/** What's planned, on the website. */
export const ROADMAP_URL = "https://www.1stplate.com/roadmap";

/** API, webhook and MCP docs, on the website. The API description itself is at /api/v1/openapi.json. */
export const API_DOCS_URL = "https://www.1stplate.com/developers";

/** The fitness.md format, for converting history from other apps. */
export const FITNESS_MD_URL = "https://github.com/1stplate/1stPlate/blob/main/docs/fitness-md.md";
