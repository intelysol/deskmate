# DeskMate Phase 2 — Engineering Notes

Goal: turn the Phase 1 prototype into a trustworthy always-on Windows app.

## 1. Rust background services
- Move alarm scheduling (Azan, Jumu'ah, scheduler, breaks) into Rust with a
  persistent store (SQLite via `rusqlite` or Tauri SQL plugin). Frontend
  becomes a view; tray residency must not depend on WebView timers.
- Single-instance plugin; `--minimized` autostart starts hidden in tray.
- Tray menu: rebuild/update Next prayer label each minute; pause state checkmarks.
- Auto-updater (Tauri updater plugin) with signed update manifests.

## 2. Cloud sync (the big one)
- Folder watcher: `notify` crate, debounced, multiple watched roots,
  ignore rules (temp files, `.git`, node_modules), hash-based dedupe.
- Google Drive: OAuth 2.0 (PKCE, loopback redirect), Drive API resumable
  uploads, destination folder picker, update-in-place by file ID, quota errors.
- OneDrive: Microsoft identity platform (MSAL / Graph), `Files.ReadWrite`
  scope, upload sessions for large files, delta queries for two-way later.
- Tokens in Windows Credential Manager — never in localStorage/plain files.
- Sync engine states per file: queued/uploading/done/failed/paused/conflict,
  retry with backoff, bandwidth limit, metered-connection pause.
- Safety UX: first-sync preview (exact files + destination + account),
  disconnect/revoke, audit history, never sync unselected paths.

## 3. Prayer / Azan polish
- Per-prayer minute adjustments UI, high-latitude rules, Ramadan/Isha notes.
- Licensed Azan voice packs (document rights), volume/fade, per-prayer toggles.
- Windows location API fallback + manual override (already in UI).

## 4. Release
- Reserve "DeskMate" in Partner Center; MSIX packaging for Microsoft Store
  (Microsoft signs MSIX), NSIS direct download with code-signing certificate.
- Privacy policy hosted at a public URL; Store screenshots (1366×768+),
  description, age rating, support email.
- Beta ring: private Store audience / signed installer to a few testers,
  crash reporting opt-in only.

## Verification checklist on Windows
- [ ] Fresh install (NSIS + MSI) on clean Windows 11 VM, SmartScreen behaviour
- [ ] Tray: open/focus/pause-Azan/quit, left-click restore, tooltip updates
- [ ] Close-to-tray on/off, autostart on/off + reboot, `--minimized`
- [ ] Notifications: Azan, early reminder, Jumu'ah, scheduler, breaks (Focus Assist on/off)
- [ ] GPS permission allow/deny, manual city override, prayer times vs local masjid
- [ ] Qibla bearing spot-checks (Karachi ≈268°, London ≈119°, New York ≈59°)
- [ ] Folder/file dialogs, multiple sync jobs, large-file queue, offline retry
- [ ] Dark/light, 100%/150% display scaling, keyboard-only navigation
