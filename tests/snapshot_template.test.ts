import { describe, expect, it } from "vitest";
import { buildSnapshotMarkdown } from "../src/shared/snapshotTemplate";

describe("buildSnapshotMarkdown", () => {
  it("includes required sections in order", () => {
    const result = buildSnapshotMarkdown(
      {
        thread_key: "th_abc",
        page_url: "https://claude.ai/chat/1",
        thread_title: "Roadmap",
        captured_at: "2026-02-11T00:00:00.000Z"
      },
      [
        { role: "user", text: "We need a v1 plan" },
        { role: "assistant", text: "Here is a draft." }
      ],
      "Roadmap Snapshot"
    );

    expect(result.markdown).toContain("# Roadmap Snapshot");
    expect(result.markdown).toContain("## Summary");
    expect(result.markdown).toContain("## Current State");
    expect(result.markdown).toContain("## Open Questions");
    expect(result.markdown).toContain("## Next Actions");
    expect(result.keywords.length).toBeLessThanOrEqual(10);
  });
});

