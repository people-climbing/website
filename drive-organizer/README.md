# pplclimb.ing Drive Organizer

Version-controlled Google Apps Script that creates the `pplclimbing/` Google Drive folder hierarchy, enforces file naming conventions, and auto-routes files dropped into `00_inbox/`.

## Naming rules

- **Lowercase only**, `-` within words, `_` between sections, versions zero-padded (`_v01`, `_v02`).
- **Apparel** (`02_apparel/<slug>/`): `<slug>_<placement>_<stage>_v<NN>.<ext>` (`working`, `print`, `mockup`).
- **Video & Photo** (`03_video/`, `04_photo/`): `<YYYY-MM-DD>_<project-or-spot>_<clip-or-cut>.<ext>` (date prefix is auto-added from file creation date if missing).
- **Inbox (`00_inbox/`)**:
  - Matched garment slug + stage/extension (e.g. `ppl-viz_back.psd`, `fyol_front_print.png`) routes automatically into `02_apparel/<slug>/<stage>/`.
  - Clearly named fonts, 3D models, and video projects/exports route automatically.
  - Generic names (`IMG_4821.jpg`, `untitled.png`, etc.) move into `00_inbox/_needs-naming/` until renamed.

## Setup (one-time)

### Option A: Paste into Apps Script UI
1. Open [script.google.com](https://script.google.com) on the Google account that owns the new Drive -> **New project**.
2. Paste `Code.gs` into `Code.gs` (and enable **Project Settings -> Show "appsscript.json" manifest file in editor** if you want to match `appsscript.json`).
3. Select **`setupDrive`** from the toolbar dropdown -> **Run** (grant Drive access when prompted).
4. Select **`installTrigger`** -> **Run** so `enforceDrive()` runs automatically every 15 minutes.
5. Optional: run **`dryRunEnforce`** anytime and inspect **Execution log** before **`enforceDrive`**.

### Option B: Sync from Git with `clasp`
1. Copy `.clasp.json.example` to `.clasp.json` (gitignored) and fill in your Apps Script **Script ID** from **Project Settings**.
2. Log in once and push updates from this directory:
   ```bash
   npx @google/clasp login
   npx @google/clasp push
   ```
