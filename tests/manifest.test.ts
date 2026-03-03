import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("manifest", () => {
  it("targets only claude.ai host permissions", () => {
    const raw = readFileSync("manifest.json", "utf8");
    const manifest = JSON.parse(raw) as { host_permissions: string[]; permissions: string[] };
    expect(manifest.host_permissions).toEqual(["https://claude.ai/*"]);
    expect(manifest.permissions).toContain("storage");
  });
});

