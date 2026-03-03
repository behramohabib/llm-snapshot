import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";
import { extractMessages, extractThreadTitle } from "../src/content/selectors";

describe("selectors extraction", () => {
  it("extracts title and message roles from fixture", () => {
    const dom = new JSDOM(`
      <html>
        <head><title>Claude</title></head>
        <body>
          <h1>Build Thread</h1>
          <div data-message-author-role="human">User asks for MVP</div>
          <div data-message-author-role="assistant">Assistant responds with plan</div>
        </body>
      </html>
    `);

    expect(extractThreadTitle(dom.window.document)).toBe("Build Thread");
    const messages = extractMessages(20, dom.window.document);
    expect(messages).toEqual([
      { role: "user", text: "User asks for MVP" },
      { role: "assistant", text: "Assistant responds with plan" }
    ]);
  });

  it("fails gracefully when selectors do not match", () => {
    const dom = new JSDOM("<html><body><p>No chat here</p></body></html>");
    const messages = extractMessages(20, dom.window.document);
    expect(messages).toEqual([]);
  });
});

