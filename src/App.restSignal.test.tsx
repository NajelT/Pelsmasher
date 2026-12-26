import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";
import App, { playRestSignal, readOwnSounds, readRestSignal } from "./App";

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

test("a built-in recording is loaded from the app and can be chosen", async () => {
  const fetchSound = vi.fn(async () => new Response("a"));
  vi.stubGlobal("fetch", fetchSound);
  vi.stubGlobal(
    "AudioContext",
    class {
      state = "running";
      destination = {};
      decodeAudioData = async () => ({});
      createBufferSource = () => ({ connect: vi.fn(), start: vi.fn(), buffer: null });
    }
  );

  playRestSignal("bankai");

  expect(fetchSound).toHaveBeenCalledWith("/sounds/bankai.mp3");
  window.localStorage.setItem("pelsmasher.restSignal", "bankai");
  expect(readRestSignal()).toBe("bankai");
});

function openSettings() {
  window.localStorage.setItem("pelsmasher.authToken", "token");
  window.localStorage.setItem(
    "pelsmasher.authUser",
    JSON.stringify({ email: "test@example.com", id: "user-1", username: "ironmike" })
  );
  const view = render(<App />);
  return screen.findByRole("button", { name: "Open settings" }).then((button) => {
    fireEvent.click(button);
    return view;
  });
}

test("several own files are kept on the device and the choice is remembered", async () => {
  const first = await openSettings();

  fireEvent.change(screen.getByLabelText("Pick my own files"), {
    target: {
      files: [
        new File(["a"], "one.mp3"),
        new File(["b"], "two.mp3"),
        new File([new Uint8Array(1024 * 1024 + 1)], "long.mp3")
      ]
    }
  });
  fireEvent.click(await screen.findByRole("button", { name: "two" }));

  expect(screen.getByText("Files over 1 MB were skipped.")).toBeTruthy();
  expect(readOwnSounds().map((sound) => sound.name)).toEqual(["one", "two"]);
  first.unmount();

  await openSettings();
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "two" }).getAttribute("aria-pressed")).toBe("true")
  );

  const nameField = screen.getByLabelText("Sound name");
  fireEvent.change(nameField, { target: { value: "Go time" } });
  expect(screen.getByRole("button", { name: "Go time" })).toBeTruthy();
  expect(readOwnSounds()[1].title).toBe("Go time");
  expect(readRestSignal()).toBe("own:two");
  fireEvent.change(nameField, { target: { value: "" } });
  expect(screen.getByRole("button", { name: "two" })).toBeTruthy();

  fireEvent.click(screen.getByRole("button", { name: "Remove my sounds" }));
  expect(readRestSignal()).toBe("chime");
});

test("the single file picked earlier is still listed and chosen", () => {
  window.localStorage.setItem("pelsmasher.restSignalFile", "data:audio/mpeg;base64,YQ==");
  window.localStorage.setItem("pelsmasher.restSignal", "custom");

  expect(readRestSignal()).toBe("own:My sound");
});
