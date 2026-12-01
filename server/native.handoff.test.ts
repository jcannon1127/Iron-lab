import { describe, it, expect, vi, afterEach } from "vitest";
import { createNativeHandoff, consumeNativeHandoff } from "./_core/oauth";

describe("iOS Google hand-off codes", () => {
  afterEach(() => vi.useRealTimers());

  it("returns the user once, then never again", () => {
    const code = createNativeHandoff(42, "a@example.com");
    expect(consumeNativeHandoff(code)).toEqual({ userId: 42, email: "a@example.com" });
    expect(consumeNativeHandoff(code)).toBeNull();
  });

  it("rejects unknown codes", () => {
    expect(consumeNativeHandoff("not-a-real-code")).toBeNull();
  });

  it("expires after two minutes", () => {
    vi.useFakeTimers();
    const code = createNativeHandoff(7, null);
    vi.advanceTimersByTime(2 * 60 * 1000 + 1);
    expect(consumeNativeHandoff(code)).toBeNull();
  });

  it("issues unguessable, distinct codes", () => {
    const a = createNativeHandoff(1, null);
    const b = createNativeHandoff(1, null);
    expect(a).not.toEqual(b);
    expect(a.length).toBeGreaterThanOrEqual(40);
  });
});
