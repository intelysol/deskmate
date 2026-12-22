# DeskMate — Windows (Tauri Phase 1 Prototype)

DeskMate is a small Windows companion people keep open all day:
focus timer + break/eye-care guardian, tasks/notes/clipboard snippets,
password tools, scheduler reminders, Prayer & Azan timings with GPS/manual
region, Qibla compass, Jumu'ah reminder, a file toolbox, and a Cloud Sync
Center for Google Drive / OneDrive folder & file selection.

Design: modern Windows blue, clean light + dark mode, custom logo/icons,
Windows 11-style sidebar UI. Built with **Tauri v2** (Rust + WebView2) and a
light Vite + vanilla JS frontend — small installer, fast, tray-resident.

> **Status:** Phase 1 prototype codebase. It was authored and frontend-tested
> on Linux; **no Windows `.exe` was built on that Linux machine** (no Rust /
> Windows toolchain there). Build the installer on Windows locally, or let
> GitHub Actions build it on `windows-latest` — both paths are below.
> Tray, autostart, notifications, GPS permission, and live compass heading
> must be verified on a real Windows PC.

---

## Easiest: get the installer from GitHub Actions (no Rust setup)

1. Create a GitHub repository (for example `deskmate-windows`) and push this
   folder to it:
   ```powershell
   git init
   git add .
   git commit -m "DeskMate Windows Phase 1"
   git branch -M main
   git remote add origin https://github.com/<your-username>/deskmate-windows.git
   git push -u origin main
   ```
2. On GitHub, open **Actions → Build DeskMate for Windows → Run workflow**
   (it also runs automatically on pushes to `main` that touch the app).
3. When the run finishes, open it and download the
   **`DeskMate-Windows-installers`** artifact. Inside are:
   - `DeskMate_0.1.0_x64-setup.exe` — NSIS installer (recommended)
   - `DeskMate_0.1.0_x64_en-US.msi` — MSI installer
4. Run the NSIS `.exe`, install, then launch **DeskMate** from the Start menu.
   Windows SmartScreen may warn because the prototype is unsigned:
   **More info → Run anyway** (only for builds you produced yourself).
   Code-signing / Microsoft Store MSIX signing is a release-phase step.

The workflow is [`.github/workflows/windows-build.yml`](.github/workflows/windows-build.yml).

---

## Build locally on Windows

### Prerequisites (install once)

1. **Windows 10/11 (64-bit)** with **WebView2 Runtime**
   (pre-installed on Windows 11; otherwise install the Evergreen Runtime
   from Microsoft).
2. **Node.js 22 LTS** — https://nodejs.org (includes npm).
3. **Rust (stable, MSVC)** — https://rustup.rs, then:
   ```powershell
   rustup default stable-msvc
   ```
4. **Visual Studio Build Tools** with the **“Desktop development with C++”**
   workload (MSVC compiler + Windows SDK) —
   https://visualstudio.microsoft.com/visual-cpp-build-tools/
5. Optional: **Git** — https://git-scm.com

Full Tauri prerequisites: https://v2.tauri.app/start/prerequisites/

### Develop (hot-reload window)

```powershell
cd deskmate-windows
npm install
npm run tauri:dev
```

This starts Vite on `http://127.0.0.1:5173` and opens the DeskMate window.
Tray icon, close-to-tray, autostart and notifications are active in this mode.

### Build the installer

```powershell
cd deskmate-windows
npm install
npm run tauri:build
```

Outputs appear under:

```text
src-tauri\target\release\deskmate.exe                         (raw app)
src-tauri\target\release\bundle\nsis\DeskMate_0.1.0_x64-setup.exe
src-tauri\target\release\bundle\msi\DeskMate_0.1.0_x64_en-US.msi
```

### Frontend-only preview (any OS, no Rust)

```powershell
npm install
npm run dev      # http://127.0.0.1:5173
npm run build    # outputs dist/
```

Tray/autostart/native notifications/folder dialogs gracefully disable
themselves in a plain browser; everything else works.

---

## What Phase 1 includes

| Area | Included |
|---|---|
| Shell | Sidebar + top bar (clock, next prayer, next reminder), light/dark Windows-blue UI, custom logo/icons |
| Focus & breaks | Focus timer, 20-20-20 eye breaks, water/stretch reminders |
| Daily tools | To-Do, notes, clipboard snippets, password generator/checker (never saved) |
| Scheduler | Reminders with repeat (once/daily/weekdays/weekly), snooze, notifications |
| Prayer & Azan | Offline prayer calculation, 27 cities, GPS + manual override, Karachi/MWL/ISNA/Makkah/Egypt/Dubai methods, Hanafi/Standard Asr, Hijri date, countdown, early reminder, Azan test tone + your own MP3 upload |
| Qibla | Bearing + distance to Makkah, compass dial, live heading where a sensor exists |
| Jumu'ah | Next-Friday countdown, masjid time, early reminder, Thursday prep nudge, checklist |
| File toolbox | Image shrink/convert, text→PDF, PDF check, unit conversion, text tidy — all on-device |
| Cloud sync | Sync Center: Google Drive / OneDrive choice, **multiple folders + file selection** (Tauri dialogs / drag-drop inputs), destination, auto toggle, conflict policy, job list with pause/remove |
| Windows | Tray menu (Open / Next prayer / Focus / Pause Azan / Quit), close-to-tray, start-with-Windows, Windows notifications |

Settings, tasks, notes, snippets, reminders and sync jobs persist locally
(WebView `localStorage` in Phase 1; move to a Rust/SQLite store in Phase 2).

## Honest Phase 1 limits → Phase 2

- **Cloud upload:** Phase 1 records sync jobs and selections and queues them
  with clear status text. It does **not** silently upload yet.
  Phase 2: Rust folder watcher (multiple folders), Google Drive OAuth +
  resumable upload, Microsoft Graph OneDrive sign-in + upload, dedupe/hash,
  retry/backoff, sync history. Only user-selected folders/files ever sync.
- **Background alarms:** Azan/reminder timers run in the frontend while
  DeskMate lives in the tray. Phase 2 moves scheduling into Rust so alarms
  survive WebView suspension and wake reliably.
- **Azan audio:** no recording is bundled (licensing). Test tone + user MP3
  upload now; add licensed voice packs later.
- **Compass:** most PCs have no magnetometer — bearing-from-North is the
  reliable path; live heading works on sensor devices.
- **Signing/Store:** prototype installers are unsigned. Release path:
  reserve the **DeskMate** name in Microsoft Partner Center (free developer
  registration via storedeveloper.microsoft.com; name held 3 months),
  package MSIX, publish privacy policy URL, screenshots, age rating.

## Project layout

```text
index.html                  App shell (all sections)
src/main.js                 Frontend logic (prayer calc, Qibla, timers, sync UI…)
src/styles.css              Windows-blue light/dark UI
src/logo.svg                DeskMate logo (source artwork)
src-tauri/src/lib.rs        Tray, close-to-tray, commands, plugins
src-tauri/src/main.rs       Windows entry point
src-tauri/tauri.conf.json   Window, bundle (NSIS + MSI), identifier
src-tauri/capabilities/     Tauri v2 permissions
src-tauri/icons/            icon.png (1024), 32/128/256 PNG, icon.ico
.github/workflows/          windows-latest installer build
PRIVACY.md                  Privacy policy draft for Store release
docs/PHASE2.md              Phase 2 engineering notes
```

Regenerate icons from a new logo with the Tauri CLI:
`npm run tauri icon path\to\logo-1024.png` (writes `src-tauri/icons/`).

## Licence

See [LICENSE](LICENSE) — placeholder until Shahid chooses a licence before
public release. Privacy draft: [PRIVACY.md](PRIVACY.md).
"# deskmate" 
