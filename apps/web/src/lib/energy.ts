/**
 * Active calories burned in a workout: bodyweight × hours × (MET − 1), with
 * MET values from the Compendium of Physical Activities. Resting burn (1 MET)
 * is left out, as watches do, because the calorie target already covers it.
 */

/** Lifting, timed over the whole workout including rest between sets. */
const LIFTING_MET = 3.5;

const CATEGORY_MET: Record<string, number> = {
  cardio: 7,
  outdoor: 6,
  "water sports": 5,
  "winter sports": 6,
  sports: 6.5,
  "martial arts": 7.5,
  "mind and body": 3,
  dance: 5,
  plyometrics: 6,
  strongman: 6,
  "olympic weightlifting": 5,
  powerlifting: LIFTING_MET,
  strength: LIFTING_MET,
  stretching: 2.3,
};

/** By seed id (`exercise.source_id`). Others use their category's value. */
const MET: Record<string, number> = {
  // Activities (seed/activities.json)
  "american-football": 8, archery: 4.3, "australian-football": 8, "backcountry-skiing": 9.5, backpacking: 7.5,
  badminton: 5.5, barre: 4, baseball: 5, basketball: 6.5, "beach-volleyball": 8, bouldering: 5.8, bowling: 3.8,
  boxing: 7.8, "brazilian-jiu-jitsu": 7.5, "burpee-broad-jump": 8, canoeing: 5.8, "cardio-dance": 7.3, climbing: 7.5,
  cooldown: 2.5, "core-training": 3.8, cricket: 4.8, "cross-country-skiing": 9, "cross-training": 7, curling: 4,
  dance: 5, "disc-golf": 3.5, "disc-sports": 4, "downhill-skiing": 5.3, fencing: 6, fishing: 3, "fitness-gaming": 4.5,
  flexibility: 2.5, "functional-strength-training": 5, "gardening-and-yard-work": 4, golf: 4.8, "gravel-cycling": 8,
  gymnastics: 3.8, "hand-cycling": 6, handball: 10, "hiit-high-intensity-interval-training": 8, hiking: 6, hockey: 8,
  "horseback-riding-equestrian-sports": 5.5, hunting: 5, hyrox: 9, "ice-climbing": 8, "ice-skating": 7,
  "indoor-cycling": 7, "indoor-run": 9, "indoor-walk": 3.5, "inline-skating": 7.5, kayaking: 5, kickboxing: 7.5,
  kitesurfing: 8, lacrosse: 8, "martial-arts": 7.5, "mind-and-body": 3, "mixed-cardio": 7, "mountain-biking": 8.5,
  mountaineering: 8, "multisport-triathlon": 10, "nordic-walking": 4.8, "obstacle-course-race": 9,
  "open-water-swim": 8, orienteering: 9, "other-activity": 4, "outdoor-cycling": 7.5, "outdoor-rowing": 7,
  "outdoor-run": 9, "outdoor-walk": 3.5, "paddle-sports": 5, padel: 6, pickleball: 4.5, pilates: 3, play: 4,
  "pool-swim": 7, "preparation-and-recovery": 2.3, racquetball: 7, "rock-climbing": 7.5, rucking: 6.5, rugby: 8.3,
  sailing: 3, skateboarding: 5, "ski-erg": 7, sledding: 7, snorkeling: 5, "snow-sports": 6, snowboarding: 5.3,
  snowshoeing: 5.3, soccer: 7, "social-dance": 4.5, softball: 5, squash: 7.3, "stair-climbing": 8.8,
  "stand-up-paddleboarding-sup": 6, "step-training": 7, surfing: 4, "table-tennis": 4, "tai-chi": 3, tennis: 7,
  "track-and-field": 6, "ultimate-frisbee": 8, "underwater-diving": 7, volleyball: 4.5, "water-fitness": 5.5,
  "water-polo": 10, "water-sports": 5, "wheelchair-run-pace": 4, "wheelchair-walk-pace": 3,
  "whitewater-rafting": 5, windsurfing: 5, wrestling: 6, yoga: 2.8,
  // Gym cardio (seed/exercises.json)
  Bicycling: 7.5, Bicycling_Stationary: 7, Elliptical_Trainer: 5, Jogging_Treadmill: 7, Prowler_Sprint: 8,
  Recumbent_Bike: 5.5, Rope_Jumping: 10, Rowing_Stationary: 7, Running_Treadmill: 9, Skating: 7, Stairmaster: 9,
  Step_Mill: 9, Trail_Running_Walking: 6, Walking_Treadmill: 3.5,
};

/** [km/h, MET] points; a logged distance gives the speed. */
const BY_SPEED: Record<string, [number, number][]> = {};
const RUN: [number, number][] = [[6.4, 6], [8, 8.3], [9.7, 9.8], [11.3, 11], [12.9, 11.8], [14.5, 12.8], [16, 14.5], [19, 19]];
const WALK: [number, number][] = [[3.2, 2.8], [4, 3], [4.8, 3.5], [5.6, 4.3], [6.4, 5], [7.2, 7]];
const CYCLE: [number, number][] = [[15, 5.8], [17.5, 6.8], [20.5, 8], [23.5, 10], [27.5, 12], [32, 15.8]];
for (const id of ["outdoor-run", "indoor-run", "Running_Treadmill", "Jogging_Treadmill"]) BY_SPEED[id] = RUN;
for (const id of ["outdoor-walk", "indoor-walk", "Walking_Treadmill"]) BY_SPEED[id] = WALK;
for (const id of ["outdoor-cycling", "gravel-cycling", "Bicycling"]) BY_SPEED[id] = CYCLE;

function interpolate(points: [number, number][], x: number) {
  if (x <= points[0][0]) return points[0][1];
  for (let i = 1; i < points.length; i++) {
    const [x1, y1] = points[i];
    const [x0, y0] = points[i - 1];
    if (x <= x1) return y0 + ((x - x0) / (x1 - x0)) * (y1 - y0);
  }
  return points[points.length - 1][1];
}

/** Activities logged with the weight carried (`weightKg` on a timed set), by seed id. */
const LOADED = new Set(["rucking"]);
export const carriesLoad = (sourceId: string | null | undefined) => !!sourceId && LOADED.has(sourceId);

export type EnergyExercise = {
  sourceId: string | null;
  category: string | null;
  trackingType: "weight_reps" | "bodyweight_reps" | "duration" | "distance_duration";
  sets: { durationS: number | null; distanceM: number | null; weightKg?: number | null }[];
};

const metOf = (e: EnergyExercise): number => (e.sourceId ? MET[e.sourceId] : undefined) ?? CATEGORY_MET[e.category ?? ""] ?? LIFTING_MET;

/** Longest a workout's clock counts for, so one left running overnight isn't counted. */
const MAX_HOURS = 4;

/**
 * Estimated active kcal for a finished workout. Timed sets count for their
 * own time; lifting counts for the rest of the workout's length. A carried
 * load (rucking) is moved at the activity's MET along with the body.
 */
export function estimateKcal(w: { startedAt: string | Date; endedAt: string | Date; exercises: EnergyExercise[] }, bodyweightKg: number) {
  let kcal = 0;
  let timedS = 0;
  let liftMet = 0;
  let liftSets = 0;
  for (const e of w.exercises) {
    if (e.trackingType === "duration" || e.trackingType === "distance_duration") {
      for (const s of e.sets) {
        if (!s.durationS) continue;
        const curve = e.sourceId ? BY_SPEED[e.sourceId] : undefined;
        const met = curve && s.distanceM ? interpolate(curve, (s.distanceM / s.durationS) * 3.6) : metOf(e);
        const loadKg = carriesLoad(e.sourceId) ? Math.max(0, s.weightKg ?? 0) : 0;
        kcal += (met * (bodyweightKg + loadKg) - bodyweightKg) * (s.durationS / 3600);
        timedS += s.durationS;
      }
    } else if (e.sets.length > 0) {
      liftMet += metOf(e) * e.sets.length;
      liftSets += e.sets.length;
    }
  }
  if (liftSets > 0) {
    const lengthS = Math.min(MAX_HOURS * 3600, (new Date(w.endedAt).getTime() - new Date(w.startedAt).getTime()) / 1000);
    const liftS = Math.max(0, lengthS - timedS);
    kcal += (liftMet / liftSets - 1) * bodyweightKg * (liftS / 3600);
  }
  return Math.round(kcal);
}
