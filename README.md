# LLM Snapshot

A Chrome extension for Claude.ai that turns conversations into portable context files — so your thinking survives the next thread.

> **Alpha.** Rough edges exist. The core loop works.

---

## The Problem

Claude is excellent. It's also amnesiac by design.

Every conversation starts from zero. If you're doing deep work — a product strategy that's evolving over weeks, an architecture that required three sessions to reason through, a research thread you keep returning to — you hit a ceiling fast. You're not just fighting the context window. You're fighting the fact that *you* have to remember everything, reconstruct everything, re-explain everything, every single time.

The LLM optimizes for the session. You're trying to optimize for the project.

## A Different Way to Think About Threads

The shift this tool requires is small but meaningful:

**Threads are disposable. Snapshots are not.**

A thread is a working session — a conversation you have, extract value from, and move on from. It's not where the knowledge lives. It's where the thinking happens. When the thread ends, the insight should go somewhere permanent. That somewhere is a snapshot.

Create a snapshot whenever you:

- Reach a meaningful conclusion or decision
- Want to pause work and resume it later
- End a session that built on prior thinking
- Finish exploring a question and know where you landed

A snapshot is a structured markdown file: summary, current state, open questions, next actions. Small enough to scan in 30 seconds. Specific enough to fully reload the context.

The next time you open Claude, you load the relevant snapshots into a new conversation. Claude reads them. You're back in the room.

---

## How It Works

The extension adds a **Create Snapshot** button to your Claude.ai conversation page. When you click it:

1. It injects a structured summarization prompt into Claude's composer and submits it automatically
2. Claude generates the snapshot — summary, current state, open questions, next actions, plus metadata (domain, project, tags)
3. A review modal appears so you can edit anything before saving
4. The snapshot is saved to `Downloads/Snapshots/[domain]/[project]/[title]-[date].md`

No API key. No separate account. Uses your existing Claude plan.

---

## Installation

This extension is not on the Chrome Web Store. You received a link to a GitHub Release — install it in developer mode:

1. Download the zip file from the release page and unzip it — you'll get a folder with a `manifest.json` at the root
2. Open Chrome → `chrome://extensions`
3. Enable **Developer mode** (toggle in the top-right corner)
4. Click **Load unpacked** → a folder picker opens. Navigate to the unzipped folder, **single-click it to highlight it** (do not double-click to open it), then click **Select Folder**
5. Navigate to any Claude.ai conversation

The **Create Snapshot** button will appear at the bottom-right corner of the page.

> **Updating:** When a new version is released, download the new zip, unzip it, and on `chrome://extensions` click the refresh icon on the LLM Snapshot card. No need to re-enable developer mode.

---

## Creating a Snapshot

**When to do it:** Any time you've reached a natural pause — a decision made, a question answered, a session ending.

**Steps:**

1. Click **Create Snapshot** on any Claude.ai conversation page
2. A small prompt appears: **"Focus on a specific topic?"** — this is optional. If your conversation covered multiple threads and you only want to snapshot one of them, type a short description (e.g. `the auth discussion`, `pricing model decision`). Hit Enter or click **Generate Snapshot →**. Leave it blank and click **Skip** to snapshot the full conversation.
3. Claude generates the snapshot automatically (the button shows "Generating…")
4. A review modal appears with the generated snapshot pre-filled:
   - **Title** — edit to something meaningful
   - **Domain** — the broad subject area (e.g. `product-strategy`, `backend-infra`). Claude suggests one; you can change it.
   - **Project** — optional. Use this if the conversation belongs to a named workstream (e.g. `llm-snapshot`, `q2-roadmap`)
   - **Tags** — up to 3 hyphenated concepts (e.g. `context-management`, `mvp`, `taxonomy`). Claude pre-fills these; edit freely.
   - **Snapshot** — the markdown content itself. Edit freely.
5. Click **Save** — the file downloads automatically

**Where files go:** Your system's default Downloads folder — typically `C:\Users\[your name]\Downloads\Snapshots\[domain]\[project]\[title-slug]-[tag]-[date].md` on Windows, or `~/Downloads/Snapshots/...` on Mac.

Chrome will prompt you about download location on first use. You can point it anywhere — but pick a consistent location and stick with it. The folder structure inside `Snapshots/` is created automatically.

---

## Loading Snapshots into Claude

Click the **extension icon** in your Chrome toolbar to open the snapshot picker.

- Snapshots are grouped by **Domain → Project**
- Check one or more snapshots to select them
- The toolbar shows how many are selected and an estimated word count
- A **⚠ large** warning appears if the combined content is likely to consume significant context
- Click **Load into Claude** — the selected snapshots are injected into the active Claude.ai tab

Claude will read the snapshots and ask what you want to focus on. From there, you're back in context.

**Tip:** You don't have to load everything. Loading 1-2 tightly relevant snapshots is usually better than loading 6 loosely related ones.

---

## Tag Taxonomy (Optional)

Claude auto-assigns domain, project, and tags when it generates a snapshot. You can edit them in the review modal before saving.

**How `tags.md` works:**

Every time you save a snapshot, the extension automatically writes a `tags.md` file to `Downloads/Snapshots/tags.md`. This file is a human-readable record of every domain, project, and tag you've used — useful for reference or cleanup. The extension stores the live registry in its own local database (IndexedDB), which is what actually powers the dropdown suggestions when you create a snapshot.

`tags.md` is overwritten silently on every save. If Chrome is set to ask where to save each file, you'll see a download prompt for `tags.md` each time — just confirm the same location. To avoid this, set Chrome to download automatically: **Settings → Downloads → disable "Ask where to save each file"**.

**If your taxonomy gets messy** (duplicate domains, inconsistent naming), you can use [Cowork](https://www.anthropic.com) — Anthropic's desktop agent — to clean up the `tags.md` file and rename files accordingly. This is optional and manual for now.

---

## Settings

Click the extension icon → **Settings** tab.

**Registry editor:** Shows all domains, projects, and tags stored in the dropdown registry. Click **×** next to any entry to remove it. This only affects future dropdown suggestions — existing snapshot files are not changed.

**Restore from files:** If you reinstall Chrome, switch computers, or lose your local database for any reason, your snapshots still exist as `.md` files in your Downloads folder. Use **Select .md files…** to re-import them — the extension will reconstruct its database from the file contents. Select all your snapshot files (not `tags.md`) and click Open.

---

## Known Limitations (Alpha)

- **Selector fragility.** The extension injects into Claude.ai's composer by finding the right DOM element. If Anthropic updates their UI, the button may stop working until we patch it.
- **Response capture.** The extension waits for Claude to finish responding by watching for specific page elements. On very slow connections this can time out.
- **No sync.** Snapshots are local files. No cloud backup, no cross-device access. This is intentional for now.
- **50 snapshot limit** in the popup. Older snapshots are still on disk, just not shown.
- **Chrome only.** MV3 extension. Firefox support not planned for alpha.

---

## Feedback

This is alpha software shared with a small group. If something breaks, note what you were doing and what happened. The most useful reports include:

- Which page you were on (new conversation, mid-conversation, project page)
- What the button showed when it failed
- Whether a file appeared in your Downloads folder

---

*Built on Claude.ai. Not affiliated with Anthropic.*
