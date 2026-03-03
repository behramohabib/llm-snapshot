import type { SnapshotRecord, TagRegistry } from "../shared/types";

const ROOT_ID = "llm-snapshot-root";
const MODAL_ID = "llm-snapshot-modal";

function ensureRoot(): HTMLElement {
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

export function injectCreateSnapshotButton(onClick: () => void): void {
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

export function setButtonLoading(loading: boolean): void {
  const root = document.getElementById(ROOT_ID);
  const btn = root?.querySelector<HTMLButtonElement>("button");
  if (!btn) return;
  btn.textContent = loading ? "Generating…" : "Create snapshot";
  btn.disabled = loading;
  btn.style.opacity = loading ? "0.6" : "1";
  btn.style.cursor = loading ? "wait" : "pointer";
}

export interface ModalParams {
  initialTitle: string;
  initialDomain: string;
  initialProject: string;
  initialTags: string[];
  initialMarkdown: string;
  registry?: TagRegistry;
}

export function openSnapshotModal(
  params: ModalParams,
  onSave: (
    title: string,
    domain: string,
    project: string,
    tags: string[],
    markdown: string
  ) => Promise<SnapshotRecord>
): void {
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

  const titleInput = card.querySelector<HTMLInputElement>("#llm-snapshot-title")!;
  const domainInput = card.querySelector<HTMLInputElement>("#llm-snapshot-domain")!;
  const projectInput = card.querySelector<HTMLInputElement>("#llm-snapshot-project")!;
  const tagsInput = card.querySelector<HTMLInputElement>("#llm-snapshot-tags")!;
  const markdownInput = card.querySelector<HTMLTextAreaElement>("#llm-snapshot-markdown")!;

  titleInput.value = params.initialTitle;
  domainInput.value = params.initialDomain;
  projectInput.value = params.initialProject;
  tagsInput.value = params.initialTags.join(", ");
  markdownInput.value = params.initialMarkdown;

  // Attach datalists from registry so users can pick existing values
  const attachDatalist = (input: HTMLInputElement, listId: string, values: string[]): void => {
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

  card.querySelector<HTMLButtonElement>("#llm-snapshot-cancel")!.addEventListener("click", () => {
    closeSnapshotModal();
  });

  card.querySelector<HTMLButtonElement>("#llm-snapshot-save")!.addEventListener("click", async () => {
    const title = titleInput.value.trim() || params.initialTitle;
    const domain = domainInput.value.trim();
    const project = projectInput.value.trim();
    const tags = tagsInput.value
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean)
      .slice(0, 3);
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

export function closeSnapshotModal(): void {
  const existing = document.getElementById(MODAL_ID);
  if (existing) {
    existing.remove();
  }
}

// ---------------------------------------------------------------------------
// Focus modal
// ---------------------------------------------------------------------------

const FOCUS_MODAL_ID = "llm-snapshot-focus-modal";

export function openFocusModal(onGenerate: (focus: string) => void): void {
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
      placeholder="e.g. the auth discussion, pricing model decision…"
      style="width:100%;padding:7px 10px;border:1px solid #ddd;border-radius:6px;font-size:13px;box-sizing:border-box;margin-bottom:14px;" />
    <div style="display:flex;gap:8px;justify-content:flex-end;">
      <button id="llm-snapshot-focus-skip"
        style="padding:7px 14px;border-radius:6px;border:1px solid #ddd;background:#fff;cursor:pointer;font-size:13px;">
        Skip
      </button>
      <button id="llm-snapshot-focus-generate"
        style="padding:7px 14px;border-radius:6px;border:none;background:#5f3fce;color:#fff;cursor:pointer;font-size:13px;font-weight:500;">
        Generate Snapshot →
      </button>
    </div>
  `;

  const input = card.querySelector<HTMLInputElement>("#llm-snapshot-focus-input")!;

  const submit = (focus: string): void => {
    overlay.remove();
    onGenerate(focus);
  };

  card.querySelector("#llm-snapshot-focus-skip")!.addEventListener("click", () => submit(""));
  card.querySelector("#llm-snapshot-focus-generate")!.addEventListener("click", () =>
    submit(input.value.trim())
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
