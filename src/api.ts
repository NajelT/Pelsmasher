const apiBaseUrl =
  (import.meta.env.VITE_API_BASE_URL as string | undefined) ??
  "http://127.0.0.1:8080/api";
const authTokenStorageKey = "pelsmasher.authToken";

export type ApiMuscleKey =
  | "CHEST"
  | "BACK"
  | "SHOULDERS"
  | "BICEPS"
  | "TRICEPS"
  | "FOREARMS"
  | "LEGS"
  | "CALVES"
  | "ABS"
  | "GLUTES"
  | "CUSTOM";

export type ApiMuscleGroup = {
  id: string;
  imageSrc?: string;
  muscleKey: ApiMuscleKey;
  name: string;
  preset: boolean;
};

export type ApiExercise = {
  id: string;
  name: string;
  supersetGroup?: number | null;
  lastHeavy?: ApiLastPerformance | null;
  lastLight?: ApiLastPerformance | null;
  muscleGroupIds?: string[];
  weightStep?: number | null;
};

export type ApiLastPerformance = {
  completedAt: string;
  sets: ApiLoggedSet[];
  workoutSetName: string;
};

export type ApiTrainingOption = {
  completedSessions: number;
  defaultOption: boolean;
  exercises: ApiExercise[];
  id: string;
  light?: boolean;
  muscleGroupId: string;
  name: string;
};

export type ApiLoggedSet = {
  exerciseId: string;
  exerciseName: string;
  id: string;
  performedAt: string;
  reps: number;
  setNumber: number;
  volume: number;
  weight: number;
  // Absent means a working set; only warm-ups are false.
  working?: boolean;
};

export type ApiWorkoutSession = {
  completedAt: string;
  durationSeconds: number;
  id: string;
  light?: boolean;
  muscleGroupId: string;
  sets: ApiLoggedSet[];
  startedAt: string;
  totalSets: number;
  totalVolume: number;
  workoutSetId: string;
  workoutSetName: string;
};

export type ApiWorkoutAnalyticsExercise = {
  currentBestWeight: number;
  currentSets: number;
  currentVolume: number;
  diff: number;
  currentWorkingSets: number;
  name: string;
  previousBestWeight: number;
  previousSets: number;
  previousVolume: number;
  previousWorkingSets: number;
  strengthGrew: boolean;
};

export type ApiWorkoutAnalytics = {
  completedAt: string;
  currentSets: number;
  currentVolume: number;
  currentWorkingSets: number;
  diff: number;
  durationSeconds: number;
  exercises: ApiWorkoutAnalyticsExercise[];
  previousSets: number;
  previousVolume: number;
  previousWorkingSets: number;
  verdict: string;
  workoutSetName: string;
};

export type ApiCompleteWorkoutResponse = {
  analytics: ApiWorkoutAnalytics;
  session: ApiWorkoutSession;
};

export type ApiWorkoutSessionSummary = {
  completedAt: string;
  id: string;
  muscleGroupId: string;
  muscleGroupName: string;
  totalSets: number;
  totalVolume: number;
  workoutSetId: string;
  workoutSetName: string;
  workingSets?: number;
};

export type ApiAuthUser = {
  email: string;
  id: string;
  username: string;
};

export type ApiAuthResponse = {
  token: string;
  user: ApiAuthUser;
};

export type CreateMuscleGroupPayload = {
  imageSrc?: string;
  muscleKey: ApiMuscleKey;
  name: string;
};

export type UpdateMuscleGroupPayload = Partial<CreateMuscleGroupPayload>;

export type SaveTrainingOptionPayload = {
  exercises: Array<{ name: string; supersetGroup?: number | null }>;
  muscleGroupId: string;
  name: string;
};

export type UpdateTrainingOptionPayload = Partial<
  Pick<SaveTrainingOptionPayload, "exercises" | "name">
>;

export const sessionExpiredEvent = "pelsmasher:session-expired";

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const token = getAuthToken();
  const response = await fetch(`${apiBaseUrl}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers
    }
  });

  if (!response.ok) {
    // Compare with the current token so a late reply to an old request
    // cannot sign out a session that was created after it.
    if (response.status === 401 && token && token === getAuthToken()) {
      clearAuthToken();
      window.dispatchEvent(new Event(sessionExpiredEvent));
    }

    const detail = await response.text();
    let parsedError = "";

    try {
      const parsed = JSON.parse(detail) as { error?: string };
      parsedError = parsed.error ?? "";
    } catch {
      parsedError = "";
    }

    // A 5xx without our JSON is the web server's HTML page: not something to show.
    const fallback =
      response.status >= 500
        ? "Server unavailable"
        : detail || `API request failed: ${response.status}`;
    throw new Error(parsedError || fallback);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}

export function getAuthToken() {
  return window.localStorage.getItem(authTokenStorageKey);
}

export function saveAuthToken(token: string) {
  window.localStorage.setItem(authTokenStorageKey, token);
}

export function clearAuthToken() {
  window.localStorage.removeItem(authTokenStorageKey);
}

export { apiBaseUrl };
