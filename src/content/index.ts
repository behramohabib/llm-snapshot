import { deriveThreadKey } from "../shared/threadKey";
import type { SnapshotRecord, TagRegistry, ThreadContext } from "../shared/types";
import { buildSnapshotPrompt, parseFrontMatter } from "../shared/snapshotTemplate";
import { extractThreadTitle, injectPromptIntoComposer, submitComposer, waitForNewResponse } from "./selectors";
import { injectCreateSnapshotButton, openFocusModal, openSnapshotModal, setButtonLoading } from "./ui";

export function getThreadContext(): ThreadContext {
  const threadTitle = extractThreadTitle();
  return {
    thread_key: deriveThreadKey(window.location.href, threadTitle),
    page_url: window.location.href,
    thread_title: threadTitle,
    captured_at: new Date().toISOString()
  };
}

async function createSnapshotFlow(focus: string = ""): Promise<void> {
  const context = getThreadContext();
  setButtonLoading(true);

  try {
    // 1. Load existing tag registry so Claude can reuse known values
    const registry = (await chrome.runtime.sendMessage({
      type: "GET_TAG_REGISTRY"
    })) as TagRegistry;

    // 2. Build prompt with registry context and optional focus directive
    const prompt = buildSnapshotPrompt(registry, focus || undefined);

    // 3. Baseline copy button count before injecting
    const baselineCopyCount = document.querySelectorAll(
      '[data-testid="action-bar-copy"]'
    ).length;

    // 4. Inject and submit
    const injected = injectPromptIntoComposer(prompt);
    if (!injected) {
      throw new Error("Could not find the Claude composer. Make sure you are on a conversation page.");
    }

    const submitted = await submitComposer();
    if (!submitted) {
      throw new Error("Could not submit the prompt. Try clicking Send manually.");
    }

    // 5. Wait for Claude to finish responding
    const responseText = await waitForNewResponse(baselineCopyCount);
    if (!responseText) {
      throw new Error("Could not capture Claude's response.");
    }

    // 6. Parse front matter from the response
    const { frontMatter, content } = parseFrontMatter(responseText);

    // 7. Open review modal with parsed metadata pre-filled
    openSnapshotModal(
      {
        initialTitle: frontMatter.title ?? context.thread_title ?? "Untitled Snapshot",
        initialDomain: frontMatter.domain ?? "",
        initialProject: frontMatter.project ?? "",
        initialTags: frontMatter.tags,
        initialMarkdown: content,
        registry
      },
      async (title, domain, project, tags, markdown) => {
        const response = (await chrome.runtime.sendMessage({
          type: "CREATE_SNAPSHOT",
          payload: {
            thread_context: context,
            messages: [],
            title,
            domain,
            project,
            topics: tags,
            snapshot_markdown: markdown
          }
        })) as SnapshotRecord | { error: string };

        if ("error" in response) {
          throw new Error(response.error);
        }
        return response;
      }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    alert(`Snapshot failed: ${message}`);
  } finally {
    setButtonLoading(false);
  }
}

export function injectSnapshotUI(): void {
  injectCreateSnapshotButton(() => {
    openFocusModal((focus) => {
      void createSnapshotFlow(focus);
    });
  });
}

// Handle snapshot injection triggered from the popup via the background script
chrome.runtime.onMessage.addListener(
  (request: { type: string; payload?: { combined_markdown: string } }, _sender, sendResponse) => {
    if (request.type === "INJECT_SNAPSHOTS" && request.payload) {
      const ok = injectPromptIntoComposer(request.payload.combined_markdown);
      sendResponse({ ok });
    }
    return true;
  }
);

injectSnapshotUI();
