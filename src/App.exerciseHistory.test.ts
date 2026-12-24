import { describe, expect, test } from "vitest";
import { buildBaselineSets, formatLastResult } from "./App";

const set = (id: string, weight: number) => ({
  exerciseId: "bench",
  exerciseName: "Bench Press",
  id,
  performedAt: "2026-12-18T10:00:00.000Z",
  reps: 8,
  setNumber: 1,
  volume: weight * 8,
  weight
});

const known = [
  {
    id: "bench",
    name: "Bench Press",
    lastPerformance: {
      completedAt: "2026-12-18T10:00:00.000Z",
      sets: [set("a", 70), set("b", 80)],
      workoutSetName: "Heavy Press"
    }
  },
  { id: "new", name: "Never Done", lastPerformance: null }
];

const newOption = {
  completedSessions: 0,
  exercises: [
    { history: [], id: "bench", name: "Bench Press" },
    { history: [], id: "new", name: "Never Done" }
  ],
  history: [],
  id: "option-b",
  muscleGroupId: "chest",
  name: "Week B"
};

describe("exercise history", () => {
  test("a new option gets the sets logged in another one, with their source", () => {
    const baseline = buildBaselineSets(newOption, known, undefined);

    expect(baseline.bench.map((entry) => entry.weight)).toEqual([70, 80]);
    expect(baseline.bench[0].source).toBe("Heavy Press · 18 Dec");
    expect(baseline.new).toBeUndefined();
  });

  test("shows the heaviest set of the last time, and nothing without history", () => {
    expect(formatLastResult(known[0])).toBe("80 × 8");
    expect(formatLastResult(known[1])).toBe("");
    expect(formatLastResult(undefined)).toBe("");
  });
});
