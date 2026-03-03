import { describe, expect, it } from "vitest";
import { snapshotCreateInputSchema } from "../src/shared/schema";

describe("snapshotCreateInputSchema", () => {
  it("rejects missing thread_key", () => {
    const parsed = snapshotCreateInputSchema.safeParse({
      thread_context: {
        page_url: "https://claude.ai/chat/1",
        captured_at: "2026-02-11T00:00:00.000Z"
      },
      messages: [{ role: "user", text: "x" }]
    });
    expect(parsed.success).toBe(false);
  });

  it("rejects empty message text", () => {
    const parsed = snapshotCreateInputSchema.safeParse({
      thread_context: {
        thread_key: "th_1",
        page_url: "https://claude.ai/chat/1",
        captured_at: "2026-02-11T00:00:00.000Z"
      },
      messages: [{ role: "assistant", text: "" }]
    });
    expect(parsed.success).toBe(false);
  });
});

