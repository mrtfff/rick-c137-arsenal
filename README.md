# Rick C-137 Gadget Logger & Multiverse Arsenal

A high-precision manual screen-capture logging and archiving system designed to manually snapshot, categorize, and record all inventions, weapons, and experimental technologies used by Rick Sanchez (Dimension C-137) while watching the show.

---

## Multiverse Arsenal Metrics

<!-- STATS:START -->
| Metric | Value |
| :--- | :--- |
| Total Registered Inventions | **182** |
| Seasons Analyzed | **3** (Season 01 - 03) |
| Episodes Analyzed | **31** |
| Confirmed C-137 Invention Ratio | **98%** (180/182) |

### Category Breakdown
- **Handheld Weapon / Device:** 63 items
- **Cybernetic / Body Implant:** 7 items
- **Vehicle / Adaptation:** 4 items
- **Garage / Lab Equipment:** 23 items
- **Wearable Equipment / Armor / Jetpack:** 34 items
- **Biological / Genetic / Chemical Invention:** 12 items
- **Other / Special Invention:** 26 items
- **Unclassified / Unknown:** 2 items
- **Ship-Mounted Device:** 11 items

### Threat Level Breakdown
- **[0] Harmless / Utility:** 64 items
- **[1] Indirect Hazard / Tactical:** 45 items
- **[2] Personal Lethality:** 57 items
- **[3] Area Destruction:** 8 items
- **[4] Planetary Threat:** 4 items
- **[5] Multiversal / Reality Bending:** 0 items
- **[99] Unclassified / Unknown:** 4 items
<!-- STATS:END -->

---

## Architecture & System Modules

### 1. Main Logger Interface (`main.py`)
Primary screen capture overlay and cataloging interface used during episode analysis to snapshot and record gadgets in real time.

```bash
python main.py
```

| Control | Action |
| :--- | :--- |
| **`x` Key** | Triggers dual-region screen capture overlay (bypassed when typing in text inputs). |
| **Capture Step 1** | Draw bounding box for full scene context (ESC or Right-Click to cancel). |
| **Capture Step 2** | Draw targeted bounding box specifically around the gadget/weapon. |
| **Form Entry** | Specify Season, Episode, Timestamp (`MM:SS`), Category, Threat Level, and Save. |

---

### 2. Arsenal Viewer & Editor (`viewer.py`)
Interactive dashboard for exploring, filtering, multi-item editing, and synchronizing catalog data.

```bash
python viewer.py
```

* **Live Multi-Criteria Search:** Instant filtering by ID (`tag#003`), name, episode code (`S01E01`), description, category, or threat level.
* **Dual Preview & Inspection:** Side-by-side view of full scene and focus crops with interactive full-screen zoom modal.
* **Batch Staged Editing:** Modify multiple items sequentially in memory and save all changes to disk in a single atomic operation.
* **Keyboard Speed Classification:** Use number keys (`1` - `6`, `7`/`9`/`0`) to set threat level or category instantly, and press `AltGr` to jump directly to the next gadget while preserving control focus.
* **GitHub Integration:** One-click repository commit and push workflow with automated stat updates.

---

### 3. Automated Readme Stats Generator (`update_readme.py`)
Dynamically parses `data/gadgets.json` and updates metric tables in `README.md`.

```bash
python update_readme.py
```

---

### 4. Multiverse Arsenal Website (`docs/`)
A static, self-contained GitHub Pages site for browsing the whole archive.

**Live site:** https://mrtfff.github.io/rick-c137-arsenal/

* **Full archive browser:** Search and filter all 182 entries by season, category, threat level or free text, with pagination and a detail dialog showing the full scene next to the focused crop.
* **Threat & category breakdown:** Interactive bar charts that filter the archive when clicked.
* **Desktop downloads:** Direct links to the Windows viewer and CLI releases.
* **Self-contained:** Optimized WebP captures, bundled fonts and a generated dataset (`docs/data/gadgets.js`) mean the site needs no server or build step at runtime.

Rebuild the site dataset and optimized images after changing `data/gadgets.json` or `assets/`:

```bash
python scripts/build_web_assets.py
```

The deployment workflow is in `.github/workflows/pages.yml`.

---

### 5. Command-Line Tool (`arsenal_cli.py`)
Search, inspect and export the archive from a terminal. The same script is packaged as a standalone Windows executable.

```bash
python arsenal_cli.py search portal
python arsenal_cli.py list --season 1 --threat 2
python arsenal_cli.py show "tag#003"
python arsenal_cli.py stats
python arsenal_cli.py random --category 0
python arsenal_cli.py export --format csv --output arsenal.csv
```

Run `python arsenal_cli.py --help` for every filter and option.

---

## Windows Executables

The [v1.0.0 release](https://github.com/mrtfff/rick-c137-arsenal/releases/tag/v1.0.0) ships two single-file Windows executables built by GitHub Actions (`.github/workflows/build-exe.yml`):

| File | What it does |
| :--- | :--- |
| `RickC137Arsenal.exe` | Desktop viewer & editor (Tkinter). Bundles the data and optimized captures; edits are saved to `%APPDATA%\RickC137Arsenal\data\` so they persist across launches. |
| `rick-c137-arsenal-cli.exe` | Console tool for search, stats, random picks and JSON/CSV exports. |

Both are also uploaded as workflow artifacts on every push to `main` or `feat/exe-web`. Run `python viewer.py` or `python arsenal_cli.py` directly if you prefer working from source.

---

## Data Schema (`data/gadgets.json`)

Screen capture assets are organized under `assets/season_XX/episode_YY/`. Each gadget entry strictly adheres to the following JSON structure:

```json
{
  "id": "tag#003",
  "name": "portal gun",
  "season": 1,
  "episode": 1,
  "timestamp": "07:36",
  "category_id": 0,
  "threat_level": 1,
  "c137_confirmed": true,
  "description": "Can travel anywhere and everywhere",
  "images": {
    "full": "assets/season_01/episode_01/tag#003_full.png",
    "focus": "assets/season_01/episode_01/tag#003_focus.png"
  }
}
```

---

## License

This project is licensed under the [MIT License](LICENSE).
