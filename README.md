# Commute Logger PWA

An offline-first, Android-optimized Progressive Web App (PWA) for logging multi-leg public transit commutes (`Home -> Work` and `Work -> Home`) with timestamp-first capture, per-step notes, and analysis-ready CSV & JSON exports.

## Features

- **Timestamp-first capture**: Tapping any transition locks `now()` immediately so you can pick the stop or line calmly afterward (with inline `-10m / -5m / -1m / +1m / exact HH:MM:SS` overrides).
- **Flexible transitions**:
  - Skip waiting (**Boarded Immediately / 0s wait**)
  - Skip walking (**Got Off -> Wait Here** same-stop transfer, or **At Work / Home**)
  - Changed plan mid-wait (**Walk Away**)
  - Mid-wait incidents (**Bus Full / Drove Past**, **Cancelled / Ghost**) without resetting your wait timer
  - Errand **Pause** & automatic **Resume** back to whatever you were doing (`walking` or `waiting` at that stop)
- **Notes everywhere**: Attach notes to any step mid-leg (e.g. traffic delays), pauses, incidents, or the overall commute.
- **Total / Pause / Net durations**: Live timers, post-commute visual breakdown, and exported columns (`commute_total_sec`, `commute_pause_sec`, `commute_net_sec`).
- **Smart Stop & Line Catalog**: Disambiguates Bus vs Tram stops sharing a name (e.g. `Spencer Place (Bus)` vs `Spencer Place (Tram)`) and learns frequent transitions from your past trips.
- **Analysis-Ready Exports & Backup**:
  - `commute_legs_<date>.csv` — one row per `walk` / `wait` / `ride` / `pause` segment
  - `commute_events_<date>.csv` — raw timestamped log of every event
  - `commute_backup_<date>.json` — lossless backup + duplicate-safe restore

## Local Development

```bash
npm install
npm run dev
```

## Tests & Production Build

```bash
npm test
npm run build
```

## Deploy Free to GitHub Pages (for Android Install)

1. Create a GitHub repository and push this folder to `main`.
2. In your GitHub repo settings, go to **Settings -> Pages** and set **Source** to **GitHub Actions**.
3. Pushing to `main` automatically runs tests, builds `dist/`, and publishes via `.github/workflows/deploy.yml`.
4. Open the GitHub Pages URL in **Chrome on Android**, tap the menu (`⋮`), and select **Install app** (or **Add to Home screen**). The app then launches full-screen offline with persistent local storage.
