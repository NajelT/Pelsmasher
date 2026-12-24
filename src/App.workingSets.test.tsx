import { render, screen } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";
import {
  buildWeeklyWorkingSets,
  buildWorkoutAnalytics,
  formatWorkingSets,
  hasStrengthGrown,
  RecordedSetStrip,
  updateLoggedSet
} from "./App";

const best = [{ weight: 80, reps: 8 }];
const warmUp = (weight: number, reps: number) => ({ weight, reps, working: false });

describe("hasStrengthGrown", () => {
  test.each([
    [82.5, 6, true],
    [80, 9, true],
    [80, 8, false],
    [77.5, 12, false]
  ])("80x8 then %sx%s -> %s", (weight, reps, grown) => {
    expect(hasStrengthGrown([{ weight, reps }], best)).toBe(grown);
  });

  test("warm-ups never give growth", () => {
    expect(hasStrengthGrown([warmUp(40, 25), ...best], [warmUp(40, 20), ...best])).toBe(false);
  });

  test("nothing to compare with gives no growth", () => {
    expect(hasStrengthGrown(best, [])).toBe(false);
    expect(hasStrengthGrown([warmUp(100, 5)], best)).toBe(false);
  });
});

describe("formatWorkingSets", () => {
  test("shows the difference only when both sides have working sets", () => {
    expect(formatWorkingSets(12, 10)).toBe("12, previous 10, +2");
    expect(formatWorkingSets(12, 0)).toBe("12");
    expect(formatWorkingSets(0, 10)).toBe("0, previous 10");
  });
});

test("results keep warm-ups in the tonnage and count working sets apart", () => {
  const sets = [
    ...[1, 2].map((n) => ({ ...warmUp(40, 10), id: `w${n}` })),
    ...[1, 2, 3].map((n) => ({ id: `s${n}`, weight: 80, reps: 8 }))
  ].map((set) => ({ ...set, exerciseId: "bench", performedAt: "2026-12-24T10:00:00Z" }));

  const analytics = buildWorkoutAnalytics(
    {
      completedAt: "2026-12-24T11:00:00Z",
      durationSeconds: 60,
      exerciseResults: [{ exerciseId: "bench", exerciseName: "Bench Press", sets }],
      id: "w",
      muscleGroupId: "chest",
      startedAt: "2026-12-24T10:00:00Z",
      totalSets: 5,
      workoutSetId: "option",
      workoutSetName: "Heavy Press"
    },
    {
      exercises: [{ history: [], id: "bench", name: "Bench Press" }],
      history: [],
      id: "option",
      muscleGroupId: "chest",
      name: "Heavy Press"
    },
    undefined
  );

  expect(analytics.currentSets).toBe(5);
  expect(analytics.currentVolume).toBe(2720);
  expect(analytics.currentWorkingSets).toBe(3);
  expect(analytics.exercises[0].strengthGrew).toBe(false);
});

test("weekly working sets are counted per muscle group", () => {
  const session = (day: string, muscleGroupId: string, workingSets: number) => ({
    completedAt: `2026-12-${day}T12:00:00`,
    muscleGroupId,
    muscleGroupName: muscleGroupId,
    workingSets
  });

  expect(
    buildWeeklyWorkingSets(
      [
        session("22", "Chest", 6),
        session("23", "Chest", 6),
        session("16", "Chest", 10),
        session("17", "Back", 8),
        session("01", "Legs", 9)
      ],
      new Date("2026-12-24T12:00:00")
    )
  ).toEqual([
    { current: 0, muscleGroupId: "Back", name: "Back", previous: 8 },
    { current: 12, muscleGroupId: "Chest", name: "Chest", previous: 10 }
  ]);
});

test("editing a set can switch it to warm-up", () => {
  const sets = [{ id: "s1", weight: 40, reps: 10 }];

  expect(updateLoggedSet(sets, "s1", 40, 10, false)).toEqual([{ ...sets[0], working: false }]);
});

test("a warm-up set is labelled in the logged strip", () => {
  render(
    <RecordedSetStrip
      sets={[{ id: "s1", ...warmUp(40, 10) }, { id: "s2", weight: 80, reps: 8 }]}
      selectedId={null}
      onSelect={vi.fn()}
      onDelete={vi.fn()}
    />
  );

  expect(screen.getByRole("button", { name: "Edit set 1" })).toHaveTextContent("warm-up");
  expect(screen.getByRole("button", { name: "Edit set 2" })).not.toHaveTextContent("warm-up");
});
