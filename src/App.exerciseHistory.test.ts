import { describe, expect, test } from "vitest";
import { buildBaselineSets, hasHistory } from "./App";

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
    lastHeavy: {
      completedAt: "2026-12-18T10:00:00.000Z",
      sets: [set("a", 70), set("b", 80)],
      workoutSetName: "Heavy Press"
    }
  },
  { id: "new", name: "Never Done", lastHeavy: null }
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

  test("marks only exercises that were performed", () => {
    expect(hasHistory(known[0])).toBe(true);
    expect(hasHistory(known[1])).toBe(false);
    expect(hasHistory(undefined)).toBe(false);
  });

  test("a light day takes light sets, a heavy day keeps heavy ones", () => {
    const both = [
      {
        ...known[0],
        lastLight: {
          completedAt: "2026-12-20T10:00:00.000Z",
          sets: [set("c", 50)],
          workoutSetName: "Easy"
        }
      }
    ];
    const light = { ...newOption, light: true };

    expect(buildBaselineSets(newOption, both, undefined).bench[1].weight).toBe(80);
    expect(buildBaselineSets(light, both, undefined).bench[0].weight).toBe(50);
  });

  test("with nothing of the same kind the other one is shown and marked", () => {
    const baseline = buildBaselineSets({ ...newOption, light: true }, known, undefined);

    expect(baseline.bench[0].source).toBe("Heavy · Heavy Press · 18 Dec");
    expect(baseline.bench[0].otherKind).toBe(true);
  });
});
