/** Runs once when the server starts. */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { migrateOnBoot } = await import("./server/migrate-on-boot");
    await migrateOnBoot();
    // Purge accounts past their deletion grace period, now and every few hours.
    const { startPurgeSchedule } = await import("./server/account-deletion");
    startPurgeSchedule();
    // Retry webhook deliveries that failed.
    const { startWebhookSchedule } = await import("./server/webhooks");
    startWebhookSchedule();
    // Send routine reminders as they come due.
    const { startReminderSchedule } = await import("./server/notifications");
    startReminderSchedule();
  }
}
