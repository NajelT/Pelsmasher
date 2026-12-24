import {
  ChangeEvent,
  CSSProperties,
  FormEvent,
  Fragment,
  PointerEvent as ReactPointerEvent,
  useEffect,
  useMemo,
  useRef,
  useState
} from "react";
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  History,
  ImagePlus,
  Link2,
  LogOut,
  Minus,
  MoreVertical,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Settings,
  Share2,
  Timer,
  Trash2,
  Unlink2,
  X,
  Zap
} from "lucide-react";
import flameAtlas from "./assets/fx/flame-atlas.webp";
import flameStill from "./assets/fx/flame-still.webp";
import weldAtlas from "./assets/fx/weld-atlas.webp";
import { Flipbook } from "./Flipbook";
import {
  ApiAuthResponse,
  ApiAuthUser,
  ApiCompleteWorkoutResponse,
  ApiExercise,
  ApiLoggedSet,
  ApiMuscleGroup,
  ApiMuscleKey,
  ApiTrainingOption,
  ApiWorkoutSession,
  ApiWorkoutSessionSummary,
  apiBaseUrl,
  apiRequest,
  clearAuthToken,
  saveAuthToken,
  sessionExpiredEvent
} from "./api";

type MuscleKey =
  | "chest"
  | "back"
  | "shoulders"
  | "biceps"
  | "triceps"
  | "legs"
  | "abs"
  | "forearms"
  | "calves"
  | "glutes"
  | "custom";

type MuscleGroup = {
  id: string;
  name: string;
  muscleKey: MuscleKey;
  imageSrc?: string;
};

export type WorkoutHistoryEntry = {
  id: string;
  performedAt: string;
  summary: string;
};

export type Exercise = {
  id: string;
  name: string;
  history: WorkoutHistoryEntry[];
  supersetGroup?: number | null;
};

type ExerciseDraft = {
  name: string;
  supersetGroup: number | null;
};

export type WorkoutSet = {
  id: string;
  muscleGroupId: string;
  name: string;
  exercises: Exercise[];
  history: WorkoutHistoryEntry[];
  completedSessions?: number;
  isDefault?: boolean;
  archived?: boolean;
  // A light training day; "Previous" is kept apart from heavy days.
  light?: boolean;
};

type LoggedExerciseSet = {
  exerciseName?: string;
  id: string;
  exerciseId: string;
  weight: number;
  reps: number;
  performedAt: string;
  // Absent means a working set; only warm-ups are false.
  working?: boolean;
  // Set on "previous" sets only: which workout they come from.
  source?: string;
  // "Previous" borrowed from the other kind of day; not used for comparison.
  otherKind?: boolean;
};

export type CompletedWorkoutPayload = {
  completedAt: string;
  durationSeconds: number;
  exerciseResults: Array<{
    exerciseId: string;
    exerciseName: string;
    sets: LoggedExerciseSet[];
  }>;
  id: string;
  light?: boolean;
  muscleGroupId: string;
  startedAt: string;
  totalSets: number;
  workoutSetId: string;
  workoutSetName: string;
};

type WorkoutAnalyticsExercise = {
  currentBestWeight: number;
  currentSets: number;
  currentVolume: number;
  currentWorkingSets: number;
  diff: number;
  name: string;
  previousBestWeight: number;
  previousSets: number;
  previousVolume: number;
  previousWorkingSets: number;
  strengthGrew: boolean;
};

export type WorkoutAnalytics = {
  completedAt: string;
  currentSets: number;
  currentVolume: number;
  currentWorkingSets: number;
  diff: number;
  durationSeconds: number;
  exercises: WorkoutAnalyticsExercise[];
  previousSets: number;
  previousVolume: number;
  previousWorkingSets: number;
  verdict: string;
  workoutSetName: string;
};

type MuscleGroupOverride = Partial<
  Pick<MuscleGroup, "imageSrc" | "muscleKey" | "name">
>;

type CountdownStep = 3 | 2 | 1 | "sauce" | null;
type HistoryView = "compare" | "sessions";

const defaultRestDurationSeconds = 90;
const minRestDurationSeconds = 10;
const maxRestDurationSeconds = 120;
const restDurationStepSeconds = 10;
const restDurationSecondsStorageKey = "pelsmasher.restDurationSeconds";
const restTimerEnabledStorageKey = "pelsmasher.restTimerEnabled";
const supersetTrackerStorageKey = "pelsmasher.supersetTracker";
const defaultWeightIncrementStep = 2.5;
const minWeightIncrementStep = 0.5;
const maxWeightIncrementStep = 10;
const weightIncrementStepAmount = 0.5;
const weightIncrementStepStorageKey = "pelsmasher.weightIncrementStep";
const weightStepChoices = [0.5, 1, 2.5, 5, 10, 25];
const maxWeight = 300;
const exerciseWeightStepsStorageKey = "pelsmasher.exerciseWeightSteps";
const restSignalStorageKey = "pelsmasher.restSignal";
const singleOwnSoundStorageKey = "pelsmasher.restSignalFile";
const ownSoundsStorageKey = "pelsmasher.ownSounds";
const maxRestSignalFileBytes = 1024 * 1024;
const customGroupsStorageKey = "pelsmasher.customMuscleGroups";
const hiddenMuscleGroupsStorageKey = "pelsmasher.hiddenMuscleGroups";
const muscleGroupOverridesStorageKey = "pelsmasher.muscleGroupOverrides";
const customWorkoutSetsStorageKey = "pelsmasher.customWorkoutSets";
const archivedWorkoutSetsStorageKey = "pelsmasher.archivedWorkoutSets";
const lastCompletedWorkoutStorageKey = "pelsmasher.lastCompletedWorkout";
const syncedCompletedWorkoutsStorageKey = "pelsmasher.syncedCompletedWorkouts";
const authUserStorageKey = "pelsmasher.authUser";
const activeWorkoutStorageKey = "pelsmasher.activeWorkout";
const pendingWorkoutsStorageKey = "pelsmasher.pendingWorkouts";
const legacyCustomGroupsStorageKey = "pelmeshek.customMuscleGroups";

type ApiStatus = "loading" | "online" | "offline";

const presetGroups: MuscleGroup[] = [
  { id: "chest", name: "Chest", muscleKey: "chest" },
  { id: "back", name: "Back", muscleKey: "back" },
  { id: "shoulders", name: "Shoulders", muscleKey: "shoulders" },
  { id: "biceps", name: "Biceps", muscleKey: "biceps" },
  { id: "triceps", name: "Triceps", muscleKey: "triceps" },
  { id: "forearms", name: "Forearms", muscleKey: "forearms" },
  { id: "legs", name: "Legs", muscleKey: "legs" },
  { id: "calves", name: "Calves", muscleKey: "calves" },
  { id: "abs", name: "Abs", muscleKey: "abs" }
];

const workoutSetTemplatesByKey: Record<
  MuscleKey,
  { name: string; exercises: string[] }[]
> = {
  chest: [
    { name: "Heavy Press", exercises: ["Bench Press", "Incline Press", "Dips"] },
    { name: "Chest Volume", exercises: ["Dumbbell Press", "Cable Fly", "Push-Up"] }
  ],
  back: [
    { name: "Heavy Pull", exercises: ["Deadlift", "Barbell Row", "Pull-Up"] },
    { name: "Back Width", exercises: ["Lat Pulldown", "Seated Row", "Pullover"] }
  ],
  shoulders: [
    { name: "Overhead Power", exercises: ["Overhead Press", "Arnold Press", "Lateral Raise"] },
    { name: "Delt Volume", exercises: ["Lateral Raise", "Rear Delt Fly", "Face Pull"] }
  ],
  biceps: [
    { name: "Curl Strength", exercises: ["Barbell Curl", "Hammer Curl", "Preacher Curl"] },
    { name: "Biceps Pump", exercises: ["Cable Curl", "Incline Curl", "Concentration Curl"] }
  ],
  triceps: [
    { name: "Lockout Strength", exercises: ["Close-Grip Bench", "Skullcrusher", "Pushdown"] },
    { name: "Triceps Pump", exercises: ["Rope Pushdown", "Overhead Extension", "Dips"] }
  ],
  forearms: [
    { name: "Grip Work", exercises: ["Wrist Curl", "Reverse Curl", "Farmer Hold"] },
    { name: "Forearm Pump", exercises: ["Cable Wrist Curl", "Plate Pinch", "Dead Hang"] }
  ],
  legs: [
    { name: "Heavy Legs", exercises: ["Squat", "Leg Press", "Romanian Deadlift"] },
    { name: "Leg Volume", exercises: ["Hack Squat", "Leg Extension", "Leg Curl"] }
  ],
  calves: [
    { name: "Calf Builder", exercises: ["Standing Calf Raise", "Seated Calf Raise"] },
    { name: "Calf Burn", exercises: ["Leg Press Calf Raise", "Single-Leg Calf Raise"] }
  ],
  abs: [
    { name: "Core Strength", exercises: ["Cable Crunch", "Hanging Leg Raise", "Plank"] },
    { name: "Abs Volume", exercises: ["Crunch", "Reverse Crunch", "Ab Wheel"] }
  ],
  glutes: [
    { name: "Glute Power", exercises: ["Hip Thrust", "Romanian Deadlift", "Lunge"] },
    { name: "Glute Volume", exercises: ["Cable Kickback", "Split Squat", "Glute Bridge"] }
  ],
  custom: [
    { name: "Main Set", exercises: [] },
    { name: "Volume Set", exercises: [] }
  ]
};

function inferMuscleKey(name: string): MuscleKey {
  const value = name.trim().toLowerCase();

  if (value.includes("chest") || value.includes("pec")) return "chest";
  if (value.includes("back") || value.includes("lat")) return "back";
  if (value.includes("shoulder") || value.includes("delt")) return "shoulders";
  if (value.includes("bicep")) return "biceps";
  if (value.includes("tricep")) return "triceps";
  if (value.includes("forearm")) return "forearms";
  if (value.includes("calf") || value.includes("calves")) return "calves";
  if (value.includes("glute")) return "glutes";
  if (value.includes("leg") || value.includes("quad") || value.includes("ham")) {
    return "legs";
  }
  if (value.includes("ab") || value.includes("core")) return "abs";

  return "custom";
}

function toApiMuscleKey(muscleKey: MuscleKey): ApiMuscleKey {
  return muscleKey.toUpperCase() as ApiMuscleKey;
}

function fromApiMuscleKey(muscleKey: ApiMuscleKey): MuscleKey {
  return muscleKey.toLowerCase() as MuscleKey;
}

function mapApiMuscleGroup(group: ApiMuscleGroup): MuscleGroup {
  return {
    id: group.id,
    imageSrc: group.imageSrc,
    muscleKey: fromApiMuscleKey(group.muscleKey),
    name: group.name
  };
}

function mapApiTrainingOption(option: ApiTrainingOption): WorkoutSet {
  return {
    completedSessions: option.completedSessions,
    exercises: option.exercises.map((exercise) => ({
      history: [],
      id: exercise.id,
      name: exercise.name,
      supersetGroup: exercise.supersetGroup ?? null
    })),
    history: [],
    id: option.id,
    isDefault: option.defaultOption,
    light: option.light ?? false,
    muscleGroupId: option.muscleGroupId,
    name: option.name
  };
}

function slugify(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function buildExercises(names: string[], setId: string): Exercise[] {
  return names.map((name, index) => ({
    id: `${setId}-exercise-${slugify(name) || index}`,
    name,
    history: []
  }));
}

function buildExercisesWithHistory(
  names: string[],
  setId: string,
  existingExercises: Exercise[] = []
): Exercise[] {
  return names.map((name, index) => {
    const existingExercise = existingExercises.find(
      (exercise) => exercise.name.toLowerCase() === name.toLowerCase()
    );

    return {
      id: existingExercise?.id ?? `${setId}-exercise-${slugify(name) || index}`,
      name,
      history: existingExercise?.history ?? []
    };
  });
}

function normalizeExercises(
  exercises: Partial<Exercise>[] | string[] | undefined,
  setId: string
): Exercise[] {
  if (!exercises) return [];

  return exercises
    .map((exercise, index) => {
      if (typeof exercise === "string") {
        return {
          id: `${setId}-exercise-${slugify(exercise) || index}`,
          name: exercise,
          history: []
        };
      }

      if (!exercise.name) return null;

      return {
        id: exercise.id ?? `${setId}-exercise-${slugify(exercise.name) || index}`,
        name: exercise.name,
        history: exercise.history ?? []
      };
    })
    .filter((exercise): exercise is Exercise => Boolean(exercise));
}

function buildDefaultWorkoutSets(group: MuscleGroup): WorkoutSet[] {
  const templates = workoutSetTemplatesByKey[group.muscleKey];

  return templates.map((template, index) => {
    const id = `default-${group.id}-${index}`;

    return {
      id,
      muscleGroupId: group.id,
      name: template.name,
      exercises: buildExercises(template.exercises, id),
      history: [],
      isDefault: true
    };
  });
}

function readCustomGroups() {
  try {
    const stored =
      window.localStorage.getItem(customGroupsStorageKey) ??
      window.localStorage.getItem(legacyCustomGroupsStorageKey);
    if (!stored) return [];

    const groups = JSON.parse(stored) as Partial<MuscleGroup>[];
    return groups
      .filter((group): group is Partial<MuscleGroup> & { name: string } =>
        Boolean(group.name)
      )
      .map((group) => ({
        id: group.id ?? `custom-${group.name}`,
        name: group.name,
        muscleKey: group.muscleKey ?? inferMuscleKey(group.name),
        imageSrc: group.imageSrc
      }));
  } catch {
    return [];
  }
}

function readHiddenMuscleGroupIds() {
  try {
    const stored = window.localStorage.getItem(hiddenMuscleGroupsStorageKey);
    return stored ? (JSON.parse(stored) as string[]) : [];
  } catch {
    return [];
  }
}

function readMuscleGroupOverrides() {
  try {
    const stored = window.localStorage.getItem(muscleGroupOverridesStorageKey);
    if (!stored) return {};

    return JSON.parse(stored) as Record<string, MuscleGroupOverride>;
  } catch {
    return {};
  }
}

function readCustomWorkoutSets() {
  try {
    const stored = window.localStorage.getItem(customWorkoutSetsStorageKey);
    if (!stored) return [];

    const workoutSets = JSON.parse(stored) as Partial<WorkoutSet>[];
    return workoutSets
      .filter(
        (set): set is Partial<WorkoutSet> & { id: string; muscleGroupId: string; name: string } =>
          Boolean(set.id && set.muscleGroupId && set.name)
      )
      .map((set) => ({
        id: set.id,
        muscleGroupId: set.muscleGroupId,
        name: set.name,
        exercises: normalizeExercises(set.exercises, set.id),
        history: set.history ?? [],
        isDefault: set.isDefault,
        archived: set.archived,
        light: set.light
      }));
  } catch {
    return [];
  }
}

function readArchivedWorkoutSetIds() {
  try {
    const stored = window.localStorage.getItem(archivedWorkoutSetsStorageKey);
    return stored ? (JSON.parse(stored) as string[]) : [];
  } catch {
    return [];
  }
}

function saveCustomGroups(groups: MuscleGroup[]) {
  window.localStorage.setItem(customGroupsStorageKey, JSON.stringify(groups));
  window.localStorage.removeItem(legacyCustomGroupsStorageKey);
}

function saveHiddenMuscleGroupIds(ids: string[]) {
  window.localStorage.setItem(hiddenMuscleGroupsStorageKey, JSON.stringify(ids));
}

function saveMuscleGroupOverrides(
  overrides: Record<string, MuscleGroupOverride>
) {
  window.localStorage.setItem(
    muscleGroupOverridesStorageKey,
    JSON.stringify(overrides)
  );
}

function saveCustomWorkoutSets(workoutSets: WorkoutSet[]) {
  window.localStorage.setItem(
    customWorkoutSetsStorageKey,
    JSON.stringify(workoutSets)
  );
}

function saveArchivedWorkoutSetIds(ids: string[]) {
  window.localStorage.setItem(archivedWorkoutSetsStorageKey, JSON.stringify(ids));
}

function readRestDurationSeconds() {
  try {
    const stored = window.localStorage.getItem(restDurationSecondsStorageKey);
    const parsed = stored ? Number(stored) : NaN;

    return Number.isFinite(parsed)
      ? clamp(parsed, minRestDurationSeconds, maxRestDurationSeconds)
      : defaultRestDurationSeconds;
  } catch {
    return defaultRestDurationSeconds;
  }
}

function saveRestDurationSeconds(seconds: number) {
  window.localStorage.setItem(restDurationSecondsStorageKey, String(seconds));
}

function readRestTimerEnabled() {
  try {
    return window.localStorage.getItem(restTimerEnabledStorageKey) !== "false";
  } catch {
    return true;
  }
}

export function readSupersetTrackerEnabled() {
  try {
    return window.localStorage.getItem(supersetTrackerStorageKey) !== "false";
  } catch {
    return true;
  }
}

function saveSupersetTrackerEnabled(enabled: boolean) {
  window.localStorage.setItem(supersetTrackerStorageKey, String(enabled));
}

function saveRestTimerEnabled(enabled: boolean) {
  window.localStorage.setItem(restTimerEnabledStorageKey, String(enabled));
}

function readWeightIncrementStep() {
  try {
    const stored = window.localStorage.getItem(weightIncrementStepStorageKey);
    const parsed = stored ? Number(stored) : NaN;

    return Number.isFinite(parsed)
      ? clamp(parsed, minWeightIncrementStep, maxWeightIncrementStep)
      : defaultWeightIncrementStep;
  } catch {
    return defaultWeightIncrementStep;
  }
}

function saveWeightIncrementStep(step: number) {
  window.localStorage.setItem(weightIncrementStepStorageKey, String(step));
}

function resizeImage(file: File) {
  return new Promise<string>((resolve, reject) => {
    if (!file.type.startsWith("image/")) {
      reject(new Error("Choose an image file"));
      return;
    }

    const image = new Image();
    const objectUrl = URL.createObjectURL(file);

    image.onload = () => {
      const canvas = document.createElement("canvas");
      const size = 720;
      const scale = Math.min(1, size / Math.max(image.width, image.height));
      const width = Math.round(image.width * scale);
      const height = Math.round(image.height * scale);

      canvas.width = width;
      canvas.height = height;
      canvas.getContext("2d")?.drawImage(image, 0, 0, width, height);
      URL.revokeObjectURL(objectUrl);
      resolve(canvas.toDataURL("image/jpeg", 0.86));
    };

    image.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("Could not read image"));
    };

    image.src = objectUrl;
  });
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function formatMetricValue(value: number) {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

function formatRestTime(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = seconds % 60;

  return `${minutes}:${String(remainingSeconds).padStart(2, "0")}`;
}

function formatWorkoutElapsed(seconds: number) {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remainingSeconds = seconds % 60;

  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, "0")}:${String(
      remainingSeconds
    ).padStart(2, "0")}`;
  }

  return `${minutes}:${String(remainingSeconds).padStart(2, "0")}`;
}

function formatHistoryDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;

  return date.toLocaleDateString([], {
    day: "2-digit",
    month: "short"
  });
}

function formatHistoryDateTime(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;

  return date.toLocaleString([], {
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    month: "short"
  });
}

type StrengthSet = Pick<LoggedExerciseSet, "reps" | "weight" | "working">;

function countWorkingSets(sets: StrengthSet[]) {
  return sets.filter((set) => set.working !== false).length;
}

function bestWorkingSet(sets: StrengthSet[]) {
  return sets
    .filter((set) => set.working !== false)
    .sort((a, b) => b.weight - a.weight || b.reps - a.reps)[0];
}

// More weight on the best working set, or the same weight for more reps.
export function hasStrengthGrown(current: StrengthSet[], previous: StrengthSet[]) {
  const best = bestWorkingSet(current);
  const previousBest = bestWorkingSet(previous);

  if (!best || !previousBest) return false;

  return (
    best.weight > previousBest.weight ||
    (best.weight === previousBest.weight && best.reps > previousBest.reps)
  );
}

// "12, previous 10, +2"; without working sets on both sides there is no difference.
export function formatWorkingSets(current: number, previous: number) {
  if (previous === 0) return String(current);
  if (current === 0) return `0, previous ${previous}`;

  const diff = current - previous;
  return `${current}, previous ${previous}, ${diff > 0 ? "+" : ""}${diff}`;
}

function formatSetResult(set: StrengthSet) {
  const result = `${formatMetricValue(set.weight)} x ${set.reps}`;
  return set.working === false ? `${result} (warm-up)` : result;
}

function buildExerciseDisplayLabels(
  exercises: Array<Pick<Exercise, "supersetGroup">>
): string[] {
  const labels: string[] = [];
  let roundNumber = 0;
  let index = 0;

  while (index < exercises.length) {
    const group = exercises[index].supersetGroup;
    roundNumber += 1;

    if (group == null) {
      labels.push(String(roundNumber));
      index += 1;
      continue;
    }

    let letterCode = 0;
    while (index < exercises.length && exercises[index].supersetGroup === group) {
      labels.push(`${roundNumber}${String.fromCharCode(65 + letterCode)}`);
      letterCode += 1;
      index += 1;
    }
  }

  return labels;
}

function calculateSetVolume(set: Pick<LoggedExerciseSet, "reps" | "weight">) {
  return set.weight * set.reps;
}

function formatVolume(value: number) {
  return `${formatMetricValue(value)} kg`;
}

function sumSetVolume(sets: Array<Pick<LoggedExerciseSet, "reps" | "weight">>) {
  return sets.reduce((total, set) => total + calculateSetVolume(set), 0);
}

function getBestWeight(sets: Array<Pick<LoggedExerciseSet, "weight">>) {
  return sets.reduce((best, set) => Math.max(best, set.weight), 0);
}

function getCompletedExerciseSets(
  workout: CompletedWorkoutPayload,
  exercise: Exercise
) {
  return (
    workout.exerciseResults.find(
      (result) =>
        result.exerciseId === exercise.id ||
        result.exerciseName.trim().toLowerCase() ===
          exercise.name.trim().toLowerCase()
    )?.sets ?? []
  );
}

function isSameExercise(
  set: Pick<ApiLoggedSet, "exerciseId" | "exerciseName">,
  exercise: Exercise
) {
  return (
    set.exerciseId === exercise.id ||
    set.exerciseName.trim().toLowerCase() === exercise.name.trim().toLowerCase()
  );
}

function getSessionExerciseSets(
  session: ApiWorkoutSession | undefined,
  exercise: Exercise
) {
  if (!session) return [];

  return session.sets
    .filter((set) => isSameExercise(set, exercise))
    .sort((firstSet, secondSet) => firstSet.setNumber - secondSet.setNumber);
}

export function buildCompletedWorkoutPayloadFromSession(
  session: ApiWorkoutSession
): CompletedWorkoutPayload {
  const exerciseResults: CompletedWorkoutPayload["exerciseResults"] = [];

  for (const set of session.sets) {
    let result = exerciseResults.find(
      (candidate) => candidate.exerciseId === set.exerciseId
    );

    if (!result) {
      result = {
        exerciseId: set.exerciseId,
        exerciseName: set.exerciseName,
        sets: []
      };
      exerciseResults.push(result);
    }

    result.sets.push({
      id: set.id,
      exerciseId: set.exerciseId,
      exerciseName: set.exerciseName,
      weight: set.weight,
      reps: set.reps,
      performedAt: set.performedAt,
      working: set.working
    });
  }

  return {
    completedAt: session.completedAt,
    durationSeconds: session.durationSeconds,
    exerciseResults,
    id: session.id,
    muscleGroupId: session.muscleGroupId,
    startedAt: session.startedAt,
    totalSets: session.totalSets,
    workoutSetId: session.workoutSetId,
    workoutSetName: session.workoutSetName
  };
}

export function buildWorkoutSetFromSession(session: ApiWorkoutSession): WorkoutSet {
  const exercises: Exercise[] = [];

  for (const set of session.sets) {
    if (exercises.some((exercise) => exercise.id === set.exerciseId)) continue;

    exercises.push({
      history: [],
      id: set.exerciseId,
      name: set.exerciseName,
      supersetGroup: null
    });
  }

  return {
    exercises,
    history: [],
    id: session.workoutSetId,
    muscleGroupId: session.muscleGroupId,
    name: session.workoutSetName
  };
}

export function buildWorkoutAnalytics(
  workout: CompletedWorkoutPayload,
  workoutSet: WorkoutSet,
  previousSession: ApiWorkoutSession | undefined
): WorkoutAnalytics {
  const previousSets = previousSession?.sets ?? [];
  const currentVolume = workout.exerciseResults.reduce(
    (total, result) => total + sumSetVolume(result.sets),
    0
  );
  const previousVolume = sumSetVolume(previousSets);
  const diff = currentVolume - previousVolume;
  const exercises = workoutSet.exercises.map((exercise) => {
    const currentExerciseSets = getCompletedExerciseSets(workout, exercise);
    const previousExerciseSets = getSessionExerciseSets(previousSession, exercise);
    const currentExerciseVolume = sumSetVolume(currentExerciseSets);
    const previousExerciseVolume = sumSetVolume(previousExerciseSets);

    return {
      currentBestWeight: getBestWeight(currentExerciseSets),
      currentSets: currentExerciseSets.length,
      currentVolume: currentExerciseVolume,
      currentWorkingSets: countWorkingSets(currentExerciseSets),
      diff: currentExerciseVolume - previousExerciseVolume,
      name: exercise.name,
      previousBestWeight: getBestWeight(previousExerciseSets),
      previousSets: previousExerciseSets.length,
      previousVolume: previousExerciseVolume,
      previousWorkingSets: countWorkingSets(previousExerciseSets),
      strengthGrew: hasStrengthGrown(currentExerciseSets, previousExerciseSets)
    };
  });
  const improvedCount = exercises.filter((exercise) => exercise.diff > 0).length;
  const worsenedCount = exercises.filter((exercise) => exercise.diff < 0).length;
  const verdict = !previousSession
    ? "First saved workout for this option. This is now your baseline."
    : diff > 0
      ? `Overall volume improved by ${formatVolume(diff)}. ${improvedCount} exercise${improvedCount === 1 ? "" : "s"} up.`
      : diff < 0
        ? `Overall volume dropped by ${formatVolume(Math.abs(diff))}. ${worsenedCount} exercise${worsenedCount === 1 ? "" : "s"} down.`
        : "Overall volume matched the previous workout.";

  return {
    completedAt: workout.completedAt,
    currentSets: workout.totalSets,
    currentVolume,
    currentWorkingSets: countWorkingSets(
      workout.exerciseResults.flatMap((result) => result.sets)
    ),
    diff,
    durationSeconds: workout.durationSeconds,
    exercises,
    previousSets: previousSession?.totalSets ?? 0,
    previousVolume,
    previousWorkingSets: countWorkingSets(previousSets),
    verdict,
    workoutSetName: workout.workoutSetName
  };
}

function buildWorkoutShareText(analytics: WorkoutAnalytics) {
  const lines = [
    `PELSMASHER · ${analytics.workoutSetName}`,
    `${formatVolume(analytics.currentVolume)} total volume, ${analytics.currentSets} sets`,
    `Working sets: ${formatWorkingSets(analytics.currentWorkingSets, analytics.previousWorkingSets)}`,
    analytics.previousVolume > 0
      ? `${analytics.diff >= 0 ? "+" : ""}${formatVolume(analytics.diff)} vs last session`
      : "First logged session for this option",
    "",
    analytics.verdict
  ];

  const topExercise = [...analytics.exercises].sort((a, b) => b.diff - a.diff)[0];

  if (topExercise && topExercise.diff > 0) {
    lines.push(`Best gain: ${topExercise.name} +${formatVolume(topExercise.diff)}`);
  }

  return lines.join("\n");
}

function buildBaselineSetsFromSession(
  workoutSet: WorkoutSet,
  session: ApiWorkoutSession | undefined
): Record<string, LoggedExerciseSet[]> {
  if (!session) return {};

  return workoutSet.exercises.reduce<Record<string, LoggedExerciseSet[]>>(
    (baselineSets, exercise) => {
      const sets = getSessionExerciseSets(session, exercise).map((set) => ({
        exerciseId: exercise.id,
        exerciseName: exercise.name,
        id: `baseline-${session.id}-${set.id}`,
        performedAt: set.performedAt,
        reps: set.reps,
        weight: set.weight,
        working: set.working
      }));

      if (sets.length > 0) {
        baselineSets[exercise.id] = sets;
      }

      return baselineSets;
    },
    {}
  );
}

function escapeExcelValue(value: string | number) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function excelCell(
  value: string | number,
  className = "",
  colspan?: number
) {
  const classAttribute = className ? ` class="${className}"` : "";
  const colspanAttribute = colspan ? ` colspan="${colspan}"` : "";

  return `<td${classAttribute}${colspanAttribute}>${escapeExcelValue(value)}</td>`;
}

function excelHeaderCell(value: string | number) {
  return `<th>${escapeExcelValue(value)}</th>`;
}

function excelRow(cells: string[]) {
  return `<tr>${cells.join("")}</tr>`;
}

function downloadTrainingOptionHistory(
  workoutSet: WorkoutSet,
  history: ApiWorkoutSession[]
) {
  const totalSets = history.reduce((total, session) => total + session.totalSets, 0);
  const totalVolume = history.reduce(
    (total, session) => total + session.totalVolume,
    0
  );
  const latestSession = history[0];
  const summaryRows = workoutSet.exercises.map((exercise) => {
    const exerciseSetsBySession = history.map((session) =>
      getSessionExerciseSets(session, exercise)
    );
    const allSets = exerciseSetsBySession.flat();
    const bestSet = allSets.reduce<ApiLoggedSet | undefined>((best, set) => {
      if (!best) return set;
      if (set.weight > best.weight) return set;
      if (set.weight === best.weight && set.reps > best.reps) return set;
      return best;
    }, undefined);
    const lastSets = exerciseSetsBySession.find((sets) => sets.length > 0) ?? [];
    const exerciseVolume = allSets.reduce(
      (total, set) => total + set.volume,
      0
    );

    return excelRow([
      excelCell(exercise.name, "exercise-name"),
      excelCell(exerciseSetsBySession.filter((sets) => sets.length > 0).length, "number"),
      excelCell(allSets.length, "number"),
      excelCell(formatVolume(exerciseVolume), "number"),
      excelCell(bestSet ? formatMetricValue(bestSet.weight) : "-", "number"),
      excelCell(bestSet ? formatSetResult(bestSet) : "-", "result"),
      excelCell(
        lastSets.length > 0 ? lastSets.map(formatSetResult).join(" | ") : "-",
        "result"
      )
    ]);
  });
  const sessionRows = history.flatMap((session, sessionIndex) => {
    const rows = [
      excelRow([
        excelCell(
          `Session ${sessionIndex + 1} - ${formatHistoryDateTime(session.completedAt)}`,
          "session-title",
          7
        )
      ]),
      excelRow([
        excelCell("Completed", "meta-label"),
        excelCell(formatHistoryDateTime(session.completedAt), "meta-value"),
        excelCell("Duration", "meta-label"),
        excelCell(formatWorkoutElapsed(session.durationSeconds), "meta-value"),
        excelCell("Total sets", "meta-label"),
        excelCell(session.totalSets, "meta-value number"),
        excelCell(formatVolume(session.totalVolume), "meta-value number")
      ]),
      excelRow([
        excelHeaderCell("Exercise"),
        excelHeaderCell("Set"),
        excelHeaderCell("Weight kg"),
        excelHeaderCell("Reps"),
        excelHeaderCell("Volume kg"),
        excelHeaderCell("Result"),
        excelHeaderCell("Performed at")
      ])
    ];

    workoutSet.exercises.forEach((exercise) => {
      const sets = getSessionExerciseSets(session, exercise);

      if (sets.length === 0) {
        rows.push(
          excelRow([
            excelCell(exercise.name, "exercise-name"),
            excelCell("-", "empty"),
            excelCell("-", "empty"),
            excelCell("-", "empty"),
            excelCell("-", "empty"),
            excelCell("No sets logged", "empty"),
            excelCell("-", "empty")
          ])
        );
        return;
      }

      sets.forEach((set, setIndex) => {
        rows.push(
          excelRow([
            excelCell(setIndex === 0 ? exercise.name : "", "exercise-name"),
            excelCell(set.setNumber, "number"),
            excelCell(formatMetricValue(set.weight), "number"),
            excelCell(set.reps, "number"),
            excelCell(formatMetricValue(set.volume), "number"),
            excelCell(formatSetResult(set), "result"),
            excelCell(formatHistoryDateTime(set.performedAt), "date")
          ])
        );
      });
    });

    rows.push(excelRow([excelCell("", "spacer", 7)]));

    return rows;
  });
  const tableRows = [
    excelRow([excelCell(`${workoutSet.name} - Training history`, "title", 7)]),
    excelRow([
      excelCell("Generated", "meta-label"),
      excelCell(formatHistoryDateTime(new Date().toISOString()), "meta-value"),
      excelCell("Sessions", "meta-label"),
      excelCell(history.length, "meta-value number"),
      excelCell("Total sets", "meta-label"),
      excelCell(totalSets, "meta-value number"),
      excelCell(formatVolume(totalVolume), "meta-value number")
    ]),
    excelRow([
      excelCell("Latest session", "meta-label"),
      excelCell(
        latestSession ? formatHistoryDateTime(latestSession.completedAt) : "-",
        "meta-value",
        6
      )
    ]),
    excelRow([excelCell("", "spacer", 7)]),
    excelRow([excelCell("Exercise summary", "section-title", 7)]),
    excelRow([
      excelHeaderCell("Exercise"),
      excelHeaderCell("Sessions"),
      excelHeaderCell("Sets"),
      excelHeaderCell("Volume kg"),
      excelHeaderCell("Best weight"),
      excelHeaderCell("Best set"),
      excelHeaderCell("Last session sets")
    ]),
    ...summaryRows,
    excelRow([excelCell("", "spacer", 7)]),
    excelRow([excelCell("Session details", "section-title", 7)]),
    ...sessionRows
  ].join("");
  const html = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <style>
    body { font-family: Arial, sans-serif; }
    table { border-collapse: collapse; width: 100%; }
    td, th { border: 1px solid #8aa47e; padding: 7px 9px; vertical-align: middle; }
    th { background: #10251a; color: #c7ff35; font-weight: 700; text-align: left; }
    .title { background: #c7ff35; color: #07140d; font-size: 22px; font-weight: 800; }
    .section-title { background: #1b3428; color: #ffffff; font-size: 16px; font-weight: 800; }
    .session-title { background: #263f1f; color: #ffffff; font-size: 14px; font-weight: 800; }
    .meta-label { background: #edf9e5; color: #243b2b; font-weight: 800; }
    .meta-value { background: #ffffff; color: #111111; font-weight: 600; }
    .exercise-name { background: #f6fbf1; color: #111111; font-weight: 800; }
    .number { text-align: right; }
    .result { font-weight: 700; }
    .date { color: #34463a; }
    .empty { color: #777777; text-align: center; }
    .spacer { border: 0; height: 12px; background: #ffffff; }
  </style>
</head>
<body>
  <table>${tableRows}</table>
</body>
</html>`;
  const blob = new Blob([html], {
    type: "application/vnd.ms-excel;charset=utf-8"
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");

  link.href = url;
  link.download = `${slugify(workoutSet.name) || "training-option"}-history.xls`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function normalizeIsoTimestamp(value: string | undefined, fallback: string) {
  if (!value) return fallback;

  const parsedTime = Date.parse(value);
  return Number.isNaN(parsedTime) ? fallback : new Date(parsedTime).toISOString();
}

function readSyncedCompletedWorkoutIds() {
  try {
    const stored = window.localStorage.getItem(syncedCompletedWorkoutsStorageKey);
    return stored ? (JSON.parse(stored) as string[]) : [];
  } catch {
    return [];
  }
}

type ActiveWorkoutDraft = {
  baselineSets: Record<string, LoggedExerciseSet[]>;
  finishedExerciseIds: string[];
  groupId: string;
  logs: Record<string, LoggedExerciseSet[]>;
  startedAt: number;
  userId: string;
  workoutSet: WorkoutSet;
};

function readActiveWorkoutDraft(): ActiveWorkoutDraft | null {
  try {
    const stored = window.localStorage.getItem(activeWorkoutStorageKey);
    const draft = stored ? (JSON.parse(stored) as ActiveWorkoutDraft) : null;

    return draft && draft.userId === readAuthUser()?.id ? draft : null;
  } catch {
    return null;
  }
}

type PendingWorkout = {
  userId?: string;
  workout: CompletedWorkoutPayload;
};

export function readPendingWorkouts(): PendingWorkout[] {
  try {
    const stored = window.localStorage.getItem(pendingWorkoutsStorageKey);
    const pending = stored ? (JSON.parse(stored) as PendingWorkout[]) : [];
    // Versions before the queue kept only the last workout under its own key.
    const legacy = window.localStorage.getItem(lastCompletedWorkoutStorageKey);

    if (legacy) {
      const workout = JSON.parse(legacy) as CompletedWorkoutPayload;
      if (
        workout.id &&
        !readSyncedCompletedWorkoutIds().includes(workout.id) &&
        !pending.some((entry) => entry.workout.id === workout.id)
      ) {
        pending.push({ workout });
      }
    }

    return pending;
  } catch {
    return [];
  }
}

function writePendingWorkouts(pending: PendingWorkout[]) {
  window.localStorage.setItem(pendingWorkoutsStorageKey, JSON.stringify(pending));
  window.localStorage.removeItem(lastCompletedWorkoutStorageKey);
}

export function queuePendingWorkout(
  workout: CompletedWorkoutPayload,
  userId?: string
) {
  writePendingWorkouts([...readPendingWorkouts(), { userId, workout }]);
}

export function removePendingWorkout(id: string) {
  writePendingWorkouts(
    readPendingWorkouts().filter((entry) => entry.workout.id !== id)
  );
}

function readAuthUser() {
  try {
    const stored = window.localStorage.getItem(authUserStorageKey);
    return stored ? (JSON.parse(stored) as ApiAuthUser) : null;
  } catch {
    return null;
  }
}

function saveAuthUser(user: ApiAuthUser) {
  window.localStorage.setItem(authUserStorageKey, JSON.stringify(user));
}

function clearAuthUser() {
  window.localStorage.removeItem(authUserStorageKey);
}

function getAuthErrorMessage(error: unknown, fallback: string) {
  if (!(error instanceof Error)) return fallback;

  return error.message === "Not Found"
    ? "Auth API not found. Restart backend."
    : error.message;
}

function isValidEmail(value: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

function saveSyncedCompletedWorkoutId(id: string) {
  const syncedIds = readSyncedCompletedWorkoutIds();
  if (syncedIds.includes(id)) return;

  window.localStorage.setItem(
    syncedCompletedWorkoutsStorageKey,
    JSON.stringify([...syncedIds, id])
  );
}

function normalizeCompletedWorkoutForApi(
  workout: CompletedWorkoutPayload
): CompletedWorkoutPayload {
  const completedAt = normalizeIsoTimestamp(
    workout.completedAt,
    new Date().toISOString()
  );

  return {
    ...workout,
    completedAt,
    exerciseResults: workout.exerciseResults.map((result) => ({
      ...result,
      sets: result.sets.map((set) => ({
        ...set,
        exerciseName: set.exerciseName ?? result.exerciseName,
        performedAt: normalizeIsoTimestamp(set.performedAt, completedAt)
      }))
    })),
    startedAt: normalizeIsoTimestamp(workout.startedAt, completedAt)
  };
}

function composeWorkoutSetsForGroup(
  group: MuscleGroup,
  customWorkoutSets: WorkoutSet[],
  archivedWorkoutSetIds: string[]
) {
  const defaultSets = buildDefaultWorkoutSets(group);
  const customSetsForGroup = customWorkoutSets.filter(
    (set) => set.muscleGroupId === group.id && !set.archived
  );
  const customSetIds = new Set(customSetsForGroup.map((set) => set.id));

  return [
    ...defaultSets.filter((set) => !customSetIds.has(set.id)),
    ...customSetsForGroup
  ].filter((set) => !archivedWorkoutSetIds.includes(set.id));
}

let pickerAudioContext: AudioContext | null = null;

function playPickerClick() {
  try {
    const AudioContextConstructor =
      window.AudioContext ??
      (window as Window & { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;

    if (!AudioContextConstructor) return;

    pickerAudioContext ??= new AudioContextConstructor();
    if (pickerAudioContext.state === "suspended") {
      void pickerAudioContext.resume();
    }

    const oscillator = pickerAudioContext.createOscillator();
    const gain = pickerAudioContext.createGain();
    const now = pickerAudioContext.currentTime;

    oscillator.type = "square";
    oscillator.frequency.setValueAtTime(1450, now);
    oscillator.frequency.exponentialRampToValueAtTime(760, now + 0.018);
    gain.gain.setValueAtTime(0.045, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.032);
    oscillator.connect(gain);
    gain.connect(pickerAudioContext.destination);
    oscillator.start(now);
    oscillator.stop(now + 0.035);

    if (navigator.vibrate) navigator.vibrate(6);
  } catch {
    // Audio feedback is progressive enhancement.
  }
}

// A built-in signal id, or "own:<file name>" for one of the user's files.
type RestSignal = string;

const restSignals = [
  { id: "chime", label: "Chime" },
  { id: "gong", label: "Gong" },
  { id: "bell", label: "Bell" },
  { id: "off", label: "Off" }
];

// "name" is the file name and identifies the sound; "title" is what the user calls it.
type OwnSound = { data: string; name: string; title?: string };

// The user's own files, kept on this device only as data URLs.
export function readOwnSounds(): OwnSound[] {
  try {
    const stored = window.localStorage.getItem(ownSoundsStorageKey);
    if (stored) return JSON.parse(stored) as OwnSound[];
  } catch {
    return [];
  }

  // The single file picked before several could be kept.
  const single = window.localStorage.getItem(singleOwnSoundStorageKey);
  return single ? [{ data: single, name: "My sound" }] : [];
}

export function readRestSignal(): RestSignal {
  const stored = window.localStorage.getItem(restSignalStorageKey);
  const own = readOwnSounds().map((sound) => `own:${sound.name}`);

  if (stored === "custom" && own.length > 0) return own[0];

  return [...restSignals.map((signal) => signal.id), ...own].find(
    (id) => id === stored
  ) ?? "chime";
}

function getAudioContext() {
  const AudioContextConstructor =
    window.AudioContext ??
    (window as Window & { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;

  if (!AudioContextConstructor) return null;

  pickerAudioContext ??= new AudioContextConstructor();
  if (pickerAudioContext.state === "suspended") {
    void pickerAudioContext.resume();
  }

  return pickerAudioContext;
}

// Partials of a struck object: [frequency, loudness, how fast it dies away].
const gongPartials = [
  [110, 0.3, 1], [164, 0.2, 1.3], [247, 0.15, 1.8], [331, 0.1, 2.2]
];
const bellPartials = [[820, 0.22, 5], [1230, 0.13, 5], [2140, 0.08, 5]];

function playStrikes(context: AudioContext, partials: number[][], offsets: number[]) {
  for (const offset of offsets) {
    for (const [frequency, loudness, decay] of partials) {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      const start = context.currentTime + offset;
      const length = 4 / decay;

      oscillator.frequency.setValueAtTime(frequency, start);
      gain.gain.setValueAtTime(loudness, start);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
      oscillator.connect(gain);
      gain.connect(context.destination);
      oscillator.start(start);
      oscillator.stop(start + length);
    }
  }
}

async function playOwnSound(context: AudioContext, dataUrl: string) {
  const binary = window.atob(dataUrl.slice(dataUrl.indexOf(",") + 1));
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  const source = context.createBufferSource();

  source.buffer = await context.decodeAudioData(bytes.buffer);
  source.connect(context.destination);
  source.start();
}

export function playRestSignal(signal = readRestSignal()) {
  if (signal === "off") return;

  try {
    const context = getAudioContext();
    if (!context) return;

    const ownSound = readOwnSounds().find((sound) => `own:${sound.name}` === signal);

    if (signal === "gong") playStrikes(context, gongPartials, [0]);
    else if (signal === "bell") playStrikes(context, bellPartials, [0, 0.28, 0.56]);
    else if (ownSound) {
      void playOwnSound(context, ownSound.data).catch(playSmashCueSound);
      return;
    } else {
      playSmashCueSound();
      return;
    }

    if (navigator.vibrate) navigator.vibrate([30, 30, 60]);
  } catch {
    // Audio feedback is progressive enhancement.
  }
}

function playSmashCueSound() {
  try {
    const AudioContextConstructor =
      window.AudioContext ??
      (window as Window & { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;

    if (!AudioContextConstructor) return;

    pickerAudioContext ??= new AudioContextConstructor();
    if (pickerAudioContext.state === "suspended") {
      void pickerAudioContext.resume();
    }

    // A gentle two-note chime (G5 -> C6, a resolving fourth) — pleasant
    // notification tone rather than a harsh buzz, distinct from the picker
    // click.
    [
      { frequency: 784, offset: 0 },
      { frequency: 1046.5, offset: 0.11 }
    ].forEach(({ frequency, offset }) => {
      const oscillator = pickerAudioContext!.createOscillator();
      const gain = pickerAudioContext!.createGain();
      const now = pickerAudioContext!.currentTime + offset;

      oscillator.type = "sine";
      oscillator.frequency.setValueAtTime(frequency, now);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.12, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.35);
      oscillator.connect(gain);
      gain.connect(pickerAudioContext!.destination);
      oscillator.start(now);
      oscillator.stop(now + 0.36);
    });

    if (navigator.vibrate) navigator.vibrate([30, 30, 60]);
  } catch {
    // Audio feedback is progressive enhancement.
  }
}

function snapMetricValue(value: number, min: number, max: number, step: number) {
  return clamp(Math.round(value / step) * step, min, max);
}

// Steps are remembered by exercise name, which is what identifies an exercise;
// "unsent" marks a choice the server has not received yet.
type ExerciseWeightSteps = Record<string, { step: number; unsent?: boolean }>;

function exerciseNameKey(name: string) {
  return name.trim().toLowerCase().replace(/\s+/g, " ");
}

function readExerciseWeightSteps(): ExerciseWeightSteps {
  try {
    return JSON.parse(window.localStorage.getItem(exerciseWeightStepsStorageKey) ?? "{}");
  } catch {
    return {};
  }
}

// Multiples of the step, plus weights already used that are not among them.
export function wheelWeights(step: number, used: number[]) {
  const multiples = Array.from(
    { length: Math.floor(maxWeight / step) + 1 },
    (_, index) => index * step
  );

  return [...new Set([...multiples, ...used])].sort((a, b) => a - b);
}

function WeightPicker({
  onChange,
  step,
  used,
  value
}: {
  onChange: (value: number) => void;
  step: number;
  used: number[];
  value: number;
}) {
  // Kept so that an off-step weight stays reachable after scrolling away.
  const seen = useRef(new Set<number>());
  seen.current.add(value);
  const weights = wheelWeights(step, [...used, ...seen.current]);

  return (
    <VerticalMetricPicker
      format={(index) => formatMetricValue(weights[index])}
      label="Weight"
      max={weights.length - 1}
      min={0}
      onChange={(index) => onChange(weights[index])}
      pixelsPerStep={46}
      step={1}
      unit="kg"
      value={weights.indexOf(value)}
    />
  );
}

function VerticalMetricPicker({
  format = formatMetricValue,
  label,
  max,
  min,
  onChange,
  pixelsPerStep,
  step,
  unit,
  value
}: {
  format?: (value: number) => string;
  label: string;
  max: number;
  min: number;
  onChange: (value: number) => void;
  pixelsPerStep: number;
  step: number;
  unit: string;
  value: number;
}) {
  const ticks = useMemo(() => {
    const count = Math.round((max - min) / step);
    return Array.from({ length: count + 1 }, (_, index) => min + index * step);
  }, [max, min, step]);
  const dragRef = useRef({
    lastSnap: value,
    lastRawValue: value,
    lastTime: 0,
    pointerId: null as number | null,
    rawValue: value,
    startValue: value,
    startY: 0,
    // Smoothed drag speed in steps-per-millisecond, used to decide whether
    // releasing counts as a slow, controlled drag or a fast flick.
    velocityStepsPerMs: 0
  });
  const momentumFrameRef = useRef<number | null>(null);
  const [previewValue, setPreviewValue] = useState<number | null>(null);
  const displayValue = previewValue ?? value;
  const stripOffset = ((displayValue - min) / step) * pixelsPerStep;

  function cancelMomentum() {
    if (momentumFrameRef.current !== null) {
      cancelAnimationFrame(momentumFrameRef.current);
      momentumFrameRef.current = null;
    }
  }

  useEffect(() => cancelMomentum, []);

  function handlePointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    cancelMomentum();
    dragRef.current = {
      lastSnap: value,
      lastRawValue: value,
      lastTime: event.timeStamp,
      pointerId: event.pointerId,
      rawValue: value,
      startValue: value,
      startY: event.clientY,
      velocityStepsPerMs: 0
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function handlePointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    if (drag.pointerId !== event.pointerId) return;

    const deltaY = drag.startY - event.clientY;
    const rawValue = clamp(
      drag.startValue + (deltaY / pixelsPerStep) * step,
      min,
      max
    );
    const snappedValue = snapMetricValue(rawValue, min, max, step);

    // Smooth the instantaneous speed (rather than trusting a single,
    // possibly jittery pointermove sample) so a fast flick is told apart
    // from a slow, controlled drag reliably.
    const dt = event.timeStamp - drag.lastTime;
    if (dt > 0) {
      const instantVelocity = (rawValue - drag.lastRawValue) / step / dt;
      drag.velocityStepsPerMs = drag.velocityStepsPerMs * 0.7 + instantVelocity * 0.3;
    }
    drag.lastRawValue = rawValue;
    drag.lastTime = event.timeStamp;

    drag.rawValue = rawValue;
    setPreviewValue(snappedValue);

    if (snappedValue !== drag.lastSnap) {
      drag.lastSnap = snappedValue;
      onChange(snappedValue);
      playPickerClick();
    }
  }

  function handlePointerEnd(event: ReactPointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    if (drag.pointerId !== event.pointerId) return;

    drag.pointerId = null;

    const flingThresholdStepsPerMs = 0.006;
    if (Math.abs(drag.velocityStepsPerMs) > flingThresholdStepsPerMs) {
      startMomentum(drag.rawValue, drag.velocityStepsPerMs, drag.lastSnap);
      return;
    }

    const snappedValue = snapMetricValue(drag.rawValue, min, max, step);
    setPreviewValue(null);
    onChange(snappedValue);
  }

  function startMomentum(
    startRawValue: number,
    initialVelocityStepsPerMs: number,
    startSnap: number
  ) {
    let rawValue = startRawValue;
    let velocity = initialVelocityStepsPerMs;
    let lastSnap = startSnap;
    let lastTimestamp: number | null = null;
    // Higher friction = the flick settles sooner. Tuned so a genuinely fast,
    // sharp flick glides through roughly 60-70 steps before settling, while
    // a slow/controlled drag never reaches the fling threshold below and
    // stays 1:1 with the finger.
    const frictionPerMs = 0.0013;

    function frame(timestamp: number) {
      if (lastTimestamp === null) lastTimestamp = timestamp;
      const dt = timestamp - lastTimestamp;
      lastTimestamp = timestamp;

      velocity *= Math.exp(-frictionPerMs * dt);
      rawValue = clamp(rawValue + velocity * step * dt, min, max);

      const snapped = snapMetricValue(rawValue, min, max, step);
      setPreviewValue(snapped);

      if (snapped !== lastSnap) {
        lastSnap = snapped;
        onChange(snapped);
        playPickerClick();
      }

      const hitBounds = rawValue <= min || rawValue >= max;
      const settled = Math.abs(velocity) < 0.0004;

      if (hitBounds || settled) {
        momentumFrameRef.current = null;
        setPreviewValue(null);
        onChange(snapMetricValue(rawValue, min, max, step));
        return;
      }

      momentumFrameRef.current = requestAnimationFrame(frame);
    }

    momentumFrameRef.current = requestAnimationFrame(frame);
  }

  return (
    <section className="vertical-picker" aria-label={label}>
      <div className="vertical-picker-heading">
        <span>{label}</span>
      </div>
      <div
        className="vertical-track"
        role="slider"
        aria-label={label}
        aria-valuemax={max}
        aria-valuemin={min}
        aria-valuenow={value}
        aria-valuetext={format(value)}
        tabIndex={0}
        onKeyDown={(event) => {
          if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;

          event.preventDefault();
          const direction = event.key === "ArrowUp" ? 1 : -1;
          const nextValue = snapMetricValue(value + direction * step, min, max, step);
          onChange(nextValue);
          playPickerClick();
        }}
        onPointerCancel={handlePointerEnd}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
      >
        <div
          className="vertical-cursor"
          style={{ height: `${pixelsPerStep}px` }}
          aria-hidden="true"
        />
        <div
          className="vertical-strip"
          style={{
            height: `${Math.max(ticks.length * pixelsPerStep, 1)}px`,
            transform: `translateY(-${stripOffset}px)`
          }}
        >
          {ticks.map((tickValue, index) => {
            const distanceSteps = Math.round((tickValue - displayValue) / step);
            const isSelected = distanceSteps === 0;
            const fadeOpacity = Math.max(0.16, 1 - Math.abs(distanceSteps) * 0.26);

            return (
              <span
                className={`vertical-row${isSelected ? " is-selected" : ""}`}
                key={`${label}-${tickValue}`}
                style={{
                  height: `${pixelsPerStep}px`,
                  opacity: isSelected ? 1 : fadeOpacity,
                  top: `${index * pixelsPerStep}px`
                }}
              >
                <em>{format(tickValue)}</em>
                {isSelected ? <small>{unit}</small> : null}
              </span>
            );
          })}
        </div>
      </div>
    </section>
  );
}

export function removeLoggedSet<T extends { id: string }>(sets: T[], id: string): T[] {
  return sets.filter((set) => set.id !== id);
}

const warmUpSetsByDefault = 2;

export function isWorkingByDefault(loggedSetsCount: number) {
  return loggedSetsCount >= warmUpSetsByDefault;
}

export function updateLoggedSet<T extends { id: string; reps: number; weight: number }>(
  sets: T[],
  id: string,
  weight: number,
  reps: number,
  working?: boolean
): T[] {
  const flag = working === undefined ? {} : { working };
  return sets.map((set) => (set.id === id ? { ...set, ...flag, reps, weight } : set));
}

// The welding arc: its place on the plate is how much of the rest has passed.
function RestWeld({
  durationSeconds,
  endsAt
}: {
  durationSeconds: number;
  endsAt: number | null;
}) {
  // Fixed on mount, so coming back to the screen does not restart the seam.
  const [elapsedSeconds] = useState(() =>
    endsAt ? Math.max(0, durationSeconds - (endsAt - Date.now()) / 1000) : 0
  );

  return (
    <span
      className="rest-timer-fill"
      style={{
        animationDelay: `-${elapsedSeconds}s`,
        animationDuration: `${durationSeconds}s`
      }}
    >
      <Flipbook
        className="weld-burst"
        columns={4}
        frames={16}
        intervalMs={70}
        rows={4}
        src={weldAtlas}
        wild
      />
      {weldSparks.map(([x, y, seconds], index) => (
        <i
          className="weld-spark"
          key={index}
          // Each flight goes somewhere new.
          onAnimationIteration={(event) => {
            const spread = () => 0.5 + Math.random();
            event.currentTarget.style.setProperty("--x", `${x * spread()}px`);
            event.currentTarget.style.setProperty("--y", `${y * spread()}px`);
          }}
          style={
            {
              "--x": `${x}px`,
              "--y": `${y}px`,
              animationDelay: `-${index * 0.13}s`,
              animationDuration: `${seconds}s`
            } as CSSProperties
          }
        />
      ))}
    </span>
  );
}

// Where each loose spark lands, relative to the arc, and how long it flies.
const weldSparks = [
  [-64, 46, 0.7],
  [-38, 68, 0.9],
  [-92, 28, 0.8],
  [-18, 54, 0.6],
  [-52, -30, 0.55],
  [26, 58, 0.75],
  [-118, 56, 1.1],
  [14, -34, 0.5],
  [-74, 80, 1]
];

export function RecordedSetStrip({
  letter = "",
  onDelete,
  onSelect,
  selectedId,
  sets
}: {
  letter?: string;
  onDelete: (id: string) => void;
  onSelect: (id: string) => void;
  selectedId: string | null;
  sets: Array<{ id: string; reps: number; weight: number; working?: boolean }>;
}) {
  if (sets.length === 0) {
    return (
      <div className="recorded-set-strip">
        <small>No sets logged yet</small>
      </div>
    );
  }

  return (
    <div className="recorded-set-strip">
      {sets.map((set, index) => {
        const isSelected = set.id === selectedId;

        return (
          <span
            key={set.id}
            className={`recorded-set-chip${isSelected ? " is-selected" : ""}${
              set.working === false ? " is-warm-up" : ""
            }`}
          >
            <button
              type="button"
              className="recorded-set-select"
              aria-pressed={isSelected}
              aria-label={`Edit set ${index + 1}`}
              onClick={() => onSelect(set.id)}
            >
              {index + 1}
              {letter}: {formatMetricValue(set.weight)} x {set.reps}
              {set.working === false ? " · warm-up" : ""}
            </button>
            {isSelected ? (
              <button
                type="button"
                className="recorded-set-delete"
                aria-label={`Delete set ${index + 1}`}
                onClick={() => onDelete(set.id)}
              >
                <X size={14} strokeWidth={3} />
              </button>
            ) : null}
          </span>
        );
      })}
    </div>
  );
}

export type SupersetTrackerNode = {
  id: string;
  label: string;
  state: "current" | "done" | "next";
  text: string;
};

export function buildSupersetTracker(
  members: Array<{ id: string }>,
  currentId: string,
  round: number,
  logsByExercise: Record<string, Array<{ reps: number; weight: number }>>,
  currentValue: { reps: number; weight: number }
): SupersetTrackerNode[] {
  if (members.length < 2 || !members.some((member) => member.id === currentId)) {
    return [];
  }

  return members.map((member, index) => {
    const label = `${round}${String.fromCharCode(65 + index)}`;

    if (member.id === currentId) {
      return {
        id: member.id,
        label,
        state: "current",
        text: `${formatMetricValue(currentValue.weight)} × ${currentValue.reps}`
      };
    }

    const logged = (logsByExercise[member.id] ?? [])[round - 1];

    if (logged) {
      return {
        id: member.id,
        label,
        state: "done",
        text: `${formatMetricValue(logged.weight)} × ${logged.reps}`
      };
    }

    return { id: member.id, label, state: "next", text: "next" };
  });
}

export function SupersetTracker({ nodes }: { nodes: SupersetTrackerNode[] }) {
  if (nodes.length === 0) return null;

  return (
    <div className="superset-tracker" role="group" aria-label="Superset round">
      {nodes.map((node, index) => (
        <Fragment key={node.id}>
          {index > 0 ? (
            <span
              className={`superset-tracker-link${
                nodes[index - 1].state === "done" ? " is-done" : ""
              }`}
              data-testid="superset-tracker-link"
              aria-hidden="true"
            >
              <ArrowRight size={18} strokeWidth={3} />
            </span>
          ) : null}
          <span
            className={`superset-tracker-node is-${node.state}`}
            aria-current={node.state === "current" ? "step" : undefined}
          >
            <small>{node.label}</small>
            <b>
              {node.state === "done" ? (
                <Check size={13} strokeWidth={3.5} aria-hidden="true" />
              ) : null}
              {node.text}
            </b>
          </span>
        </Fragment>
      ))}
    </div>
  );
}

export type SupersetStackItem = { id: string; name: string; slot: number };

export function buildSupersetStack(
  members: Array<{ id: string; name: string }>,
  currentId: string
): SupersetStackItem[] {
  const currentIndex = members.findIndex((member) => member.id === currentId);
  if (members.length < 2 || currentIndex === -1) return [];

  return members.map((member, index) => ({
    id: member.id,
    name: member.name,
    slot: (index - currentIndex + members.length) % members.length
  }));
}

// Names this long may wrap onto two lines at the large size; shorter ones fit on one.
const supersetTwoLineNameLength = 16;

function supersetSlotHeight(slot: number, currentName: string) {
  if (slot === 0) {
    return currentName.length > supersetTwoLineNameLength ? 60 : 30;
  }

  return slot === 1 ? 24 : 20;
}

export function SupersetCarousel({
  currentId,
  members
}: {
  currentId: string;
  members: Array<{ id: string; name: string }>;
}) {
  const stack = buildSupersetStack(members, currentId);
  if (stack.length === 0) return null;

  const currentName = stack.find((item) => item.slot === 0)?.name ?? "";
  const gap = 4;
  const tops: number[] = [];
  let offset = 0;
  for (let slot = 0; slot < stack.length; slot += 1) {
    tops[slot] = offset;
    offset += supersetSlotHeight(slot, currentName) + gap;
  }
  const totalHeight = offset - gap;

  return (
    <div
      className="superset-carousel"
      role="group"
      aria-label="Superset exercises"
      style={{ height: `${totalHeight}px` }}
    >
      <div className="superset-carousel-stack">
        {stack.map((item) => (
          <span
            key={item.id}
            className={`superset-carousel-item is-slot-${Math.min(item.slot, 2)}`}
            data-slot={item.slot}
            aria-current={item.slot === 0 ? "true" : undefined}
            style={{
              height: `${supersetSlotHeight(item.slot, currentName)}px`,
              top: `${tops[item.slot]}px`
            }}
          >
            {item.name}
          </span>
        ))}
      </div>
      <span
        key={currentId}
        className="superset-carousel-arrow"
        style={{ top: `${tops[1] - gap / 2 - 8}px` }}
        aria-hidden="true"
      >
        <RefreshCw data-testid="superset-arrow" size={16} strokeWidth={3} />
      </span>
    </div>
  );
}

// With nothing typed: this muscle group's exercises and the ones no group uses
// yet. Typing searches everything, this group's matches first.
export function suggestExercises<
  T extends Pick<ApiExercise, "name" | "muscleGroupIds">
>(known: T[], draftNames: string[], query: string, muscleGroupId?: string) {
  const normalizedQuery = query.trim().toLowerCase();
  const taken = new Set(draftNames.map((name) => name.trim().toLowerCase()));
  const rank = (exercise: T) => {
    const groups = exercise.muscleGroupIds ?? [];
    if (muscleGroupId && groups.includes(muscleGroupId)) return 0;
    return groups.length === 0 ? 1 : 2;
  };

  return known
    .filter((exercise) => {
      const normalizedName = exercise.name.trim().toLowerCase();
      if (taken.has(normalizedName)) return false;
      return normalizedQuery === ""
        ? rank(exercise) < 2
        : normalizedName.includes(normalizedQuery);
    })
    .sort((a, b) => rank(a) - rank(b));
}

// ---- Progress calendar & trend helpers (PLS-26/27/28/29) ----

export type DailyVolumeTotal = {
  count: number;
  volume: number;
};

export type CalendarDayCell = {
  count: number;
  date: Date;
  dateKey: string;
  inMonth: boolean;
  isToday: boolean;
  volume: number;
};

export type CalendarWeekRow = {
  days: CalendarDayCell[];
  totalCount: number;
  totalVolume: number;
};

export type WeekComparison = {
  currentCount: number;
  currentVolume: number;
  diffCount: number;
  diffVolume: number;
  previousCount: number;
  previousVolume: number;
  verdict: string;
};

export type MuscleGroupWorkingSets = {
  current: number;
  muscleGroupId: string;
  name: string;
  previous: number;
};

export type TrendBucket = {
  label: string;
  volume: number;
};

export function localDateKey(value: string | Date) {
  const date = typeof value === "string" ? new Date(value) : value;
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

export function groupSessionsByDay(
  sessions: Array<Pick<ApiWorkoutSessionSummary, "completedAt" | "totalVolume">>
): Map<string, DailyVolumeTotal> {
  const totals = new Map<string, DailyVolumeTotal>();

  for (const session of sessions) {
    const key = localDateKey(session.completedAt);
    const existing = totals.get(key) ?? { count: 0, volume: 0 };
    totals.set(key, {
      count: existing.count + 1,
      volume: existing.volume + session.totalVolume
    });
  }

  return totals;
}

function startOfDay(date: Date) {
  const copy = new Date(date);
  copy.setHours(0, 0, 0, 0);
  return copy;
}

function startOfWeek(date: Date) {
  const copy = startOfDay(date);
  const mondayOffset = (copy.getDay() + 6) % 7;
  copy.setDate(copy.getDate() - mondayOffset);
  return copy;
}

function addDays(date: Date, amount: number) {
  const copy = new Date(date);
  copy.setDate(copy.getDate() + amount);
  return copy;
}

export function addMonths(date: Date, amount: number) {
  const copy = new Date(date);
  copy.setMonth(copy.getMonth() + amount);
  return copy;
}

export function startOfMonth(date: Date) {
  return startOfDay(new Date(date.getFullYear(), date.getMonth(), 1));
}

export function buildCalendarMonthGrid(
  monthCursor: Date,
  dailyTotals: Map<string, DailyVolumeTotal>,
  today: Date = new Date()
): CalendarWeekRow[] {
  const monthStart = startOfMonth(monthCursor);
  const monthEnd = startOfDay(
    new Date(monthCursor.getFullYear(), monthCursor.getMonth() + 1, 0)
  );
  const gridStart = startOfWeek(monthStart);
  const gridEnd = startOfWeek(monthEnd);
  const todayKey = localDateKey(today);
  const weeks: CalendarWeekRow[] = [];

  let weekCursor = gridStart;
  while (weekCursor <= gridEnd) {
    const days: CalendarDayCell[] = [];
    let totalCount = 0;
    let totalVolume = 0;

    for (let i = 0; i < 7; i++) {
      const date = addDays(weekCursor, i);
      const dateKey = localDateKey(date);
      const totals = dailyTotals.get(dateKey) ?? { count: 0, volume: 0 };

      days.push({
        count: totals.count,
        date,
        dateKey,
        inMonth: date.getMonth() === monthStart.getMonth(),
        isToday: dateKey === todayKey,
        volume: totals.volume
      });
      totalCount += totals.count;
      totalVolume += totals.volume;
    }

    weeks.push({ days, totalCount, totalVolume });
    weekCursor = addDays(weekCursor, 7);
  }

  return weeks;
}

export function buildWeekComparison(
  dailyTotals: Map<string, DailyVolumeTotal>,
  today: Date = new Date()
): WeekComparison {
  const currentWeekStart = startOfWeek(today);
  const previousWeekStart = addDays(currentWeekStart, -7);

  function sumWeek(weekStart: Date) {
    let count = 0;
    let volume = 0;
    for (let i = 0; i < 7; i++) {
      const totals = dailyTotals.get(localDateKey(addDays(weekStart, i)));
      if (totals) {
        count += totals.count;
        volume += totals.volume;
      }
    }
    return { count, volume };
  }

  const current = sumWeek(currentWeekStart);
  const previous = sumWeek(previousWeekStart);
  const diffVolume = current.volume - previous.volume;
  const diffCount = current.count - previous.count;
  const verdict =
    previous.count === 0 && previous.volume === 0
      ? "No workouts logged last week to compare against."
      : diffVolume > 0
        ? `Weekly volume up ${formatVolume(diffVolume)} vs last week.`
        : diffVolume < 0
          ? `Weekly volume down ${formatVolume(Math.abs(diffVolume))} vs last week.`
          : "Weekly volume matched last week.";

  return {
    currentCount: current.count,
    currentVolume: current.volume,
    diffCount,
    diffVolume,
    previousCount: previous.count,
    previousVolume: previous.volume,
    verdict
  };
}

// Working sets of each muscle group trained this week or last week.
export function buildWeeklyWorkingSets(
  sessions: Array<
    Pick<
      ApiWorkoutSessionSummary,
      "completedAt" | "muscleGroupId" | "muscleGroupName" | "workingSets"
    >
  >,
  today: Date = new Date()
): MuscleGroupWorkingSets[] {
  const currentStart = startOfWeek(today);
  const previousStart = addDays(currentStart, -7);
  const nextStart = addDays(currentStart, 7);
  const groups = new Map<string, MuscleGroupWorkingSets>();

  for (const session of sessions) {
    const completedAt = new Date(session.completedAt);
    if (completedAt < previousStart || completedAt >= nextStart) continue;

    const group = groups.get(session.muscleGroupId) ?? {
      current: 0,
      muscleGroupId: session.muscleGroupId,
      name: session.muscleGroupName || "Workout",
      previous: 0
    };
    group[completedAt >= currentStart ? "current" : "previous"] += session.workingSets ?? 0;
    groups.set(session.muscleGroupId, group);
  }

  return [...groups.values()].sort((a, b) => a.name.localeCompare(b.name));
}

export function buildTrendBuckets(
  dailyTotals: Map<string, DailyVolumeTotal>,
  mode: "month" | "quarter",
  today: Date = new Date()
): TrendBucket[] {
  if (mode === "month") {
    const bucketCount = 5;
    const currentWeekStart = startOfWeek(today);
    const buckets: TrendBucket[] = [];

    for (let i = bucketCount - 1; i >= 0; i--) {
      const weekStart = addDays(currentWeekStart, -7 * i);
      let volume = 0;
      for (let day = 0; day < 7; day++) {
        volume += dailyTotals.get(localDateKey(addDays(weekStart, day)))?.volume ?? 0;
      }
      buckets.push({
        label: i === 0 ? "This wk" : formatHistoryDate(weekStart.toISOString()),
        volume
      });
    }

    return buckets;
  }

  const bucketCount = 3;
  const buckets: TrendBucket[] = [];

  for (let i = bucketCount - 1; i >= 0; i--) {
    const monthDate = addMonths(new Date(today.getFullYear(), today.getMonth(), 1), -i);
    let volume = 0;
    for (const [dateKey, totals] of dailyTotals) {
      const [year, month] = dateKey.split("-").map(Number);
      if (year === monthDate.getFullYear() && month - 1 === monthDate.getMonth()) {
        volume += totals.volume;
      }
    }
    buckets.push({
      label: monthDate.toLocaleDateString([], { month: "short" }),
      volume
    });
  }

  return buckets;
}

// "Previous" follows the exercise: its latest sets from any training option of
// the same kind (heavy or light). With none, the other kind is shown and marked.
export function buildBaselineSets(
  workoutSet: WorkoutSet,
  knownExercises: ApiExercise[],
  optionSession: ApiWorkoutSession | undefined
): Record<string, LoggedExerciseSet[]> {
  const light = Boolean(workoutSet.light);
  const baselineSets = buildBaselineSetsFromSession(
    workoutSet,
    Boolean(optionSession?.light) === light ? optionSession : undefined
  );

  for (const exercise of workoutSet.exercises) {
    const known = knownExercises.find((entry) => entry.id === exercise.id);
    const sameKind = light ? known?.lastLight : known?.lastHeavy;
    const otherKind = light ? known?.lastHeavy : known?.lastLight;
    const last = sameKind ?? (baselineSets[exercise.id] ? undefined : otherKind);
    if (!last) continue;

    const date = new Date(last.completedAt).toLocaleDateString("en-GB", {
      day: "numeric",
      month: "short"
    });
    const kind = sameKind ? "" : `${light ? "Heavy" : "Light"} · `;
    baselineSets[exercise.id] = last.sets.map((set) => ({
      exerciseId: exercise.id,
      exerciseName: exercise.name,
      id: `baseline-${set.id}`,
      otherKind: !sameKind,
      performedAt: set.performedAt,
      reps: set.reps,
      source: `${kind}${last.workoutSetName} · ${date}`,
      weight: set.weight,
      working: set.working
    }));
  }

  return baselineSets;
}

export function hasHistory(exercise: ApiExercise | undefined) {
  return Boolean(exercise?.lastHeavy?.sets.length || exercise?.lastLight?.sets.length);
}

export type EditedSet = {
  id: string;
  reps: number;
  weight: number;
  working: boolean;
};

export function PastWorkoutActions({
  sets,
  onSave,
  onDelete
}: {
  sets: ApiLoggedSet[];
  onSave: (sets: EditedSet[]) => Promise<void>;
  onDelete: () => Promise<void>;
}) {
  const [drafts, setDrafts] = useState<
    | { id: string; name: string; reps: string; weight: string; working: boolean }[]
    | null
  >(null);
  const [isDeleteArmed, setDeleteArmed] = useState(false);
  const [isBusy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setMessage("");
    try {
      await action();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not change the workout");
    } finally {
      setBusy(false);
    }
  }

  function startEditing() {
    setDeleteArmed(false);
    setMessage("");
    // Sets of one exercise stay together, also after supersets.
    const names = [...new Set(sets.map((set) => set.exerciseName))];
    setDrafts(
      names.flatMap((name) =>
        sets
          .filter((set) => set.exerciseName === name)
          .map((set) => ({
            id: set.id,
            name,
            reps: String(set.reps),
            weight: String(set.weight),
            working: set.working !== false
          }))
      )
    );
  }

  function change(id: string, patch: { reps?: string; weight?: string; working?: boolean }) {
    setDrafts(
      (current) =>
        current?.map((draft) => (draft.id === id ? { ...draft, ...patch } : draft)) ?? null
    );
  }

  function save() {
    if (!drafts) return;

    const edited = drafts.map((draft) => ({
      id: draft.id,
      reps: Number(draft.reps),
      weight: Number(draft.weight.replace(",", ".")),
      working: draft.working
    }));
    const isValid = edited.every(
      (set, index) =>
        drafts[index].weight.trim() !== "" &&
        drafts[index].reps.trim() !== "" &&
        set.weight >= 0 &&
        Number.isInteger(set.reps) &&
        set.reps >= 0
    );
    if (!isValid) {
      setMessage("Enter weight and whole reps for every set");
      return;
    }

    void run(async () => {
      await onSave(edited);
      setDrafts(null);
    });
  }

  return (
    <div className="past-workout-actions">
      {drafts ? (
        <>
          <ul>
            {drafts.map((draft, index) => {
              const number = drafts
                .slice(0, index + 1)
                .filter((entry) => entry.name === draft.name).length;
              const label = `${draft.name} set ${number}`;

              return (
                <li key={draft.id}>
                  {number === 1 ? <strong>{draft.name}</strong> : null}
                  <div className="past-set-row">
                    <span>{number}</span>
                    <input
                      aria-label={`${label} weight`}
                      inputMode="decimal"
                      value={draft.weight}
                      onChange={(event) => change(draft.id, { weight: event.target.value })}
                    />
                    <span>kg ×</span>
                    <input
                      aria-label={`${label} reps`}
                      inputMode="numeric"
                      value={draft.reps}
                      onChange={(event) => change(draft.id, { reps: event.target.value })}
                    />
                    <button
                      type="button"
                      aria-label={`${label} warm-up`}
                      aria-pressed={!draft.working}
                      onClick={() => change(draft.id, { working: !draft.working })}
                    >
                      {draft.working ? "Working" : "Warm-up"}
                    </button>
                    <button
                      type="button"
                      aria-label={`Remove ${label}`}
                      disabled={drafts.length === 1}
                      onClick={() => setDrafts(drafts.filter((entry) => entry.id !== draft.id))}
                    >
                      <X size={16} strokeWidth={3} />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
          <div className="past-workout-buttons">
            <button type="button" disabled={isBusy} onClick={() => setDrafts(null)}>
              Cancel
            </button>
            <button type="button" disabled={isBusy} onClick={save}>
              Save changes
            </button>
          </div>
        </>
      ) : (
        <div className="past-workout-buttons">
          <button type="button" disabled={isBusy} onClick={startEditing}>
            Edit sets
          </button>
          <button
            className="is-danger"
            type="button"
            disabled={isBusy}
            onClick={() => (isDeleteArmed ? void run(onDelete) : setDeleteArmed(true))}
          >
            {isDeleteArmed ? "Tap again to delete" : "Delete workout"}
          </button>
        </div>
      )}
      {message ? <p role="alert">{message}</p> : null}
    </div>
  );
}

function HistoryMark() {
  return (
    <span className="exercise-history-mark" role="img" aria-label="Has history">
      <History size={14} strokeWidth={2.5} aria-hidden="true" />
    </span>
  );
}

function App() {
  const [restoredWorkout] = useState(readActiveWorkoutDraft);
  const [activeWorkoutSnapshot, setActiveWorkoutSnapshot] =
    useState<WorkoutSet | null>(restoredWorkout?.workoutSet ?? null);
  const isSyncingPendingRef = useRef(false);
  const [apiStatus, setApiStatus] = useState<ApiStatus>("loading");
  const [apiError, setApiError] = useState("");
  const [authUser, setAuthUser] = useState<ApiAuthUser | null>(readAuthUser);
  const [authUsername, setAuthUsername] = useState("");
  const [authEmail, setAuthEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [authRepeatPassword, setAuthRepeatPassword] = useState("");
  const [authError, setAuthError] = useState("");
  const [authMode, setAuthMode] = useState<"login" | "register">("login");
  const [apiMuscleGroups, setApiMuscleGroups] = useState<MuscleGroup[] | null>(
    null
  );
  const [apiWorkoutSetsByGroup, setApiWorkoutSetsByGroup] = useState<
    Record<string, WorkoutSet[]>
  >({});
  const [trainingOptionHistoryById, setTrainingOptionHistoryById] = useState<
    Record<string, ApiWorkoutSession[]>
  >({});
  const [historyView, setHistoryView] = useState<HistoryView>("compare");
  const [workoutBaselineSets, setWorkoutBaselineSets] = useState<
    Record<string, LoggedExerciseSet[]>
  >(restoredWorkout?.baselineSets ?? {});
  const [customGroups, setCustomGroups] =
    useState<MuscleGroup[]>(readCustomGroups);
  const [hiddenMuscleGroupIds, setHiddenMuscleGroupIds] = useState<string[]>(
    readHiddenMuscleGroupIds
  );
  const [muscleGroupOverrides, setMuscleGroupOverrides] = useState<
    Record<string, MuscleGroupOverride>
  >(readMuscleGroupOverrides);
  const [customWorkoutSets, setCustomWorkoutSets] =
    useState<WorkoutSet[]>(readCustomWorkoutSets);
  const [archivedWorkoutSetIds, setArchivedWorkoutSetIds] = useState<string[]>(
    readArchivedWorkoutSetIds
  );
  const [newGroupName, setNewGroupName] = useState("");
  const [newGroupImageSrc, setNewGroupImageSrc] = useState<string | null>(null);
  const [newGroupImageName, setNewGroupImageName] = useState("");
  const [newWorkoutSetName, setNewWorkoutSetName] = useState("");
  const [newExerciseName, setNewExerciseName] = useState("");
  const [newWorkoutExercises, setNewWorkoutExercises] = useState<ExerciseDraft[]>([]);
  const [selectedDraftNames, setSelectedDraftNames] = useState<string[]>([]);
  const [isOptionDialogOpen, setIsOptionDialogOpen] = useState(false);
  const [newWorkoutLight, setNewWorkoutLight] = useState(false);
  const [editingWorkoutSetId, setEditingWorkoutSetId] = useState<string | null>(
    null
  );
  const [photoInputKey, setPhotoInputKey] = useState(0);
  const [photoError, setPhotoError] = useState("");
  const [openMuscleMenuId, setOpenMuscleMenuId] = useState<string | null>(null);
  const [editingMuscleGroupId, setEditingMuscleGroupId] = useState<string | null>(
    null
  );
  const [editGroupName, setEditGroupName] = useState("");
  const [editGroupImageSrc, setEditGroupImageSrc] = useState<string | null>(null);
  const [editGroupImageName, setEditGroupImageName] = useState("");
  const [editPhotoInputKey, setEditPhotoInputKey] = useState(0);
  const [editPhotoError, setEditPhotoError] = useState("");
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(
    restoredWorkout?.groupId ?? null
  );
  const [selectedWorkoutSetId, setSelectedWorkoutSetId] = useState<string | null>(
    null
  );
  const [startedWorkoutSetId, setStartedWorkoutSetId] = useState<string | null>(
    null
  );
  const [countdownWorkoutSetId, setCountdownWorkoutSetId] = useState<
    string | null
  >(null);
  const [countdownWorkoutGroupId, setCountdownWorkoutGroupId] = useState<
    string | null
  >(null);
  const [countdownStep, setCountdownStep] = useState<CountdownStep>(null);
  const [activeWorkoutGroupId, setActiveWorkoutGroupId] = useState<string | null>(
    restoredWorkout?.groupId ?? null
  );
  const [activeWorkoutSetId, setActiveWorkoutSetId] = useState<string | null>(
    restoredWorkout?.workoutSet.id ?? null
  );
  const [activeExerciseId, setActiveExerciseId] = useState<string | null>(null);
  const [lastLoggedExerciseId, setLastLoggedExerciseId] = useState<string | null>(
    null
  );
  const [workoutLogs, setWorkoutLogs] = useState<
    Record<string, LoggedExerciseSet[]>
  >(restoredWorkout?.logs ?? {});
  const [editingSetId, setEditingSetId] = useState<string | null>(null);
  // Back on after every set, so a forgotten warm-up mark does not hide working sets.
  // null: not chosen by hand, the default follows the number of the set.
  const [workingChoice, setWorkingChoice] = useState<boolean | null>(null);
  const pickerBackupRef = useRef<{ reps: number; weight: number; working: boolean | null } | null>(
    null
  );
  const [weightValue, setWeightValue] = useState(80);
  const [repValue, setRepValue] = useState(8);
  const [finishedExerciseIds, setFinishedExerciseIds] = useState<string[]>(
    restoredWorkout?.finishedExerciseIds ?? []
  );
  const [restEndsAt, setRestEndsAt] = useState<number | null>(null);
  const [restRemainingSeconds, setRestRemainingSeconds] = useState(0);
  const [smashCueActive, setSmashCueActive] = useState(false);
  const [restSignal, setRestSignal] = useState(readRestSignal);
  const [restSignalMessage, setRestSignalMessage] = useState("");
  const [ownSounds, setOwnSounds] = useState(readOwnSounds);
  const [restDurationSeconds, setRestDurationSeconds] = useState(() =>
    readRestDurationSeconds()
  );
  const [supersetTrackerEnabled, setSupersetTrackerEnabled] = useState(() =>
    readSupersetTrackerEnabled()
  );
  const [restTimerEnabled, setRestTimerEnabled] = useState(() =>
    readRestTimerEnabled()
  );
  const [weightIncrementStep, setWeightIncrementStep] = useState(() =>
    readWeightIncrementStep()
  );
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [knownExercises, setKnownExercises] = useState<ApiExercise[]>([]);
  const [weightSteps, setWeightSteps] = useState(readExerciseWeightSteps);
  const [isStepChoiceOpen, setIsStepChoiceOpen] = useState(false);
  const [settingsExerciseName, setSettingsExerciseName] = useState("");
  const [settingsExerciseMessage, setSettingsExerciseMessage] = useState("");
  const [isProgressOpen, setIsProgressOpen] = useState(false);
  const [isProgressLoading, setIsProgressLoading] = useState(false);
  const [progressError, setProgressError] = useState("");
  const [progressSessions, setProgressSessions] = useState<ApiWorkoutSessionSummary[]>([]);
  const [progressMonthCursor, setProgressMonthCursor] = useState(() => startOfMonth(new Date()));
  const [progressTrendMode, setProgressTrendMode] = useState<"month" | "quarter">("month");
  const [progressSelectedDay, setProgressSelectedDay] = useState<CalendarDayCell | null>(null);
  const [progressSessionMessage, setProgressSessionMessage] = useState("");
  const progressRangeStart = useMemo(
    () => addMonths(startOfMonth(new Date()), -2),
    []
  );
  const progressDailyTotals = useMemo(
    () => groupSessionsByDay(progressSessions),
    [progressSessions]
  );

  async function loadKnownExercises() {
    try {
      setKnownExercises(await apiRequest<ApiExercise[]>("/exercises"));
    } catch {
      // Suggestions are a convenience; typing a name by hand still works.
    }
  }

  useEffect(() => {
    if (!authUser || apiStatus !== "online") return;

    void loadKnownExercises();
  }, [apiStatus, authUser]);

  function storeWeightStep(key: string, step: number, unsent: boolean) {
    setWeightSteps((steps) => {
      const next = { ...steps, [key]: { step, unsent } };
      window.localStorage.setItem(exerciseWeightStepsStorageKey, JSON.stringify(next));
      return next;
    });
  }

  async function sendWeightStep(exerciseId: string, key: string, step: number) {
    try {
      await apiRequest(`/exercises/${exerciseId}`, {
        body: JSON.stringify({ weightStep: step }),
        method: "PATCH"
      });
      storeWeightStep(key, step, false);
    } catch {
      // Stays marked unsent and goes out with the next exercise list.
    }
  }

  function chooseWeightStep(name: string, step: number) {
    const key = exerciseNameKey(name);
    const known = knownExercises.find((entry) => exerciseNameKey(entry.name) === key);

    setIsStepChoiceOpen(false);
    storeWeightStep(key, step, true);
    if (known) void sendWeightStep(known.id, key, step);
  }

  // The server's steps win, except over choices it has not received yet.
  useEffect(() => {
    for (const exercise of knownExercises) {
      const key = exerciseNameKey(exercise.name);
      const local = readExerciseWeightSteps()[key];

      if (local?.unsent) void sendWeightStep(exercise.id, key, local.step);
      else if (exercise.weightStep) storeWeightStep(key, exercise.weightStep, false);
    }
  }, [knownExercises]);

  function openSettings() {
    setSettingsExerciseName("");
    setSettingsExerciseMessage("");
    setIsSettingsOpen(true);
    void loadKnownExercises();
  }

  async function handleCreateExerciseFromSettings() {
    const name = settingsExerciseName.trim();
    if (!name) return;

    const alreadyExists = knownExercises.some(
      (exercise) => exercise.name.trim().toLowerCase() === name.toLowerCase()
    );
    if (alreadyExists) {
      setSettingsExerciseMessage(`"${name}" already exists`);
      return;
    }

    try {
      await apiRequest<ApiExercise>("/exercises", {
        body: JSON.stringify({ name }),
        method: "POST"
      });
      setSettingsExerciseName("");
      setSettingsExerciseMessage(`Added "${name}"`);
      await loadKnownExercises();
    } catch (error) {
      setSettingsExerciseMessage(
        error instanceof Error ? error.message : "Could not add exercise"
      );
    }
  }

  async function refreshAfterWorkoutChange(session: ApiWorkoutSession) {
    setProgressSelectedDay(null);
    await Promise.all([
      refreshTrainingOptionHistory(session.workoutSetId),
      refreshWorkoutSetsForGroup(session.muscleGroupId),
      loadKnownExercises(),
      isProgressOpen ? openProgress() : undefined
    ]);
  }

  async function savePastWorkoutSets(sets: EditedSet[]) {
    if (!viewedWorkout) return;

    const { session, workoutSet, history } = viewedWorkout;
    const updated = await apiRequest<ApiWorkoutSession>(
      `/workout-sessions/${session.id}`,
      { body: JSON.stringify({ sets }), method: "PATCH" }
    );
    viewPastSessionStats(
      updated,
      workoutSet,
      history.map((entry) => (entry.id === updated.id ? updated : entry))
    );
    await refreshAfterWorkoutChange(updated);
  }

  async function deletePastWorkout() {
    if (!viewedWorkout) return;

    const { session } = viewedWorkout;
    await apiRequest(`/workout-sessions/${session.id}`, { method: "DELETE" });
    removePendingWorkout(session.id);
    setViewedWorkout(null);
    setWorkoutAnalytics(null);
    await refreshAfterWorkoutChange(session);
  }

  async function openProgress() {
    setIsProgressOpen(true);
    setIsProgressLoading(true);
    setProgressError("");

    try {
      const sessions = await apiRequest<ApiWorkoutSessionSummary[]>(
        `/workout-sessions?since=${encodeURIComponent(progressRangeStart.toISOString())}`
      );
      setProgressSessions(sessions);
    } catch (error) {
      setProgressError(
        error instanceof Error ? error.message : "Could not load progress"
      );
    } finally {
      setIsProgressLoading(false);
    }
  }

  async function openProgressSessionStats(summary: ApiWorkoutSessionSummary) {
    setProgressSessionMessage("");

    try {
      const history = await apiRequest<ApiWorkoutSession[]>(
        `/training-options/${summary.workoutSetId}/history`
      );
      const session = history.find((entry) => entry.id === summary.id);

      if (!session) {
        setProgressSessionMessage("Could not load the results of this workout");
        return;
      }

      viewPastSessionStats(session, buildWorkoutSetFromSession(session), history);
    } catch (error) {
      setProgressSessionMessage(
        error instanceof Error ? error.message : "Could not load the results of this workout"
      );
    }
  }

  function closeProgress() {
    setIsProgressOpen(false);
    setProgressSelectedDay(null);
  }

  function changeProgressMonth(delta: number) {
    setProgressMonthCursor((previous) => addMonths(previous, delta));
    setProgressSelectedDay(null);
    setProgressSessionMessage("");
  }

  function toggleSupersetTrackerEnabled() {
    setSupersetTrackerEnabled((previousEnabled) => {
      const nextEnabled = !previousEnabled;
      saveSupersetTrackerEnabled(nextEnabled);
      return nextEnabled;
    });
  }

  function toggleRestTimerEnabled() {
    setRestTimerEnabled((previousEnabled) => {
      const nextEnabled = !previousEnabled;
      saveRestTimerEnabled(nextEnabled);
      return nextEnabled;
    });
  }

  function adjustRestDurationSeconds(deltaSeconds: number) {
    setRestDurationSeconds((previousSeconds) => {
      const nextSeconds = clamp(
        previousSeconds + deltaSeconds,
        minRestDurationSeconds,
        maxRestDurationSeconds
      );

      saveRestDurationSeconds(nextSeconds);
      return nextSeconds;
    });
  }

  function adjustWeightIncrementStep(delta: number) {
    setWeightIncrementStep((previousStep) => {
      const nextStep = clamp(
        previousStep + delta,
        minWeightIncrementStep,
        maxWeightIncrementStep
      );

      saveWeightIncrementStep(nextStep);
      return nextStep;
    });
  }
  const [workoutStartedAt, setWorkoutStartedAt] = useState<number | null>(
    restoredWorkout?.startedAt ?? null
  );
  const [workoutElapsedSeconds, setWorkoutElapsedSeconds] = useState(0);
  // Set while the results screen shows a saved workout, which can be changed.
  const [viewedWorkout, setViewedWorkout] = useState<{
    history: ApiWorkoutSession[];
    session: ApiWorkoutSession;
    workoutSet: WorkoutSet;
  } | null>(null);
  const [workoutAnalytics, setWorkoutAnalytics] =
    useState<WorkoutAnalytics | null>(null);
  const [shareStatus, setShareStatus] = useState("");

  async function handleAuthSuccess(response: ApiAuthResponse) {
    saveAuthToken(response.token);
    saveAuthUser(response.user);
    setAuthUser(response.user);
    setAuthUsername("");
    setAuthPassword("");
    setAuthRepeatPassword("");
    setAuthError("");
    setAuthMode("login");
    setApiWorkoutSetsByGroup({});
    setTrainingOptionHistoryById({});
    setSelectedGroupId(null);
    setSelectedWorkoutSetId(null);
    setWorkoutAnalytics(null);
    setViewedWorkout(null);
    setIsSettingsOpen(false);
    setIsProgressOpen(false);
    setProgressSessions([]);
    setKnownExercises([]);
    restoreActiveWorkout();
    await refreshMuscleGroups();
  }

  // The draft is read on mount only for a signed-in user. This covers signing
  // in again after the session expired, and drops another account's workout.
  function restoreActiveWorkout() {
    const draft = readActiveWorkoutDraft();

    setActiveWorkoutSnapshot(draft?.workoutSet ?? null);
    setActiveWorkoutGroupId(draft?.groupId ?? null);
    setActiveWorkoutSetId(draft?.workoutSet.id ?? null);
    setActiveExerciseId(null);
    setLastLoggedExerciseId(null);
    setWorkoutLogs(draft?.logs ?? {});
    setWorkoutBaselineSets(draft?.baselineSets ?? {});
    setFinishedExerciseIds(draft?.finishedExerciseIds ?? []);
    setWorkoutStartedAt(draft?.startedAt ?? null);
  }

  async function handleLogin() {
    if (!isValidEmail(authEmail)) {
      setAuthError("Enter a valid email");
      return;
    }

    try {
      const response = await apiRequest<ApiAuthResponse>("/auth/login", {
        body: JSON.stringify({
          email: authEmail.trim(),
          password: authPassword
        }),
        method: "POST"
      });
      await handleAuthSuccess(response);
    } catch (error) {
      setAuthError(getAuthErrorMessage(error, "Login failed"));
    }
  }

  async function handleRegister() {
    if (!authUsername.trim()) {
      setAuthError("Enter a username");
      return;
    }
    if (!isValidEmail(authEmail)) {
      setAuthError("Enter a valid email");
      return;
    }

    try {
      const response = await apiRequest<ApiAuthResponse>("/auth/register", {
        body: JSON.stringify({
          username: authUsername.trim(),
          email: authEmail.trim(),
          password: authPassword,
          repeatPassword: authRepeatPassword
        }),
        method: "POST"
      });
      await handleAuthSuccess(response);
    } catch (error) {
      setAuthError(getAuthErrorMessage(error, "Registration failed"));
    }
  }

  useEffect(() => {
    function handleSessionExpired() {
      handleLogout();
      setApiStatus("loading");
      setAuthMode("login");
      setAuthError("Session expired. Sign in again.");
    }

    window.addEventListener(sessionExpiredEvent, handleSessionExpired);
    return () =>
      window.removeEventListener(sessionExpiredEvent, handleSessionExpired);
  }, []);

  function handleLogout() {
    clearAuthToken();
    clearAuthUser();
    setAuthUser(null);
    setApiWorkoutSetsByGroup({});
    setTrainingOptionHistoryById({});
    setSelectedGroupId(null);
    setSelectedWorkoutSetId(null);
    setWorkoutAnalytics(null);
    setViewedWorkout(null);
    setIsSettingsOpen(false);
    setIsProgressOpen(false);
    setProgressSessions([]);
    setKnownExercises([]);
  }

  const localAllMuscleGroups = useMemo(
    () => [
      ...presetGroups.map((group) => ({
        ...group,
        ...muscleGroupOverrides[group.id],
        muscleKey: muscleGroupOverrides[group.id]?.muscleKey ?? group.muscleKey
      })),
      ...customGroups
    ],
    [customGroups, muscleGroupOverrides]
  );
  const allMuscleGroups = apiMuscleGroups ?? localAllMuscleGroups;

  const muscleGroups = useMemo(
    () => [
      ...allMuscleGroups.filter(
        (group) =>
          apiMuscleGroups ||
          !presetGroups.some((presetGroup) => presetGroup.id === group.id) ||
          !hiddenMuscleGroupIds.includes(group.id)
      )
    ],
    [allMuscleGroups, apiMuscleGroups, hiddenMuscleGroupIds]
  );
  const selectedGroup = muscleGroups.find((group) => group.id === selectedGroupId);
  const editingMuscleGroup = muscleGroups.find(
    (group) => group.id === editingMuscleGroupId
  );
  const activeWorkoutGroup = allMuscleGroups.find(
    (group) => group.id === activeWorkoutGroupId
  );

  const workoutSets = useMemo(() => {
    if (!selectedGroup) return [];
    const apiWorkoutSets = apiWorkoutSetsByGroup[selectedGroup.id];

    if (apiWorkoutSets) return apiWorkoutSets;

    return composeWorkoutSetsForGroup(
      selectedGroup,
      customWorkoutSets,
      archivedWorkoutSetIds
    );
  }, [apiWorkoutSetsByGroup, archivedWorkoutSetIds, customWorkoutSets, selectedGroup]);
  const activeWorkoutSets = useMemo(() => {
    if (!activeWorkoutGroup) return [];
    const apiWorkoutSets = apiWorkoutSetsByGroup[activeWorkoutGroup.id];

    if (apiWorkoutSets) return apiWorkoutSets;

    return composeWorkoutSetsForGroup(
      activeWorkoutGroup,
      customWorkoutSets,
      archivedWorkoutSetIds
    );
  }, [
    activeWorkoutGroup,
    apiWorkoutSetsByGroup,
    archivedWorkoutSetIds,
    customWorkoutSets
  ]);

  const selectedWorkoutSet = workoutSets.find(
    (set) => set.id === selectedWorkoutSetId
  );
  const selectedWorkoutHistory = selectedWorkoutSet
    ? trainingOptionHistoryById[selectedWorkoutSet.id] ?? []
    : [];
  const selectedBaseSession = selectedWorkoutHistory[0];
  const isSelectedWorkoutLive = Boolean(
    selectedWorkoutSet && activeWorkoutSetId === selectedWorkoutSet.id
  );
  const comparePreviousSession = isSelectedWorkoutLive
    ? selectedWorkoutHistory[0]
    : selectedWorkoutHistory[1];
  const compareLastSession = isSelectedWorkoutLive
    ? undefined
    : selectedWorkoutHistory[0];
  // Right after a reload the training options are not loaded yet.
  const activeWorkoutSet =
    activeWorkoutSets.find((set) => set.id === activeWorkoutSetId) ??
    (activeWorkoutSnapshot?.id === activeWorkoutSetId
      ? activeWorkoutSnapshot ?? undefined
      : undefined);
  const activeExercise = activeWorkoutSet?.exercises.find(
    (exercise) => exercise.id === activeExerciseId
  );
  const isWorkingSet =
    workingChoice ??
    isWorkingByDefault(activeExercise ? workoutLogs[activeExercise.id]?.length ?? 0 : 0);
  const activeExerciseIndex =
    activeWorkoutSet && activeExercise
      ? activeWorkoutSet.exercises.findIndex(
          (exercise) => exercise.id === activeExercise.id
        )
      : -1;
  const nextExercise =
    activeWorkoutSet && activeExerciseIndex >= 0
      ? activeWorkoutSet.exercises[activeExerciseIndex + 1]
      : undefined;
  const activeExerciseLogs = activeExercise
    ? workoutLogs[activeExercise.id] ?? []
    : [];
  const activeWeightStep =
    (activeExercise && weightSteps[exerciseNameKey(activeExercise.name)]?.step) ||
    weightIncrementStep;
  const canCreateWorkoutOption =
    Boolean(newWorkoutSetName.trim()) &&
    (newWorkoutExercises.length > 0 || Boolean(newExerciseName.trim()));

  async function refreshMuscleGroups() {
    try {
      const groups = await apiRequest<ApiMuscleGroup[]>("/muscle-groups");
      setApiMuscleGroups(groups.map(mapApiMuscleGroup));
      setApiStatus("online");
      setApiError("");
    } catch (error) {
      setApiStatus("offline");
      setApiMuscleGroups(null);
      setApiError(error instanceof Error ? error.message : "Backend offline");
    }
  }

  async function refreshWorkoutSetsForGroup(muscleGroupId: string) {
    try {
      const options = await apiRequest<ApiTrainingOption[]>(
        `/muscle-groups/${muscleGroupId}/training-options`
      );
      setApiWorkoutSetsByGroup((setsByGroup) => ({
        ...setsByGroup,
        [muscleGroupId]: options.map(mapApiTrainingOption)
      }));
      setApiStatus("online");
      setApiError("");
    } catch (error) {
      setApiStatus("offline");
      setApiError(error instanceof Error ? error.message : "Backend offline");
    }
  }

  async function refreshTrainingOptionHistory(workoutSetId: string) {
    try {
      const history = await apiRequest<ApiWorkoutSession[]>(
        `/training-options/${workoutSetId}/history`
      );
      setTrainingOptionHistoryById((historyById) => ({
        ...historyById,
        [workoutSetId]: history
      }));
      setApiStatus("online");
      setApiError("");
    } catch (error) {
      setApiError(error instanceof Error ? error.message : "Could not load history");
    }
  }

  async function syncCompletedWorkout(workout: CompletedWorkoutPayload) {
    const normalizedWorkout = normalizeCompletedWorkoutForApi(workout);

    const response = await apiRequest<ApiCompleteWorkoutResponse>("/workout-sessions", {
      body: JSON.stringify(normalizedWorkout),
      method: "POST"
    });
    saveSyncedCompletedWorkoutId(normalizedWorkout.id);
    removePendingWorkout(normalizedWorkout.id);
    await refreshWorkoutSetsForGroup(normalizedWorkout.muscleGroupId);
    await refreshTrainingOptionHistory(normalizedWorkout.workoutSetId);
    await loadKnownExercises();

    return response;
  }

  useEffect(() => {
    if (!authUser) return;

    void refreshMuscleGroups();
  }, [authUser]);

  async function syncPendingWorkouts() {
    if (!authUser || isSyncingPendingRef.current) return;
    isSyncingPendingRef.current = true;

    try {
      for (const { userId, workout } of readPendingWorkouts()) {
        if (userId && userId !== authUser.id) continue;
        // Queued before empty workouts stopped being saved; the server rejects them.
        if (!workout.exerciseResults.some((result) => result.sets.length > 0)) {
          removePendingWorkout(workout.id);
          continue;
        }

        try {
          await syncCompletedWorkout(workout);
        } catch (error) {
          // Stays queued; one rejected workout must not hold back the rest.
          setApiError(
            error instanceof Error ? error.message : "Could not sync workout"
          );
        }
      }
    } finally {
      isSyncingPendingRef.current = false;
    }
  }

  useEffect(() => {
    if (apiStatus !== "online") return;

    void syncPendingWorkouts();
  }, [apiStatus, authUser]);

  useEffect(() => {
    if (!authUser) return undefined;

    function retry() {
      void refreshMuscleGroups();
      void syncPendingWorkouts();
    }

    window.addEventListener("online", retry);
    return () => window.removeEventListener("online", retry);
  }, [authUser]);

  useEffect(() => {
    if (!authUser || !workoutStartedAt) return;
    if (!activeWorkoutGroupId || !activeWorkoutSet) return;

    const draft: ActiveWorkoutDraft = {
      baselineSets: workoutBaselineSets,
      finishedExerciseIds,
      groupId: activeWorkoutGroupId,
      logs: workoutLogs,
      startedAt: workoutStartedAt,
      userId: authUser.id,
      workoutSet: activeWorkoutSet
    };
    window.localStorage.setItem(activeWorkoutStorageKey, JSON.stringify(draft));
  }, [
    activeWorkoutGroupId,
    activeWorkoutSet,
    authUser,
    finishedExerciseIds,
    workoutBaselineSets,
    workoutLogs,
    workoutStartedAt
  ]);

  // A workout can start before the exercise list is loaded, or come back from a
  // draft without "previous" sets. Fill only what is missing.
  useEffect(() => {
    if (countdownStep !== null || !workoutStartedAt || !activeWorkoutSet) return;

    const loaded = buildBaselineSets(activeWorkoutSet, knownExercises, undefined);
    setWorkoutBaselineSets((current) =>
      Object.keys(loaded).some((id) => !current[id])
        ? { ...loaded, ...current }
        : current
    );
  }, [activeWorkoutSet, countdownStep, knownExercises, workoutStartedAt]);

  useEffect(() => {
    if (!selectedGroupId || apiStatus === "offline") return;

    void refreshWorkoutSetsForGroup(selectedGroupId);
  }, [apiStatus, selectedGroupId]);

  useEffect(() => {
    if (!selectedWorkoutSetId || apiStatus !== "online") return;

    void refreshTrainingOptionHistory(selectedWorkoutSetId);
  }, [apiStatus, selectedWorkoutSetId]);

  useEffect(() => {
    if (countdownStep === null) return undefined;

    const timeout = window.setTimeout(
      () => {
        if (countdownStep === 3) {
          setCountdownStep(2);
          return;
        }
        if (countdownStep === 2) {
          setCountdownStep(1);
          return;
        }
        if (countdownStep === 1) {
          setCountdownStep("sauce");
          return;
        }

        setActiveWorkoutGroupId(countdownWorkoutGroupId);
        setActiveWorkoutSetId(countdownWorkoutSetId);
        setActiveExerciseId(null);
        setSelectedWorkoutSetId(null);
        setStartedWorkoutSetId(null);
        setSelectedGroupId(countdownWorkoutGroupId);
        setCountdownWorkoutSetId(null);
        setCountdownWorkoutGroupId(null);
        setCountdownStep(null);
        setWorkoutLogs({});
        setLastLoggedExerciseId(null);
        setWorkoutStartedAt(Date.now());
        setWorkoutElapsedSeconds(0);
      },
      countdownStep === "sauce" ? 850 : 650
    );

    return () => window.clearTimeout(timeout);
  }, [countdownStep, countdownWorkoutGroupId, countdownWorkoutSetId]);

  useEffect(() => {
    if (!workoutStartedAt) return undefined;
    const startedAt = workoutStartedAt;

    function updateWorkoutElapsed() {
      setWorkoutElapsedSeconds(
        Math.max(0, Math.floor((Date.now() - startedAt) / 1000))
      );
    }

    updateWorkoutElapsed();
    const interval = window.setInterval(updateWorkoutElapsed, 1000);

    return () => window.clearInterval(interval);
  }, [workoutStartedAt]);

  useEffect(() => {
    if (!restEndsAt) return undefined;
    const endsAt = restEndsAt;

    function updateRestTimer() {
      const remainingSeconds = Math.max(
        0,
        Math.ceil((endsAt - Date.now()) / 1000)
      );

      setRestRemainingSeconds(remainingSeconds);

      if (remainingSeconds === 0) {
        setRestEndsAt(null);
        setSmashCueActive(true);
        playRestSignal();
      }
    }

    updateRestTimer();
    const interval = window.setInterval(updateRestTimer, 250);

    return () => window.clearInterval(interval);
  }, [restEndsAt]);

  async function handleImageChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;

    try {
      setPhotoError("");
      setNewGroupImageSrc(await resizeImage(file));
      setNewGroupImageName(file.name);
    } catch (error) {
      setNewGroupImageSrc(null);
      setNewGroupImageName("");
      setPhotoError(error instanceof Error ? error.message : "Photo failed");
    }
  }

  async function handleEditImageChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;

    try {
      setEditPhotoError("");
      setEditGroupImageSrc(await resizeImage(file));
      setEditGroupImageName(file.name);
    } catch (error) {
      setEditPhotoError(error instanceof Error ? error.message : "Photo failed");
    }
  }

  async function handleAddGroup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const name = newGroupName.trim();
    if (!name) return;

    const existingGroup = muscleGroups.find(
      (group) => group.name.toLowerCase() === name.toLowerCase()
    );
    if (existingGroup) {
      setNewGroupName("");
      setNewGroupImageSrc(null);
      setNewGroupImageName("");
      setPhotoInputKey((key) => key + 1);
      return;
    }

    if (apiStatus === "online") {
      try {
        const createdGroup = await apiRequest<ApiMuscleGroup>("/muscle-groups", {
          body: JSON.stringify({
            imageSrc: newGroupImageSrc ?? undefined,
            muscleKey: toApiMuscleKey(inferMuscleKey(name)),
            name
          }),
          method: "POST"
        });

        setApiMuscleGroups((groups) => [
          ...(groups ?? []),
          mapApiMuscleGroup(createdGroup)
        ]);
        setNewGroupName("");
        setNewGroupImageSrc(null);
        setNewGroupImageName("");
        setPhotoInputKey((key) => key + 1);
        setPhotoError("");
        setApiError("");
        return;
      } catch (error) {
        setApiError(error instanceof Error ? error.message : "Could not add group");
        return;
      }
    }

    const group: MuscleGroup = {
      id: `custom-${Date.now()}`,
      name,
      muscleKey: inferMuscleKey(name),
      imageSrc: newGroupImageSrc ?? undefined
    };
    const nextGroups = [...customGroups, group];

    setCustomGroups(nextGroups);
    saveCustomGroups(nextGroups);
    setNewGroupName("");
    setNewGroupImageSrc(null);
    setNewGroupImageName("");
    setPhotoInputKey((key) => key + 1);
    setPhotoError("");
  }

  function openEditMuscleGroupDialog(group: MuscleGroup) {
    setEditingMuscleGroupId(group.id);
    setEditGroupName(group.name);
    setEditGroupImageSrc(group.imageSrc ?? null);
    setEditGroupImageName("");
    setEditPhotoError("");
    setEditPhotoInputKey((key) => key + 1);
    setOpenMuscleMenuId(null);
  }

  function closeEditMuscleGroupDialog() {
    setEditingMuscleGroupId(null);
    setEditGroupName("");
    setEditGroupImageSrc(null);
    setEditGroupImageName("");
    setEditPhotoError("");
  }

  async function handleSaveMuscleGroup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!editingMuscleGroupId) return;

    const name = editGroupName.trim();
    if (!name) return;

    const existingGroup = muscleGroups.find(
      (group) =>
        group.id !== editingMuscleGroupId &&
        group.name.toLowerCase() === name.toLowerCase()
    );
    if (existingGroup) return;

    if (apiStatus === "online") {
      try {
        const updatedGroup = await apiRequest<ApiMuscleGroup>(
          `/muscle-groups/${editingMuscleGroupId}`,
          {
            body: JSON.stringify({
              imageSrc: editGroupImageSrc ?? undefined,
              muscleKey: toApiMuscleKey(inferMuscleKey(name)),
              name
            }),
            method: "PATCH"
          }
        );

        setApiMuscleGroups((groups) =>
          (groups ?? []).map((group) =>
            group.id === updatedGroup.id ? mapApiMuscleGroup(updatedGroup) : group
          )
        );
        closeEditMuscleGroupDialog();
        setApiError("");
        return;
      } catch (error) {
        setApiError(error instanceof Error ? error.message : "Could not save group");
        return;
      }
    }

    const editedCustomGroup = customGroups.find(
      (group) => group.id === editingMuscleGroupId
    );

    if (editedCustomGroup) {
      const nextGroups = customGroups.map((group) =>
        group.id === editingMuscleGroupId
          ? {
              ...group,
              imageSrc: editGroupImageSrc ?? undefined,
              muscleKey: inferMuscleKey(name),
              name
            }
          : group
      );

      setCustomGroups(nextGroups);
      saveCustomGroups(nextGroups);
      closeEditMuscleGroupDialog();
      return;
    }

    const presetGroup = presetGroups.find((group) => group.id === editingMuscleGroupId);
    if (!presetGroup) return;

    const nextOverrides = {
      ...muscleGroupOverrides,
      [presetGroup.id]: {
        imageSrc: editGroupImageSrc ?? undefined,
        muscleKey: presetGroup.muscleKey,
        name
      }
    };

    setMuscleGroupOverrides(nextOverrides);
    saveMuscleGroupOverrides(nextOverrides);
    closeEditMuscleGroupDialog();
  }

  async function handleDeleteMuscleGroup(group: MuscleGroup) {
    setOpenMuscleMenuId(null);

    if (apiStatus === "online") {
      try {
        await apiRequest<void>(`/muscle-groups/${group.id}`, {
          method: "DELETE"
        });
        setApiMuscleGroups((groups) =>
          (groups ?? []).filter((muscleGroup) => muscleGroup.id !== group.id)
        );
        setApiWorkoutSetsByGroup((setsByGroup) => {
          const nextSetsByGroup = { ...setsByGroup };
          delete nextSetsByGroup[group.id];
          return nextSetsByGroup;
        });
        if (selectedGroupId === group.id) {
          setSelectedGroupId(null);
        }
        setApiError("");
        return;
      } catch (error) {
        setApiError(error instanceof Error ? error.message : "Could not delete group");
        return;
      }
    }

    if (group.id.startsWith("custom-")) {
      const nextGroups = customGroups.filter(
        (customGroup) => customGroup.id !== group.id
      );
      const nextWorkoutSets = customWorkoutSets.filter(
        (workoutSet) => workoutSet.muscleGroupId !== group.id
      );

      setCustomGroups(nextGroups);
      saveCustomGroups(nextGroups);
      setCustomWorkoutSets(nextWorkoutSets);
      saveCustomWorkoutSets(nextWorkoutSets);
      return;
    }

    const nextHiddenIds = hiddenMuscleGroupIds.includes(group.id)
      ? hiddenMuscleGroupIds
      : [...hiddenMuscleGroupIds, group.id];

    setHiddenMuscleGroupIds(nextHiddenIds);
    saveHiddenMuscleGroupIds(nextHiddenIds);
  }

  function resetWorkoutOptionDraft() {
    setNewWorkoutSetName("");
    setNewExerciseName("");
    setNewWorkoutExercises([]);
    setSelectedDraftNames([]);
    setEditingWorkoutSetId(null);
    setNewWorkoutLight(false);
  }

  function openCreateOptionDialog() {
    resetWorkoutOptionDraft();
    setIsOptionDialogOpen(true);
    void loadKnownExercises();
  }

  function handleAddExistingExercise(name: string) {
    setNewWorkoutExercises((exercises) =>
      exercises.some((exercise) => exercise.name.toLowerCase() === name.toLowerCase())
        ? exercises
        : [...exercises, { name, supersetGroup: null }]
    );
    setNewExerciseName("");
  }

  function openEditOptionDialog(workoutSet: WorkoutSet) {
    setNewWorkoutSetName(workoutSet.name);
    setNewWorkoutLight(Boolean(workoutSet.light));
    setNewExerciseName("");
    setNewWorkoutExercises(
      workoutSet.exercises.map((exercise) => ({
        name: exercise.name,
        supersetGroup: exercise.supersetGroup ?? null
      }))
    );
    setSelectedDraftNames([]);
    setEditingWorkoutSetId(workoutSet.id);
    setIsOptionDialogOpen(true);
    void loadKnownExercises();
  }

  function closeOptionDialog() {
    setIsOptionDialogOpen(false);
    resetWorkoutOptionDraft();
  }

  function closeSelectedOptionDialog() {
    setSelectedWorkoutSetId(null);
    setStartedWorkoutSetId(null);
  }

  function beginWorkout(workoutSetId: string) {
    if (!selectedGroup) return;
    const workoutSet = workoutSets.find((set) => set.id === workoutSetId);
    const history = trainingOptionHistoryById[workoutSetId] ?? [];
    const baseSession = history.find(
      (session) => Boolean(session.light) === Boolean(workoutSet?.light)
    );

    setCountdownWorkoutGroupId(selectedGroup.id);
    setCountdownWorkoutSetId(workoutSetId);
    setCountdownStep(3);
    setStartedWorkoutSetId(workoutSetId);
    setWorkoutBaselineSets(
      workoutSet ? buildBaselineSets(workoutSet, knownExercises, baseSession) : {}
    );
    setFinishedExerciseIds([]);
    setRestEndsAt(null);
    setRestRemainingSeconds(0);
    setSmashCueActive(false);
    setWorkoutAnalytics(null);
    setViewedWorkout(null);
    void loadKnownExercises();
  }

  function exitWorkout() {
    setActiveWorkoutGroupId(null);
    setActiveWorkoutSetId(null);
    setActiveExerciseId(null);
    setLastLoggedExerciseId(null);
    setCountdownWorkoutSetId(null);
    setCountdownWorkoutGroupId(null);
    setCountdownStep(null);
    setWorkoutLogs({});
    setWorkoutBaselineSets({});
    setFinishedExerciseIds([]);
    setRestEndsAt(null);
    setRestRemainingSeconds(0);
    setSmashCueActive(false);
    setWorkoutStartedAt(null);
    setWorkoutElapsedSeconds(0);
    setActiveWorkoutSnapshot(null);
    window.localStorage.removeItem(activeWorkoutStorageKey);
  }

  function buildCompletedWorkoutPayload(): CompletedWorkoutPayload | null {
    if (!activeWorkoutGroupId || !activeWorkoutSet || !workoutStartedAt) {
      return null;
    }

    const exerciseResults = activeWorkoutSet.exercises.map((exercise) => ({
      exerciseId: exercise.id,
      exerciseName: exercise.name,
      sets: (workoutLogs[exercise.id] ?? []).map((set) => ({
        ...set,
        exerciseName: exercise.name
      }))
    }));
    const totalSets = exerciseResults.reduce(
      (total, result) => total + result.sets.length,
      0
    );
    const completedAtMs = Date.now();

    return {
      completedAt: new Date(completedAtMs).toISOString(),
      durationSeconds: Math.max(
        0,
        Math.floor((completedAtMs - workoutStartedAt) / 1000)
      ),
      exerciseResults,
      id: `completed-workout-${completedAtMs}`,
      light: Boolean(activeWorkoutSet.light),
      muscleGroupId: activeWorkoutGroupId,
      startedAt: new Date(workoutStartedAt).toISOString(),
      totalSets,
      workoutSetId: activeWorkoutSet.id,
      workoutSetName: activeWorkoutSet.name
    };
  }

  async function finishWorkout() {
    const completedWorkout = buildCompletedWorkoutPayload();

    // Without a single set there is nothing to keep: the workout is just cancelled.
    if (completedWorkout && completedWorkout.totalSets > 0) {
      setViewedWorkout(null);
      // The same "previous" sets the workout showed, shaped like a past session.
      const previousSets = Object.values(workoutBaselineSets)
        .flat()
        .filter((set) => !set.otherKind)
        .map((set, index) => ({
          ...set,
          exerciseName: set.exerciseName ?? "",
          setNumber: index + 1,
          volume: set.weight * set.reps
        }));
      const previousSession =
        previousSets.length > 0
          ? ({ sets: previousSets, totalSets: previousSets.length } as ApiWorkoutSession)
          : undefined;
      const analytics = activeWorkoutSet
        ? buildWorkoutAnalytics(completedWorkout, activeWorkoutSet, previousSession)
        : null;

      queuePendingWorkout(completedWorkout, authUser?.id);
      setWorkoutAnalytics(analytics);

      if (apiStatus === "online") {
        try {
          const response = await syncCompletedWorkout(completedWorkout);
          setWorkoutAnalytics(response.analytics);
          setApiError("");
        } catch (error) {
          setApiError(
            error instanceof Error ? error.message : "Could not save workout"
          );
        }
      }
    }

    exitWorkout();
    setSelectedGroupId(null);
    setSelectedWorkoutSetId(null);
    setStartedWorkoutSetId(null);
  }

  function viewPastSessionStats(
    session: ApiWorkoutSession,
    workoutSet: WorkoutSet,
    history: ApiWorkoutSession[]
  ) {
    const sessionIndex = history.findIndex((entry) => entry.id === session.id);
    const previousSession =
      sessionIndex === -1
        ? undefined
        : history
            .slice(sessionIndex + 1)
            .find((entry) => Boolean(entry.light) === Boolean(session.light));
    const completedWorkout = buildCompletedWorkoutPayloadFromSession(session);

    setViewedWorkout({ history, session, workoutSet });
    setWorkoutAnalytics(
      buildWorkoutAnalytics(completedWorkout, workoutSet, previousSession)
    );
  }

  async function handleShareWorkout(analytics: WorkoutAnalytics) {
    const text = buildWorkoutShareText(analytics);

    if (navigator.share) {
      try {
        await navigator.share({ text, title: "Pelsmasher workout" });
      } catch {
        // user cancelled the native share sheet, nothing to do
      }
      return;
    }

    try {
      await navigator.clipboard.writeText(text);
      setShareStatus("Copied to clipboard");
    } catch {
      setShareStatus("Could not share");
    }

    setTimeout(() => setShareStatus(""), 2500);
  }

  function returnToActiveWorkout() {
    if (!activeWorkoutGroupId || !activeWorkoutSetId) return;

    setSelectedGroupId(activeWorkoutGroupId);
    setSelectedWorkoutSetId(null);
    setStartedWorkoutSetId(null);
    setIsOptionDialogOpen(false);
    setOpenMuscleMenuId(null);
    closeEditMuscleGroupDialog();
    closeOptionDialog();
  }

  useEffect(() => {
    setEditingSetId(null);
    pickerBackupRef.current = null;
    setWorkingChoice(null);
  }, [activeExerciseId]);

  function restorePickersAfterEdit() {
    const backup = pickerBackupRef.current;
    pickerBackupRef.current = null;
    setEditingSetId(null);
    setWorkingChoice(backup ? backup.working : null);

    if (backup) {
      setWeightValue(backup.weight);
      setRepValue(backup.reps);
    }
  }

  function handleSelectLoggedSet(id: string) {
    const set = activeExerciseLogs.find((entry) => entry.id === id);
    if (!set) return;

    if (editingSetId === id) {
      restorePickersAfterEdit();
      return;
    }

    if (editingSetId === null) {
      pickerBackupRef.current = {
        reps: repValue,
        weight: weightValue,
        working: workingChoice
      };
    }

    setEditingSetId(id);
    setWeightValue(set.weight);
    setRepValue(set.reps);
    setWorkingChoice(set.working !== false);
  }

  function handleDeleteLoggedSet(id: string) {
    if (!activeExercise) return;

    setWorkoutLogs((logs) => ({
      ...logs,
      [activeExercise.id]: removeLoggedSet(logs[activeExercise.id] ?? [], id)
    }));

    if (editingSetId === id) {
      restorePickersAfterEdit();
    }
  }

  function saveEditedSet() {
    if (!activeExercise || !editingSetId) return;

    const editedId = editingSetId;
    const weight = weightValue;
    const reps = repValue;
    const working = isWorkingSet;

    setWorkoutLogs((logs) => ({
      ...logs,
      [activeExercise.id]: updateLoggedSet(
        logs[activeExercise.id] ?? [],
        editedId,
        weight,
        reps,
        working
      )
    }));
    restorePickersAfterEdit();
  }

  function openExerciseRecorder(exercise: Exercise) {
    const exerciseLogs = workoutLogs[exercise.id] ?? [];
    const lastLoggedSet = exerciseLogs[exerciseLogs.length - 1];
    const baselineSets = workoutBaselineSets[exercise.id] ?? [];
    const nextBaselineSet = baselineSets[exerciseLogs.length] ?? baselineSets[0];

    setActiveExerciseId(exercise.id);
    setWorkingChoice(null);
    setWeightValue(lastLoggedSet?.weight ?? nextBaselineSet?.weight ?? 80);
    setRepValue(lastLoggedSet?.reps ?? nextBaselineSet?.reps ?? 8);
    setSmashCueActive(false);
  }

  function chooseRestSignal(signal: RestSignal) {
    window.localStorage.setItem(restSignalStorageKey, signal);
    setRestSignal(signal);
    playRestSignal(signal);
  }

  function saveOwnSounds(sounds: OwnSound[]) {
    window.localStorage.setItem(ownSoundsStorageKey, JSON.stringify(sounds));
    window.localStorage.removeItem(singleOwnSoundStorageKey);
    setOwnSounds(sounds);
  }

  async function handleOwnSoundFiles(files: File[]) {
    const fitting = files.filter((file) => file.size <= maxRestSignalFileBytes);
    const added = await Promise.all(
      fitting.map(
        (file) =>
          new Promise<OwnSound>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () =>
              resolve({ data: String(reader.result), name: file.name.replace(/\.[^.]+$/, "") });
            reader.onerror = () => reject(reader.error);
            reader.readAsDataURL(file);
          })
      )
    );
    setRestSignalMessage(
      fitting.length < files.length ? "Files over 1 MB were skipped." : ""
    );
    if (added.length === 0) return;

    const names = new Set(added.map((sound) => sound.name));
    try {
      saveOwnSounds([...readOwnSounds().filter((sound) => !names.has(sound.name)), ...added]);
    } catch {
      setRestSignalMessage("Not enough space on this device for these files.");
      return;
    }
    chooseRestSignal(`own:${added[0].name}`);
  }

  function renameOwnSound(name: string, title: string) {
    try {
      saveOwnSounds(
        readOwnSounds().map((sound) => (sound.name === name ? { ...sound, title } : sound))
      );
    } catch {
      setRestSignalMessage("Not enough space on this device for the name.");
    }
  }

  function removeOwnSounds() {
    saveOwnSounds([]);
    setRestSignalMessage("");
    setRestSignal(readRestSignal());
  }

  function logExerciseSet() {
    if (!activeExercise) return;

    if (editingSetId) {
      saveEditedSet();
      return;
    }

    // Browsers only let sound start after a tap: wake audio for the rest signal.
    try {
      getAudioContext();
    } catch {
      // No sound on this device.
    }

    const loggedSet: LoggedExerciseSet = {
      id: `logged-set-${Date.now()}`,
      exerciseId: activeExercise.id,
      weight: weightValue,
      reps: repValue,
      performedAt: new Date().toISOString(),
      working: isWorkingSet
    };

    setWorkoutLogs((logs) => ({
      ...logs,
      [activeExercise.id]: [...(logs[activeExercise.id] ?? []), loggedSet]
    }));
    setLastLoggedExerciseId(activeExercise.id);
    setWorkingChoice(null);
    setWeightValue((value) => clamp(value + activeWeightStep, 0, maxWeight));

    const hasSupersetPartnerNext =
      activeExercise.supersetGroup != null &&
      nextExercise?.supersetGroup === activeExercise.supersetGroup;

    if (hasSupersetPartnerNext && nextExercise) {
      setRestEndsAt(null);
      setRestRemainingSeconds(0);
      setSmashCueActive(false);
      openExerciseRecorder(nextExercise);
      return;
    }

    setSmashCueActive(false);

    if (restTimerEnabled) {
      setRestRemainingSeconds(restDurationSeconds);
      setRestEndsAt(Date.now() + restDurationSeconds * 1000);
    } else {
      setRestRemainingSeconds(0);
      setRestEndsAt(null);
    }

    if (activeExercise.supersetGroup != null && activeWorkoutSet) {
      const firstGroupMember = activeWorkoutSet.exercises.find(
        (exercise) => exercise.supersetGroup === activeExercise.supersetGroup
      );

      if (firstGroupMember && firstGroupMember.id !== activeExercise.id) {
        openExerciseRecorder(firstGroupMember);
      }
    }
  }

  function goToNextExercise() {
    if (!activeExercise) return;

    setFinishedExerciseIds((ids) =>
      ids.includes(activeExercise.id) ? ids : [...ids, activeExercise.id]
    );
    setRestEndsAt(null);
    setRestRemainingSeconds(0);
    setSmashCueActive(false);

    if (nextExercise) {
      openExerciseRecorder(nextExercise);
      return;
    }

    setActiveExerciseId(null);
  }

  function handleAddExerciseDraft() {
    const name = newExerciseName.trim();
    if (!name) return;

    const alreadyAdded = newWorkoutExercises.some(
      (exercise) => exercise.name.toLowerCase() === name.toLowerCase()
    );
    if (alreadyAdded) {
      setNewExerciseName("");
      return;
    }

    setNewWorkoutExercises((exercises) => [
      ...exercises,
      { name, supersetGroup: null }
    ]);
    setNewExerciseName("");
  }

  function handleRemoveExerciseDraft(name: string) {
    setNewWorkoutExercises((exercises) =>
      exercises.filter((exercise) => exercise.name !== name)
    );
    setSelectedDraftNames((names) => names.filter((selected) => selected !== name));
  }

  function toggleDraftSelection(name: string) {
    setSelectedDraftNames((names) =>
      names.includes(name)
        ? names.filter((selected) => selected !== name)
        : [...names, name]
    );
  }

  function groupSelectedAsSuperset() {
    if (selectedDraftNames.length < 2) return;

    const nextGroup =
      1 +
      newWorkoutExercises.reduce(
        (max, exercise) => Math.max(max, exercise.supersetGroup ?? 0),
        0
      );

    setNewWorkoutExercises((exercises) => {
      const firstSelectedIndex = exercises.findIndex((exercise) =>
        selectedDraftNames.includes(exercise.name)
      );
      const rest = exercises.filter(
        (exercise) => !selectedDraftNames.includes(exercise.name)
      );
      const insertAt = exercises
        .slice(0, firstSelectedIndex)
        .filter((exercise) => !selectedDraftNames.includes(exercise.name)).length;
      const grouped = exercises
        .filter((exercise) => selectedDraftNames.includes(exercise.name))
        .map((exercise) => ({ ...exercise, supersetGroup: nextGroup }));

      return [...rest.slice(0, insertAt), ...grouped, ...rest.slice(insertAt)];
    });
    setSelectedDraftNames([]);
  }

  function ungroupExerciseDraft(name: string) {
    setNewWorkoutExercises((exercises) =>
      exercises.map((exercise) =>
        exercise.name === name ? { ...exercise, supersetGroup: null } : exercise
      )
    );
  }

  function buildExerciseNameDraft(): ExerciseDraft[] {
    return [
      ...newWorkoutExercises,
      ...newExerciseName
        .split(",")
        .map((exercise) => exercise.trim())
        .filter(Boolean)
        .map((name) => ({ name, supersetGroup: null }) as ExerciseDraft)
    ].filter(
      (exercise, index, exercises) =>
        exercises.findIndex(
          (candidate) => candidate.name.toLowerCase() === exercise.name.toLowerCase()
        ) === index
    );
  }

  function upsertWorkoutSet(workoutSet: WorkoutSet) {
    const nextSets = customWorkoutSets.some((set) => set.id === workoutSet.id)
      ? customWorkoutSets.map((set) =>
          set.id === workoutSet.id ? workoutSet : set
        )
      : [...customWorkoutSets, workoutSet];

    setCustomWorkoutSets(nextSets);
    saveCustomWorkoutSets(nextSets);
  }

  async function handleSaveWorkoutSet(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedGroup) return;

    const name = newWorkoutSetName.trim();
    if (!name) return;

    const existingSet = workoutSets.find(
      (set) =>
        set.id !== editingWorkoutSetId &&
        set.name.toLowerCase() === name.toLowerCase()
    );
    if (existingSet) {
      setSelectedWorkoutSetId(existingSet.id);
      setIsOptionDialogOpen(false);
      resetWorkoutOptionDraft();
      return;
    }

    const exerciseDrafts = buildExerciseNameDraft();
    if (exerciseDrafts.length === 0) return;

    if (apiStatus === "online") {
      const payload = {
        exercises: exerciseDrafts.map((exercise) => ({
          name: exercise.name,
          supersetGroup: exercise.supersetGroup
        })),
        light: newWorkoutLight,
        muscleGroupId: selectedGroup.id,
        name
      };

      try {
        const savedOption = editingWorkoutSetId
          ? await apiRequest<ApiTrainingOption>(
              `/training-options/${editingWorkoutSetId}`,
              {
                body: JSON.stringify({
                  exercises: payload.exercises,
                  light: payload.light,
                  name: payload.name
                }),
                method: "PATCH"
              }
            )
          : await apiRequest<ApiTrainingOption>("/training-options", {
              body: JSON.stringify(payload),
              method: "POST"
            });
        const mappedOption = mapApiTrainingOption(savedOption);

        setApiWorkoutSetsByGroup((setsByGroup) => {
          const currentSets = setsByGroup[selectedGroup.id] ?? [];
          const nextSets = currentSets.some((set) => set.id === mappedOption.id)
            ? currentSets.map((set) =>
                set.id === mappedOption.id ? mappedOption : set
              )
            : [...currentSets, mappedOption];

          return {
            ...setsByGroup,
            [selectedGroup.id]: nextSets
          };
        });
        setSelectedWorkoutSetId(mappedOption.id);
        setIsOptionDialogOpen(false);
        resetWorkoutOptionDraft();
        setApiError("");
        void loadKnownExercises();
        return;
      } catch (error) {
        setApiError(
          error instanceof Error ? error.message : "Could not save training option"
        );
        return;
      }
    }

    const existingEditedSet = editingWorkoutSetId
      ? workoutSets.find((set) => set.id === editingWorkoutSetId)
      : null;
    const workoutSetId = editingWorkoutSetId ?? `workout-set-${Date.now()}`;
    const baseExercises = buildExercisesWithHistory(
      exerciseDrafts.map((exercise) => exercise.name),
      workoutSetId,
      existingEditedSet?.exercises
    );
    const workoutSet: WorkoutSet = {
      id: workoutSetId,
      muscleGroupId: selectedGroup.id,
      name,
      exercises: baseExercises.map((exercise, index) => ({
        ...exercise,
        supersetGroup: exerciseDrafts[index]?.supersetGroup ?? null
      })),
      history: existingEditedSet?.history ?? [],
      isDefault: existingEditedSet?.isDefault,
      light: newWorkoutLight
    };

    upsertWorkoutSet(workoutSet);
    setSelectedWorkoutSetId(workoutSet.id);
    setIsOptionDialogOpen(false);
    resetWorkoutOptionDraft();
  }

  async function handleDeleteWorkoutSet(workoutSet: WorkoutSet) {
    if (apiStatus === "online") {
      try {
        await apiRequest<void>(`/training-options/${workoutSet.id}`, {
          method: "DELETE"
        });
        setApiWorkoutSetsByGroup((setsByGroup) => ({
          ...setsByGroup,
          [workoutSet.muscleGroupId]: (setsByGroup[workoutSet.muscleGroupId] ?? [])
            .filter((set) => set.id !== workoutSet.id)
        }));
        if (selectedWorkoutSetId === workoutSet.id) {
          setSelectedWorkoutSetId(null);
        }
        if (startedWorkoutSetId === workoutSet.id) {
          setStartedWorkoutSetId(null);
        }
        setApiError("");
        return;
      } catch (error) {
        setApiError(
          error instanceof Error ? error.message : "Could not delete training option"
        );
        return;
      }
    }

    if (workoutSet.isDefault || workoutSet.id.startsWith("default-")) {
      const nextArchivedIds = [...archivedWorkoutSetIds, workoutSet.id];
      setArchivedWorkoutSetIds(nextArchivedIds);
      saveArchivedWorkoutSetIds(nextArchivedIds);
    } else {
      const nextSets = customWorkoutSets.map((set) =>
        set.id === workoutSet.id ? { ...set, archived: true } : set
      );
      setCustomWorkoutSets(nextSets);
      saveCustomWorkoutSets(nextSets);
    }

    if (selectedWorkoutSetId === workoutSet.id) {
      setSelectedWorkoutSetId(null);
    }
    if (startedWorkoutSetId === workoutSet.id) {
      setStartedWorkoutSetId(null);
    }
  }

  function handleBackToGroups() {
    setSelectedGroupId(null);
    setSelectedWorkoutSetId(null);
    setStartedWorkoutSetId(null);
    setActiveExerciseId(null);
    setIsOptionDialogOpen(false);
    resetWorkoutOptionDraft();
  }

  const activeLoggedSetsTotal = Object.values(workoutLogs).reduce(
    (total, sets) => total + sets.length,
    0
  );
  const hasActiveWorkout = Boolean(activeWorkoutSet && workoutStartedAt);
  const lastLoggedExercise = activeWorkoutSet?.exercises.find(
    (exercise) => exercise.id === lastLoggedExerciseId
  );
  const bannerExercise =
    lastLoggedExercise ??
    activeExercise ??
    activeWorkoutSet?.exercises.find(
      (exercise) => !finishedExerciseIds.includes(exercise.id)
    ) ??
    activeWorkoutSet?.exercises[0];
  const isInsideActiveWorkout =
    Boolean(selectedGroup?.id === activeWorkoutGroupId && activeWorkoutSet);
  const shellClassName = `app-shell${
    hasActiveWorkout && !isInsideActiveWorkout ? " has-live-workout" : ""
  }`;
  const workoutShellClassName = "app-shell workout-shell";
  const liveWorkoutBanner =
    hasActiveWorkout && activeWorkoutSet && !isInsideActiveWorkout ? (
      <button
        className="live-workout-banner"
        type="button"
        aria-label={`Return to active workout ${activeWorkoutSet.name}`}
        onClick={returnToActiveWorkout}
      >
        <span className="live-workout-icon">
          <Timer size={20} strokeWidth={3} />
        </span>
        <span className="live-workout-copy">
          <strong>{activeWorkoutSet.name}</strong>
          <small>
            {bannerExercise ? `${bannerExercise.name} · ` : ""}
            Live · {formatWorkoutElapsed(workoutElapsedSeconds)} ·{" "}
            {activeLoggedSetsTotal} sets
          </small>
        </span>
        <ArrowRight size={21} strokeWidth={3} />
      </button>
    ) : null;
  const isRegisterMode = authMode === "register";

  if (!authUser) {
    return (
      <main className="app-shell auth-shell">
        <div className="auth-center">
          <section className="auth-brand" aria-label="App header">
            <h1 className="sr-only">{isRegisterMode ? "Register" : "Log in"}</h1>
            <p className="auth-wordmark" aria-hidden="true">
              PELSMASHER<span className="auth-wordmark-dot">.</span>
            </p>
            <p className="auth-tagline">STRENGTH LOG</p>
          </section>

          <section className="auth-panel auth-gate-panel" aria-label="Account">
            <form
              className="auth-form"
              onSubmit={(event) => {
                event.preventDefault();
                void (isRegisterMode ? handleRegister() : handleLogin());
              }}
            >
              {isRegisterMode ? (
                <label className="auth-field">
                  <span>Username</span>
                  <input
                    aria-label="Username"
                    autoComplete="username"
                    placeholder="ironmike"
                    value={authUsername}
                    onChange={(event) => setAuthUsername(event.target.value)}
                  />
                </label>
              ) : null}
              <label className="auth-field">
                <span>Email</span>
                <input
                  aria-label="Email"
                  autoComplete="email"
                  inputMode="email"
                  placeholder="you@gym.com"
                  value={authEmail}
                  onChange={(event) => setAuthEmail(event.target.value)}
                />
              </label>
              <label className="auth-field">
                <span>Password</span>
                <input
                  aria-label="Password"
                  autoComplete="current-password"
                  placeholder="••••••••"
                  type="password"
                  value={authPassword}
                  onChange={(event) => setAuthPassword(event.target.value)}
                />
              </label>
              {isRegisterMode ? (
                <label className="auth-field">
                  <span>Repeat password</span>
                  <input
                    aria-label="Repeat password"
                    autoComplete="new-password"
                    placeholder="••••••••"
                    type="password"
                    value={authRepeatPassword}
                    onChange={(event) => setAuthRepeatPassword(event.target.value)}
                  />
                </label>
              ) : null}
              <div className="auth-actions">
                <button type="submit">{isRegisterMode ? "Register" : "Log in"}</button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode(isRegisterMode ? "login" : "register");
                    setAuthError("");
                  }}
                >
                  {isRegisterMode ? "Log in" : "Create account"}
                </button>
              </div>
              {authError ? <p>{authError}</p> : null}
            </form>
          </section>
        </div>

        <p className="auth-footer-tagline">Log the truth. Come back stronger.</p>
      </main>
    );
  }

  if (workoutAnalytics) {
    const improvedExercises = workoutAnalytics.exercises.filter(
      (exercise) => exercise.diff > 0
    );
    const worsenedExercises = workoutAnalytics.exercises.filter(
      (exercise) => exercise.diff < 0
    );
    const unchangedExercises = workoutAnalytics.exercises.filter(
      (exercise) => exercise.diff === 0
    );

    return (
      <main className="app-shell workout-summary-shell">
        <section className="top-bar home-top-bar" aria-label="Workout summary header">
          <div>
            <p className="eyebrow">
              Workout complete · {formatHistoryDateTime(workoutAnalytics.completedAt)}
            </p>
            <h1>Results</h1>
          </div>
          <button
            className="logout-button"
            type="button"
            aria-label="Share workout"
            onClick={() => void handleShareWorkout(workoutAnalytics)}
          >
            <Share2 size={20} strokeWidth={2.5} />
          </button>
        </section>
        {shareStatus ? <p className="share-status">{shareStatus}</p> : null}

        <section className="workout-summary-panel">
          <div className="summary-title-row">
            <h2>{workoutAnalytics.workoutSetName}</h2>
            <strong>{formatWorkoutElapsed(workoutAnalytics.durationSeconds)}</strong>
          </div>

          <div className="summary-hero">
            <strong>
              {workoutAnalytics.diff > 0 ? "+" : ""}
              {formatVolume(workoutAnalytics.diff)}
            </strong>
            <span>Volume vs last session</span>
          </div>

          <div className="summary-metric-grid">
            <div>
              <span>Total volume</span>
              <strong>{formatVolume(workoutAnalytics.currentVolume)}</strong>
            </div>
            <div>
              <span>Previous</span>
              <strong>
                {workoutAnalytics.previousVolume > 0
                  ? formatVolume(workoutAnalytics.previousVolume)
                  : "-"}
              </strong>
            </div>
            <div className={workoutAnalytics.diff >= 0 ? "is-up" : "is-down"}>
              <span>Change</span>
              <strong>
                {workoutAnalytics.diff > 0 ? "+" : ""}
                {formatVolume(workoutAnalytics.diff)}
              </strong>
            </div>
            <div>
              <span>Sets</span>
              <strong>
                {workoutAnalytics.currentSets}
                {workoutAnalytics.previousSets > 0
                  ? ` / ${workoutAnalytics.previousSets}`
                  : ""}
              </strong>
            </div>
          </div>

          <div className="summary-verdict">
            <span>Working sets</span>
            <strong>
              {formatWorkingSets(
                workoutAnalytics.currentWorkingSets,
                workoutAnalytics.previousWorkingSets
              )}
            </strong>
          </div>

          <div className="summary-verdict">
            <span>Verdict</span>
            <strong>{workoutAnalytics.verdict}</strong>
          </div>

          <div className="summary-status-grid">
            <div>
              <span>Improved</span>
              <strong>{improvedExercises.length}</strong>
            </div>
            <div>
              <span>Worse</span>
              <strong>{worsenedExercises.length}</strong>
            </div>
            <div>
              <span>Same</span>
              <strong>{unchangedExercises.length}</strong>
            </div>
          </div>

          <div className="exercise-analytics-list">
            {workoutAnalytics.exercises.map((exercise) => (
              <article
                className={`exercise-analytics-card${
                  exercise.diff > 0
                    ? " is-up"
                    : exercise.diff < 0
                      ? " is-down"
                      : ""
                }`}
                key={exercise.name}
              >
                <div>
                  <strong>{exercise.name}</strong>
                  <span>
                    {exercise.currentSets} sets
                    {exercise.previousSets > 0 ? ` · previous ${exercise.previousSets}` : ""}
                    {` · ${exercise.currentWorkingSets} working`}
                  </span>
                  {exercise.strengthGrew ? (
                    <em className="strength-up">Strength up</em>
                  ) : null}
                </div>
                <div>
                  <b>{formatVolume(exercise.currentVolume)}</b>
                  <small>
                    {exercise.diff > 0 ? "+" : ""}
                    {formatVolume(exercise.diff)}
                  </small>
                </div>
                <p>
                  Best weight:{" "}
                  {exercise.currentBestWeight > 0
                    ? `${formatMetricValue(exercise.currentBestWeight)} kg`
                    : "-"}
                  {exercise.previousBestWeight > 0
                    ? ` · previous ${formatMetricValue(exercise.previousBestWeight)} kg`
                    : ""}
                </p>
              </article>
            ))}
          </div>

          {viewedWorkout ? (
            <PastWorkoutActions
              key={viewedWorkout.session.id}
              sets={viewedWorkout.session.sets}
              onSave={savePastWorkoutSets}
              onDelete={deletePastWorkout}
            />
          ) : null}

          <button
            className="summary-continue-button"
            type="button"
            onClick={() => {
              setViewedWorkout(null);
              setWorkoutAnalytics(null);
            }}
          >
            <Check size={23} strokeWidth={3} />
            Continue
          </button>
        </section>
      </main>
    );
  }

  if (selectedGroup) {
    const totalLoggedSets = Object.values(workoutLogs).reduce(
      (total, sets) => total + sets.length,
      0
    );
    const countdownOverlay = countdownStep ? (
      <div className="countdown-overlay" aria-live="assertive">
        <div className="countdown-core">
          <span>{countdownStep === "sauce" ? "ДАВИ СОУС!" : countdownStep}</span>
        </div>
      </div>
    ) : null;

    if (activeWorkoutSet && selectedGroup.id === activeWorkoutGroupId) {
      if (activeExercise) {
        const baselineSets = workoutBaselineSets[activeExercise.id] ?? [];
        const previousSet =
          baselineSets[activeExerciseLogs.length] ?? baselineSets[baselineSets.length - 1];
        const isResting = restRemainingSeconds > 0;
        const hasSupersetPartnerNext =
          activeExercise.supersetGroup != null &&
          nextExercise?.supersetGroup === activeExercise.supersetGroup;
        const firstGroupMember =
          activeExercise.supersetGroup != null && activeWorkoutSet
            ? activeWorkoutSet.exercises.find(
                (exercise) => exercise.supersetGroup === activeExercise.supersetGroup
              )
            : undefined;
        const supersetMembers =
          activeExercise.supersetGroup != null && activeWorkoutSet
            ? activeWorkoutSet.exercises.filter(
                (exercise) => exercise.supersetGroup === activeExercise.supersetGroup
              )
            : [];
        const showSupersetTracker = supersetTrackerEnabled && supersetMembers.length > 1;
        const supersetLetter = showSupersetTracker
          ? String.fromCharCode(
              65 + supersetMembers.findIndex((member) => member.id === activeExercise.id)
            )
          : "";
        const isLastInSupersetRound =
          !hasSupersetPartnerNext &&
          Boolean(firstGroupMember) &&
          firstGroupMember!.id !== activeExercise.id;

        return (
          <main className={workoutShellClassName}>
            <section
              className="top-bar screen-two-header screen-two-header--recorder"
              aria-label="Workout header"
            >
              <button
                className="back-button"
                type="button"
                aria-label="Back to workout exercises"
                onClick={() => setActiveExerciseId(null)}
              >
                <ArrowLeft size={23} strokeWidth={3} />
              </button>
              <div>
                <p className="eyebrow">Record set</p>
                {supersetMembers.length > 1 ? (
                  <>
                    <h1 className="sr-only">{activeExercise.name}</h1>
                    <SupersetCarousel
                      currentId={activeExercise.id}
                      members={supersetMembers}
                    />
                  </>
                ) : (
                  <h1>{activeExercise.name}</h1>
                )}
              </div>
            </section>

            <section className="workout-panel recorder-panel">
              <div className="record-summary">
                <div>
                  <span>Set</span>
                  <strong>{activeExerciseLogs.length + 1}</strong>
                </div>
                <div>
                  <span>Previous</span>
                  <strong>{previousSet ? formatSetResult(previousSet) : "No data"}</strong>
                  {previousSet?.source ? <small>{previousSet.source}</small> : null}
                </div>
              </div>

              {showSupersetTracker ? (
                <SupersetTracker
                  nodes={buildSupersetTracker(
                    supersetMembers,
                    activeExercise.id,
                    activeExerciseLogs.length + 1,
                    workoutLogs,
                    { reps: repValue, weight: weightValue }
                  )}
                />
              ) : hasSupersetPartnerNext ? (
                <p className="superset-hint">
                  Superset · no rest · next {nextExercise!.name}
                </p>
              ) : isLastInSupersetRound ? (
                <p className="superset-hint">
                  Superset · rest, then back to {firstGroupMember!.name}
                </p>
              ) : null}

              <RecordedSetStrip
                letter={supersetLetter}
                onDelete={handleDeleteLoggedSet}
                onSelect={handleSelectLoggedSet}
                selectedId={editingSetId}
                sets={activeExerciseLogs}
              />

              {isResting ? (
                <div className="rest-timer-card" aria-live="polite">
                  <div>
                    <span>Rest</span>
                    <strong>{formatRestTime(restRemainingSeconds)}</strong>
                  </div>
                  <div className="rest-timer-bar" aria-hidden="true">
                    <RestWeld
                      key={restEndsAt}
                      durationSeconds={restDurationSeconds}
                      endsAt={restEndsAt}
                    />
                  </div>
                </div>
              ) : smashCueActive ? (
                <>
                  <div className="rest-timer-card is-welded" aria-hidden="true">
                    <div>
                      <span>Done</span>
                    </div>
                    <div className="rest-timer-bar">
                      <span className="rest-timer-fill" />
                    </div>
                  </div>
                  <div className="smash-cue" aria-live="assertive">
                    <span className="smash-cue-inner">
                      <Zap size={14} strokeWidth={3} aria-hidden="true" />
                      <span>Next set waiting</span>
                    </span>
                  </div>
                </>
              ) : null}

              <div className="set-value-display" aria-label="Current set values">
                <div>
                  <span>Weight</span>
                  <strong>{formatMetricValue(weightValue)}</strong>
                  <small>kg</small>
                </div>
                <b>x</b>
                <div>
                  <span>Reps</span>
                  <strong>{repValue}</strong>
                  <small>reps</small>
                </div>
              </div>

              <div className="weight-step">
                <button
                  type="button"
                  className="weight-step-toggle"
                  aria-expanded={isStepChoiceOpen}
                  onClick={() => setIsStepChoiceOpen((open) => !open)}
                >
                  Step {activeWeightStep} kg
                </button>
                {isStepChoiceOpen ? (
                  <div className="weight-step-choices" role="group" aria-label="Weight step">
                    {weightStepChoices.map((step) => (
                      <button
                        key={step}
                        type="button"
                        aria-pressed={step === activeWeightStep}
                        onClick={() => chooseWeightStep(activeExercise.name, step)}
                      >
                        {step}
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>

              <div className="vertical-picker-grid">
                <WeightPicker
                  key={`${activeExercise.id}-${activeWeightStep}`}
                  onChange={setWeightValue}
                  step={activeWeightStep}
                  used={[
                    ...(workoutBaselineSets[activeExercise.id] ?? []),
                    ...activeExerciseLogs
                  ].map((set) => set.weight)}
                  value={weightValue}
                />
                <VerticalMetricPicker
                  label="Reps"
                  max={30}
                  min={1}
                  onChange={setRepValue}
                  pixelsPerStep={46}
                  step={1}
                  unit="reps"
                  value={repValue}
                />
              </div>

              <div className="recorder-actions">
                <label className="working-set-toggle">
                  <input
                    className="sr-only"
                    type="checkbox"
                    aria-label="Working set"
                    checked={isWorkingSet}
                    onChange={(event) => setWorkingChoice(event.target.checked)}
                  />
                  {isWorkingSet ? (
                    <Flipbook
                      className="flame"
                      columns={5}
                      frames={15}
                      intervalMs={90}
                      rows={3}
                      src={flameAtlas}
                    />
                  ) : (
                    <img className="flame is-out" src={flameStill} alt="" />
                  )}
                  <span aria-hidden="true">{isWorkingSet ? "Working" : "Warm-up"}</span>
                </label>
                <button
                  className="log-set-button"
                  type="button"
                  onClick={logExerciseSet}
                >
                  <Check size={23} strokeWidth={3} />
                  {editingSetId ? "Update set" : "Log set"}
                </button>
                <button
                  className="next-exercise-button"
                  type="button"
                  onClick={goToNextExercise}
                >
                  <ArrowRight size={23} strokeWidth={3} />
                  {nextExercise ? "Next exercise" : "Finish exercise"}
                </button>
              </div>
            </section>
            {countdownOverlay}
          </main>
        );
      }

      const exerciseDisplayLabels = buildExerciseDisplayLabels(
        activeWorkoutSet.exercises
      );
      const allExercisesFinished =
        activeWorkoutSet.exercises.length > 0 &&
        activeWorkoutSet.exercises.every((exercise) =>
          finishedExerciseIds.includes(exercise.id)
        );

      return (
        <main className={workoutShellClassName}>
          <section
            className="top-bar screen-two-header screen-two-header--workout"
            aria-label="Workout header"
          >
            <button
              className="back-button"
              type="button"
              aria-label="Back to training options"
              onClick={handleBackToGroups}
            >
              <ArrowLeft size={23} strokeWidth={3} />
            </button>
            <div>
              <p className="eyebrow is-accent is-live">Live workout</p>
              <h1>{activeWorkoutSet.name}</h1>
            </div>
          </section>

          <section className="workout-panel" aria-labelledby="workout-exercises-title">
            <div className="section-heading">
              <h2 id="workout-exercises-title">Exercises</h2>
              <span>{totalLoggedSets} sets</span>
            </div>

            <div className="workout-exercise-list">
              {activeWorkoutSet.exercises.map((exercise, index) => {
                const exerciseLogs = workoutLogs[exercise.id] ?? [];
                const isFinished = finishedExerciseIds.includes(exercise.id);
                const label = exerciseDisplayLabels[index] ?? String(index + 1);
                const isGroupContinuation =
                  exercise.supersetGroup != null &&
                  activeWorkoutSet.exercises[index - 1]?.supersetGroup ===
                    exercise.supersetGroup;

                return (
                  <button
                    className={`workout-exercise-button${
                      isFinished ? " is-finished" : ""
                    }${exercise.supersetGroup != null ? " is-linked" : ""}${
                      isGroupContinuation ? " is-linked-continuation" : ""
                    }`}
                    key={exercise.id}
                    type="button"
                    onClick={() => openExerciseRecorder(exercise)}
                  >
                    <span className="exercise-index">
                      {isFinished ? <Check size={21} strokeWidth={3} /> : label}
                    </span>
                    <span>
                      <strong>{exercise.name}</strong>
                      <small>
                        {isFinished
                          ? `Finished · ${exerciseLogs.length} sets logged`
                          : exerciseLogs.length > 0
                          ? `${exerciseLogs.length} sets logged`
                          : "Tap to record indicators"}
                      </small>
                    </span>
                  </button>
                );
              })}
            </div>
            <button
              className={`finish-workout-button workout-finish-main${
                allExercisesFinished ? " is-ready" : ""
              }`}
              type="button"
              onClick={finishWorkout}
            >
              {totalLoggedSets > 0 ? (
                <Check size={23} strokeWidth={3} />
              ) : (
                <X size={23} strokeWidth={3} />
              )}
              {totalLoggedSets > 0 ? "Finish workout" : "Cancel workout"}
            </button>
          </section>
          {countdownOverlay}
        </main>
      );
    }

    return (
      <main className={shellClassName}>
        <section
          className="top-bar screen-two-header screen-two-header--options"
          aria-label="App header"
        >
          <button
            className="back-button"
            type="button"
            aria-label="Back to muscle groups"
            onClick={handleBackToGroups}
          >
            <ArrowLeft size={23} strokeWidth={3} />
          </button>
          <div>
            <p className="eyebrow">Training options</p>
            <h1>{selectedGroup.name}</h1>
          </div>
        </section>
        {liveWorkoutBanner}

        <section className="choice-panel" aria-labelledby="workout-options-title">
            <div className="section-heading">
              <h2 id="workout-options-title">Training options</h2>
              <span>{workoutSets.length}</span>
            </div>
            <p className="api-status-line">
              {apiStatus === "online"
                ? `Backend online · ${apiBaseUrl}`
                : apiStatus === "loading"
                ? "Connecting backend..."
                : "Backend offline · local fallback"}
            </p>

          <div className="routine-grid">
            {workoutSets.map((workoutSet) => {
              const isSelected = selectedWorkoutSetId === workoutSet.id;

              return (
                <div
                  className={`routine-card${isSelected ? " is-selected" : ""}`}
                  key={workoutSet.id}
                >
                  <button
                    className="routine-select"
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => {
                      setSelectedWorkoutSetId(workoutSet.id);
                      setStartedWorkoutSetId(null);
                    }}
                  >
                    <span className="routine-copy">
                      <strong>{workoutSet.name}</strong>
                      <span className="routine-meta">
                        <span>{workoutSet.isDefault ? "Default" : "Custom"}</span>
                        <span>{workoutSet.exercises.length} exercises</span>
                        {workoutSet.light ? <span>Light</span> : null}
                        <span>
                          {workoutSet.completedSessions ?? workoutSet.history.length} sessions
                        </span>
                      </span>
                    </span>
                  </button>
                  <div className="routine-actions" aria-label={`${workoutSet.name} actions`}>
                    <button
                      className="edit-option-button"
                      type="button"
                      aria-label={`Edit ${workoutSet.name}`}
                      onClick={() => openEditOptionDialog(workoutSet)}
                    >
                      <Pencil size={20} strokeWidth={2.8} />
                    </button>
                    <button
                      className="delete-option-button"
                      type="button"
                      aria-label={`Delete ${workoutSet.name}`}
                      onClick={() => handleDeleteWorkoutSet(workoutSet)}
                    >
                      <Trash2 size={20} strokeWidth={2.8} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <button
            className="open-option-dialog-button"
            type="button"
            onClick={openCreateOptionDialog}
          >
            <Plus size={22} strokeWidth={3} />
            Create option
          </button>

          {selectedWorkoutSet ? (
            <div
              className="selected-option-backdrop"
              role="presentation"
              onMouseDown={(event) => {
                if (event.target === event.currentTarget) {
                  closeSelectedOptionDialog();
                }
              }}
            >
              <section
                className="selected-option-dialog routine-detail"
                aria-label="Selected training option"
                aria-live="polite"
              >
                <div className="routine-detail-heading">
                  <div>
                    <p className="detail-kicker">Selected option</p>
                    <h2>{selectedWorkoutSet.name}</h2>
                  </div>
                  <button
                    className="dialog-close-button"
                    type="button"
                    aria-label="Close selected option"
                    onClick={closeSelectedOptionDialog}
                  >
                    <X size={20} strokeWidth={3} />
                  </button>
                </div>

                <button
                  className="start-button selected-start-button"
                  type="button"
                  onClick={() => beginWorkout(selectedWorkoutSet.id)}
                >
                  <Play size={20} fill="currentColor" strokeWidth={3} />
                  Start
                </button>

                <div className="history-panel">
                  <div className="history-panel-heading">
                    <div>
                      <h3>History</h3>
                      <p>
                        {selectedBaseSession
                          ? `Latest: ${formatHistoryDateTime(
                              selectedBaseSession.completedAt
                            )}`
                          : "No sessions yet"}
                      </p>
                    </div>
                    <div className="history-actions">
                      <div className="history-mode-tabs" role="tablist">
                        <button
                          className={historyView === "compare" ? "is-active" : ""}
                          type="button"
                          onClick={() => setHistoryView("compare")}
                        >
                          Compare
                        </button>
                        <button
                          className={historyView === "sessions" ? "is-active" : ""}
                          type="button"
                          onClick={() => setHistoryView("sessions")}
                        >
                          Sessions
                        </button>
                      </div>
                      <button
                        className="download-history-button"
                        type="button"
                        disabled={selectedWorkoutHistory.length === 0}
                        onClick={() =>
                          downloadTrainingOptionHistory(
                            selectedWorkoutSet,
                            selectedWorkoutHistory
                          )
                        }
                      >
                        Excel
                      </button>
                    </div>
                  </div>

                  {historyView === "compare" ? (
                    selectedWorkoutHistory.length > 0 || isSelectedWorkoutLive ? (
                      <div className="compare-history-list">
                        {selectedWorkoutSet.exercises.map((exercise) => {
                          const previousSets = getSessionExerciseSets(
                            comparePreviousSession,
                            exercise
                          );
                          const lastSets =
                            isSelectedWorkoutLive
                              ? workoutLogs[exercise.id] ?? []
                              : getSessionExerciseSets(compareLastSession, exercise);
                          const rows = Math.max(
                            previousSets.length,
                            lastSets.length,
                            1
                          );

                          return (
                            <article className="compare-exercise-card" key={exercise.id}>
                              <strong>{exercise.name}</strong>
                              <div className="compare-row compare-row-head">
                                <span>Set</span>
                                <span>Previous</span>
                                <span>Last</span>
                              </div>
                              {Array.from({ length: rows }, (_, index) => {
                                const previousSet = previousSets[index];
                                const lastSet = lastSets[index];

                                return (
                                  <div className="compare-row" key={`${exercise.id}-${index}`}>
                                    <span>{index + 1}</span>
                                    <span>
                                      {previousSet ? formatSetResult(previousSet) : "-"}
                                    </span>
                                    <span>
                                      {lastSet ? formatSetResult(lastSet) : "-"}
                                    </span>
                                  </div>
                                );
                              })}
                            </article>
                          );
                        })}
                      </div>
                    ) : (
                      <p>
                        Finish this option once and the next workout will show
                        set-by-set targets here.
                      </p>
                    )
                  ) : (
                    <div className="session-history-list">
                      {selectedWorkoutHistory.length > 0 ? (
                        selectedWorkoutHistory.map((session) => (
                          <button
                            className="session-history-card"
                            key={session.id}
                            type="button"
                            onClick={() =>
                              viewPastSessionStats(
                                session,
                                selectedWorkoutSet,
                                selectedWorkoutHistory
                              )
                            }
                          >
                            <div className="session-history-topline">
                              <div>
                                <strong>{formatHistoryDateTime(session.completedAt)}</strong>
                                <span>
                                  {session.totalSets} sets ·{" "}
                                  {formatWorkoutElapsed(session.durationSeconds)}
                                </span>
                              </div>
                              <History
                                className="session-history-icon"
                                size={16}
                                strokeWidth={2.5}
                                aria-hidden="true"
                              />
                            </div>
                            <div className="session-exercise-results">
                              {selectedWorkoutSet.exercises.map((exercise) => {
                                const sets = getSessionExerciseSets(session, exercise);
                                if (sets.length === 0) return null;

                                return (
                                  <div key={`${session.id}-${exercise.id}`}>
                                    <span>{exercise.name}</span>
                                    <div>
                                      {sets.map((set) => (
                                        <b key={set.id}>
                                          {set.setNumber}: {formatSetResult(set)}
                                        </b>
                                      ))}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </button>
                        ))
                      ) : (
                        <p>No finished sessions for this option yet.</p>
                      )}
                    </div>
                  )}
                </div>

                {startedWorkoutSetId === selectedWorkoutSet.id ? (
                  <p className="start-status">Workout started. Exercise logging is next.</p>
                ) : null}
              </section>
            </div>
          ) : null}

          {isOptionDialogOpen ? (
            <div
              className="option-dialog-backdrop"
              role="presentation"
              onMouseDown={(event) => {
                if (event.target === event.currentTarget) {
                  closeOptionDialog();
                }
              }}
            >
              <form
                className="option-dialog"
                aria-label={
                  editingWorkoutSetId
                    ? "Edit training option"
                    : "Create training option"
                }
                onSubmit={handleSaveWorkoutSet}
              >
                <div className="option-dialog-heading">
                  <div>
                    <p className="detail-kicker">
                      {editingWorkoutSetId ? "Edit option" : "New option"}
                    </p>
                    <h2>
                      {editingWorkoutSetId
                        ? "Configure exercises"
                        : "Create training option"}
                    </h2>
                  </div>
                  <button
                    className="dialog-close-button"
                    type="button"
                    aria-label="Close training option dialog"
                    onClick={closeOptionDialog}
                  >
                    <X size={20} strokeWidth={3} />
                  </button>
                </div>

                <input
                  aria-label="Training option name"
                  placeholder="Training option name"
                  value={newWorkoutSetName}
                  onChange={(event) => setNewWorkoutSetName(event.target.value)}
                />
                <div className="load-kind" role="group" aria-label="Training load">
                  {[false, true].map((light) => (
                    <button
                      key={String(light)}
                      type="button"
                      aria-pressed={newWorkoutLight === light}
                      onClick={() => setNewWorkoutLight(light)}
                    >
                      {light ? "Light" : "Heavy"}
                    </button>
                  ))}
                </div>
                <div className="exercise-builder">
                  <input
                    aria-label="Exercise name"
                    placeholder="Exercise name"
                    value={newExerciseName}
                    onChange={(event) => setNewExerciseName(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") {
                        event.preventDefault();
                        handleAddExerciseDraft();
                      }
                    }}
                  />
                  <button
                    type="button"
                    aria-label="Add exercise to training option"
                    disabled={!newExerciseName.trim()}
                    onClick={handleAddExerciseDraft}
                  >
                    <Plus size={22} strokeWidth={3} />
                  </button>
                </div>
                {(() => {
                  const suggestions = suggestExercises(
                    knownExercises,
                    newWorkoutExercises.map((exercise) => exercise.name),
                    newExerciseName.split(",").pop() ?? "",
                    selectedGroup?.id
                  );

                  return suggestions.length > 0 ? (
                    <div className="exercise-suggestions">
                      <span>Your exercises</span>
                      <div>
                        {suggestions.map((exercise) => (
                          <button
                            key={exercise.id}
                            type="button"
                            aria-label={`Add existing exercise ${exercise.name}${
                              hasHistory(exercise) ? ", has history" : ""
                            }`}
                            className={hasHistory(exercise) ? "has-history" : undefined}
                            onClick={() => handleAddExistingExercise(exercise.name)}
                          >
                            {hasHistory(exercise) ? <HistoryMark /> : null}
                            {exercise.name}
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : null;
                })()}
                <div className="exercise-draft-list">
                  {newWorkoutExercises.length > 0 ? (
                    newWorkoutExercises.map((exercise) => {
                      const isSelected = selectedDraftNames.includes(exercise.name);
                      const groupLetter = exercise.supersetGroup
                        ? String.fromCharCode(
                            65 +
                              newWorkoutExercises
                                .filter(
                                  (candidate) =>
                                    candidate.supersetGroup === exercise.supersetGroup
                                )
                                .findIndex((candidate) => candidate.name === exercise.name)
                          )
                        : null;

                      return (
                        <span
                          key={exercise.name}
                          className={`exercise-draft-chip${
                            exercise.supersetGroup ? " is-grouped" : ""
                          }${isSelected ? " is-selected" : ""}`}
                        >
                          <button
                            type="button"
                            className="exercise-draft-select"
                            aria-pressed={isSelected}
                            aria-label={`Select ${exercise.name} for superset`}
                            onClick={() => toggleDraftSelection(exercise.name)}
                          >
                            {groupLetter ? <b>{groupLetter}</b> : null}
                            {hasHistory(
                              knownExercises.find(
                                (known) =>
                                  known.name.trim().toLowerCase() ===
                                  exercise.name.trim().toLowerCase()
                              )
                            ) ? (
                              <HistoryMark />
                            ) : null}
                            {exercise.name}
                          </button>
                          {exercise.supersetGroup ? (
                            <button
                              type="button"
                              className="exercise-draft-unlink"
                              aria-label={`Unlink ${exercise.name} from superset`}
                              onClick={() => ungroupExerciseDraft(exercise.name)}
                            >
                              <Unlink2 size={14} strokeWidth={3} />
                            </button>
                          ) : null}
                          <button
                            type="button"
                            className="exercise-draft-remove"
                            aria-label={`Remove ${exercise.name}`}
                            onClick={() => handleRemoveExerciseDraft(exercise.name)}
                          >
                            <X size={16} strokeWidth={3} />
                          </button>
                        </span>
                      );
                    })
                  ) : (
                    <small>Add as many exercises as you need</small>
                  )}
                </div>
                {selectedDraftNames.length >= 2 ? (
                  <button
                    type="button"
                    className="group-superset-button"
                    onClick={groupSelectedAsSuperset}
                  >
                    <Link2 size={16} strokeWidth={3} />
                    Link {selectedDraftNames.length} as superset
                  </button>
                ) : null}
                <button
                  className="create-option-button"
                  type="submit"
                  aria-label="Save training option"
                  disabled={!canCreateWorkoutOption}
                >
                  <Plus size={22} strokeWidth={3} />
                  {editingWorkoutSetId ? "Save option" : "Create option"}
                </button>
              </form>
            </div>
          ) : null}
        </section>
        {countdownOverlay}
      </main>
    );
  }

  if (isProgressOpen) {
    const calendarWeeks = buildCalendarMonthGrid(progressMonthCursor, progressDailyTotals);
    const weekComparison = buildWeekComparison(progressDailyTotals);
    const weeklyWorkingSets = buildWeeklyWorkingSets(progressSessions);
    const trendBuckets = buildTrendBuckets(progressDailyTotals, progressTrendMode);
    const maxDayVolume = Math.max(
      1,
      ...Array.from(progressDailyTotals.values()).map((total) => total.volume)
    );
    const maxTrendVolume = Math.max(1, ...trendBuckets.map((bucket) => bucket.volume));
    const monthLabel = progressMonthCursor.toLocaleDateString([], {
      month: "long",
      year: "numeric"
    });
    const canGoPrevMonth = progressMonthCursor > progressRangeStart;
    const canGoNextMonth = progressMonthCursor < startOfMonth(new Date());
    const chartWidth = 280;
    const chartHeight = 96;
    const chartPoints = trendBuckets.map((bucket, index) => {
      const x =
        trendBuckets.length > 1
          ? (index / (trendBuckets.length - 1)) * chartWidth
          : chartWidth / 2;
      const y = chartHeight - (bucket.volume / maxTrendVolume) * (chartHeight - 16) - 8;
      return { bucket, x, y };
    });
    const chartPath = chartPoints
      .map((point, index) => `${index === 0 ? "M" : "L"}${point.x.toFixed(1)},${point.y.toFixed(1)}`)
      .join(" ");

    return (
      <main className={shellClassName}>
        <section
          className="top-bar screen-two-header screen-two-header--options"
          aria-label="Progress header"
        >
          <button
            className="back-button"
            type="button"
            aria-label="Back to home"
            onClick={closeProgress}
          >
            <ArrowLeft size={23} strokeWidth={3} />
          </button>
          <div>
            <p className="eyebrow">Analytics</p>
            <h1>Progress</h1>
          </div>
        </section>

        <section className="workout-panel progress-panel">
          {isProgressLoading ? (
            <p className="progress-status-line">Loading progress…</p>
          ) : progressError ? (
            <p className="progress-status-line is-error">{progressError}</p>
          ) : progressSessions.length === 0 ? (
            <p className="progress-status-line">
              No workouts logged in the last few months yet — this fills in
              as you train.
            </p>
          ) : (
            <>
              <div className="progress-week-card">
                <div className="progress-week-row">
                  <div>
                    <small>This week</small>
                    <strong>{formatVolume(weekComparison.currentVolume)}</strong>
                    <span>
                      {weekComparison.currentCount} workout
                      {weekComparison.currentCount === 1 ? "" : "s"}
                    </span>
                  </div>
                  <div>
                    <small>Last week</small>
                    <strong>{formatVolume(weekComparison.previousVolume)}</strong>
                    <span>
                      {weekComparison.previousCount} workout
                      {weekComparison.previousCount === 1 ? "" : "s"}
                    </span>
                  </div>
                </div>
                <p className="progress-verdict">{weekComparison.verdict}</p>
                {weeklyWorkingSets.length > 0 ? (
                  <ul className="progress-working-sets" aria-label="Working sets this week">
                    <li className="progress-working-sets-title">Working sets · this week</li>
                    {weeklyWorkingSets.map((group) => (
                      <li key={group.muscleGroupId}>
                        <span>{group.name}</span>
                        <strong>{formatWorkingSets(group.current, group.previous)}</strong>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>

              <div className="progress-calendar">
                <div className="progress-calendar-nav">
                  <button
                    type="button"
                    aria-label="Previous month"
                    disabled={!canGoPrevMonth}
                    onClick={() => changeProgressMonth(-1)}
                  >
                    <ChevronLeft size={18} strokeWidth={3} />
                  </button>
                  <strong>{monthLabel}</strong>
                  <button
                    type="button"
                    aria-label="Next month"
                    disabled={!canGoNextMonth}
                    onClick={() => changeProgressMonth(1)}
                  >
                    <ChevronRight size={18} strokeWidth={3} />
                  </button>
                </div>
                <div className="progress-calendar-weekday-row">
                  {["M", "T", "W", "T", "F", "S", "S"].map((label, index) => (
                    <span key={`weekday-${index}`}>{label}</span>
                  ))}
                  <span className="progress-calendar-week-label">Wk</span>
                </div>
                {calendarWeeks.map((week) => (
                  <div className="progress-calendar-row" key={week.days[0].dateKey}>
                    {week.days.map((day) => (
                      <button
                        key={day.dateKey}
                        type="button"
                        className={`progress-calendar-cell${
                          day.inMonth ? "" : " is-outside"
                        }${day.isToday ? " is-today" : ""}`}
                        style={
                          day.count > 0
                            ? {
                                backgroundColor: `rgba(199, 255, 53, ${(
                                  0.16 +
                                  0.68 * (day.volume / maxDayVolume)
                                ).toFixed(2)})`
                              }
                            : undefined
                        }
                        disabled={day.count === 0}
                        onClick={() => {
                          setProgressSelectedDay(day);
                          setProgressSessionMessage("");
                        }}
                      >
                        {day.date.getDate()}
                      </button>
                    ))}
                    <span className="progress-calendar-week-total">
                      {week.totalCount}
                    </span>
                  </div>
                ))}
              </div>

              {progressSelectedDay ? (
                <div className="progress-day-popover" role="dialog" aria-label="Day summary">
                  <button
                    className="progress-day-popover-close"
                    type="button"
                    aria-label="Close"
                    onClick={() => setProgressSelectedDay(null)}
                  >
                    <X size={16} strokeWidth={3} />
                  </button>
                  <strong>{formatHistoryDate(progressSelectedDay.date.toISOString())}</strong>
                  <span>
                    {progressSelectedDay.count} workout
                    {progressSelectedDay.count === 1 ? "" : "s"} ·{" "}
                    {formatVolume(progressSelectedDay.volume)}
                  </span>
                  <ul className="progress-day-sessions">
                    {progressSessions
                      .filter(
                        (session) =>
                          localDateKey(session.completedAt) === progressSelectedDay.dateKey
                      )
                      .sort((a, b) => a.completedAt.localeCompare(b.completedAt))
                      .map((session) => (
                        <li key={session.id}>
                          <button
                            type="button"
                            aria-label={`Open results: ${session.muscleGroupName} ${session.workoutSetName}`}
                            onClick={() => void openProgressSessionStats(session)}
                          >
                            <span className="progress-day-session-main">
                              <b>{session.muscleGroupName || "Workout"}</b>
                              <small>{session.workoutSetName}</small>
                            </span>
                            <span className="progress-day-session-stats">
                              {session.totalSets} sets
                              {session.workingSets === undefined
                                ? ""
                                : ` · ${session.workingSets} working`}{" "}
                              · {formatVolume(session.totalVolume)}
                            </span>
                            <ChevronRight size={16} strokeWidth={3} aria-hidden="true" />
                          </button>
                        </li>
                      ))}
                  </ul>
                  {progressSessionMessage ? (
                    <p className="progress-day-message">{progressSessionMessage}</p>
                  ) : null}
                </div>
              ) : null}

              <div className="progress-trend">
                <div className="progress-trend-header">
                  <h2>Trend</h2>
                  <div className="progress-trend-tabs" role="tablist">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={progressTrendMode === "month"}
                      onClick={() => setProgressTrendMode("month")}
                    >
                      Month
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={progressTrendMode === "quarter"}
                      onClick={() => setProgressTrendMode("quarter")}
                    >
                      Quarter
                    </button>
                  </div>
                </div>
                <svg
                  className="progress-trend-chart"
                  viewBox={`0 0 ${chartWidth} ${chartHeight}`}
                  preserveAspectRatio="none"
                >
                  <path d={chartPath} fill="none" />
                  {chartPoints.map((point) => (
                    <circle key={point.bucket.label} cx={point.x} cy={point.y} r={3} />
                  ))}
                </svg>
                <div className="progress-trend-labels">
                  {trendBuckets.map((bucket, index) => {
                    const previousVolume =
                      index > 0 ? trendBuckets[index - 1].volume : null;
                    const diff =
                      previousVolume === null ? null : bucket.volume - previousVolume;

                    return (
                      <span
                        className={`progress-trend-label${
                          diff === null ? "" : diff > 0 ? " is-up" : diff < 0 ? " is-down" : ""
                        }`}
                        key={bucket.label}
                      >
                        <strong>{formatMetricValue(bucket.volume)}</strong>
                        {diff === null ? null : (
                          <small>
                            ({diff > 0 ? "+" : ""}
                            {formatMetricValue(diff)})
                          </small>
                        )}
                        <em>{bucket.label}</em>
                      </span>
                    );
                  })}
                </div>
              </div>
            </>
          )}
        </section>
      </main>
    );
  }

  if (isSettingsOpen) {
    return (
      <main className={shellClassName}>
        <section
          className="top-bar screen-two-header screen-two-header--options"
          aria-label="Settings header"
        >
          <button
            className="back-button"
            type="button"
            aria-label="Back to home"
            onClick={() => setIsSettingsOpen(false)}
          >
            <ArrowLeft size={23} strokeWidth={3} />
          </button>
          <div>
            <p className="eyebrow">Configs</p>
            <h1>Settings</h1>
          </div>
        </section>

        <section className="workout-panel settings-panel">
          <div className="settings-row">
            <div>
              <strong>Superset round tracker</strong>
              <small>Off brings back the old look</small>
            </div>
            <button
              className="settings-toggle"
              type="button"
              role="switch"
              aria-checked={supersetTrackerEnabled}
              aria-label="Superset round tracker"
              onClick={toggleSupersetTrackerEnabled}
            />
          </div>

          <div className="settings-row">
            <div>
              <strong>Rest timer</strong>
              <small>Countdown between sets</small>
            </div>
            <button
              className="settings-toggle"
              type="button"
              role="switch"
              aria-checked={restTimerEnabled}
              aria-label="Rest timer"
              onClick={toggleRestTimerEnabled}
            />
          </div>

          <div className="settings-row">
            <div>
              <strong>Rest duration</strong>
              <small>Time between sets</small>
            </div>
            <div
              className={`settings-stepper${
                restTimerEnabled ? "" : " is-disabled"
              }`}
            >
              <button
                type="button"
                aria-label="Decrease rest duration"
                disabled={
                  !restTimerEnabled ||
                  restDurationSeconds <= minRestDurationSeconds
                }
                onClick={() =>
                  adjustRestDurationSeconds(-restDurationStepSeconds)
                }
              >
                <Minus size={16} strokeWidth={3} />
              </button>
              <span>{formatRestTime(restDurationSeconds)}</span>
              <button
                type="button"
                aria-label="Increase rest duration"
                disabled={
                  !restTimerEnabled ||
                  restDurationSeconds >= maxRestDurationSeconds
                }
                onClick={() =>
                  adjustRestDurationSeconds(restDurationStepSeconds)
                }
              >
                <Plus size={16} strokeWidth={3} />
              </button>
            </div>
          </div>

          <div className="settings-signal">
            <strong>Rest signal</strong>
            <small>Plays when it is time for the next set</small>
            <div role="group" aria-label="Rest signal">
              {[
                ...restSignals,
                ...ownSounds.map(({ name, title }) => ({
                  id: `own:${name}`,
                  label: title?.trim() || name
                }))
              ].map(({ id, label }) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={restSignal === id}
                  onClick={() => chooseRestSignal(id)}
                >
                  {label}
                </button>
              ))}
            </div>
            {ownSounds
              .filter(({ name }) => restSignal === `own:${name}`)
              .map(({ name, title }) => (
                <input
                  key={name}
                  type="text"
                  aria-label="Sound name"
                  className="signal-name"
                  maxLength={40}
                  placeholder={name}
                  value={title ?? ""}
                  onChange={(event) => renameOwnSound(name, event.target.value)}
                />
              ))}
            <label>
              Pick my own files
              <input
                type="file"
                multiple
                accept="audio/*"
                onChange={(event) => {
                  void handleOwnSoundFiles(Array.from(event.target.files ?? []));
                  event.target.value = "";
                }}
              />
            </label>
            {ownSounds.length > 0 ? (
              <button type="button" onClick={removeOwnSounds}>
                Remove my sounds
              </button>
            ) : null}
            {restSignalMessage ? <small role="status">{restSignalMessage}</small> : null}
          </div>

          <div className="settings-row">
            <div>
              <strong>Set increment</strong>
              <small>Weight added after each set</small>
            </div>
            <div className="settings-stepper">
              <button
                type="button"
                aria-label="Decrease set increment"
                disabled={weightIncrementStep <= minWeightIncrementStep}
                onClick={() =>
                  adjustWeightIncrementStep(-weightIncrementStepAmount)
                }
              >
                <Minus size={16} strokeWidth={3} />
              </button>
              <span>{formatMetricValue(weightIncrementStep)} kg</span>
              <button
                type="button"
                aria-label="Increase set increment"
                disabled={weightIncrementStep >= maxWeightIncrementStep}
                onClick={() =>
                  adjustWeightIncrementStep(weightIncrementStepAmount)
                }
              >
                <Plus size={16} strokeWidth={3} />
              </button>
            </div>
          </div>

          <div className="settings-exercises">
            <strong>Exercises</strong>
            <small>Add an exercise to reuse in any training option</small>
            <div className="settings-exercise-form">
              <input
                aria-label="New exercise name"
                placeholder="Exercise name"
                value={settingsExerciseName}
                onChange={(event) => {
                  setSettingsExerciseName(event.target.value);
                  setSettingsExerciseMessage("");
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    void handleCreateExerciseFromSettings();
                  }
                }}
              />
              <button
                type="button"
                aria-label="Add exercise"
                disabled={!settingsExerciseName.trim()}
                onClick={() => void handleCreateExerciseFromSettings()}
              >
                <Plus size={18} strokeWidth={3} />
              </button>
            </div>
            {settingsExerciseMessage ? (
              <p className="settings-exercise-message">{settingsExerciseMessage}</p>
            ) : null}
            {knownExercises.length > 0 ? (
              <ul className="settings-exercise-list" aria-label="Your exercises">
                {knownExercises.map((exercise) => (
                  <li key={exercise.id}>{exercise.name}</li>
                ))}
              </ul>
            ) : null}
          </div>

          <button
            className="settings-logout-button"
            type="button"
            onClick={handleLogout}
          >
            <LogOut size={18} strokeWidth={3} />
            Log out
          </button>
        </section>
      </main>
    );
  }

  return (
    <main className={shellClassName}>
      <section className="top-bar home-top-bar" aria-label="App header">
        <div>
          <p className="eyebrow is-accent">
            Pelsmasher · <span className="home-identity">{authUser.username || authUser.email}</span>
          </p>
          <h1>Choose workout</h1>
        </div>
        <div className="home-top-bar-actions">
          <button
            className="settings-button"
            type="button"
            aria-label="Open progress"
            onClick={openProgress}
          >
            <CalendarDays size={22} strokeWidth={3} />
          </button>
          <button
            className="settings-button"
            type="button"
            aria-label="Open settings"
            onClick={openSettings}
          >
            <Settings size={22} strokeWidth={3} />
          </button>
        </div>
      </section>

      {liveWorkoutBanner}

      <section className="choice-panel" aria-labelledby="muscle-groups-title">
        <div className="section-heading">
          <h2 id="muscle-groups-title">Muscle groups</h2>
          <span>{muscleGroups.length}</span>
        </div>
        <p className="api-status-line">
          {apiStatus === "online"
            ? `Backend online · ${apiBaseUrl}`
            : apiStatus === "loading"
            ? "Connecting backend..."
            : "Backend offline · local fallback"}
          {apiError && apiStatus !== "online" ? ` · ${apiError}` : ""}
        </p>

        <div className="muscle-grid">
          {muscleGroups.map((group) => {
            const { id, name, imageSrc } = group;

            return (
              <div className="muscle-card-shell" key={id}>
                <button
                  className="muscle-card"
                  type="button"
                  aria-label={`Choose ${name}`}
                  onClick={() => {
                    setSelectedGroupId(id);
                    setSelectedWorkoutSetId(null);
                  }}
                >
                  {imageSrc ? (
                    <img alt="" className="muscle-art custom-photo" src={imageSrc} />
                  ) : group.muscleKey !== "custom" ? (
                    <img
                      alt=""
                      className="muscle-art custom-photo"
                      src={`${import.meta.env.BASE_URL}assets/muscles/${group.muscleKey}.png`}
                    />
                  ) : (
                    <div className="muscle-art-placeholder" aria-hidden="true" />
                  )}
                  <strong>{name}</strong>
                </button>
                <button
                  className="muscle-menu-button"
                  type="button"
                  aria-label={`${name} options`}
                  aria-expanded={openMuscleMenuId === id}
                  onClick={() =>
                    setOpenMuscleMenuId((openId) => (openId === id ? null : id))
                  }
                >
                  <MoreVertical size={19} strokeWidth={3} />
                </button>
                {openMuscleMenuId === id ? (
                  <div className="muscle-card-menu">
                    <button type="button" onClick={() => openEditMuscleGroupDialog(group)}>
                      <Pencil size={16} strokeWidth={3} />
                      Edit
                    </button>
                    <button type="button" onClick={() => handleDeleteMuscleGroup(group)}>
                      <Trash2 size={16} strokeWidth={3} />
                      Delete
                    </button>
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>

        <form className="add-group-form" onSubmit={handleAddGroup}>
          <input
            aria-label="Add muscle group"
            placeholder="Add muscle group"
            value={newGroupName}
            onChange={(event) => setNewGroupName(event.target.value)}
          />
          <label className="photo-picker" aria-label="Add muscle group photo">
            <ImagePlus size={22} strokeWidth={3} />
            <input
              accept="image/*"
              key={photoInputKey}
              onChange={handleImageChange}
              type="file"
            />
          </label>
          <button
            type="submit"
            aria-label="Add muscle group"
            disabled={!newGroupName.trim()}
          >
            <Plus size={22} strokeWidth={3} />
          </button>
          <div className="add-group-meta">
            {newGroupImageSrc ? (
              <img alt="" className="photo-preview" src={newGroupImageSrc} />
            ) : (
              <span className="photo-placeholder">Photo optional</span>
            )}
            <span>{photoError || newGroupImageName || "Auto style fallback"}</span>
          </div>
        </form>

        {editingMuscleGroup ? (
          <div
            className="option-dialog-backdrop"
            role="presentation"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget) {
                closeEditMuscleGroupDialog();
              }
            }}
          >
            <form
              className="option-dialog muscle-edit-dialog"
              aria-label="Edit muscle group"
              onSubmit={handleSaveMuscleGroup}
            >
              <div className="option-dialog-heading">
                <div>
                  <p className="detail-kicker">Muscle card</p>
                  <h2>Edit muscle group</h2>
                </div>
                <button
                  className="dialog-close-button"
                  type="button"
                  aria-label="Close muscle group editor"
                  onClick={closeEditMuscleGroupDialog}
                >
                  <X size={20} strokeWidth={3} />
                </button>
              </div>

              <input
                aria-label="Muscle group name"
                placeholder="Muscle group name"
                value={editGroupName}
                onChange={(event) => setEditGroupName(event.target.value)}
              />

              <div className="muscle-edit-preview">
                {editGroupImageSrc ? (
                  <img alt="" src={editGroupImageSrc} />
                ) : (
                  <div className="routine-art-placeholder" aria-hidden="true" />
                )}
                <label className="photo-picker" aria-label="Change muscle group photo">
                  <ImagePlus size={22} strokeWidth={3} />
                  <input
                    accept="image/*"
                    key={editPhotoInputKey}
                    onChange={handleEditImageChange}
                    type="file"
                  />
                </label>
              </div>
              <div className="add-group-meta">
                <span className="photo-placeholder">Photo</span>
                <span>{editPhotoError || editGroupImageName || "Current style"}</span>
              </div>

              <button
                className="create-option-button"
                type="submit"
                aria-label="Save muscle group"
                disabled={!editGroupName.trim()}
              >
                <Check size={22} strokeWidth={3} />
                Save muscle group
              </button>
            </form>
          </div>
        ) : null}
      </section>
    </main>
  );
}

export default App;
