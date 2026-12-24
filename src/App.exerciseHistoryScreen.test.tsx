import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import App from "./App";

test("a new option shows the sets logged in another one as Previous", async () => {
  window.localStorage.setItem("pelsmasher.authToken", "token");
  window.localStorage.setItem(
    "pelsmasher.authUser",
    JSON.stringify({ email: "test@example.com", id: "user-1", username: "ironmike" })
  );
  const lastSet = {
    exerciseId: "bench",
    exerciseName: "Bench Press",
    id: "s1",
    performedAt: "2026-12-18T10:00:00Z",
    reps: 8,
    setNumber: 1,
    volume: 660,
    weight: 82.5
  };
  const responses: Record<string, unknown> = {
    "/muscle-groups": [{ id: "g1", muscleKey: "CHEST", name: "Chest", preset: true }],
    "/muscle-groups/g1/training-options": [
      {
        completedSessions: 0,
        exercises: [{ id: "bench", name: "Bench Press" }],
        id: "b",
        muscleGroupId: "g1",
        name: "Week B"
      }
    ],
    "/exercises": [
      {
        id: "bench",
        lastHeavy: {
          completedAt: "2026-12-18T10:00:00Z",
          sets: [lastSet],
          workoutSetName: "Week A"
        },
        name: "Bench Press"
      }
    ]
  };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const path = input.toString().split("/api")[1];
      return new Response(JSON.stringify(responses[path] ?? []), {
        headers: { "Content-Type": "application/json" }
      });
    })
  );

  render(<App />);
  // Local preset groups show first; wait for the server's before tapping one.
  await waitFor(() => expect(screen.queryByText("Connecting backend...")).toBeNull());
  fireEvent.click(screen.getByText("Chest"));
  fireEvent.click(await screen.findByText("Week B"));
  fireEvent.click(await screen.findByRole("button", { name: "Start" }));
  fireEvent.click(await screen.findByText("Bench Press", {}, { timeout: 5000 }));

  expect(await screen.findByText("Week A · 18 Dec")).toBeTruthy();
}, 10000);

test("fills Previous for a workout that was started without it", async () => {
  window.localStorage.clear();
  window.localStorage.setItem("pelsmasher.authToken", "token");
  window.localStorage.setItem(
    "pelsmasher.authUser",
    JSON.stringify({ email: "test@example.com", id: "user-1", username: "ironmike" })
  );
  window.localStorage.setItem(
    "pelsmasher.activeWorkout",
    JSON.stringify({
      baselineSets: {},
      finishedExerciseIds: [],
      groupId: "g1",
      logs: {},
      startedAt: Date.now() - 60000,
      userId: "user-1",
      workoutSet: {
        completedSessions: 0,
        exercises: [{ history: [], id: "bench", name: "Bench Press" }],
        id: "b",
        name: "Week B"
      }
    })
  );
  const exercises = [
    {
      id: "bench",
      lastHeavy: {
        completedAt: "2026-12-18T10:00:00Z",
        sets: [{ id: "s1", performedAt: "2026-12-18T10:00:00Z", reps: 8, weight: 82.5 }],
        workoutSetName: "Week A"
      },
      name: "Bench Press"
    }
  ];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const path = input.toString().split("/api")[1];
      const body =
        path === "/exercises"
          ? exercises
          : path === "/muscle-groups"
            ? [{ id: "g1", muscleKey: "CHEST", name: "Chest", preset: true }]
            : [];
      return new Response(JSON.stringify(body), {
        headers: { "Content-Type": "application/json" }
      });
    })
  );

  render(<App />);
  fireEvent.click(await screen.findByText("Bench Press"));

  expect(await screen.findByText("Week A · 18 Dec")).toBeTruthy();
});

test("the step chosen for an exercise is remembered and sent to the server", async () => {
  window.localStorage.clear();
  window.localStorage.setItem("pelsmasher.authToken", "token");
  window.localStorage.setItem(
    "pelsmasher.authUser",
    JSON.stringify({ email: "test@example.com", id: "user-1", username: "ironmike" })
  );
  window.localStorage.setItem(
    "pelsmasher.activeWorkout",
    JSON.stringify({
      baselineSets: {},
      finishedExerciseIds: [],
      groupId: "g1",
      logs: {},
      startedAt: Date.now() - 60000,
      userId: "user-1",
      workoutSet: {
        completedSessions: 0,
        exercises: [{ history: [], id: "bench", name: "Bench Press" }],
        id: "b",
        name: "Week B"
      }
    })
  );
  const exercises = [
    {
      id: "bench",
      lastHeavy: {
        completedAt: "2026-12-18T10:00:00Z",
        sets: [{ id: "s1", performedAt: "2026-12-18T10:00:00Z", reps: 8, weight: 82.5 }],
        workoutSetName: "Week A"
      },
      name: "Bench Press"
    }
  ];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const path = input.toString().split("/api")[1];
      const body =
        path === "/exercises"
          ? exercises
          : path === "/muscle-groups"
            ? [{ id: "g1", muscleKey: "CHEST", name: "Chest", preset: true }]
            : [];
      return new Response(JSON.stringify(body), {
        headers: { "Content-Type": "application/json" }
      });
    })
  );

  const first = render(<App />);
  fireEvent.click(await screen.findByText("Bench Press"));
  await screen.findByText("Week A · 18 Dec");
  fireEvent.click(screen.getByRole("button", { name: "Step 2.5 kg" }));
  fireEvent.click(screen.getByRole("button", { name: "25" }));

  await waitFor(() =>
    expect(fetch).toHaveBeenCalledWith(
      expect.stringContaining("/exercises/bench"),
      expect.objectContaining({ body: '{"weightStep":25}', method: "PATCH" })
    )
  );
  first.unmount();

  render(<App />);
  fireEvent.click(await screen.findByText("Bench Press"));
  expect(await screen.findByRole("button", { name: "Step 25 kg" })).toBeTruthy();
});
