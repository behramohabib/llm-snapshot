import type { Message, Role } from "../shared/types";

const TITLE_SELECTORS = ["h1", "[data-testid='conversation-title']", "title"];

export function extractThreadTitle(doc: Document = document): string | undefined {
  for (const selector of TITLE_SELECTORS) {
    const el = doc.querySelector(selector);
    const text = el?.textContent?.trim();
    if (text) {
      return text;
    }
  }
  return undefined;
}

// Legacy extraction kept for schema compatibility — messages array is now empty
// when using the Claude-generated snapshot flow.
export function extractMessages(limit = 20, doc: Document = document): Message[] {
  void limit;
  void doc;
  return [];
}

// ---------------------------------------------------------------------------
// Composer injection
// ---------------------------------------------------------------------------

export function getComposer(): HTMLElement | null {
  // Try specific placeholder attribute first (more targeted)
  const withPlaceholder = document.querySelector<HTMLElement>(
    '[contenteditable="true"][data-placeholder]'
  );
  if (withPlaceholder) return withPlaceholder;

  // Fallback: any contenteditable
  return document.querySelector<HTMLElement>('[contenteditable="true"]');
}

export function injectPromptIntoComposer(text: string): boolean {
  const composer = getComposer();
  if (!composer) return false;

  composer.focus();

  // Select all existing content and replace with our prompt.
  // execCommand triggers React's synthetic input handlers reliably.
  document.execCommand("selectAll", false, undefined);
  document.execCommand("insertText", false, text);

  return true;
}

export async function submitComposer(): Promise<boolean> {
  const composer = getComposer();
  if (!composer) return false;

  // Allow React to process the injected text before submitting
  await new Promise((r) => setTimeout(r, 400));

  // Method 1: Enter keydown (works in most React chat UIs)
  composer.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "Enter",
      code: "Enter",
      keyCode: 13,
      which: 13,
      bubbles: true,
      cancelable: true,
      composed: true
    })
  );

  // Wait briefly and check if the composer cleared (indicates success)
  await new Promise((r) => setTimeout(r, 600));
  if (!composer.textContent?.trim()) {
    return true;
  }

  // Method 2: Find and click the send button that appears near the composer
  const composerArea =
    composer.closest('[class*="relative"]') ??
    composer.parentElement?.parentElement ??
    composer.parentElement;

  if (composerArea) {
    const nearbyButtons = [...composerArea.querySelectorAll("button")];
    if (nearbyButtons.length > 0) {
      nearbyButtons[nearbyButtons.length - 1].click();
      return true;
    }
  }

  return false;
}

// ---------------------------------------------------------------------------
// Response capture
// ---------------------------------------------------------------------------

function htmlToMarkdown(el: Element): string {
  function convert(node: Node): string {
    if (node.nodeType === Node.TEXT_NODE) {
      return node.textContent ?? "";
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return "";

    const elem = node as Element;
    const tag = elem.tagName.toLowerCase();
    const inner = () => [...elem.childNodes].map(convert).join("");

    switch (tag) {
      case "h1": return `# ${inner()}\n\n`;
      case "h2": return `## ${inner()}\n\n`;
      case "h3": return `### ${inner()}\n\n`;
      case "h4": return `#### ${inner()}\n\n`;
      case "p":  return `${inner()}\n\n`;
      case "br": return "\n";
      case "strong":
      case "b":  return `**${inner()}**`;
      case "em":
      case "i":  return `*${inner()}*`;
      case "code":
        return elem.parentElement?.tagName.toLowerCase() === "pre"
          ? inner()
          : `\`${inner()}\``;
      case "pre": return `\`\`\`\n${inner()}\n\`\`\`\n\n`;
      case "ul":
        return [...elem.children].map((li) => `- ${convert(li).trim()}`).join("\n") + "\n\n";
      case "ol":
        return [...elem.children].map((li, i) => `${i + 1}. ${convert(li).trim()}`).join("\n") + "\n\n";
      case "li": return inner();
      case "a":  return `[${inner()}](${elem.getAttribute("href") ?? ""})`;
      case "hr": return "\n---\n";
      case "blockquote":
        return inner().split("\n").map((l) => `> ${l}`).join("\n") + "\n\n";
      default:   return inner();
    }
  }

  return convert(el).trim().replace(/\n{3,}/g, "\n\n");
}

function extractLastAssistantResponse(): string {
  // "Give positive feedback" buttons only appear on Claude's responses,
  // making them reliable anchors for finding the message container.
  const feedbackBtns = [
    ...document.querySelectorAll<Element>('[aria-label="Give positive feedback"]')
  ];

  if (feedbackBtns.length) {
    let el: Element | null = feedbackBtns[feedbackBtns.length - 1];
    for (let i = 0; i < 12; i++) {
      el = el?.parentElement ?? null;
      if (!el) break;

      // Look for the first ancestor that contains markdown-rendered content
      const hasMarkdown = el.querySelector("h1, h2, h3, p, ul, ol, pre");
      const textLen = el.textContent?.trim().length ?? 0;
      if (hasMarkdown && textLen > 100 && textLen < 20000) {
        // Prefer the specific content child (not the action bar)
        const contentChild = [...el.children].find(
          (child) =>
            child.querySelector("h1, h2, h3, p, ul, ol, pre") &&
            !child.querySelector('[aria-label*="feedback"], [aria-label*="Copy"]')
        );
        return htmlToMarkdown(contentChild ?? el);
      }
    }
  }

  // Fallback: search page for our known snapshot heading
  const pageText = document.body.innerText;
  const idx = pageText.lastIndexOf("## Summary");
  if (idx !== -1) {
    return pageText.substring(Math.max(0, idx - 100), idx + 3000).trim();
  }

  return "";
}

export function waitForNewResponse(
  baselineCopyCount: number,
  timeoutMs = 60000
): Promise<string> {
  return new Promise((resolve, reject) => {
    let debounceTimer: ReturnType<typeof setTimeout> | null = null;

    const timeoutTimer = setTimeout(() => {
      observer.disconnect();
      reject(new Error("Timeout: no response received within 60s"));
    }, timeoutMs);

    const observer = new MutationObserver(() => {
      const currentCount = document.querySelectorAll(
        '[data-testid="action-bar-copy"]'
      ).length;

      if (currentCount > baselineCopyCount) {
        // New copy button appeared — debounce to let streaming finish
        if (debounceTimer) clearTimeout(debounceTimer);
        debounceTimer = setTimeout(() => {
          observer.disconnect();
          clearTimeout(timeoutTimer);
          resolve(extractLastAssistantResponse());
        }, 2000);
      }
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true
    });
  });
}
