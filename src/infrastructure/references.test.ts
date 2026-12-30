import { afterEach, expect, test, vi } from "vitest";
import { references } from "./references";

afterEach(() => vi.restoreAllMocks());

test("image permission is limited to an anonymous request for this destination and times out", async () => {
  const url = new URL("https://images.example.invalid/cache.png");
  const request = vi
    .spyOn(globalThis, "fetch")
    .mockResolvedValueOnce(
      new Response("fixture", { headers: { "Content-Type": "image/png" } }),
    );
  const owner = new AbortController();
  const timeout = vi.spyOn(AbortSignal, "timeout");
  expect((await references.requestImage(url, owner.signal)).type).toBe(
    "image/png",
  );
  expect(timeout).toHaveBeenCalledOnce();
  expect(request).toHaveBeenCalledWith(
    url,
    expect.objectContaining({
      credentials: "omit",
      cache: "no-store",
      redirect: "error",
      referrerPolicy: "no-referrer",
    }),
  );
  const signal = request.mock.calls[0]?.[1]?.signal;
  owner.abort();
  expect(signal?.aborted).toBe(true);
});

test("failed and non-image responses never reach the renderer", async () => {
  const request = vi.spyOn(globalThis, "fetch");
  for (const response of [
    new Response(null, { status: 403 }),
    new Response("<svg/>", { headers: { "Content-Type": "image/svg+xml" } }),
  ]) {
    request.mockResolvedValueOnce(response);
    await expect(
      references.requestImage(
        new URL("https://images.example.invalid/cache.png"),
        new AbortController().signal,
      ),
    ).rejects.toThrow();
    expect(response.bodyUsed).toBe(false);
  }
});
