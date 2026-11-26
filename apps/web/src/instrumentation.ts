/** Runs once when the server starts. */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { migrateOnBoot } = await import("./server/migrate-on-boot");
    await migrateOnBoot();
  }
}
