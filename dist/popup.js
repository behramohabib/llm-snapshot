"use strict";
(() => {
  // src/ui/popup.ts
  async function loadSnapshots() {
    const response = await chrome.runtime.sendMessage({
      type: "LIST_RECENT_SNAPSHOTS",
      limit: 50
    });
    if (Array.isArray(response)) return response;
    throw new Error(response.error);
  }
  function groupSnapshots(snapshots) {
    const domainMap = /* @__PURE__ */ new Map();
    for (const snap of snapshots) {
      const domain = snap.domain || (snap.extracted_keywords?.[0] ? snap.extracted_keywords[0].charAt(0).toUpperCase() + snap.extracted_keywords[0].slice(1) : "Uncategorized");
      const project = snap.project || "";
      if (!domainMap.has(domain)) domainMap.set(domain, /* @__PURE__ */ new Map());
      const projectMap = domainMap.get(domain);
      if (!projectMap.has(project)) projectMap.set(project, []);
      projectMap.get(project).push(snap);
    }
    const domains = [...domainMap.entries()].map(([domain, projectMap]) => {
      const projects = [...projectMap.entries()].map(([project, snaps]) => ({
        project,
        snapshots: snaps.sort((a, b) => b.created_at.localeCompare(a.created_at))
      })).sort((a, b) => b.snapshots[0].created_at.localeCompare(a.snapshots[0].created_at));
      return { domain, projects };
    });
    return domains.sort((a, b) => {
      const aDate = a.projects[0].snapshots[0].created_at;
      const bDate = b.projects[0].snapshots[0].created_at;
      return bDate.localeCompare(aDate);
    });
  }
  function formatDate(iso) {
    return new Date(iso).toLocaleDateString(void 0, { month: "short", day: "numeric" });
  }
  function estimateWords(markdown) {
    return markdown.split(/\s+/).filter(Boolean).length;
  }
  var selectedIds = /* @__PURE__ */ new Set();
  var allSnapshots = [];
  function updateToolbar() {
    const loadBtn = document.getElementById("load-btn");
    const info = document.getElementById("selection-info");
    if (selectedIds.size === 0) {
      loadBtn.disabled = true;
      info.textContent = "";
      return;
    }
    loadBtn.disabled = false;
    const selected = allSnapshots.filter((s) => selectedIds.has(s.snapshot_id));
    const wordCount = selected.reduce((sum, s) => sum + estimateWords(s.snapshot_markdown), 0);
    const isLarge = wordCount > 3e3;
    info.innerHTML = `${selectedIds.size} selected \xB7 ~${wordCount.toLocaleString()} words${isLarge ? ' \xB7 <span class="warn">\u26A0 large</span>' : ""}`;
  }
  function makeSnapshotRow(snap) {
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
    <div class="snapshot-meta">${metaParts.join(" \xB7 ")}</div>
  `;
    row.appendChild(checkbox);
    row.appendChild(label);
    return row;
  }
  function render(snapshots) {
    allSnapshots = snapshots;
    const container = document.getElementById("snapshot-list");
    const totalEl = document.getElementById("total-count");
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
  document.getElementById("load-btn").addEventListener("click", async () => {
    if (selectedIds.size === 0) return;
    const btn = document.getElementById("load-btn");
    btn.textContent = "Loading\u2026";
    btn.disabled = true;
    try {
      const response = await chrome.runtime.sendMessage({
        type: "LOAD_SNAPSHOTS",
        payload: { snapshot_ids: [...selectedIds] }
      });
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
  void loadSnapshots().then(render).catch((err) => {
    document.getElementById("snapshot-list").innerHTML = `
      <div class="empty">Error loading snapshots: ${String(err)}</div>`;
  });
  async function loadRegistry() {
    return await chrome.runtime.sendMessage({ type: "GET_TAG_REGISTRY" });
  }
  function parseMdFile(content, filename = "") {
    const match = content.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
    if (match) {
      const fm = {};
      for (const line of match[1].split(/\r?\n/)) {
        const colon = line.indexOf(":");
        if (colon === -1) continue;
        fm[line.slice(0, colon).trim().toLowerCase()] = line.slice(colon + 1).trim();
      }
      const dateStr = fm["date"] || (/* @__PURE__ */ new Date()).toISOString().split("T")[0];
      return {
        title: fm["title"] || "Imported Snapshot",
        created_at: dateStr.includes("T") ? dateStr : `${dateStr}T00:00:00.000Z`,
        domain: fm["domain"] || void 0,
        project: fm["project"] || void 0,
        topics: fm["tags"] ? fm["tags"].split(",").map((t) => t.trim()).filter(Boolean) : [],
        snapshot_markdown: match[2].trim()
      };
    }
    const headingMatch = content.match(/^#\s+(.+)/m);
    const title = headingMatch ? headingMatch[1].trim() : filename.replace(/\.md$/i, "");
    const dateMatch = filename.match(/(\d{4}-\d{2}-\d{2})/);
    const created_at = dateMatch ? `${dateMatch[1]}T00:00:00.000Z` : (/* @__PURE__ */ new Date()).toISOString();
    return { title, created_at, topics: [], snapshot_markdown: content.trim() };
  }
  function renderSettings(registry) {
    const panel = document.getElementById("settings-panel");
    panel.innerHTML = "";
    const sections = [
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
          btn.textContent = "\xD7";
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
    note.textContent = "Removing a value affects dropdown suggestions only. Existing snapshot files are not renamed.";
    panel.appendChild(note);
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
      importStatus.textContent = `Importing ${files.length} file${files.length !== 1 ? "s" : ""}\u2026`;
      importStatus.className = "import-status";
      let ok = 0;
      const failedNames = [];
      for (const file of files) {
        const text = await file.text();
        const parsed = parseMdFile(text, file.name);
        const response = await chrome.runtime.sendMessage({
          type: "IMPORT_SNAPSHOT",
          payload: parsed
        });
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
      void loadSnapshots().then(render);
      fileInput.value = "";
    });
    const importBtn = document.createElement("button");
    importBtn.className = "import-btn";
    importBtn.textContent = "Select .md files\u2026";
    importBtn.addEventListener("click", () => fileInput.click());
    importSection.appendChild(fileInput);
    importSection.appendChild(importBtn);
    importSection.appendChild(importStatus);
    panel.appendChild(importSection);
  }
  var tabSnapshots = document.getElementById("tab-snapshots");
  var tabSettings = document.getElementById("tab-settings");
  var toolbar = document.getElementById("toolbar");
  var snapshotList = document.getElementById("snapshot-list");
  var settingsPanel = document.getElementById("settings-panel");
  function switchTab(tab) {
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
})();
//# sourceMappingURL=popup.js.map