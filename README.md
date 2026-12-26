# Language Lecture Web Player

A lightweight, zero-dependency Node.js web server and responsive web player for browsing and controlling local language-learning media files (`.m4a`, `.mp3`, `.mp4`, etc.) by **subject**, **month**, and **episode**.

No `npm install` required — it runs purely on built-in Node.js modules.

## Quick Start

### 1. Configure (`config.json`)
Edit [config.json](config.json) for your machine (Windows PC, Raspberry Pi, Linux server, etc.):

```json
{
  "mediaRoot": "./media",
  "port": 8080,
  "host": "127.0.0.1"
}
```

- Raspberry Pi / Linux example: [config.pi.example.json](config.pi.example.json)
- Set `"host": "0.0.0.0"` to access the player from phones/tablets on the same Wi-Fi network.
- Optionally add a `"subjects"` map to override display titles and language tags per folder:

```json
{
  "mediaRoot": "/mnt/usb/language/lectures",
  "port": 8080,
  "host": "0.0.0.0",
  "subjects": {
    "eng-easy-writing": { "title": "Easy Writing", "lang": "eng" },
    "jpn-elementary": { "title": "Elementary Japanese", "lang": "jpn" },
    "zho-intermediate": { "title": "Intermediate Chinese", "lang": "zho" }
  }
}
```

### 2. Run
- **Windows:** Double-click [start.bat](start.bat) (reads `config.json` automatically).
- **Command line:**
  ```bash
  node server.js
  node server.js --config config.pi.example.json
  node server.js --root /path/to/media --port 8080 --host 0.0.0.0
  ```

Configuration precedence: **CLI flags > Environment variables > `config.json` > Built-in defaults**

| Option | Env Variable | Default | Description |
|---|---|---|---|
| `--config <file>` | `CONFIG_PATH` | `./config.json` | Path to config JSON file |
| `--root <path>` | `MEDIA_ROOT` | `./media` | Root directory containing media files |
| `--port <port>` | `PORT` | `8080` | HTTP server port |
| `--host <addr>` | `HOST` | `127.0.0.1` | Bind address (`0.0.0.0` for LAN access) |

## Expected Folder Structure

```text
<mediaRoot>/
 └─ <subject-folder>/
     └─ <YYYY-MM>/
         └─ sample-eng-course-2026-06-01+Mon+KST0600.m4a
```

- Supported formats: `.m4a`, `.mp4`, `.mp3`, `.wav`, `.ogg`, `.flac`, `.aac`, `.webm`, `.mkv`
- Hidden files/folders (starting with `.`) are skipped.
- Dates (`YYYY-MM-DD`), weekday abbreviations, and broadcast times are parsed automatically when present in the filename; otherwise the filename is displayed as-is.
- The catalog is cached in memory at startup. Click the refresh button (`↻`) in the UI (or call `/api/catalog?refresh=1`) to rescan without restarting the server.

## Features

- **3-level browsing:** Subject → Month → Episode with language filter (`All`, `English`, `Japanese`, `Chinese`, `Other`)
- **Responsive layout:**
  - Phones (iPhone): step-tab navigation (`Subjects` / `Months` / `Episodes`), safe-area support, `100dvh`, thumb-friendly player dock
  - Tablets (iPad): compact 3-column layout with enlarged touch targets
  - Desktop & UHD/4K: fluid scaling with 2-column (`>= 2560px`) and 3-column (`>= 3200px`) episode grids
- **Language-learning player controls:**
  - HTTP `206 Partial Content` Range streaming for instant seeking
  - `-10s`, `-5s`, `+5s`, `+10s` skip buttons
  - Playback speed (`0.75x` – `2.0x`)
  - **A-B repeat** with visual highlight on the seek bar
  - Auto-play next episode
  - Local progress tracking (`localStorage`): resume positions, completion badges, favorites, search, and sort order
  - Light / Dark theme toggle

## Keyboard Shortcuts

- `Space` — Play / Pause
- `←` / `→` — Skip ±5s (`Shift` for ±10s)
- `[` / `]` — Decrease / Increase speed
- `A` / `B` / `C` — Set A, set B, clear A-B repeat
- `P` / `N` — Previous / Next episode
- `M` — Mute / Unmute

## Project Structure

- `server.js` — Lightweight HTTP server (catalog API, Range streaming, static assets)
- `public/index.html` — Web UI markup
- `public/styles.css` — Light/dark themes and responsive breakpoints
- `public/app.js` — Browsing, playback controls, A-B repeat, and `localStorage` state
- `config.json` — Default server configuration
- `config.pi.example.json` — Example configuration for Raspberry Pi / Linux
- `start.bat` — Windows launcher script
- `LICENSE` — GNU General Public License v3.0 (GPL-3.0)

## License

This project is licensed under the [GNU General Public License v3.0 (GPL-3.0)](LICENSE).
