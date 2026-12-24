import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";
import App, { playRestSignal, readRestSignal } from "./App";

beforeEach(() => {
  window.localStorage.clear();
  vi.stubGlobal("fetch", vi.fn(async () => new Response("[]")));
});

test("Off creates no sound at all", () => {
  const audio = vi.fn();
  vi.stubGlobal("AudioContext", audio);

  playRestSignal("off");

  expect(audio).not.toHaveBeenCalled();
});

test("an own file is kept on the device, chosen and remembered", async () => {
  window.localStorage.setItem("pelsmasher.authToken", "token");
  window.localStorage.setItem(
    "pelsmasher.authUser",
    JSON.stringify({ email: "test@example.com", id: "user-1", username: "ironmike" })
  );
  render(<App />);
  fireEvent.click(await screen.findByRole("button", { name: "Open settings" }));
  const input = screen.getByLabelText("Pick my own file");

  fireEvent.change(input, {
    target: { files: [new File([new Uint8Array(1024 * 1024 + 1)], "long.mp3")] }
  });
  expect(screen.getByText("The file is over 1 MB. Pick a shorter one.")).toBeTruthy();
  expect(readRestSignal()).toBe("chime");

  fireEvent.change(input, {
    target: { files: [new File(["beep"], "mine.mp3", { type: "audio/mpeg" })] }
  });

  await waitFor(() => expect(readRestSignal()).toBe("custom"));
  expect(screen.getByRole("button", { name: "My sound" }).getAttribute("aria-pressed")).toBe("true");
});
