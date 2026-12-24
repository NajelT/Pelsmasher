import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";
import App, {
  queuePendingWorkout,
  readPendingWorkouts,
  removePendingWorkout,
  type CompletedWorkoutPayload
} from "./App";

const user = { email: "test@example.com", id: "user-1", username: "ironmike" };

function workout(id: string): CompletedWorkoutPayload {
  return {
    completedAt: "2026-12-24T10:30:00.000Z",
    durationSeconds: 1800,
    exerciseResults: [
      {
        exerciseId: "e1",
        exerciseName: "Bench press",
        sets: [{ exerciseId: "e1", id: `${id}-1`, performedAt: "2026-12-24T10:10:00.000Z", reps: 8, weight: 80 }]
      }
    ],
    id,
    muscleGroupId: "chest",
    startedAt: "2026-12-24T10:00:00.000Z",
    totalSets: 1,
    workoutSetId: "option-1",
    workoutSetName: "Push"
  };
}

describe("workout persistence", () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.restoreAllMocks();
  });

  test("keeps every unsent workout, not only the last one", () => {
    queuePendingWorkout(workout("a"), user.id);
    queuePendingWorkout(workout("b"), user.id);
    expect(readPendingWorkouts().map((entry) => entry.workout.id)).toEqual(["a", "b"]);

    removePendingWorkout("a");
    expect(readPendingWorkouts().map((entry) => entry.workout.id)).toEqual(["b"]);
  });

  test("picks up the single workout stored by the previous version", () => {
    window.localStorage.setItem(
      "pelsmasher.lastCompletedWorkout",
      JSON.stringify(workout("old"))
    );

    expect(readPendingWorkouts().map((entry) => entry.workout.id)).toEqual(["old"]);
  });

  test("drops a queued workout without sets instead of sending it", async () => {
    signIn();
    queuePendingWorkout({ ...workout("empty"), exerciseResults: [], totalSets: 0 }, user.id);
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => json([]));
    vi.stubGlobal("fetch", fetchMock);

    render(<App />);

    await waitFor(() => expect(readPendingWorkouts()).toEqual([]));
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === "POST")).toBe(false);
  });

  test("sends all queued workouts and keeps the rejected one", async () => {
    signIn();
    queuePendingWorkout(workout("bad"), user.id);
    queuePendingWorkout(workout("good"), user.id);
    queuePendingWorkout(workout("someone-else"), "user-2");
    const sent: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        if (!input.toString().endsWith("/workout-sessions")) return json([]);

        const id = JSON.parse(init?.body as string).id;
        sent.push(id);
        return id === "bad" ? json({ error: "nope" }, 404) : json({});
      })
    );

    render(<App />);

    await waitFor(() => {
      expect(readPendingWorkouts().map((entry) => entry.workout.id)).toEqual([
        "bad",
        "someone-else"
      ]);
    });
    expect(sent).toEqual(["bad", "good"]);
  });

  test("brings an unfinished workout back after a reload", async () => {
    signIn();
    window.localStorage.setItem(
      "pelsmasher.activeWorkout",
      JSON.stringify({
        baselineSets: {},
        finishedExerciseIds: [],
        groupId: "group-1",
        logs: {},
        startedAt: Date.now() - 60000,
        userId: user.id,
        workoutSet: {
          completedSessions: 0,
          exercises: [{ history: [], id: "e1", name: "Bench press" }],
          id: "option-1",
          name: "Push"
        }
      })
    );
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) =>
        input.toString().endsWith("/muscle-groups")
          ? json([{ id: "group-1", muscleKey: "CHEST", name: "Chest", preset: true }])
          : json([])
      )
    );

    render(<App />);

    expect(await screen.findByText("Bench press")).toBeTruthy();
  });

  test("brings an unfinished workout back after signing in again", async () => {
    window.localStorage.setItem("pelsmasher.activeWorkout", activeDraft());
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) =>
        input.toString().endsWith("/auth/login")
          ? json({ token: "new-token", user })
          : json([])
      )
    );

    render(<App />);
    fireEvent.change(screen.getByLabelText("Email"), {
      target: { value: user.email }
    });
    fireEvent.submit(screen.getByLabelText("Email").closest("form")!);

    expect(
      await screen.findByLabelText("Return to active workout Push")
    ).toBeTruthy();
  });
});

function activeDraft() {
  return JSON.stringify({
    baselineSets: {},
    finishedExerciseIds: [],
    groupId: "chest",
    logs: {},
    startedAt: Date.now() - 60000,
    userId: user.id,
    workoutSet: {
      completedSessions: 0,
      exercises: [{ history: [], id: "e1", name: "Bench press" }],
      id: "option-1",
      name: "Push"
    }
  });
}

function signIn() {
  window.localStorage.setItem("pelsmasher.authToken", "token");
  window.localStorage.setItem("pelsmasher.authUser", JSON.stringify(user));
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    headers: { "Content-Type": "application/json" },
    status
  });
}
