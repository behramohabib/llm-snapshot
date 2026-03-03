import { z } from "zod";

export const threadContextSchema = z.object({
  thread_key: z.string().min(1),
  page_url: z.string().url(),
  thread_title: z.string().min(1).optional(),
  captured_at: z.string().datetime()
});

export const messageSchema = z.object({
  role: z.enum(["user", "assistant", "unknown"]),
  text: z.string().min(1)
});

export const snapshotCreateInputSchema = z.object({
  thread_context: threadContextSchema,
  messages: z.array(messageSchema).max(20),
  title: z.string().min(1).optional(),
  domain: z.string().optional(),
  project: z.string().optional(),
  topics: z.array(z.string().min(1)).max(10).optional(),
  snapshot_markdown: z.string().min(1).optional()
});

export const snapshotRecordSchema = z.object({
  snapshot_id: z.string().min(1),
  created_at: z.string().datetime(),
  thread_key: z.string().min(1),
  title: z.string().min(1),
  domain: z.string().optional(),
  project: z.string().optional(),
  topics: z.array(z.string()),
  snapshot_markdown: z.string().min(1),
  extracted_keywords: z.array(z.string()).optional()
});

export const telemetryEventSchema = z.object({
  event_id: z.string().min(1),
  ts: z.string().datetime(),
  type: z.enum([
    "snapshot_created",
    "snapshot_opened",
    "related_shown",
    "related_clicked",
    "snapshot_loaded_into_chat",
    "snapshot_deleted",
    "export_triggered"
  ]),
  snapshot_id: z.string().optional(),
  thread_key: z.string().optional(),
  properties: z.record(z.unknown()).optional()
});
