# RecallDSA

Local-first Manifest V3 spaced-repetition browser extension for retaining DSA problems solved on **LeetCode** and **Codeforces** using a modified SM-2 scheduler, pattern tagging, and concise "Aha!" notes.

- **100% Local-First**: Zero backend, zero paid APIs, zero telemetry.
- **Split-Tier Storage**: Compact SM-2 schedules sync across devices via `storage.sync` (chunked under 8 KB/item), while notes, complexity, snippets, and review history stay in `storage.local`.
- **Portable Backups**: 1-click JSON export/import (Merge or Overwrite) and optional user-owned GitHub Markdown backup (`notes/<platform>/<id>.md`).

## Install on Chrome / Brave / Edge (Load Unpacked)

1. Download and unzip `recalldsa-chromium.zip` from the latest Release (or build locally with `npm run build:chromium`).
2. Open `chrome://extensions` (or `brave://extensions` / `edge://extensions`) and enable **Developer mode**.
3. Click **Load unpacked** and select the extracted folder (or `dist/chromium/`).

## Build from Source

Requires **Node.js 20+**.

```bash
npm ci
npm test
npm run typecheck
npm run build:all
```

Build outputs:
- `dist/chromium/` — Manifest V3 package for Chromium-based browsers (`npm run build:chromium`)
- `dist/firefox/` — Manifest V3 package for Firefox (`npm run build:firefox`)
