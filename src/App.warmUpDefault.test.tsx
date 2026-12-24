import { fireEvent, render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import App from "./App";

const user = { email: "test@example.com", id: "user-1", username: "ironmike" };

test("the first two sets are offered as warm-ups, a hand choice applies to one set", async () => {
  window.localStorage.clear();
  window.localStorage.setItem("pelsmasher.authToken", "token");
  window.localStorage.setItem("pelsmasher.authUser", JSON.stringify(user));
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
      new Response(
        JSON.stringify(
          input.toString().endsWith("/muscle-groups")
            ? [{ id: "group-1", muscleKey: "CHEST", name: "Chest", preset: true }]
            : []
        ),
        { headers: { "Content-Type": "application/json" } }
      )
    )
  );

  render(<App />);
  fireEvent.click(await screen.findByText("Bench press"));
  const working = () => screen.getByRole("checkbox", { name: "Working set" }) as HTMLInputElement;
  const log = () => fireEvent.click(screen.getByRole("button", { name: "Log set" }));

  expect(working().checked).toBe(false);
  fireEvent.click(working());
  expect(working().checked).toBe(true);
  log();
  expect(working().checked).toBe(false);
  log();
  expect(working().checked).toBe(true);
  log();

  const logs = JSON.parse(window.localStorage.getItem("pelsmasher.activeWorkout")!).logs.e1;
  expect(logs.map((set: { working: boolean }) => set.working)).toEqual([true, false, true]);
});
