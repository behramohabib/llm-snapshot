import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import type { SnapshotRecord, TagRegistry, TelemetryEvent } from "../shared/types";

interface TagRegistryRecord {
  id: "singleton";
  domains: string[];
  projects: string[];
  tags: string[];
}

interface SnapshotDB extends DBSchema {
  snapshots: {
    key: string;
    value: SnapshotRecord;
    indexes: { "by-created-at": string; "by-thread-key": string };
  };
  events: {
    key: string;
    value: TelemetryEvent;
    indexes: { "by-ts": string; "by-type": string };
  };
  tagRegistry: {
    key: string;
    value: TagRegistryRecord;
  };
}

let dbPromise: Promise<IDBPDatabase<SnapshotDB>> | null = null;

function getDb(): Promise<IDBPDatabase<SnapshotDB>> {
  if (!dbPromise) {
    dbPromise = openDB<SnapshotDB>("llm-snapshot-mvp", 2, {
      upgrade(db, oldVersion) {
        if (oldVersion < 1) {
          const snapshots = db.createObjectStore("snapshots", { keyPath: "snapshot_id" });
          snapshots.createIndex("by-created-at", "created_at");
          snapshots.createIndex("by-thread-key", "thread_key");
          const events = db.createObjectStore("events", { keyPath: "event_id" });
          events.createIndex("by-ts", "ts");
          events.createIndex("by-type", "type");
        }
        if (oldVersion < 2) {
          db.createObjectStore("tagRegistry", { keyPath: "id" });
        }
      }
    });
  }
  return dbPromise;
}

// ---------------------------------------------------------------------------
// Snapshots
// ---------------------------------------------------------------------------

export async function putSnapshot(snapshot: SnapshotRecord): Promise<void> {
  const db = await getDb();
  await db.put("snapshots", snapshot);
}

export async function listSnapshots(limit = 20): Promise<SnapshotRecord[]> {
  const db = await getDb();
  const all = await db.getAllFromIndex("snapshots", "by-created-at");
  return all.sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, limit);
}

export async function getSnapshot(snapshotId: string): Promise<SnapshotRecord | undefined> {
  const db = await getDb();
  return db.get("snapshots", snapshotId);
}

// ---------------------------------------------------------------------------
// Events
// ---------------------------------------------------------------------------

export async function appendEvent(event: TelemetryEvent): Promise<void> {
  const db = await getDb();
  await db.put("events", event);
}

export async function listEvents(): Promise<TelemetryEvent[]> {
  const db = await getDb();
  return db.getAllFromIndex("events", "by-ts");
}

// ---------------------------------------------------------------------------
// Tag registry
// ---------------------------------------------------------------------------

const EMPTY_REGISTRY: TagRegistry = { domains: [], projects: [], tags: [] };

export async function getTagRegistry(): Promise<TagRegistry> {
  const db = await getDb();
  const record = await db.get("tagRegistry", "singleton");
  if (!record) return { ...EMPTY_REGISTRY };
  return { domains: record.domains, projects: record.projects, tags: record.tags };
}

export async function deleteRegistryItem(
  itemType: "domains" | "projects" | "tags",
  value: string
): Promise<void> {
  const db = await getDb();
  const existing = await db.get("tagRegistry", "singleton");
  if (!existing) return;
  existing[itemType] = existing[itemType].filter((v) => v !== value);
  await db.put("tagRegistry", existing);
}

export async function mergeTagRegistry(
  newDomains: string[],
  newProjects: string[],
  newTags: string[]
): Promise<void> {
  const db = await getDb();
  const existing = await db.get("tagRegistry", "singleton");
  const current: TagRegistryRecord = existing ?? {
    id: "singleton",
    domains: [],
    projects: [],
    tags: []
  };

  // Append only entries that don't already exist (case-insensitive)
  const merge = (arr: string[], additions: string[]) => {
    const lower = new Set(arr.map((s) => s.toLowerCase()));
    const fresh = additions.filter((s) => s && !lower.has(s.toLowerCase()));
    return [...arr, ...fresh];
  };

  const updated: TagRegistryRecord = {
    id: "singleton",
    domains: merge(current.domains, newDomains),
    projects: merge(current.projects, newProjects.filter(Boolean)),
    tags: merge(current.tags, newTags)
  };

  await db.put("tagRegistry", updated);
}
