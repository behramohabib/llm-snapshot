import { snapshotCreateInputSchema, telemetryEventSchema } from "../shared/schema";
import { buildSnapshotMarkdown } from "../shared/snapshotTemplate";
import type { SnapshotRecord, TagRegistry, TelemetryEvent } from "../shared/types";
import {
  appendEvent,
  deleteRegistryItem,
  getSnapshot,
  getTagRegistry,
  listEvents,
  listSnapshots,
  mergeTagRegistry,
  putSnapshot
} from "../storage/db";

type MessageRequest =
  | { type: "PING" }
  | { type: "GET_TAG_REGISTRY" }
  | { type: "CREATE_SNAPSHOT"; payload: unknown }
  | { type: "LIST_RECENT_SNAPSHOTS"; limit?: number }
  | { type: "LIST_EVENTS" }
  | { type: "LOAD_SNAPSHOTS"; payload: { snapshot_ids: string[] } }
  | { type: "DELETE_REGISTRY_ITEM"; payload: { itemType: "domains" | "projects" | "tags"; value: string } }
  | { type: "IMPORT_SNAPSHOT"; payload: { title: string; created_at: string; domain?: string; project?: string; topics: string[]; snapshot_markdown: string } };

function makeEvent(input: Omit<TelemetryEvent, "event_id" | "ts">): TelemetryEvent {
  return telemetryEventSchema.parse({
    event_id: crypto.randomUUID(),
    ts: new Date().toISOString(),
    ...input
  });
}

function slugify(text: string, maxLen: number): string {
  return text
    .replace(/[^a-z0-9]/gi, "-")
    .toLowerCase()
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .substring(0, maxLen);
}

function buildTagsMd(registry: TagRegistry): string {
  return [
    "# Snapshot Tags",
    "",
    "## Domains",
    ...registry.domains,
    "",
    "## Projects",
    ...registry.projects,
    "",
    "## Tags",
    ...registry.tags,
    ""
  ].join("\n");
}

export async function createSnapshot(payload: unknown): Promise<SnapshotRecord> {
  const input = snapshotCreateInputSchema.parse(payload);
  const timestamp = new Date().toISOString();
  const snapshotId = crypto.randomUUID();

  const generated = buildSnapshotMarkdown(input.thread_context, input.messages, input.title);

  const domain = input.domain?.trim() || undefined;
  const project = input.project?.trim() || undefined;
  const tags = input.topics ?? [];

  const record: SnapshotRecord = {
    snapshot_id: snapshotId,
    created_at: timestamp,
    thread_key: input.thread_context.thread_key,
    title: input.title?.trim() || input.thread_context.thread_title || "Untitled Snapshot",
    domain,
    project,
    topics: tags,
    snapshot_markdown: input.snapshot_markdown ?? generated.markdown,
    extracted_keywords: generated.keywords
  };

  await putSnapshot(record);
  await appendEvent(
    makeEvent({
      type: "snapshot_created",
      snapshot_id: snapshotId,
      thread_key: input.thread_context.thread_key
    })
  );

  // Build front matter to prepend to the saved file
  const frontMatterLines = [
    "---",
    `Title: ${record.title}`,
    `Date: ${timestamp.split("T")[0]}`,
    ...(domain ? [`Domain: ${domain}`] : []),
    ...(project ? [`Project: ${project}`] : []),
    ...(tags.length ? [`Tags: ${tags.join(", ")}`] : []),
    "---",
    ""
  ];
  const fileContent = frontMatterLines.join("\n") + "\n" + record.snapshot_markdown;

  // Construct file path: Snapshots/[domain]/[project?]/[title-slug]-[tag1?]-[date].md
  const dateStr = timestamp.split("T")[0];
  const titleSlug = slugify(record.title, 50);
  const domainSlug = domain ? slugify(domain, 30) : "general";
  const projectSlug = project ? slugify(project, 30) : null;
  const firstTagSlug = tags.length > 0 ? slugify(tags[0], 20) : null;

  const filenameParts = [titleSlug];
  if (firstTagSlug) filenameParts.push(firstTagSlug);
  filenameParts.push(dateStr);

  const pathParts = ["Snapshots", domainSlug];
  if (projectSlug) pathParts.push(projectSlug);
  pathParts.push(`${filenameParts.join("-")}.md`);
  const filename = pathParts.join("/");

  const dataUrl = `data:text/markdown;charset=utf-8,${encodeURIComponent(fileContent)}`;
  await chrome.downloads.download({ url: dataUrl, filename });

  // Update tag registry in IndexedDB and write tags.md
  await mergeTagRegistry(
    domain ? [domain] : [],
    project ? [project] : [],
    tags
  );
  const updatedRegistry = await getTagRegistry();
  const tagsMdContent = buildTagsMd(updatedRegistry);
  const tagsMdUrl = `data:text/markdown;charset=utf-8,${encodeURIComponent(tagsMdContent)}`;
  await chrome.downloads.download({
    url: tagsMdUrl,
    filename: "Snapshots/tags.md",
    conflictAction: "overwrite"
  });

  return record;
}

async function loadSnapshots(
  payload: { snapshot_ids: string[] }
): Promise<{ ok: boolean } | { error: string }> {
  const snapshots = (
    await Promise.all(payload.snapshot_ids.map((id) => getSnapshot(id)))
  ).filter((s): s is SnapshotRecord => s !== undefined);

  if (!snapshots.length) {
    return { error: "None of the selected snapshots could be found." };
  }

  const parts = snapshots.map((s) => `---\n\n${s.snapshot_markdown.trim()}`);
  const combined = [
    "Here are my prior context snapshots. Please read them and help me continue my work:\n",
    ...parts,
    "\n---\n\nBased on these snapshots, what are the key open threads I should focus on next?"
  ].join("\n\n");

  const tabs = await chrome.tabs.query({ url: "https://claude.ai/*" });
  const targetTab = tabs.find((t) => t.id !== undefined);
  if (!targetTab?.id) {
    return { error: "No Claude.ai tab found. Please open Claude.ai first, then try again." };
  }

  await chrome.tabs.sendMessage(targetTab.id, {
    type: "INJECT_SNAPSHOTS",
    payload: { combined_markdown: combined }
  });

  for (const snap of snapshots) {
    await appendEvent(
      makeEvent({
        type: "snapshot_opened",
        snapshot_id: snap.snapshot_id,
        thread_key: snap.thread_key
      })
    );
  }

  return { ok: true };
}

export async function handleMessage(request: MessageRequest): Promise<unknown> {
  if (request.type === "PING") {
    return { type: "PONG" };
  }
  if (request.type === "GET_TAG_REGISTRY") {
    return getTagRegistry();
  }
  if (request.type === "CREATE_SNAPSHOT") {
    return createSnapshot(request.payload);
  }
  if (request.type === "LIST_RECENT_SNAPSHOTS") {
    return listSnapshots(request.limit ?? 10);
  }
  if (request.type === "LIST_EVENTS") {
    return listEvents();
  }
  if (request.type === "LOAD_SNAPSHOTS") {
    return loadSnapshots(request.payload);
  }
  if (request.type === "DELETE_REGISTRY_ITEM") {
    await deleteRegistryItem(request.payload.itemType, request.payload.value);
    return { ok: true };
  }
  if (request.type === "IMPORT_SNAPSHOT") {
    const p = request.payload;
    const record: SnapshotRecord = {
      snapshot_id: crypto.randomUUID(),
      thread_key: "imported",
      title: p.title,
      created_at: p.created_at,
      domain: p.domain,
      project: p.project,
      topics: p.topics,
      snapshot_markdown: p.snapshot_markdown
    };
    await putSnapshot(record);
    await mergeTagRegistry(
      p.domain ? [p.domain] : [],
      p.project ? [p.project] : [],
      p.topics
    );
    return { ok: true };
  }
  return { error: "Unknown message type" };
}

if (typeof chrome !== "undefined" && chrome.runtime?.onMessage) {
  chrome.runtime.onMessage.addListener((request: MessageRequest, _sender, sendResponse) => {
    handleMessage(request)
      .then((response) => sendResponse(response))
      .catch((error: unknown) => {
        const message = error instanceof Error ? error.message : "Unknown error";
        sendResponse({ error: message });
      });
    return true;
  });
}
