import { describe, expect, it } from "vitest";
import { deriveThreadKey } from "../src/shared/threadKey";

describe("deriveThreadKey", () => {
  it("is deterministic for the same normalized input", () => {
    const a = deriveThreadKey("https://claude.ai/chat/123?x=1", "Project Plan");
    const b = deriveThreadKey("https://claude.ai/chat/123?x=2", "Project Plan");
    expect(a).toBe(b);
  });

  it("changes when title changes", () => {
    const a = deriveThreadKey("https://claude.ai/chat/123", "A");
    const b = deriveThreadKey("https://claude.ai/chat/123", "B");
    expect(a).not.toBe(b);
  });
});

