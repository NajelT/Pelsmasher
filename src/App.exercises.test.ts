import { describe, expect, it } from "vitest";
import { suggestExercises, wheelWeights } from "./App";

const known = [
  { id: "1", name: "Bench Press" },
  { id: "2", name: "Incline Press" },
  { id: "3", name: "Пэкдэк" },
  { id: "4", name: "Lat Pulldown" }
];

describe("suggestExercises", () => {
  it("returns every known exercise when nothing is typed", () => {
    expect(suggestExercises(known, [], "")).toHaveLength(4);
  });

  it("filters by the typed text, ignoring case and surrounding spaces", () => {
    expect(suggestExercises(known, [], "  PRESS ").map((e) => e.id)).toEqual(["1", "2"]);
  });

  it("matches non-latin names", () => {
    expect(suggestExercises(known, [], "пэк").map((e) => e.id)).toEqual(["3"]);
  });

  it("skips exercises already in the draft, ignoring case", () => {
    expect(
      suggestExercises(known, ["bench press"], "press").map((e) => e.id)
    ).toEqual(["2"]);
  });

  it("returns nothing when no exercise matches", () => {
    expect(suggestExercises(known, [], "deadlift")).toEqual([]);
  });

  it("offers every exercise of the group, and others only when typed", () => {
    const chest = Array.from({ length: 15 }, (_, index) => ({
      muscleGroupIds: ["chest"],
      name: `Жим ${index}`
    }));
    const all = [
      { muscleGroupIds: ["legs"], name: "Жим ногами" },
      { muscleGroupIds: [], name: "Без группы" },
      ...chest
    ];

    const offered = suggestExercises(all, [], "", "chest").map((e) => e.name);
    expect(offered).toHaveLength(16);
    expect(offered).not.toContain("Жим ногами");

    const found = suggestExercises(all, [], "жим", "chest").map((e) => e.name);
    expect(found).toHaveLength(16);
    expect(found[15]).toBe("Жим ногами");
  });
});

it("wheel weights keep used weights that the step would skip", () => {
  expect(wheelWeights(25, [12.5]).slice(0, 3)).toEqual([0, 12.5, 25]);
  expect(wheelWeights(0.5, []).slice(0, 4)).toEqual([0, 0.5, 1, 1.5]);
  expect(wheelWeights(25, []).slice(-1)[0]).toBe(300);
});
