"use strict";
(() => {
  // src/shared/threadKey.ts
  function fnv1a(input) {
    let hash = 2166136261;
    for (let i = 0; i < input.length; i += 1) {
      hash ^= input.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return (hash >>> 0).toString(16).padStart(8, "0");
  }
  function deriveThreadKey(pageUrl, threadTitle) {
    const normalizedUrl = (() => {
      try {
        const parsed = new URL(pageUrl);
        return `${parsed.origin}${parsed.pathname}`;
      } catch {
        return pageUrl;
      }
    })();
    const normalizedTitle = (threadTitle ?? "").trim().toLowerCase();
    return `th_${fnv1a(`${normalizedUrl}|${normalizedTitle}`)}`;
  }

  // src/shared/snapshotTemplate.ts
  function buildSnapshotPrompt(registry, focus) {
    const today = (/* @__PURE__ */ new Date()).toISOString().split("T")[0];
    const base = `Please create a snapshot of our conversation using this exact format:

# [conversation title]

## Summary
[2-3 sentences: what problem we were exploring and why]

## Current State
[Where we landed \u2014 key decisions made, conclusions reached, approaches agreed on]

## Open Questions
[Unresolved threads, things still to explore or decide]

## Next Actions
[Concrete next steps if any; use "\u2013" if none]

Keep the whole snapshot under 400 words.

After your summary, output a metadata block in this exact format:

---
Title: [3-6 word descriptive title, slug-style for filename]
Date: ${today}
Domain: [1-3 word hyphenated domain label, e.g. product-strategy]
Project: [optional project name if this belongs to a named project, else omit this line entirely]
Tags: [tag1, tag2, tag3 \u2014 max 3, hyphenated, most relevant concepts]
---

Output only the snapshot and metadata block. No preamble or explanation.`;
    const hasExisting = registry && (registry.domains.length > 0 || registry.projects.length > 0 || registry.tags.length > 0);
    const lines = [];
    if (hasExisting) {
      lines.push("\n\nFor the metadata block, prefer existing values where they fit:");
      if (registry.domains.length) lines.push(`Domains: ${registry.domains.join(", ")}`);
      if (registry.projects.length) lines.push(`Projects: ${registry.projects.join(", ")}`);
      if (registry.tags.length) lines.push(`Tags: ${registry.tags.join(", ")}`);
      lines.push("Only introduce new values if none of the above apply.");
    }
    if (focus) {
      lines.push(`

Focus this snapshot specifically on: ${focus}`);
    }
    return lines.length ? base + lines.join("\n") : base;
  }
  function parseFrontMatter(raw) {
    const fmRegex = /\n---\n([\s\S]*?Title:[\s\S]*?)\n---\s*$/;
    const match = raw.match(fmRegex);
    if (!match) {
      return { frontMatter: { tags: [] }, content: raw.trim() };
    }
    const fmText = match[1];
    const content = raw.slice(0, raw.length - match[0].length).trim();
    const kv = {};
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
        tags: kv["tags"] ? kv["tags"].split(",").map((t) => t.trim()).filter(Boolean) : []
      },
      content
    };
  }

  // src/content/selectors.ts
  var TITLE_SELECTORS = ["h1", "[data-testid='conversation-title']", "title"];
  function extractThreadTitle(doc = document) {
    for (const selector of TITLE_SELECTORS) {
      const el = doc.querySelector(selector);
      const text = el?.textContent?.trim();
      if (text) {
        return text;
      }
    }
    return void 0;
  }
  function getComposer() {
    const withPlaceholder = document.querySelector(
      '[contenteditable="true"][data-placeholder]'
    );
    if (withPlaceholder) return withPlaceholder;
    return document.querySelector('[contenteditable="true"]');
  }
  function injectPromptIntoComposer(text) {
    const composer = getComposer();
    if (!composer) return false;
    composer.focus();
    document.execCommand("selectAll", false, void 0);
    document.execCommand("insertText", false, text);
    return true;
  }
  async function submitComposer() {
    const composer = getComposer();
    if (!composer) return false;
    await new Promise((r) => setTimeout(r, 400));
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
    await new Promise((r) => setTimeout(r, 600));
    if (!composer.textContent?.trim()) {
      return true;
    }
    const composerArea = composer.closest('[class*="relative"]') ?? composer.parentElement?.parentElement ?? composer.parentElement;
    if (composerArea) {
      const nearbyButtons = [...composerArea.querySelectorAll("button")];
      if (nearbyButtons.length > 0) {
        nearbyButtons[nearbyButtons.length - 1].click();
        return true;
      }
    }
    return false;
  }
  function htmlToMarkdown(el) {
    function convert(node) {
      if (node.nodeType === Node.TEXT_NODE) {
        return node.textContent ?? "";
      }
      if (node.nodeType !== Node.ELEMENT_NODE) return "";
      const elem = node;
      const tag = elem.tagName.toLowerCase();
      const inner = () => [...elem.childNodes].map(convert).join("");
      switch (tag) {
        case "h1":
          return `# ${inner()}

`;
        case "h2":
          return `## ${inner()}

`;
        case "h3":
          return `### ${inner()}

`;
        case "h4":
          return `#### ${inner()}

`;
        case "p":
          return `${inner()}

`;
        case "br":
          return "\n";
        case "strong":
        case "b":
          return `**${inner()}**`;
        case "em":
        case "i":
          return `*${inner()}*`;
        case "code":
          return elem.parentElement?.tagName.toLowerCase() === "pre" ? inner() : `\`${inner()}\``;
        case "pre":
          return `\`\`\`
${inner()}
\`\`\`

`;
        case "ul":
          return [...elem.children].map((li) => `- ${convert(li).trim()}`).join("\n") + "\n\n";
        case "ol":
          return [...elem.children].map((li, i) => `${i + 1}. ${convert(li).trim()}`).join("\n") + "\n\n";
        case "li":
          return inner();
        case "a":
          return `[${inner()}](${elem.getAttribute("href") ?? ""})`;
        case "hr":
          return "\n---\n";
        case "blockquote":
          return inner().split("\n").map((l) => `> ${l}`).join("\n") + "\n\n";
        default:
          return inner();
      }
    }
    return convert(el).trim().replace(/\n{3,}/g, "\n\n");
  }
  function extractLastAssistantResponse() {
    const feedbackBtns = [
      ...document.querySelectorAll('[aria-label="Give positive feedback"]')
    ];
    if (feedbackBtns.length) {
      let el = feedbackBtns[feedbackBtns.length - 1];
      for (let i = 0; i < 12; i++) {
        el = el?.parentElement ?? null;
        if (!el) break;
        const hasMarkdown = el.querySelector("h1, h2, h3, p, ul, ol, pre");
        const textLen = el.textContent?.trim().length ?? 0;
        if (hasMarkdown && textLen > 100 && textLen < 2e4) {
          const contentChild = [...el.children].find(
            (child) => child.querySelector("h1, h2, h3, p, ul, ol, pre") && !child.querySelector('[aria-label*="feedback"], [aria-label*="Copy"]')
          );
          return htmlToMarkdown(contentChild ?? el);
        }
      }
    }
    const pageText = document.body.innerText;
    const idx = pageText.lastIndexOf("## Summary");
    if (idx !== -1) {
      return pageText.substring(Math.max(0, idx - 100), idx + 3e3).trim();
    }
    return "";
  }
  function waitForNewResponse(baselineCopyCount, timeoutMs = 6e4) {
    return new Promise((resolve, reject) => {
      let debounceTimer = null;
      const timeoutTimer = setTimeout(() => {
        observer.disconnect();
        reject(new Error("Timeout: no response received within 60s"));
      }, timeoutMs);
      const observer = new MutationObserver(() => {
        const currentCount = document.querySelectorAll(
          '[data-testid="action-bar-copy"]'
        ).length;
        if (currentCount > baselineCopyCount) {
          if (debounceTimer) clearTimeout(debounceTimer);
          debounceTimer = setTimeout(() => {
            observer.disconnect();
            clearTimeout(timeoutTimer);
            resolve(extractLastAssistantResponse());
          }, 2e3);
        }
      });
      observer.observe(document.body, {
        childList: true,
        subtree: true,
        characterData: true
      });
    });
  }

  // src/content/ui.ts
  var ROOT_ID = "llm-snapshot-root";
  var MODAL_ID = "llm-snapshot-modal";
  function ensureRoot() {
    const existing = document.getElementById(ROOT_ID);
    if (existing) {
      return existing;
    }
    const root = document.createElement("div");
    root.id = ROOT_ID;
    root.style.position = "fixed";
    root.style.bottom = "24px";
    root.style.right = "24px";
    root.style.zIndex = "999999";
    document.body.appendChild(root);
    return root;
  }
  function injectCreateSnapshotButton(onClick) {
    const root = ensureRoot();
    if (root.querySelector("button")) {
      return;
    }
    const button = document.createElement("button");
    button.textContent = "Create snapshot";
    button.style.padding = "8px 12px";
    button.style.borderRadius = "8px";
    button.style.border = "1px solid #ccc";
    button.style.background = "#fff";
    button.style.cursor = "pointer";
    button.addEventListener("click", onClick);
    root.appendChild(button);
  }
  function setButtonLoading(loading) {
    const root = document.getElementById(ROOT_ID);
    const btn = root?.querySelector("button");
    if (!btn) return;
    btn.textContent = loading ? "Generating\u2026" : "Create snapshot";
    btn.disabled = loading;
    btn.style.opacity = loading ? "0.6" : "1";
    btn.style.cursor = loading ? "wait" : "pointer";
  }
  function openSnapshotModal(params, onSave) {
    closeSnapshotModal();
    const overlay = document.createElement("div");
    overlay.id = MODAL_ID;
    overlay.style.position = "fixed";
    overlay.style.inset = "0";
    overlay.style.background = "rgba(0, 0, 0, 0.35)";
    overlay.style.zIndex = "1000000";
    overlay.style.display = "flex";
    overlay.style.alignItems = "center";
    overlay.style.justifyContent = "center";
    const card = document.createElement("div");
    card.style.width = "min(760px, 90vw)";
    card.style.maxHeight = "85vh";
    card.style.overflow = "auto";
    card.style.background = "white";
    card.style.borderRadius = "12px";
    card.style.padding = "20px";
    card.style.fontFamily = "-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
    card.innerHTML = `
    <h2 style="margin:0 0 16px;font-size:16px;">Create Snapshot</h2>

    <label style="display:block;font-size:12px;font-weight:600;color:#555;margin-bottom:4px;">Title</label>
    <input id="llm-snapshot-title"
      style="width:100%;padding:7px 10px;margin-bottom:12px;border:1px solid #ddd;border-radius:6px;font-size:13px;box-sizing:border-box;" />

    <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:12px;">
      <div>
        <label style="display:block;font-size:12px;font-weight:600;color:#555;margin-bottom:4px;">Domain</label>
        <input id="llm-snapshot-domain"
          placeholder="e.g. product-strategy"
          style="width:100%;padding:7px 10px;border:1px solid #ddd;border-radius:6px;font-size:13px;box-sizing:border-box;" />
      </div>
      <div>
        <label style="display:block;font-size:12px;font-weight:600;color:#555;margin-bottom:4px;">Project <span style="font-weight:400;color:#aaa;">(optional)</span></label>
        <input id="llm-snapshot-project"
          placeholder="e.g. llm-snapshot"
          style="width:100%;padding:7px 10px;border:1px solid #ddd;border-radius:6px;font-size:13px;box-sizing:border-box;" />
      </div>
    </div>

    <label style="display:block;font-size:12px;font-weight:600;color:#555;margin-bottom:4px;">Tags <span style="font-weight:400;color:#aaa;">(comma-separated, max 3)</span></label>
    <input id="llm-snapshot-tags"
      placeholder="e.g. context-management, mvp, taxonomy"
      style="width:100%;padding:7px 10px;margin-bottom:12px;border:1px solid #ddd;border-radius:6px;font-size:13px;box-sizing:border-box;" />

    <label style="display:block;font-size:12px;font-weight:600;color:#555;margin-bottom:4px;">Snapshot</label>
    <textarea id="llm-snapshot-markdown"
      style="width:100%;height:260px;padding:8px 10px;border:1px solid #ddd;border-radius:6px;font-size:12px;font-family:monospace;box-sizing:border-box;resize:vertical;"></textarea>

    <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:14px;">
      <button id="llm-snapshot-cancel"
        style="padding:7px 14px;border-radius:6px;border:1px solid #ddd;background:#fff;cursor:pointer;font-size:13px;">
        Cancel
      </button>
      <button id="llm-snapshot-save"
        style="padding:7px 14px;border-radius:6px;border:none;background:#5f3fce;color:#fff;cursor:pointer;font-size:13px;font-weight:500;">
        Save
      </button>
    </div>
  `;
    const titleInput = card.querySelector("#llm-snapshot-title");
    const domainInput = card.querySelector("#llm-snapshot-domain");
    const projectInput = card.querySelector("#llm-snapshot-project");
    const tagsInput = card.querySelector("#llm-snapshot-tags");
    const markdownInput = card.querySelector("#llm-snapshot-markdown");
    titleInput.value = params.initialTitle;
    domainInput.value = params.initialDomain;
    projectInput.value = params.initialProject;
    tagsInput.value = params.initialTags.join(", ");
    markdownInput.value = params.initialMarkdown;
    const attachDatalist = (input, listId, values) => {
      if (!values.length) return;
      input.setAttribute("list", listId);
      const dl = document.createElement("datalist");
      dl.id = listId;
      for (const val of values) {
        const opt = document.createElement("option");
        opt.value = val;
        dl.appendChild(opt);
      }
      card.appendChild(dl);
    };
    if (params.registry) {
      attachDatalist(domainInput, "llm-snapshot-domains-list", params.registry.domains);
      attachDatalist(projectInput, "llm-snapshot-projects-list", params.registry.projects);
      attachDatalist(tagsInput, "llm-snapshot-tags-list", params.registry.tags);
    }
    card.querySelector("#llm-snapshot-cancel").addEventListener("click", () => {
      closeSnapshotModal();
    });
    card.querySelector("#llm-snapshot-save").addEventListener("click", async () => {
      const title = titleInput.value.trim() || params.initialTitle;
      const domain = domainInput.value.trim();
      const project = projectInput.value.trim();
      const tags = tagsInput.value.split(",").map((t) => t.trim()).filter(Boolean).slice(0, 3);
      const markdown = markdownInput.value.trim();
      await onSave(title, domain, project, tags, markdown);
      closeSnapshotModal();
    });
    overlay.addEventListener("click", (event) => {
      if (event.target === overlay) {
        closeSnapshotModal();
      }
    });
    overlay.appendChild(card);
    document.body.appendChild(overlay);
  }
  function closeSnapshotModal() {
    const existing = document.getElementById(MODAL_ID);
    if (existing) {
      existing.remove();
    }
  }
  var FOCUS_MODAL_ID = "llm-snapshot-focus-modal";
  function openFocusModal(onGenerate) {
    const existing = document.getElementById(FOCUS_MODAL_ID);
    if (existing) existing.remove();
    const overlay = document.createElement("div");
    overlay.id = FOCUS_MODAL_ID;
    overlay.style.position = "fixed";
    overlay.style.inset = "0";
    overlay.style.background = "rgba(0, 0, 0, 0.35)";
    overlay.style.zIndex = "1000000";
    overlay.style.display = "flex";
    overlay.style.alignItems = "center";
    overlay.style.justifyContent = "center";
    const card = document.createElement("div");
    card.style.width = "min(480px, 90vw)";
    card.style.background = "white";
    card.style.borderRadius = "12px";
    card.style.padding = "20px";
    card.style.fontFamily = "-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
    card.innerHTML = `
    <h2 style="margin:0 0 6px;font-size:15px;">Create Snapshot</h2>
    <p style="margin:0 0 14px;font-size:13px;color:#666;">Optionally focus this snapshot on a specific topic.</p>
    <input id="llm-snapshot-focus-input"
      placeholder="e.g. the auth discussion, pricing model decision\u2026"
      style="width:100%;padding:7px 10px;border:1px solid #ddd;border-radius:6px;font-size:13px;box-sizing:border-box;margin-bottom:14px;" />
    <div style="display:flex;gap:8px;justify-content:flex-end;">
      <button id="llm-snapshot-focus-skip"
        style="padding:7px 14px;border-radius:6px;border:1px solid #ddd;background:#fff;cursor:pointer;font-size:13px;">
        Skip
      </button>
      <button id="llm-snapshot-focus-generate"
        style="padding:7px 14px;border-radius:6px;border:none;background:#5f3fce;color:#fff;cursor:pointer;font-size:13px;font-weight:500;">
        Generate Snapshot \u2192
      </button>
    </div>
  `;
    const input = card.querySelector("#llm-snapshot-focus-input");
    const submit = (focus) => {
      overlay.remove();
      onGenerate(focus);
    };
    card.querySelector("#llm-snapshot-focus-skip").addEventListener("click", () => submit(""));
    card.querySelector("#llm-snapshot-focus-generate").addEventListener(
      "click",
      () => submit(input.value.trim())
    );
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") submit(input.value.trim());
      if (e.key === "Escape") overlay.remove();
    });
    overlay.addEventListener("click", (e) => {
      if (e.target === overlay) overlay.remove();
    });
    overlay.appendChild(card);
    document.body.appendChild(overlay);
    setTimeout(() => input.focus(), 50);
  }

  // src/content/index.ts
  function getThreadContext() {
    const threadTitle = extractThreadTitle();
    return {
      thread_key: deriveThreadKey(window.location.href, threadTitle),
      page_url: window.location.href,
      thread_title: threadTitle,
      captured_at: (/* @__PURE__ */ new Date()).toISOString()
    };
  }
  async function createSnapshotFlow(focus = "") {
    const context = getThreadContext();
    setButtonLoading(true);
    try {
      const registry = await chrome.runtime.sendMessage({
        type: "GET_TAG_REGISTRY"
      });
      const prompt = buildSnapshotPrompt(registry, focus || void 0);
      const baselineCopyCount = document.querySelectorAll(
        '[data-testid="action-bar-copy"]'
      ).length;
      const injected = injectPromptIntoComposer(prompt);
      if (!injected) {
        throw new Error("Could not find the Claude composer. Make sure you are on a conversation page.");
      }
      const submitted = await submitComposer();
      if (!submitted) {
        throw new Error("Could not submit the prompt. Try clicking Send manually.");
      }
      const responseText = await waitForNewResponse(baselineCopyCount);
      if (!responseText) {
        throw new Error("Could not capture Claude's response.");
      }
      const { frontMatter, content } = parseFrontMatter(responseText);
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
          const response = await chrome.runtime.sendMessage({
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
          });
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
  function injectSnapshotUI() {
    injectCreateSnapshotButton(() => {
      openFocusModal((focus) => {
        void createSnapshotFlow(focus);
      });
    });
  }
  chrome.runtime.onMessage.addListener(
    (request, _sender, sendResponse) => {
      if (request.type === "INJECT_SNAPSHOTS" && request.payload) {
        const ok = injectPromptIntoComposer(request.payload.combined_markdown);
        sendResponse({ ok });
      }
      return true;
    }
  );
  injectSnapshotUI();
})();
//# sourceMappingURL=content.js.map