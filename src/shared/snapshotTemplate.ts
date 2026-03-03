import type { Message, SnapshotFrontMatter, TagRegistry, ThreadContext } from "./types";
import { extractKeywords } from "./keywords";

// ---------------------------------------------------------------------------
// Snapshot prompt builder
// ---------------------------------------------------------------------------

export function buildSnapshotPrompt(registry?: TagRegistry, focus?: string): string {
  const today = new Date().toISOString().split("T")[0];

  const base = `Please create a snapshot of our conversation using this exact format:

# [conversation title]

## Summary
[2-3 sentences: what problem we were exploring and why]

## Current State
[Where we landed — key decisions made, conclusions reached, approaches agreed on]

## Open Questions
[Unresolved threads, things still to explore or decide]

## Next Actions
[Concrete next steps if any; use "–" if none]

Keep the whole snapshot under 400 words.

After your summary, output a metadata block in this exact format:

---
Title: [3-6 word descriptive title, slug-style for filename]
Date: ${today}
Domain: [1-3 word hyphenated domain label, e.g. product-strategy]
Project: [optional project name if this belongs to a named project, else omit this line entirely]
Tags: [tag1, tag2, tag3 — max 3, hyphenated, most relevant concepts]
---

Output only the snapshot and metadata block. No preamble or explanation.`;

  const hasExisting =
    registry &&
    (registry.domains.length > 0 || registry.projects.length > 0 || registry.tags.length > 0);

  const lines: string[] = [];

  if (hasExisting) {
    lines.push("\n\nFor the metadata block, prefer existing values where they fit:");
    if (registry.domains.length) lines.push(`Domains: ${registry.domains.join(", ")}`);
    if (registry.projects.length) lines.push(`Projects: ${registry.projects.join(", ")}`);
    if (registry.tags.length) lines.push(`Tags: ${registry.tags.join(", ")}`);
    lines.push("Only introduce new values if none of the above apply.");
  }

  if (focus) {
    lines.push(`\n\nFocus this snapshot specifically on: ${focus}`);
  }

  return lines.length ? base + lines.join("\n") : base;
}

// ---------------------------------------------------------------------------
// Front matter parser
// ---------------------------------------------------------------------------

export function parseFrontMatter(raw: string): {
  frontMatter: SnapshotFrontMatter;
  content: string;
} {
  // Match the last ---...--- block that contains a Title: line
  const fmRegex = /\n---\n([\s\S]*?Title:[\s\S]*?)\n---\s*$/;
  const match = raw.match(fmRegex);

  if (!match) {
    return { frontMatter: { tags: [] }, content: raw.trim() };
  }

  const fmText = match[1];
  const content = raw.slice(0, raw.length - match[0].length).trim();

  const kv: Record<string, string> = {};
  for (const line of fmText.split("\n")) {
    const colonIdx = line.indexOf(":");
    if (colonIdx > 0) {
      const key = line.slice(0, colonIdx).trim().toLowerCase();
      const value = line.slice(colonIdx + 1).trim();
      if (value) kv[key] = value;
    }
  }

  return {
    frontMatter: {
      title: kv["title"],
      date: kv["date"],
      domain: kv["domain"],
      project: kv["project"],
      tags: kv["tags"]
        ? kv["tags"]
            .split(",")
            .map((t) => t.trim())
            .filter(Boolean)
        : []
    },
    content
  };
}

// ---------------------------------------------------------------------------
// Legacy rule-based snapshot builder (kept for fallback / tests)
// ---------------------------------------------------------------------------

export function buildSnapshotMarkdown(
  context: ThreadContext,
  messages: Message[],
  title?: string
): { markdown: string; keywords: string[] } {
  const chosenTitle = title?.trim() || context.thread_title?.trim() || "Untitled Snapshot";
  const userMessages = messages.filter((m) => m.role === "user").map((m) => m.text);
  const assistantMessages = messages.filter((m) => m.role === "assistant").map((m) => m.text);
  const concatenated = messages.map((m) => m.text).join("\n");
  const keywords = extractKeywords(`${chosenTitle}\n${concatenated}`);

  const markdown = [
    `# ${chosenTitle}`,
    "",
    `Created: ${context.captured_at}`,
    `Thread Key: ${context.thread_key}`,
    "",
    "## Summary",
    userMessages.at(-1) ?? "Summarize the current objective.",
    "",
    "## Current State",
    assistantMessages.at(-1) ?? "No assistant response captured.",
    "",
    "## Open Questions",
    "- ",
    "",
    "## Next Actions",
    "- "
  ].join("\n");

  return { markdown, keywords };
}
