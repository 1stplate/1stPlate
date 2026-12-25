import "server-only";
import { schema } from "@1stplate/db";
import { and, asc, desc, eq, inArray, isNotNull, ne, or, sql } from "drizzle-orm";
import { db } from "./db";

const {
  user,
  session,
  account,
  profile,
  measurement,
  bloodDraw,
  biomarker,
  nutritionTarget,
  supplement,
  supplementIntake,
  food,
  foodServing,
  recipeIngredient,
  meal,
  foodLogEntry,
  goal,
  exercise,
  exerciseAlias,
  exerciseNote,
  personInvite,
  personLink,
  program,
  programSession,
  trainingEvent,
  routine,
  routineCheck,
  routineItem,
  template,
  templateExercise,
  templateFolder,
  templateSet,
  workout,
  workoutExercise,
  workoutSet,
  legalHold,
  accountAudit,
  plan,
  progressPhoto,
  liftReview,
  apiToken,
  oauthClient,
  oauthConsent,
  webhook,
  notificationSetting,
  pushSubscription,
  aiScan,
  aiKey,
  coachChange,
  coachChat,
  coachMessage,
} = schema;

/** Group rows under the key they belong to. */
function groupBy<T, K>(rows: T[], key: (row: T) => K) {
  const map = new Map<K, T[]>();
  for (const row of rows) map.set(key(row), [...(map.get(key(row)) ?? []), row]);
  return (k: K) => map.get(k) ?? [];
}

/**
 * Everything stored for one account, as one JSON-ready object. Soft-deleted
 * rows are included (with their `deletedAt`): the export is about what
 * exists, not what the app shows. Secrets are left out: no password hashes,
 * OAuth tokens or session tokens. Null when the account doesn't exist (never
 * existed, or purged).
 *
 * `admin` is for an admin to preserve or hand over. `owner` is the person's
 * own download: it leaves out legal holds, the account audit log, quarantined
 * photos and which admin granted a plan, removed a photo or reviewed a lift.
 */
export async function exportAccount(userId: string, audience: "admin" | "owner" = "admin") {
  const [owner] = await db.select().from(user).where(eq(user.id, userId));
  if (!owner) return null;

  const [
    accounts,
    sessions,
    [prefs],
    [targets],
    supplements,
    supplementIntakes,
    customFoods,
    customServings,
    meals,
    foodLog,
    measurements,
    bloodDraws,
    biomarkers,
    goals,
    customExercises,
    routines,
    folders,
    templates,
    workouts,
    [hold],
    auditLog,
    [currentPlan],
    photos,
    liftReviews,
    [notifications],
    pushDevices,
  ] = await Promise.all([
    db
      .select({
        id: account.id,
        providerId: account.providerId,
        accountId: account.accountId,
        scope: account.scope,
        // Whether there is one, computed in SQL so the hash never leaves the database.
        hasPassword: sql<boolean>`${account.password} is not null`,
        accessTokenExpiresAt: account.accessTokenExpiresAt,
        refreshTokenExpiresAt: account.refreshTokenExpiresAt,
        createdAt: account.createdAt,
        updatedAt: account.updatedAt,
      })
      .from(account)
      .where(eq(account.userId, userId)),
    db
      .select({
        id: session.id,
        ipAddress: session.ipAddress,
        userAgent: session.userAgent,
        createdAt: session.createdAt,
        updatedAt: session.updatedAt,
        expiresAt: session.expiresAt,
      })
      .from(session)
      .where(eq(session.userId, userId))
      .orderBy(desc(session.createdAt)),
    db.select().from(profile).where(eq(profile.userId, userId)),
    db.select().from(nutritionTarget).where(eq(nutritionTarget.userId, userId)),
    db.select().from(supplement).where(eq(supplement.userId, userId)).orderBy(asc(supplement.position)),
    db.select().from(supplementIntake).where(eq(supplementIntake.userId, userId)).orderBy(asc(supplementIntake.takenAt)),
    db.select().from(food).where(eq(food.ownerId, userId)).orderBy(asc(food.createdAt)),
    db.select().from(foodServing).where(eq(foodServing.ownerId, userId)).orderBy(asc(foodServing.createdAt)),
    db.select().from(meal).where(eq(meal.userId, userId)).orderBy(asc(meal.position)),
    db.select().from(foodLogEntry).where(eq(foodLogEntry.userId, userId)).orderBy(asc(foodLogEntry.loggedAt)),
    db.select().from(measurement).where(eq(measurement.userId, userId)).orderBy(asc(measurement.recordedAt)),
    db.select().from(bloodDraw).where(eq(bloodDraw.userId, userId)).orderBy(asc(bloodDraw.day)),
    db.select().from(biomarker).where(eq(biomarker.userId, userId)).orderBy(asc(biomarker.createdAt)),
    db.select().from(goal).where(eq(goal.userId, userId)).orderBy(asc(goal.startedAt)),
    db.select().from(exercise).where(eq(exercise.ownerId, userId)).orderBy(asc(exercise.createdAt)),
    db.select().from(routine).where(eq(routine.userId, userId)).orderBy(asc(routine.position)),
    db.select().from(templateFolder).where(eq(templateFolder.userId, userId)).orderBy(asc(templateFolder.position)),
    db.select().from(template).where(eq(template.userId, userId)).orderBy(asc(template.position)),
    db.select().from(workout).where(eq(workout.userId, userId)).orderBy(asc(workout.startedAt)),
    db.select().from(legalHold).where(eq(legalHold.userId, userId)),
    db.select().from(accountAudit).where(eq(accountAudit.userId, userId)).orderBy(asc(accountAudit.createdAt)),
    // The licence key itself is left out: it works like a credential.
    db
      .select({
        tier: plan.tier,
        source: plan.source,
        expiresAt: plan.expiresAt,
        note: plan.note,
        grantedByEmail: plan.grantedByEmail,
        createdAt: plan.createdAt,
        updatedAt: plan.updatedAt,
      })
      .from(plan)
      .where(eq(plan.userId, userId)),
    // Metadata only; the images stay in media storage under `storageKey`, preserved by a legal hold.
    db.select().from(progressPhoto).where(eq(progressPhoto.userId, userId)).orderBy(asc(progressPhoto.takenAt)),
    db.select().from(liftReview).where(eq(liftReview.userId, userId)).orderBy(asc(liftReview.createdAt)),
    db.select().from(notificationSetting).where(eq(notificationSetting.userId, userId)),
    // The push address and keys are left out: they let anyone send to the device.
    db
      .select({ label: pushSubscription.label, createdAt: pushSubscription.createdAt })
      .from(pushSubscription)
      .where(eq(pushSubscription.userId, userId))
      .orderBy(asc(pushSubscription.createdAt)),
  ]);

  const scans = await db
    .select({ kind: aiScan.kind, model: aiScan.model, ownKey: aiScan.ownKey, createdAt: aiScan.createdAt })
    .from(aiScan)
    .where(eq(aiScan.userId, userId))
    .orderBy(asc(aiScan.createdAt));
  // The key itself is left out.
  const [ownAiKey] = await db
    .select({ provider: aiKey.provider, baseUrl: aiKey.baseUrl, model: aiKey.model, hint: aiKey.hint, createdAt: aiKey.createdAt, updatedAt: aiKey.updatedAt })
    .from(aiKey)
    .where(eq(aiKey.userId, userId));

  // Metadata only: the token hashes and signing secrets are left out.
  const apiTokens = await db
    .select({ name: apiToken.name, hint: apiToken.hint, createdAt: apiToken.createdAt, lastUsedAt: apiToken.lastUsedAt, expiresAt: apiToken.expiresAt })
    .from(apiToken)
    .where(eq(apiToken.userId, userId))
    .orderBy(asc(apiToken.createdAt));
  const connectedApps = await db
    .select({ name: oauthClient.name, scopes: oauthConsent.scopes, createdAt: oauthConsent.createdAt })
    .from(oauthConsent)
    .innerJoin(oauthClient, eq(oauthClient.clientId, oauthConsent.clientId))
    .where(eq(oauthConsent.userId, userId))
    .orderBy(asc(oauthConsent.createdAt));
  const webhooks = await db
    .select({ url: webhook.url, events: webhook.events, createdAt: webhook.createdAt, disabledAt: webhook.disabledAt })
    .from(webhook)
    .where(eq(webhook.userId, userId))
    .orderBy(asc(webhook.createdAt));

  // The person's words and the coach's replies; tool calls and results are left out.
  const coachChats = await db.select().from(coachChat).where(eq(coachChat.userId, userId)).orderBy(asc(coachChat.createdAt));
  const coachMessages = await db
    .select({ chatId: coachMessage.chatId, role: coachMessage.role, text: coachMessage.text, source: coachMessage.source, model: coachMessage.model, createdAt: coachMessage.createdAt })
    .from(coachMessage)
    .where(and(eq(coachMessage.userId, userId), isNotNull(coachMessage.text)))
    .orderBy(asc(coachMessage.createdAt));
  const coachChanges = await db
    .select({ chatId: coachChange.chatId, tool: coachChange.tool, summary: coachChange.summary, status: coachChange.status, createdAt: coachChange.createdAt })
    .from(coachChange)
    .where(eq(coachChange.userId, userId))
    .orderBy(asc(coachChange.createdAt));

  const notes = await db
    .select({ exerciseId: exerciseNote.exerciseId, note: exerciseNote.note, updatedAt: exerciseNote.updatedAt, deletedAt: exerciseNote.deletedAt })
    .from(exerciseNote)
    .where(eq(exerciseNote.userId, userId));

  const aliases = await db
    .select({ name: exerciseAlias.name, exerciseId: exerciseAlias.exerciseId, updatedAt: exerciseAlias.updatedAt, deletedAt: exerciseAlias.deletedAt })
    .from(exerciseAlias)
    .where(eq(exerciseAlias.userId, userId));

  const recipeIds = customFoods.filter((f) => f.recipeServings !== null).map((f) => f.id);
  const recipeIngredients = recipeIds.length
    ? await db
        .select()
        .from(recipeIngredient)
        .where(inArray(recipeIngredient.recipeId, recipeIds))
        .orderBy(asc(recipeIngredient.position))
    : [];

  const routineIds = routines.map((r) => r.id);
  const routineItems = routineIds.length
    ? await db
        .select()
        .from(routineItem)
        .where(inArray(routineItem.routineId, routineIds))
        .orderBy(asc(routineItem.position))
    : [];
  const routineChecks = await db
    .select()
    .from(routineCheck)
    .where(eq(routineCheck.userId, userId))
    .orderBy(asc(routineCheck.day));
  const links = await db
    .select({ id: personLink.id, kind: personLink.kind, aId: personLink.aId, name: user.name, shares: personLink.shares, createdAt: personLink.createdAt, endedAt: personLink.deletedAt })
    .from(personLink)
    .innerJoin(user, and(or(eq(user.id, personLink.aId), eq(user.id, personLink.bId)), ne(user.id, userId)))
    .where(or(eq(personLink.aId, userId), eq(personLink.bId, userId)))
    .orderBy(asc(personLink.createdAt));
  const invites = await db
    .select({ id: personInvite.id, kind: personInvite.kind, shares: personInvite.shares, createdAt: personInvite.createdAt, expiresAt: personInvite.expiresAt, acceptedAt: personInvite.acceptedAt, deletedAt: personInvite.deletedAt })
    .from(personInvite)
    .where(eq(personInvite.userId, userId))
    .orderBy(asc(personInvite.createdAt));
  const events = await db.select().from(trainingEvent).where(eq(trainingEvent.userId, userId)).orderBy(asc(trainingEvent.day));
  const programs = await db.select().from(program).where(eq(program.userId, userId)).orderBy(asc(program.createdAt));
  const programSessions = programs.length
    ? await db
        .select()
        .from(programSession)
        .where(inArray(programSession.programId, programs.map((p) => p.id)))
        .orderBy(asc(programSession.week), asc(programSession.weekday), asc(programSession.position))
    : [];
  const templateIds = templates.map((t) => t.id);
  const templateExercises = templateIds.length
    ? await db
        .select()
        .from(templateExercise)
        .where(inArray(templateExercise.templateId, templateIds))
        .orderBy(asc(templateExercise.position))
    : [];
  const templateSets = templateExercises.length
    ? await db
        .select()
        .from(templateSet)
        .where(inArray(templateSet.templateExerciseId, templateExercises.map((e) => e.id)))
        .orderBy(asc(templateSet.position))
    : [];

  const workoutIds = workouts.map((w) => w.id);
  const workoutExercises = workoutIds.length
    ? await db
        .select()
        .from(workoutExercise)
        .where(inArray(workoutExercise.workoutId, workoutIds))
        .orderBy(asc(workoutExercise.position))
    : [];
  const workoutSets = workoutExercises.length
    ? await db
        .select()
        .from(workoutSet)
        .where(inArray(workoutSet.workoutExerciseId, workoutExercises.map((e) => e.id)))
        .orderBy(asc(workoutSet.position))
    : [];

  // Names of every exercise referenced, built-in or custom, so the file reads on its own.
  const foodNames = new Map(
    (recipeIngredients.length
      ? await db.select({ id: food.id, name: food.name }).from(food).where(inArray(food.id, recipeIngredients.map((i) => i.foodId)))
      : []
    ).map((f) => [f.id, f.name]),
  );
  const ingredientsOf = groupBy(recipeIngredients, (i) => i.recipeId);

  const exerciseIds = [...new Set([...templateExercises, ...workoutExercises, ...notes, ...aliases, ...programSessions.flatMap((s) => s.blocks)].map((e) => e.exerciseId))];
  const names = new Map(
    (exerciseIds.length
      ? await db.select({ id: exercise.id, name: exercise.name }).from(exercise).where(inArray(exercise.id, exerciseIds))
      : []
    ).map((e) => [e.id, e.name]),
  );

  const setsOfTemplateExercise = groupBy(templateSets, (s) => s.templateExerciseId);
  const sessionsOfProgram = groupBy(programSessions, (s) => s.programId);
  const exercisesOfTemplate = groupBy(templateExercises, (e) => e.templateId);
  const itemsOfRoutine = groupBy(routineItems, (i) => i.routineId);
  const checksOfRoutine = groupBy(routineChecks, (k) => k.routineId);
  const setsOfWorkoutExercise = groupBy(workoutSets, (s) => s.workoutExerciseId);
  const exercisesOfWorkout = groupBy(workoutExercises, (e) => e.workoutId);

  const head = {
    format: "1stplate-account-export",
    version: 1,
    exportedAt: new Date().toISOString(),
    units: "SI: kilograms, metres, seconds, litres; body fat and macro shares as a ratio 0 to 1; energy in kcal; custom food nutrients per 100 g; timestamps in UTC",
    deleted: "Rows with a deletedAt were deleted in the app; they are kept so other devices can sync the deletion.",
    user: owner,
  };
  const body = {
    authAccounts: accounts,
    sessions,
    profile: prefs ?? null,
    notificationSettings: notifications ?? null,
    notificationDevices: pushDevices,
    nutritionTarget: targets ?? null,
    supplements,
    supplementIntakes,
    /** Recipes are custom foods with `recipeServings`; their ingredients are listed with them. */
    customFoods: customFoods.map((f) =>
      f.recipeServings === null ? f : { ...f, ingredients: ingredientsOf(f.id).map((r) => ({ ...r, foodName: foodNames.get(r.foodId) ?? null })) },
    ),
    customServings,
    meals,
    foodLog,
    /** Blood results are here too: `blood:` metrics, with their draw in `metadata.drawId`. */
    measurements,
    bloodDraws,
    /** Custom blood markers; results use the metric `blood:custom:<id>`. */
    biomarkers,
    goals,
    customExercises,
    stickyNotes: notes.map((n) => ({ ...n, exerciseName: names.get(n.exerciseId) ?? null })),
    /** Exercise names from other apps, matched on import. */
    importMatches: aliases.map((a) => ({ ...a, exerciseName: names.get(a.exerciseId) ?? null })),
    templateFolders: folders,
    templates: templates.map((t) => ({
      ...t,
      exercises: exercisesOfTemplate(t.id).map((e) => ({
        ...e,
        exerciseName: names.get(e.exerciseId) ?? null,
        sets: setsOfTemplateExercise(e.id),
      })),
    })),
    routines: routines.map((r) => ({ ...r, items: itemsOfRoutine(r.id), checks: checksOfRoutine(r.id) })),
    /** Buddies, coaches and clients, by name only. */
    people: links.map(({ kind, aId, ...l }) => ({ ...l, role: kind === "buddy" ? "buddy" : aId === userId ? "client" : "coach" })),
    invites,
    events,
    programs: programs.map((p) => ({
      ...p,
      sessions: sessionsOfProgram(p.id).map((s) => ({ ...s, blocks: s.blocks.map((b) => ({ ...b, exerciseName: names.get(b.exerciseId) ?? null })) })),
    })),
    workouts: workouts.map((w) => ({
      ...w,
      exercises: exercisesOfWorkout(w.id).map((e) => ({
        ...e,
        exerciseName: names.get(e.exerciseId) ?? null,
        sets: setsOfWorkoutExercise(e.id),
      })),
    })),
    /** Food photos read by a vision model. The photos themselves were never kept. */
    aiScans: scans,
    /** Your own AI key's settings, without the key. */
    aiKey: ownAiKey ?? null,
    apiTokens,
    connectedApps,
    webhooks,
    coach: { chats: coachChats, messages: coachMessages, changes: coachChanges },
  };

  if (audience === "admin") {
    return { ...head, legalHold: hold ?? null, plan: currentPlan ?? null, ...body, progressPhotos: photos, liftReviews, auditLog };
  }
  const ownPlan = currentPlan && {
    tier: currentPlan.tier,
    source: currentPlan.source,
    expiresAt: currentPlan.expiresAt,
    createdAt: currentPlan.createdAt,
    updatedAt: currentPlan.updatedAt,
  };
  return {
    ...head,
    plan: ownPlan ?? null,
    ...body,
    /** Details only; the images are on the Photos page. The owner isn't told about quarantined photos. */
    progressPhotos: photos
      .filter((p) => p.status !== "quarantined")
      .map((p) => ({ ...p, storageKey: undefined, statusById: undefined, statusByEmail: undefined, statusReason: p.status === "removed" ? p.statusReason : null })),
    liftReviews: liftReviews.map((r) => ({ ...r, videoKey: undefined, reviewedById: undefined, reviewedByEmail: undefined })),
  };
}
