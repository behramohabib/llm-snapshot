import type { SnapshotRecord, TagRegistry } from "../shared/types";

// ---------------------------------------------------------------------------
// Data
// ---------------------------------------------------------------------------

async function loadSnapshots(): Promise<SnapshotRecord[]> {
  const response = (await chrome.runtime.sendMessage({
    type: "LIST_RECENT_SNAPSHOTS",
    limit: 50
  })) as SnapshotRecord[] | { error: string };
  if (Array.isArray(response)) return response;
  throw new Error(response.error);
}

// ---------------------------------------------------------------------------
// Grouping: Domain → Project
// ---------------------------------------------------------------------------

interface ProjectGroup {
  project: string; // "" means no project
  snapshots: SnapshotRecord[];
}

interface DomainGroup {
  domain: string;
  projects: ProjectGroup[];
}

function groupSnapshots(snapshots: SnapshotRecord[]): DomainGroup[] {
  const domainMap = new Map<string, Map<string, SnapshotRecord[]>>();

  for (const snap of snapshots) {
    // Prefer structured domain; fall back to first keyword for old snapshots
    const domain =
      snap.domain ||
      (snap.extracted_keywords?.[0]
        ? snap.extracted_keywords[0].charAt(0).toUpperCase() + snap.extracted_keywords[0].slice(1)
        : "Uncategorized");
    const project = snap.project || "";

    if (!domainMap.has(domain)) domainMap.set(domain, new Map());
    const projectMap = domainMap.get(domain)!;
    if (!projectMap.has(project)) projectMap.set(project, []);
    projectMap.get(project)!.push(snap);
  }

  // Sort domains by most recent snapshot; sort projects within domain similarly
  const domains: DomainGroup[] = [...domainMap.entries()].map(([domain, projectMap]) => {
    const projects: ProjectGroup[] = [...projectMap.entries()]
      .map(([project, snaps]) => ({
        project,
        snapshots: snaps.sort((a, b) => b.created_at.localeCompare(a.created_at))
      }))
      .sort((a, b) => b.snapshots[0].created_at.localeCompare(a.snapshots[0].created_at));
    return { domain, projects };
  });

  return domains.sort((a, b) => {
    const aDate = a.projects[0].snapshots[0].created_at;
    const bDate = b.projects[0].snapshots[0].created_at;
    return bDate.localeCompare(aDate);
  });
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function estimateWords(markdown: string): number {
  return markdown.split(/\s+/).filter(Boolean).length;
}

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

const selectedIds = new Set<string>();
let allSnapshots: SnapshotRecord[] = [];

function updateToolbar(): void {
  const loadBtn = document.getElementById("load-btn") as HTMLButtonElement;
  const info = document.getElementById("selection-info")!;

  if (selectedIds.size === 0) {
    loadBtn.disabled = true;
    info.textContent = "";
    return;
  }

  loadBtn.disabled = false;
  const selected = allSnapshots.filter((s) => selectedIds.has(s.snapshot_id));
  const wordCount = selected.reduce((sum, s) => sum + estimateWords(s.snapshot_markdown), 0);
  const isLarge = wordCount > 3000;
  info.innerHTML = `${selectedIds.size} selected · ~${wordCount.toLocaleString()} words${
    isLarge ? ' · <span class="warn">⚠ large</span>' : ""
  }`;
}

// ---------------------------------------------------------------------------
// Render
// ---------------------------------------------------------------------------

function makeSnapshotRow(snap: SnapshotRecord): HTMLElement {
  const row = document.createElement("div");
  row.className = "snapshot-item";

  const checkbox = document.createElement("input");
  checkbox.type = "checkbox";
  checkbox.id = `snap-${snap.snapshot_id}`;
  checkbox.addEventListener("change", () => {
    if (checkbox.checked) selectedIds.add(snap.snapshot_id);
    else selectedIds.delete(snap.snapshot_id);
    updateToolbar();
  });

  row.addEventListener("click", (e) => {
    if (e.target !== checkbox) {
      checkbox.checked = !checkbox.checked;
      checkbox.dispatchEvent(new Event("change"));
    }
  });

  const metaParts = [formatDate(snap.created_at)];
  if (snap.topics.length > 0) metaParts.push(snap.topics.slice(0, 3).join(", "));

  const label = document.createElement("label");
  label.htmlFor = `snap-${snap.snapshot_id}`;
  label.className = "snapshot-label";
  label.innerHTML = `
    <div class="snapshot-title">${snap.title}</div>
    <div class="snapshot-meta">${metaParts.join(" · ")}</div>
  `;

  row.appendChild(checkbox);
  row.appendChild(label);
  return row;
}

function render(snapshots: SnapshotRecord[]): void {
  allSnapshots = snapshots;
  const container = document.getElementById("snapshot-list")!;
  const totalEl = document.getElementById("total-count")!;
  container.innerHTML = "";

  if (snapshots.length === 0) {
    container.innerHTML = `
      <div class="empty">
        No snapshots yet.<br>
        Open a Claude conversation and click<br>
        <strong>Create Snapshot</strong>.
      </div>`;
    return;
  }

  totalEl.textContent = `${snapshots.length} snapshot${snapshots.length !== 1 ? "s" : ""}`;

  const domainGroups = groupSnapshots(snapshots);

  for (const { domain, projects } of domainGroups) {
    const domainEl = document.createElement("div");
    domainEl.className = "group";

    const domainLabel = document.createElement("div");
    domainLabel.className = "group-label";
    domainLabel.textContent = domain;
    domainEl.appendChild(domainLabel);

    const hasMultipleProjects = projects.length > 1 || projects[0].project !== "";

    for (const { project, snapshots: projSnaps } of projects) {
      // Show project sub-label only if there's meaningful project structure
      if (hasMultipleProjects && project) {
        const projLabel = document.createElement("div");
        projLabel.className = "project-label";
        projLabel.textContent = project;
        domainEl.appendChild(projLabel);
      }

      for (const snap of projSnaps) {
        domainEl.appendChild(makeSnapshotRow(snap));
      }
    }

    container.appendChild(domainEl);
  }
}

// ---------------------------------------------------------------------------
// Load into Claude
// ---------------------------------------------------------------------------

document.getElementById("load-btn")!.addEventListener("click", async () => {
  if (selectedIds.size === 0) return;

  const btn = document.getElementById("load-btn") as HTMLButtonElement;
  btn.textContent = "Loading…";
  btn.disabled = true;

  try {
    const response = (await chrome.runtime.sendMessage({
      type: "LOAD_SNAPSHOTS",
      payload: { snapshot_ids: [...selectedIds] }
    })) as { ok: boolean } | { error: string };

    if ("error" in response) {
      alert(response.error);
      btn.textContent = "Load into Claude";
      btn.disabled = false;
      return;
    }
  } catch (err) {
    alert(`Failed to load: ${String(err)}`);
    btn.textContent = "Load into Claude";
    btn.disabled = false;
    return;
  }

  window.close();
});

// ---------------------------------------------------------------------------
// Init
// ---------------------------------------------------------------------------

void loadSnapshots()
  .then(render)
  .catch((err: unknown) => {
    document.getElementById("snapshot-list")!.innerHTML = `
      <div class="empty">Error loading snapshots: ${String(err)}</div>`;
  });

// ---------------------------------------------------------------------------
// Settings tab
// ---------------------------------------------------------------------------

async function loadRegistry(): Promise<TagRegistry> {
  return (await chrome.runtime.sendMessage({ type: "GET_TAG_REGISTRY" })) as TagRegistry;
}

// ---------------------------------------------------------------------------
// Import helpers
// ---------------------------------------------------------------------------

interface ParsedSnapshot {
  title: string;
  created_at: string;
  domain?: string;
  project?: string;
  topics: string[];
  snapshot_markdown: string;
}

function parseMdFile(content: string, filename = ""): ParsedSnapshot {
  // Try to match a front matter block: ---\n...\n---\n<body>
  const match = content.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);

  if (match) {
    const fm: Record<string, string> = {};
    for (const line of match[1].split(/\r?\n/)) {
      const colon = line.indexOf(":");
      if (colon === -1) continue;
      fm[line.slice(0, colon).trim().toLowerCase()] = line.slice(colon + 1).trim();
    }
    const dateStr = fm["date"] || new Date().toISOString().split("T")[0];
    return {
      title: fm["title"] || "Imported Snapshot",
      created_at: dateStr.includes("T") ? dateStr : `${dateStr}T00:00:00.000Z`,
      domain: fm["domain"] || undefined,
      project: fm["project"] || undefined,
      topics: fm["tags"] ? fm["tags"].split(",").map((t) => t.trim()).filter(Boolean) : [],
      snapshot_markdown: match[2].trim()
    };
  }

  // Fallback for older files with no front matter: extract title from first # heading
  // and date from filename (e.g. "my-topic-2026-02-24.md")
  const headingMatch = content.match(/^#\s+(.+)/m);
  const title = headingMatch ? headingMatch[1].trim() : filename.replace(/\.md$/i, "");
  const dateMatch = filename.match(/(\d{4}-\d{2}-\d{2})/);
  const created_at = dateMatch ? `${dateMatch[1]}T00:00:00.000Z` : new Date().toISOString();
  return { title, created_at, topics: [], snapshot_markdown: content.trim() };
}

function renderSettings(registry: TagRegistry): void {
  const panel = document.getElementById("settings-panel")!;
  panel.innerHTML = "";

  const sections: Array<{ label: string; key: "domains" | "projects" | "tags"; values: string[] }> = [
    { label: "Domains", key: "domains", values: registry.domains },
    { label: "Projects", key: "projects", values: registry.projects },
    { label: "Tags", key: "tags", values: registry.tags }
  ];

  for (const { label, key, values } of sections) {
    const section = document.createElement("div");
    section.className = "settings-section";

    const sectionLabel = document.createElement("div");
    sectionLabel.className = "settings-section-label";
    sectionLabel.textContent = label;
    section.appendChild(sectionLabel);

    if (values.length === 0) {
      const empty = document.createElement("div");
      empty.style.cssText = "font-size:12px;color:#ccc;padding:3px 0 8px;";
      empty.textContent = "None";
      section.appendChild(empty);
    } else {
      for (const value of values) {
        const row = document.createElement("div");
        row.className = "tag-row";

        const span = document.createElement("span");
        span.textContent = value;

        const btn = document.createElement("button");
        btn.className = "delete-btn";
        btn.textContent = "×";
        btn.title = `Remove "${value}"`;
        btn.addEventListener("click", async () => {
          await chrome.runtime.sendMessage({
            type: "DELETE_REGISTRY_ITEM",
            payload: { itemType: key, value }
          });
          const updated = await loadRegistry();
          renderSettings(updated);
        });

        row.appendChild(span);
        row.appendChild(btn);
        section.appendChild(row);
      }
    }

    panel.appendChild(section);
  }

  const note = document.createElement("div");
  note.className = "settings-note";
  note.textContent =
    "Removing a value affects dropdown suggestions only. Existing snapshot files are not renamed.";
  panel.appendChild(note);

  // Import section
  const importSection = document.createElement("div");
  importSection.className = "settings-section";

  const importLabel = document.createElement("div");
  importLabel.className = "settings-section-label";
  importLabel.textContent = "Restore from files";
  importSection.appendChild(importLabel);

  const importStatus = document.createElement("div");
  importStatus.className = "import-status";

  const fileInput = document.createElement("input");
  fileInput.type = "file";
  fileInput.accept = ".md";
  fileInput.multiple = true;
  fileInput.style.display = "none";

  fileInput.addEventListener("change", async () => {
    const files = Array.from(fileInput.files ?? []);
    if (!files.length) return;

    importStatus.textContent = `Importing ${files.length} file${files.length !== 1 ? "s" : ""}…`;
    importStatus.className = "import-status";

    let ok = 0;
    const failedNames: string[] = [];

    for (const file of files) {
      const text = await file.text();
      const parsed = parseMdFile(text, file.name);
      const response = (await chrome.runtime.sendMessage({
        type: "IMPORT_SNAPSHOT",
        payload: parsed
      })) as { ok: boolean } | { error: string };
      if ("ok" in response) ok++;
      else failedNames.push(file.name);
    }

    if (failedNames.length === 0) {
      importStatus.textContent = `${ok} snapshot${ok !== 1 ? "s" : ""} imported.`;
      importStatus.className = "import-status import-status--ok";
    } else {
      importStatus.textContent = `${ok} imported. Failed: ${failedNames.join(", ")}`;
      importStatus.className = "import-status import-status--warn";
    }

    // Refresh snapshot count in header
    void loadSnapshots().then(render);
    // Reset so same files can be re-imported if needed
    fileInput.value = "";
  });

  const importBtn = document.createElement("button");
  importBtn.className = "import-btn";
  importBtn.textContent = "Select .md files…";
  importBtn.addEventListener("click", () => fileInput.click());

  importSection.appendChild(fileInput);
  importSection.appendChild(importBtn);
  importSection.appendChild(importStatus);
  panel.appendChild(importSection);
}

// ---------------------------------------------------------------------------
// Tab switching
// ---------------------------------------------------------------------------

const tabSnapshots = document.getElementById("tab-snapshots") as HTMLButtonElement;
const tabSettings = document.getElementById("tab-settings") as HTMLButtonElement;
const toolbar = document.getElementById("toolbar")!;
const snapshotList = document.getElementById("snapshot-list")!;
const settingsPanel = document.getElementById("settings-panel")!;

function switchTab(tab: "snapshots" | "settings"): void {
  if (tab === "snapshots") {
    toolbar.style.display = "";
    snapshotList.style.display = "";
    settingsPanel.style.display = "none";
    tabSnapshots.classList.add("active");
    tabSettings.classList.remove("active");
  } else {
    toolbar.style.display = "none";
    snapshotList.style.display = "none";
    settingsPanel.style.display = "";
    tabSnapshots.classList.remove("active");
    tabSettings.classList.add("active");
    void loadRegistry().then(renderSettings);
  }
}

tabSnapshots.addEventListener("click", () => switchTab("snapshots"));
tabSettings.addEventListener("click", () => switchTab("settings"));
