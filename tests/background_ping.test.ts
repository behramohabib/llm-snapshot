import { describe, expect, it } from "vitest";
import { handleMessage } from "../src/background/index";

describe("background ping", () => {
  it("returns PONG for PING", async () => {
    const response = await handleMessage({ type: "PING" });
    expect(response).toEqual({ type: "PONG" });
  });
});

