import { expect, test, vi } from "vitest";
import { apiRequest } from "./api";

function answer(status: number, body: string) {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(body, { status })));
}

test("a gateway error page is not shown to the user", async () => {
  answer(502, "<html><head><title>502 Bad Gateway</title></head></html>");

  await expect(apiRequest("/muscle-groups")).rejects.toThrow("Server unavailable");
});

test("the backend's own message is kept", async () => {
  answer(400, JSON.stringify({ error: "Name is required" }));

  await expect(apiRequest("/muscle-groups")).rejects.toThrow("Name is required");
});
