import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { PastWorkoutActions } from "./App";

const sets = [1, 2].map((n) => ({
  exerciseId: "bench",
  exerciseName: "Bench",
  id: `s${n}`,
  performedAt: "2026-12-24T10:00:00Z",
  reps: 8,
  setNumber: n,
  volume: 640,
  weight: 80,
  working: true
}));

test("delete needs a second tap", () => {
  const onDelete = vi.fn(async () => {});
  render(<PastWorkoutActions sets={sets} onSave={vi.fn()} onDelete={onDelete} />);

  fireEvent.click(screen.getByRole("button", { name: "Delete workout" }));
  expect(onDelete).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Tap again to delete" }));
  expect(onDelete).toHaveBeenCalledTimes(1);
});

test("editing sends changed values without removed sets, keeping the last one", async () => {
  const onSave = vi.fn(async () => {});
  render(<PastWorkoutActions sets={sets} onSave={onSave} onDelete={vi.fn()} />);

  fireEvent.click(screen.getByRole("button", { name: "Edit sets" }));
  fireEvent.click(screen.getByRole("button", { name: "Remove Bench set 1" }));
  expect(screen.getByRole("button", { name: "Remove Bench set 1" })).toBeDisabled();
  fireEvent.change(screen.getByLabelText("Bench set 1 weight"), { target: { value: "82,5" } });
  fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

  await waitFor(() =>
    expect(onSave).toHaveBeenCalledWith([{ id: "s2", reps: 8, weight: 82.5, working: true }])
  );
});

test("a failed save keeps the form and shows why", async () => {
  const onSave = vi.fn(async () => {
    throw new Error("Server unavailable");
  });
  render(<PastWorkoutActions sets={sets} onSave={onSave} onDelete={vi.fn()} />);

  fireEvent.click(screen.getByRole("button", { name: "Edit sets" }));
  fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

  expect(await screen.findByRole("alert")).toHaveTextContent("Server unavailable");
  expect(screen.getByLabelText("Bench set 1 weight")).toBeInTheDocument();
});
