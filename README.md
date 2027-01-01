# ArchAI Studio — Class 2

### A 100% local, offline 3D architectural design studio — plan the land, draw the house, furnish every room, and walk through it as a boy or girl avatar with your own local AI architect.

<p>
  <img alt="local-first" src="https://img.shields.io/badge/local--first-100%25_on_device-34d399?style=flat-square">
  <img alt="offline" src="https://img.shields.io/badge/offline-no_API_keys-38bdf8?style=flat-square">
  <img alt="frontend" src="https://img.shields.io/badge/React_18-TypeScript-3178c6?style=flat-square&logo=typescript&logoColor=white">
  <img alt="3D" src="https://img.shields.io/badge/Three.js-R3F_%2B_Drei-000000?style=flat-square&logo=three.js&logoColor=white">
  <img alt="backend" src="https://img.shields.io/badge/FastAPI-Python-009688?style=flat-square&logo=fastapi&logoColor=white">
  <img alt="runner" src="https://img.shields.io/badge/start-./run.sh-f6a94a?style=flat-square">
</p>

> **ArchAI Studio** is a complete architectural studio in the browser. Start from a blank plot and draw a 3D house room by room, or begin from one of 12 fully furnished templates. Every wall, door, window, roof, piece of furniture and landscape feature is generated locally with code — no cloud, no AI APIs, no API keys, no downloaded models, no external fonts or HDRIs. Open the studio, click a room, draw a wall, place a sofa, ask the local copilot to add a fireplace, and walk through the finished house in first/third person.

> [!IMPORTANT]
> ### © Copyright & Usage Restrictions — SNSX Product
> **Copyright © 2027 Satya Narayan Sahu. All rights reserved.**
> ArchAI Studio (Class 2) is an **SNSX Product**, developed and owned by **Satya Narayan Sahu**. **No one is allowed to copy, download, reproduce, modify, distribute, or use this project — in whole or in part — for commercial purposes or for development of any kind without the permission of Satya Narayan Sahu.** Everything in this repository is under the ownership of **Satya Narayan Sahu**, the developer and the owner of this project. Unauthorized use is strictly restricted and prohibited. See [Copyright & usage restrictions](#copyright--usage-restrictions) and [`LICENSE`](LICENSE).

<p align="center">
  <img src="docs/demo.gif" alt="ArchAI Studio — the full 101-second demo tour playing automatically: Homes hub, draw a 3D house, 3D Studio, Interior 3D, boy/girl walkthrough, ArchAI copilot, simulation" width="100%">
  <br><sub><b>▶ Auto-playing demo</b> — the complete 101-second tour starts playing by itself right here on page load; nothing to click or download. Full-quality MP4: <a href="docs/demo.mp4">docs/demo.mp4</a>.</sub>
</p>

---

## Table of contents

1. [Demo recording](#demo-recording)
2. [What makes ArchAI Studio different](#what-makes-archai-studio-different)
3. [Feature tour in screenshots](#feature-tour-in-screenshots)
   - [Homes hub & property library](#1-homes-hub--property-library)
   - [From a blank plot to a 3D house — the draw-to-3D workflow](#2-from-a-blank-plot-to-a-3d-house--the-draw-to-3d-workflow)
   - [3D Studio](#3-3d-studio)
   - [Plan, Land & Interior map](#4-plan-land--interior-map)
   - [Whole-floor Interior 3D](#5-whole-floor-interior-3d)
   - [Walkthrough with boy/girl avatars](#6-walkthrough-with-boygirl-avatars)
   - [ArchAI copilot](#7-archai-copilot)
   - [Simulation & what-if](#8-simulation--what-if)
4. [Architecture](#architecture)
5. [Asset library, templates & rooms](#asset-library-templates--rooms)
6. [Quick start](#quick-start)
7. [Project structure](#project-structure)
8. [Verification & quality](#verification--quality)
9. [Data, privacy & offline guarantees](#data-privacy--offline-guarantees)
10. [Copyright & usage restrictions](#copyright--usage-restrictions)

---

## Demo recording

[**▶ `docs/demo.mp4`**](docs/demo.mp4) — 1280×800, 30 fps, ~101 s, with labeled chapter captions burned into the video. The tour is recorded live from the running app via Chrome DevTools Protocol (no mockups, no post-editing of the UI). The same full tour is embedded as a lightweight, looping, **auto-playing GIF** (`docs/demo.gif`, 800×500, 8 fps, 6.3 MB) so it plays inline in this README for everyone with no click and no download:

| Time | Chapter |
|---|---|
| 0:00 | Title card — ArchAI Studio |
| 0:04 | **Homes hub** — 12 templates, saved properties, 6-step workflow |
| 0:08 | **Draw-to-3D house studio** — start from a blank plot |
| 0:17 | **Plan** — draw every room by hand inside the footprint |
| 0:26 | **Rooms snap into place** — shared walls become doorways |
| 0:38 | **3D Studio** — the drawn plan becomes a real house; orbit, time-of-day |
| 0:51 | **Interior 3D** — whole floor, doorway paths, drag-and-drop furniture |
| 1:07 | **Walkthrough** — boy avatar, WASD + drag look, Q/E turn, Space jump |
| 1:11 | **Switch avatars** — girl avatar walks the same house |
| 1:22 | **ArchAI copilot** — “Furnish every room”, “Add a fireplace…”, “Make it forest green” |
| 1:34 | **Simulation** — energy, cost, zoning and structure scores |

<p align="center">
  <img src="docs/demo.gif" alt="ArchAI Studio — auto-playing full demo recording (GIF)" width="100%">
  <br><sub><b>Auto-playing demo (looping GIF, 800×500, 8 fps).</b> Full-quality 1280×800 MP4 with controls: <a href="docs/demo.mp4">docs/demo.mp4</a></sub>
</p>

---

## What makes ArchAI Studio different

| | |
|---|---|
| 🏠 **Whole-house interior 3D** | Not a dollhouse view from far away — every room is built with full-height walls, real window and door openings, ceilings, downlights, skirting boards, plinths and roof, and you can stand inside it. |
| ✏️ **Draw a 3D house from scratch** | Set the land and footprint, then drag out rooms wall-by-wall in Plan. Shared walls within 0.14 m automatically become doorways; the 3D facade, windows, roof, storeys and floors are generated around your drawing. |
| 🚶 **Walkable boy & girl avatars** | Choose a boy or girl 3D character and walk through the actual house under your control: forward/back/strafe, 360° turning, drag-look, run, jump, and an on-screen pad. The body and face follow the view/heading. |
| 🧭 **Door-aware path system** | A navigation graph is built from room rectangles and wall openings. Blue/amber path lines show valid routes between rooms, and the avatar walks through doorways — not through walls or furniture. |
| 🎨 **59 procedural 3D assets** | Sofas, beds, kitchen islands, bathtubs, desks, plants, lamps, rugs, TV units, outdoor trees, pool features and more — every asset is generated from code and can be resized, rotated, recoloured and renamed individually. |
| 🖱️ **Click anything, edit everything** | Select any placed asset, room, feature, indoor/outdoor object or the house itself and edit name, X/Y, width, length/depth, height, rotation, colour, floor and more. Every change updates the 3D scene, plan, interior map and simulation live. |
| ✨ **Local-first AI copilot** | A deterministic command engine runs in the browser against the live model — build, edit, calculate, place assets, answer questions, follow up, and run what-if scenarios. Generative design briefs fall back to the local rule-based backend engine. Zero external LLM calls. |
| 🤖 **Automatic furnishing** | “Furnish the living room” / “Furnish every room” places a curated set per room type with wall-snapping, centre placement for rugs/coffee tables, companion pairing and collision avoidance. |
| 📊 **Live simulation** | Overall performance score plus energy, daylight, ventilation, zoning, structure and cost estimates — recomputed from the live model. |
| 🔌 **One-command, Node-only launch** | `./run.sh` starts FastAPI + Vite together, auto-picks free ports, creates a Python `.venv` only if missing, never kills unrelated services, and shuts down cleanly. No Docker needed. |

---

## Feature tour in screenshots

Every screenshot below was captured from the running application at 1440×900.

### 1. Homes hub & property library

The landing workspace for your projects: a current-draft card, saved property library, a 6-step workflow strip (Land → Footprint → Rooms → 3D House → Interior → Walkthrough), the **Draw a 3D house from a blank plot** studio CTA, the full setup wizard, the template gallery, and all saved properties stored in your browser.

![ArchAI Studio — Homes hub with current draft, workflow strip, and Draw a 3D house CTA](docs/screenshots/01-homes-hub.png)

**Figure 1 — Homes hub.** *The hero shows the active property (18 rooms, 2 floors, 101 assets, 6 features for the Modern Villa showcase), the six-stage workflow, and the animated draw-to-3D studio call-to-action.*

![ArchAI Studio — Saved properties library with live plan previews](docs/screenshots/03-saved-properties.png)

**Figure 2 — Saved properties.** *Properties persist locally with a live SVG plan preview, room/asset/floor counts and quick actions: Open plan, 3D house, Interior, Duplicate, and Delete.*

![ArchAI Studio — Template gallery with 12 starter homes](docs/screenshots/02-template-gallery.png)

**Figure 3 — 12 starter templates.** *Each card shows style, quality, bedrooms, bathrooms, floors, budget hint and feature dots. One click creates a saved property, generates the full room layout on the backend engine, builds the 3D house, and auto-furnishes it.*

### 2. From a blank plot to a 3D house — the draw-to-3D workflow

This is the heart of the **Class 2** release: no imported floor plan required. Everything starts from an empty plot.

![ArchAI Studio — Draw a 3D house studio section](docs/screenshots/13-draw-3d-cta.png)

**Figure 4 — Draw a 3D house from a blank plot.** *The CTA explains the 3-step loop — draw rooms, watch the 3D house rise, furnish & walk — with quick-start buttons: “Start drawing a 3D house”, “Set plot & size first”, or jump straight to the 3D studio.*

| Step | Screenshot | What happens |
|---|---|---|
| **A. Empty plot** | ![Blank plan with Draw room tool armed](docs/screenshots/14-scratch-plan-blank.png) | A new blank home is created with one floor, a 14 × 10 m footprint inside a 30 × 20 m plot, zero rooms and zero assets. The **Draw room** tool is armed immediately. |
| **B. Draw rooms** | ![Four hand-drawn rooms in Plan](docs/screenshots/15-scratch-plan-drawn.png) | Four rooms drawn by pointer drag (Living Room, Kitchen, Bedroom, Bathroom). Rooms that share a wall within 0.14 m automatically receive door portals. The plan header reports `4 rooms · 121.4 m² · footprint 14.0 × 10.0 m`. The inspector edits the selected room's name, type, X/Y, width/depth, floor area, proportion and actions. |
| **C. 3D house** | ![3D Studio showing the self-drawn one-storey house](docs/screenshots/16-scratch-3d.png) | The 3D Studio wraps your drawn rooms in a real house: walls with windows, roof slab, plinth, doors, footprint, patio and surrounding site with road, trees, and time-of-day lighting. |
| **D. Interior 3D** | ![Interior 3D overview of the self-drawn house](docs/screenshots/17-scratch-interior-overview.png) | The whole-floor Interior 3D overview shows all four rooms with built-in procedural dressing, room labels, doorway openings with ajar doors, door-path overlays and a room switcher. |
| **E. Furnish** | ![Furnished self-drawn house](docs/screenshots/18-scratch-furnished-overview.png) | “Furnish every room” via the copilot placed **29 pieces** across the four rooms (living 8, kitchen 7, bedroom 8, bathroom 6) with automatic layout and collision avoidance. |
| **F. Walk** | ![Walking through the self-built furnished living room](docs/screenshots/19-scratch-walkthrough.png) | Walkthrough mode drops the boy avatar inside the self-built living room at a collision-free spawn point, with full-height walls, furniture and doorway paths. |

**Figure 5 — Full scratch-built pipeline verified end to end.** *The same flow also supports typing a custom plot/footprint first (“Set plot & size first”), resizing the footprint later (e.g. 14×10 → 16×11 rescales the drawn rooms proportionally), adding storeys, and saving the result to the property library.*

### 3. 3D Studio

The exterior site and building studio. Orbit 360°, switch Hero / Street / Top / Rear cameras, toggle cutaway walls, shadows and time of day, drag template cards or asset cards onto the plot, and inspect/edit the selected room, asset, feature or house.

![ArchAI Studio — 3D Studio with Modern Villa showcase](docs/screenshots/04-studio-3d.png)

**Figure 6 — 3D Studio.** *Modern Villa: 2 storeys, 250 m² built area, rooftop solar array, pool, driveway, patio, garden, tree grove and trees — rendered fully procedurally. The inspector shows built area, coverage, estimated cost, performance score, and live design controls (solar toggle, storeys + floor, facade style, quality, building type).*

The left panel has three tabs — **Templates**, **Assets** (59 items in 7 categories) and **Styles** (7 facade styles) — plus “Shuffle layout” and drag-and-drop onto the canvas. Clicking any asset in the 3D scene selects it for full editing.

### 4. Plan, Land & Interior map

![ArchAI Studio — Plan workspace with furnished floor plan](docs/screenshots/05-plan-furnished.png)

**Figure 7 — Plan workspace.** *The 2D blueprint of the active floor: rooms, furniture, features, doors, room areas, parking, pool, driveway, trees and the building footprint. Draw rooms with the tool, drag/resize rooms and objects, add floors, and edit every property from the inspector.*

![ArchAI Studio — Land workspace](docs/screenshots/06-land.png)

**Figure 8 — Land workspace.** *Plot shape, area, perimeter, soil type, orientation, road side, slope, rainfall, latitude, setbacks, coverage, FAR, floors and height limits — the constraints that drive zoning checks and simulation.*

![ArchAI Studio — Interior map with 10 rooms, furniture and doorway paths](docs/screenshots/07-interior-map.png)

**Figure 9 — Interior map.** *A dedicated interior-planning workspace for the active floor: click any room or asset, double-click a room to step into it in 3D, drag furniture from the library, toggle path overlays, draw new rooms, and see the whole property with outdoor features and room-level furniture.*

### 5. Whole-floor Interior 3D

![ArchAI Studio — Interior 3D overview with cutaway walls and path overlays](docs/screenshots/08-interior-overview.png)

**Figure 10 — Interior 3D overview (showcase villa).** *The whole floor is rendered as a furnished walk-in model: cutaway walls for the overview (1.18 m) or full height (2.98 m), windows, doors with swing leaves, floor materials, ceilings, downlights, baseboards, room labels, 17 doorway path links, 55 indoor assets and six-room navigation. Orbit freely, scroll to zoom, click rooms to select, double-click to walk in.*

### 6. Walkthrough with boy/girl avatars

Click **Walkthrough** (or **Walk In** on a room card) to enter the house in third-person. The camera follows an animated 3D character, body and face turn with heading, and movement is constrained by the doorway nav graph, walls and furniture.

<p align="center">
  <img src="docs/screenshots/09-walkthrough-boy.png" alt="Walkthrough with the boy avatar in the living room" width="49%">
  <img src="docs/screenshots/10-walkthrough-girl.png" alt="Walkthrough with the girl avatar in the living room" width="49%">
</p>

**Figure 11 — Boy and girl avatars in the Modern Villa living room.** *Toggle Boy/Girl at any time; the avatar spawns at a verified clear floor position with the camera inside the room.*

**Controls**

| Input | Action |
|---|---|
| `W A S D` / arrow keys | Move forward, back, strafe left/right |
| `Q` / `E` or drag the mouse | Turn left / right (360°), look around |
| `Shift` | Run |
| `Space` | Jump |
| On-screen pad | ↑ ↓ ← →, turn, JUMP (touch/mouse friendly) |
| Room chips | Jump to any room on the floor |
| Boy / Girl buttons | Switch avatar model instantly |

**How it works**

- **Nav graph** (`frontend/src/lib/nav.ts`) builds room nodes and doorway portals (shared walls within `TOUCH_TOL = 0.14 m`, portal span ≥ 0.9 m), exposing `buildNavGraph`, `isWalkable`, `roomAtPoint` and `rayWallDistance`.
- **Collision & movement** test walkable cells, circle-vs-rectangle furniture AABBs, wall segments and door-swing zones so the avatar can walk through doorways but not through walls, beds, sofas or open door leaves.
- **Spawn resolver** (`resolveWalkSpawn` in `Interior3D.tsx`) positions the avatar and camera deterministically: centre-first when clear (preserving the curated showcase framing), then expanding rings, then a scored full-room grid scan. It validates camera pose inside the room, clearance from door leaves, and avoidance of placed furniture AABBs (height ≥ 0.25 m) or conservative built-in dressing footprints for unfurnished rooms. The camera direction is chosen by visibility (`rayWallDistance`) when the default +Z framing is blocked.
- **Realism details** in walk mode: full-height walls above door lintels, ceilings, windows with mullions, skirting boards, downlights, door frames with ajar leaves, and a camera height capped below the 2.08 m door lintels so the view never clips through a lintel.

### 7. ArchAI copilot

![ArchAI Studio — Copilot editing the design with chat commands](docs/screenshots/12-ai-copilot.png)

**Figure 12 — ArchAI Studio Copilot.** *The local command engine understands natural language, edits the live model, explains what it did, and shows actionable chips. Here: “Add a fireplace to the living room” placed a Fireplace (selected in the inspector), “Make it forest green” recoloured it to `#2F6B45`, and “What if I add a floor?” produced a cost/area/FAR/energy projection; answering “yes” applied floor 3 and updated every workspace.*

**What the copilot can do**

- **Ask & understand** — “Describe my design”, “What should I improve first?”, “What is my energy score?”, “Am I within zoning?”, “How big is the kitchen?”, “What assets can I place?”
- **Build & edit** — “Add a fireplace to the living room”, “Place a corner sofa…”, “Make it forest green”, “Rotate the bed 90°”, “Set the style to Mediterranean”, “Rename the bedroom…”, “Change the wall height”, “Add a floor”, “Add a pool / garden / driveway / trees / water tank”, “Resize the house to 16 × 11 m”, “Clear the living room”, “Undo/Redo”.
- **Furnish** — “Furnish the living room”, “Furnish every room”, “Decorate the bedroom”, “Refurnish the office”.
- **Calculate & advise** — live area, room count, coverage, FAR, cost estimates, energy/solar, rainwater harvesting, ventilation, daylight, zoning compliance, design-review tips.
- **Knowledge Q&A** — architecture glossary, building standards, room sizing, furniture styling tips.
- **Commands & navigation** — switch workspaces, start walkthrough, change avatar, toggle walls/cutaway, open interior map/3D, plus follow-up suggestions and confirmations (e.g. “yes” applies a pending what-if).
- **What-if scenarios** — “What if I add a floor / add solar / add a pool / add a water tank…?” produces a projected impact report and offers to apply it.

**Local-first pipeline**

```
user message ──▶ browser local command engine (frontend/src/lib/copilot*.ts)
                   │  parsed intents → live Zustand store edits
                   │  → instant reply + "Applied to model" chips
                   │  (no network needed; works offline)
                   └─▶ if no local intent matched:
                         POST /api/v1/studio/prompt (local FastAPI, rule-based ai.py)
                         → generative design briefs, what-if reports, advice
                         → frontend merges results without clobbering user objects
```

The backend engine (`backend/app/domains/studio/ai.py`) is deterministic rule-based Python — no external LLM, API keys, or network calls. The copilot command suite (32 command families) and generative briefs are covered by automated browser tests.

### 8. Simulation & what-if

![ArchAI Studio — Simulation workspace](docs/screenshots/11-simulation.png)

**Figure 13 — Simulation workspace.** *Live simulation report computed from the active design: overall score, energy, daylight, ventilation and zoning gauges; solar PV potential, rainwater harvesting, cost estimate and performance breakdown; scenario presets (add rooftop solar, add floor, add swimming pool, plant a garden, add trees, add water tank, resize) with cost/area/FAR/energy deltas; and one-click Apply scenario. The schedule and backup report are generated locally.*

![ArchAI Studio — Copilot report for the self-built home](docs/screenshots/20-ai-furnish-scratch.png)

**Figure 14 — Local copilot after furnishing the self-built house.** *“Furnish every room” → “Furnished 4 rooms across the house — placed 29 pieces of furniture with automatic layout and collision avoidance.” “Describe my design” returns building footprint, floors, rooms, interiors, site, features, simulation score and budget summary, all derived from the live model.*

---

## Architecture

```mermaid
flowchart LR
  subgraph Browser["Browser — React 18 + TypeScript + Vite"]
    UI["Workspaces<br/>Homes · Land · Plan · 3D Studio · Interior · Simulate · ArchAI"]
    Store["Zustand store<br/>canonical state {version, land, design}"]
    Engine["Local engines<br/>copilot · nav graph · auto-placement<br/>furniture sets · spreadsheet-grade math"]
    Three["Three.js / React Three Fiber / Drei<br/>procedural buildings, interiors, avatars, assets"]
    SVG["SVG / Konva blueprints<br/>PlanCanvas · LandCanvas · InteriorMap"]
    LS[("localStorage<br/>archai-studio-state-v2<br/>archai-properties-v1")]
    UI --> Store
    Engine <--> Store
    Store --> Three
    Store --> SVG
    Store <--> LS
  end
  subgraph Backend["Local FastAPI — 127.0.0.1"]
    API["/api/v1/studio/*<br/>catalog · plan · simulate · scenario · prompt"]
    Domains["Domain engines<br/>studio layout · geometry · structural<br/>soil · optimization · rendering · simulation"]
    DB[("SQLite (default)<br/>backend/archai.db")]
    API --> Domains
    API -. optional auth/design tables .-> DB
  end
  Store <-->|"fetch VITE_API_URL"| API
```

### Frontend

- **React 18 + TypeScript + Vite 5**, Zustand for state, Tailwind + hand-written CSS for the dark-blueprint UI with amber/cyan accents, lucide icons.
- **3D:** `three`, `@react-three/fiber`, `@react-three/drei`. All geometry is procedural:
  - `Scene3D.tsx` — exterior studio scene, camera presets, site, roads, lighting, time-of-day, shadows, post-processing/controls.
  - `building.tsx` / `facade.tsx` / `site.tsx` — storeys, walls, roofs, windows, doors, balconies, facades, pool, patio, driveway, trees, solar panels, land.
  - `Interior3D.tsx` — full-height interior model: walls from nav segments, window openings, door frames and leaves, ceilings, downlights, floors, skirting, furniture instancing, path overlays, avatar walkthrough, camera rigs, overview orbit.
  - `AssetModel.tsx` + `furniture.tsx` + `objects.tsx` + `primitives.tsx` — procedural meshes for the 59-asset catalog and 3D avatars (`InteriorAvatar.tsx`).
- **2D:** `PlanCanvas.tsx` (interactive floor-plan editor with drag-to-draw rooms, room/object/feature move & resize, snapping, pan/zoom, paths), `LandCanvas.tsx` (plot editor), `InteriorView.tsx` (interior map + mode switch), `SimulateView.tsx`, `HomesView.tsx`, `AIMode.tsx`.
- **Layout:** `TopBar` (workspace switcher, engine status, undo/redo, reset, import/export), left asset/room library, right inspector, status bar, toasts.
- **State:** `frontend/src/store/studio.ts` is the source of truth. Actions cover rooms, floors, objects, features, land, style/quality, footprint resizing, template application, scratch homes, auto-furnishing (`seedFurniture`), placement (`autoPlaceInRoom`), history (undo/redo), persistence, and backend merge (`applyState` / `noteBackendResponse`).

### Backend

FastAPI app (`backend/app/main.py`) with versioned API (`/api/v1`), CORS, SQLAlchemy async database (SQLite `sqlite+aiosqlite:///./archai.db` by default; PostgreSQL optional via `DATABASE_URL`). The studio domain is deterministic and stateless:

| Endpoint | Purpose |
|---|---|
| `GET /health` | Service health, engine status and version |
| `GET /api/v1/studio/catalog` | Templates, rooms, features, soils, styles, engine capabilities |
| `POST /api/v1/studio/plan` | Generate a complete room layout + site features for a brief (land, footprint, style, quality, floors, template) |
| `POST /api/v1/studio/simulate` | Simulation report: scores, energy, solar, rainwater, cost, daylight, ventilation, zoning |
| `POST /api/v1/studio/scenario` | What-if scenario projection (add floor / solar / pool / garden / tank / resizing) with deltas |
| `POST /api/v1/studio/prompt` | Local rule-based architectural assistant: sharp questions, design briefs, modifications, advisory |
| `GET /api/v1/docs` | Interactive OpenAPI docs (Swagger UI) |

Supporting domains live under `backend/app/domains/`: `studio/` (layout, data, simulation, ai), `geometry/`, `structural/`, `soil/`, `layout/`, `optimization/`, `rendering/`. Additional `auth` and `design` routers exist for platform use; the Studio itself does not require an account.

### State model

```ts
{
  version: 2,
  land: {
    name, points, area, perimeter, width, height, soil, latitude, orientation,
    roadSide, slope, rainfallMm, budget, currency, setback, maxCoverage,
    maxFloors, maxHeight, far
  },
  design: {
    name, buildingType, style, quality, footprint { x, y, width, height },
    floors: [{ id, name, level, height, rooms: [{ id, name, type, x, y, width, height, ... }] }],
    features: [{ id, type, x, y, width, height, rotation, ... }],
    objects: [{ id, asset, name, floor, x, y, width, depth, height, rotation, color, ... }],
    solar, ...
  }
}
```

- **Objects** live in `design.objects`; `floor: null` means outdoor/site placement.
- **Every edit** updates the same canonical store, so Plan, 3D Studio, Interior map, Interior 3D, Homes previews, the copilot's calculations and the simulation all stay in sync.
- **Persistence:** the active draft autosaves to `localStorage` (`archai-studio-state-v2`), the active workspace to `archai-studio-mode`, saved properties to `archai-properties-v1`, and avatar choice to `archai-avatar`. Properties can be exported/imported as JSON from the top bar.

### Local rendering & geometry notes

- **Buildings** are assembled from room rectangles, wall segments and opening portals, so changing a room or footprint immediately regenerates walls, floors, roofs, facades, windows and doors in 3D. Multi-storey homes get floor slabs, staircases and balconies where appropriate.
- **Doorways** are detected from shared wall spans ≥ 0.9 m with tolerance 0.14 m; doorway portals feed both the walk nav graph and interior rendering (frames + ajar leaves).
- **Auto-placement** (`autoPlaceInRoom`) grid-scans candidate positions with scoring: wall-backed items snap and rotate against the nearest wall; rugs and coffee tables prefer the centre; companion pieces anchor near their parent (e.g. nightstands by beds, chairs by tables); the central 0.45 m zone is kept clear; collision padding is 0.07 m.
- **Templates & showcase homes** are auto-furnished with room-appropriate sets (`FURNISH_SETS`, 16 room types) so a newly created home is immediately walkable.
- **Interior wander:** the avatar has a follow camera, body animation state, facing that tracks movement/view, jump arc, and a debug handle at `window.__archaiInterior` used by the automated walk tests.
- **Asset models:** every asset has base `w × d × h`, a default colour and a procedural Three.js model; placed instances can override size and colour, and the inspector shows footprint area and volume.

---

## Asset library, templates & rooms

### 59 procedural assets across 7 categories

| Category | Count | Examples |
|---|---|---|
| Living & dining | 15 | Sofa, armchair, corner sofa, coffee table, TV & media unit, bookshelf, dining table & chair, sideboard, rug, fireplace, … |
| Bedroom | 6 | Double bed, single bed, bunk bed, nightstand, wardrobe, dressing table |
| Kitchen | 7 | Kitchen island, refrigerator, range & oven, sink unit, upper cabinets, dining counter, microwave |
| Bathroom | 7 | Bathtub, shower enclosure, toilet, vanity basin, wall mirror, heated towel rail, washing machine |
| Office | 4 | Desk, office chair, filing cabinet, meeting table |
| Decor & lighting | 8 | Floor lamp, table lamp, plant, tall plant, wall art, rug, ceiling light, floor mirror |
| Outdoor & garden | 12 | Trees, bushes, garden bench, patio table & chairs, deck lounger, pool ladder, BBQ, outdoor lights, planters, car, … |

Every placed asset can be selected in 3D, in Plan, in the interior map or from its list, then edited: display name, asset type, location (indoor floor / outdoor), X, Y, width, length/depth, height, rotation (±15°, 90°), colour (palette swatches + custom hex), duplicate or delete.

### 12 starter templates

| Template | Style | Quality | Beds / Baths | Floors | Features | Budget hint |
|---|---|---|---|---|---|---|
| Modern Villa | Modern | Premium | 4 / 3 | 2 | Pool, Patio, Garden, Parking, Driveway | ~$420,000 |
| Compact Cottage | Scandinavian | Standard | 2 / 1 | 1 | Garden, Patio, Parking, Trees | ~$190,000 |
| Eco Cabin | Minimalist | Standard | 2 / 1 | 1 | Solar, Garden, Trees, Water Tank, Patio | ~$160,000 |
| Family Duplex | Modern | Standard | 4 / 3 | 2 | Garden, Parking, Driveway, Trees, Patio | ~$300,000 |
| Luxury Estate | Mediterranean | Premium | 5 / 4 | 2 | Pool, Patio, Garden, Parking, Driveway | ~$580,000 |
| Urban Townhouse | Minimalist | Standard | 3 / 2 | 2 | Patio, Parking, Trees, Garden | ~$240,000 |
| Studio Loft | Industrial | Standard | 1 | 1 | Parking, Driveway, Trees, Patio | ~$260,000 |
| Office Pavilion | Modern | Premium | — | 2 | Parking, Trees, Solar, Patio | ~$460,000 |
| **Coastal Retreat** | Modern | Premium | 3 / 2 | 2 | Pool, Patio, Garden, Parking, Driveway, Trees | ~$395,000 |
| **Nordic Farmhouse** | Scandinavian | Standard | 4 / 2 | 2 | Garden, Patio, Parking, Driveway, Trees, Solar | ~$335,000 |
| **Courtyard House** | Mediterranean | Standard | 3 / 2 | 1 | Patio, Garden, Trees, Parking, Water Tank | ~$285,000 |
| **Future Loft** | Futuristic | Premium | 2 / 2 | 2 | Solar, Parking, Patio, Trees, Water Tank | ~$470,000 |

Plus **New home from scratch** with quick starts (Starter plot 20×15 m 1 floor, Family plot 30×20 m 2 floors, Luxury estate 42×30 m 2 floors) and custom plot/land/footprint settings.

### 16 room types

Living Room, Bedroom, Kitchen, Bathroom, Dining, Study / Office, Garage, Hall / Entry, Staircase, Storage, Laundry, Balcony / Terrace, Open Office, Meeting Room, Reception, Retail Floor.

### 7 site features

Swimming Pool, Garden, Patio / Deck, Parking, Driveway, Tree Grove, Rainwater Tank — plus the rooftop solar array toggle in design controls.

---

## Quick start

**Requirements:** Node.js 18+ (tested on Node 26) and Python 3.11+ (tested on 3.14). No Docker, no database server, no API keys.

```bash
git clone https://github.com/sahusatya2008/ArchAI-Class-2.git
cd ArchAI-Class-2
./run.sh
```

`./run.sh` runs `scripts/run.mjs`, a single Node-only launcher that:

1. Uses the repo's local `.venv` Python (creates `.venv` with `python3 -m venv` only if missing), verifies `import app.main`, and installs missing runtime pip packages if needed.
2. Installs missing frontend `node_modules` if needed.
3. Stops only stale **ArchAI** Docker containers if any exist — never unrelated containers or processes.
4. Picks free ports: prefers API `8000` and web `5173`; if a port is busy (for example a tunnel proxy), it automatically selects the next free port and wires Vite's proxy, CORS and `VITE_API_URL` to it.
5. Starts **FastAPI** (uvicorn) and **Vite** dev server together, with prefixed logs, and shuts both down cleanly on Ctrl+C or when either process exits.

When it is ready, open the web URL printed in the terminal (usually **http://localhost:5173**). FastAPI runs on **http://127.0.0.1:8000** (or the auto-selected port, e.g. 8001); interactive API docs are at `/api/v1/docs` and health at `/health`.

### Manual development commands

```bash
# Frontend only
cd frontend
npm install
npm run dev          # Vite dev server
npm run build        # tsc + production Vite build → frontend/dist
./node_modules/.bin/tsc --noEmit

# Backend only
cd backend
../.venv/bin/python -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

Environment variables (optional): `VITE_API_URL` points the frontend at a specific API origin; `DATABASE_URL` overrides the backend database (default `sqlite+aiosqlite:///./archai.db`); `API_V1_PREFIX` defaults to `/api/v1`. The Studio workspace does not require running the database for its core planning/3D/copilot flow.

---

## Project structure

```text
ArchAI Studio (Class 2)
├── run.sh                         # one-command launcher (Node)
├── scripts/run.mjs                # Node-only process manager: venv/npm checks, ports, CORS, logs
├── backend/
│   ├── requirements.txt
│   ├── app/
│   │   ├── main.py                # FastAPI app, CORS, routers, health
│   │   ├── api/                   # auth.py · design.py · studio.py
│   │   ├── core/                  # config · database · security · deps
│   │   ├── domains/
│   │   │   ├── studio/            # data.py · engine.py · simulation.py · ai.py
│   │   │   ├── geometry/ · structural/ · soil/ · layout/ · optimization/ · rendering/
│   │   └── models/ · schemas/ · services/ · utils/
│   └── tests/                     # backend unit tests (geometry)
├── frontend/
│   ├── src/
│   │   ├── App.tsx · main.tsx · index.css
│   │   ├── components/
│   │   │   ├── homes/HomesView.tsx        # hub, wizard, draw-to-3D CTA, templates, properties
│   │   │   ├── land/LandCanvas.tsx        # plot editor
│   │   │   ├── plan/PlanCanvas.tsx        # blueprint editor + draw-room tool
│   │   │   ├── viewer/                    # Scene3D · building · facade · site · furniture · AssetModel · primitives
│   │   │   ├── interior/                  # InteriorView · Interior3D · InteriorAvatar · HouseChooser
│   │   │   ├── ai/AIMode.tsx              # copilot chat UI
│   │   │   └── simulate/SimulateView.tsx  # simulation report + scenarios
│   │   ├── data/                          # assets.ts (59) · catalog.ts (12 templates, rooms, features, styles)
│   │   ├── lib/                           # copilot*.ts · nav.ts · knowledge.ts · properties.ts · solar.ts · api.ts · storage.ts · format.ts · fallback.ts
│   │   ├── store/studio.ts                # Zustand store — canonical state + all actions
│   │   ├── layout/                        # TopBar · LeftRail · RightPanel · AssetPalette · StatusBar · Toasts
│   │   ├── ui/Icon.tsx · types.ts · hooks/ · utils/
│   ├── package.json · vite.config.ts · tailwind.config.js · tsconfig.json
├── docs/
│   ├── demo.mp4                           # labeled 101-second demo recording
│   └── screenshots/                       # 20 labeled README screenshots (1440×900)
├── docker/                                # legacy container recipes (not required)
└── document.md                            # original Stage-1 platform spec (kept for history)
```

---

## Verification & quality

- **TypeScript:** `cd frontend && ./node_modules/.bin/tsc --noEmit` — clean.
- **Production build:** `npm run build` — ✓ 2063 modules transformed, built in ~18 s (`dist/` is ignored in git).
- **End-to-end browser checks** (headless Chrome via Chrome DevTools Protocol, driving the real UI):
  - template creation for all 12 templates via `POST /api/v1/studio/plan` (HTTP 200, correct rooms/floors/features) and via the UI;
  - fresh boot → showcase seeded with 101 objects and 0 hard overlaps;
  - scratch build: blank home → 4 typed rooms drawn by pointer drag → shared-wall doorways → footprint resize to 16×11 rescales rooms → 3D house → Interior 3D → “Furnish every room” (29 assets) → save/reload persistence;
  - walkthrough: boy/girl switch, spawn validity in furnished and unfurnished rooms, W movement, turning, jump, doorway travel;
  - copilot: command suite across all command families + generative briefs, what-if → “yes” apply;
  - `ERRORS []` (no uncaught page errors) across the final capture and demo sessions.
- **Visual documentation:** all README screenshots and `docs/demo.mp4` were captured from the live running build (screencast frames at 30 fps with ffmpeg `drawtext` chapter captions). `docs/demo.gif` is a palette-optimized, looping, auto-playing transcode of the same recording so the demo plays directly in the README.

### What was verified in the final capture session

| Check | Result |
|---|---|
| Showcase boot (furnished Modern Villa) | 101 objects, 2 floors, 18 rooms, 6 features |
| Homes hub sections | Hero, draw-to-3D CTA, 12-template gallery, saved properties with plan previews |
| Template planning API | 12/12 templates HTTP 200 (0.17–0.55 s) |
| Scratch flow | 0 → 4 rooms → 121.4 m² → 3D house → 29 auto-placed assets |
| Walkthrough | Boy and girl avatars spawn inside room; movement, turning, jump, avatar switch |
| Copilot | Describe, improve-first advice, add fireplace, recolour, what-if, apply “yes”, furnish every room |
| Simulation | Full report + scenario cards rendered from live design |
| Build | `tsc --noEmit` clean; Vite production build succeeds |

---

## Data, privacy & offline guarantees

- **No cloud, no accounts, no tracking.** The studio works with the network disconnected after initial dependency installation; the app makes no calls to external AI services, CDNs, font services, tile servers or model hosts.
- **No external assets.** Every 3D model, material, icon and animation is defined in code in this repository. Fonts are system font stacks. There are no HDRIs, GLB/FBX downloads, texture maps or external images used by the runtime.
- **Local Python AI engine.** The backend assistant is deterministic rule-based Python; the primary copilot runs even faster in the browser against the live Zustand model. No API keys are read or required.
- **Your data stays in your browser.** Projects autosave to `localStorage`; saved properties are stored in `localStorage` and can be exported as JSON. The backend database (if used) is a local SQLite file under `backend/`.
- **Local network only.** The launcher binds FastAPI to `127.0.0.1` and the Vite dev server to localhost.

---

## Copyright & usage restrictions

**© 2027 Satya Narayan Sahu — SNSX Product. All rights reserved.**

ArchAI Studio (Class 2) is an **SNSX Product**. The project and everything in this repository — source code, backend and frontend code, algorithms, 3D assets, procedural models, interior designs, avatars, templates, UI, documentation, screenshots, demo video/GIF and all generated content — are the exclusive property of **Satya Narayan Sahu**, the developer and the owner of this project. Everything is under Satya Narayan Sahu and all rights are reserved.

**No one is allowed to copy, download, or use the project — in whole or in part — for commercial purposes or for development without the permission of Satya Narayan Sahu.** Without prior written permission from the owner, you may not:

- copy, download, clone, mirror, scrape or reproduce the project or any part of it;
- modify, adapt, reverse engineer or create derivative works from it;
- distribute, publish, share, sublicense, sell or transfer it to any third party;
- use it for **commercial purposes** of any kind; or
- use it for **development** of any other product, service, project or work (commercial or non-commercial).

Viewing this repository or README on GitHub grants no licence or right to copy, download, modify, distribute or use the project. Any permission to copy, download, or use the project for commercial purposes or development must be obtained directly from **Satya Narayan Sahu**, the developer and owner, in writing. Unauthorized use is strictly restricted and prohibited. Read the full terms in [`LICENSE`](LICENSE).

---

<p align="center">
  <b>ArchAI Studio — Class 2</b> · An <b>SNSX Product</b><br>
  <sub>Plan it. Draw it. Build it. Furnish it. Walk through it. All on your machine.</sub><br>
  <sub><b>© 2027 Satya Narayan Sahu</b> — Developer &amp; Owner — SNSX Product. All rights reserved.<br>
  Copying, downloading, commercial use, or development without permission is strictly restricted and prohibited.</sub>
</p>
