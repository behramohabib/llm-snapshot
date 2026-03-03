export type Role = "user" | "assistant" | "unknown";

export interface ThreadContext {
  thread_key: string;
  page_url: string;
  thread_title?: string;
  captured_at: string;
}

export interface Message {
  role: Role;
  text: string;
}

export interface TagRegistry {
  domains: string[];
  projects: string[];
  tags: string[];
}

export interface SnapshotFrontMatter {
  title?: string;
  date?: string;
  domain?: string;
  project?: string;
  tags: string[];
}

export interface SnapshotRecord {
  snapshot_id: string;
  created_at: string;
  thread_key: string;
  title: string;
  domain?: string;
  project?: string;
  topics: string[];
  snapshot_markdown: string;
  extracted_keywords?: string[];
}

export interface TelemetryEvent {
  event_id: string;
  ts: string;
  type:
    | "snapshot_created"
    | "snapshot_opened"
    | "related_shown"
    | "related_clicked"
    | "snapshot_loaded_into_chat"
    | "snapshot_deleted"
    | "export_triggered";
  snapshot_id?: string;
  thread_key?: string;
  properties?: Record<string, unknown>;
}

export interface SnapshotCreateInput {
  thread_context: ThreadContext;
  messages: Message[];
  title?: string;
  domain?: string;
  project?: string;
  topics?: string[];
  snapshot_markdown?: string;
}
