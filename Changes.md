# Audio Timeliner — Change Log

This file tracks every change that has been attempted or requested.
Items marked **PENDING REVIEW** have been coded but not yet confirmed working.
Items marked **DONE** have been confirmed working by the user.
Items marked **REQUESTED** are planned but not yet coded.

---

## PENDING REVIEW — Coded, not yet confirmed by user

These were all coded during sessions 1 and 2. They need to be tested.

### Bug Fix: Open Audio File crash
- **What it does:** Opening a file via the File menu used to crash the app.
- **What was changed:** Fixed how the main process (`main.js`) sends the file data to the window — it was passing the data in the wrong way.

### Bug Fix: Delete demarkations / bubbles / layers
- **What it does:** The Delete key (and backspace) now correctly removes selected bubbles, timepoints, and markers.
- **What was changed:** Wired up the delete keyboard shortcut so it calls the right function.

### Bug Fix: Playback not interrupted by timeline clicks
- **What it does:** Clicking on the timeline while audio is playing used to reset playback. Now, clicks while playing are ignored — only clicks while paused seek to a new position.
- **What was changed:** Added a check for `isPlaying` before seeking in `TimelineRenderer.js` and `renderer.js`.

### Visual: Bubbles more transparent
- **What it does:** Bubbles should be semi-transparent so you can see through them.
- **What was changed:** `TimelineRenderer.js` — bubble fill opacity lowered to `0.28` (was `0.42`).

### Visual: Waveform overlay on timeline canvas (single unified view)
- **What it does:** The waveform now appears *inside* the bubble area instead of in a separate panel below. There is only one playback head.
- **What was changed:**
  - `styles/main.css` — Hid the old separate waveform panel (`.waveform-container`) and time ruler (`.time-ruler`)
  - `renderer.js` — Removed the code that updated a CSS playhead element (now only the canvas-drawn playhead is used)
  - `TimelineRenderer.js` — Waveform bars are drawn *behind* the bubbles, anchored to the timeline baseline, growing upward
  - `AudioEngine.js` — Replaced `decodeAudioData()` (which caused hard crashes) with a pure JavaScript WAV and AIFF parser
  - `renderer.js` + `TimelineRenderer.js` — Always draw the waveform overlay, even for non-WAV/AIFF files (shows a decorative placeholder shape)

### Visual: Waveform higher resolution on zoom
- **What it does:** When you zoom in on the timeline, the waveform shows more detail rather than just stretching the same low-resolution version.
- **What was changed:** `TimelineRenderer.js` — peaks are recomputed at the new canvas resolution every time the zoom level changes.

### Feature: Copy audio to project folder (File menu)
- **What it does:** A new menu item "Copy Audio to Project Folder" copies the loaded audio file to the same folder as your saved `.atl` timeline file. The original audio is NOT moved.
- **What was changed:** Added `copyAudioToProjectFolder()` in `renderer.js` and corresponding IPC in `main.js`.

### Feature: Emoji markers ✅ (confirmed visible)
- **What it does:** A new toolbar button (and the `E` key) opens an emoji picker. Clicking an emoji drops it onto the timeline at the current playback position.
- **What was changed:** Added emoji picker modal in `index.html`, emoji rendering in `TimelineRenderer.js`, and emoji logic in `renderer.js` and `Timeline.js`.

---

## REQUESTED — Not yet coded

These are features the user has asked for. They will be coded in a future session.

### Cleanup: Remove emoji functionality entirely
- **What it does:** Remove the emoji button from the toolbar, the emoji picker modal, and all emoji rendering from the timeline canvas.
- **Why:** The existing "marker" feature already covers this use case. Removing it simplifies the UI.
- **Files to touch:** `index.html` (remove button + modal), `renderer.js` (remove emoji methods), `TimelineRenderer.js` (remove emoji rendering), `Timeline.js` (remove emoji data).

### Fix: Layers panel — per-layer opacity slider + instant timeline preview **PENDING REVIEW**
- **What was changed:**
  - `Timeline.js` — each layer now stores an `opacity` value (default 35%)
  - `TimelineRenderer.js` — bubble fill opacity now reads from the active layer's opacity instead of being hardcoded
  - `renderer.js` — Layers modal now shows an opacity slider under each layer; dragging it updates the timeline canvas in real time
  - `renderer.js` — adding a new layer now immediately refreshes the timeline canvas
  - `styles/main.css` — styled the new opacity slider row

### Visual: Dark mode readability — bubble borders, text, and contrast **PENDING REVIEW**
- **What was changed:**
  - `TimelineRenderer.js` — bubble borders are now always bright white (`rgba(255,255,255,0.55)`) instead of a darkened version of the fill color
  - `TimelineRenderer.js` — bubble text is now always white with a dark shadow halo so it's readable over any fill color
  - `Timeline.js` — default and scheme colors updated to brighter, more saturated values that pop off the dark background
  - `renderer.js` — color picker palette updated to remove very dark swatches and replace with brighter alternatives

### Feature: Playback speed control (0.5×, 1×, 2×, 3×)
- **What it does:** Adds speed buttons in the playback bar so you can slow down or speed up playback — useful for transcription or catching fast passages.
- **Options:** 0.5×, 1×, 2×, 3×
- **Files to touch:** `index.html` (add speed buttons to playback controls), `AudioEngine.js` (set playbackRate on the audio element), `renderer.js` (wire up button clicks), `styles/main.css` (style the speed buttons).
- **Status:** REQUESTED — not yet coded.

### Fix: Marker behavior — position, label source, hover-only text **PENDING REVIEW**
- **The problem:** Three issues reported by the user:
  1. Marker dot and dashed line appeared at a hardcoded `lineY - 100` position, which could land inside bubble arcs rather than above them.
  2. The marker label text was somehow appearing pre-filled (likely Chromium's autocomplete "ghosting" in a recently-typed bubble label).
  3. Marker labels were always visible, adding clutter when many markers existed.
- **What was changed:**
  - `TimelineRenderer.js` — `renderMarkers()` now computes a dynamic `topY` using the same formula as the playhead: `lineY - padding.top - (maxLevel × (levelHeight + levelGap)) - 10`. The dashed line runs from that point all the way down to the baseline, and the dot sits at `topY`.
  - `TimelineRenderer.js` — `getMarkerAtPosition()` updated to use the same dynamic `topY` for click/drag detection (was also using the old hardcoded `lineY - 100`).
  - `TimelineRenderer.js` — marker label now only renders when `this.hoveredMarker === marker.id`, so it only pops up on hover.
  - `index.html` — added `autocomplete="off"` to `#label-input` to stop Chromium from suggesting previous bubble-label text.
  - `renderer.js` — `showLabelModal()` now explicitly clears the input (sets to `''`) before setting the new value, as a belt-and-suspenders guard against stale values.
  - `renderer.js` — `hideLabelModal()` now clears `labelInput.value` on close so nothing lingers in the DOM.

### Fix: Bubble label text — consistent size, correct hierarchy, above waveform **PENDING REVIEW**
- **The problem (original):** Labels were getting smaller and jumping upward in narrow bubbles due to font shrinking and curve-relative positioning.
- **The problem (second pass):** After fixing size/position, all labels appeared on the same horizontal line — outer (level-2+) bubbles looked the same as inner (level-1) bubbles. Also, waveform was drawn behind bubble fills so it disappeared under multiple stacked layers.
- **What was changed:** `TimelineRenderer.js` — full 3-pass rendering pipeline:
  1. **Pass 1** `renderBubbleFills()` — draws all bubble shapes and borders only (no text)
  2. **Pass 2** `renderWaveformOverlay()` — waveform is now drawn ON TOP of fills, visible through all levels
  3. **Pass 3** `renderBubbleLabels()` — text drawn on top of waveform; each label anchored 12 px below ITS OWN bubble's top edge, so level-2 text is higher up and level-1 text is lower, giving correct visual hierarchy
  - Waveform max bar height reduced to 65% of level height so level-1 text (near bubble top) doesn't overlap with tallest bars

### Feature: Recent projects list in File menu
- **What it does:** Below the "Open Project" menu item, show a "Recent Projects" submenu listing the last several `.atl` files you've opened. Clicking one opens that file directly without going through the file picker.
- **Why it's useful:** Quick access to work you've been doing without hunting for the file each time.
- **Files to touch:** `main.js` (store recent paths in Electron's `app.getPath('userData')` or via a small JSON preferences file; build the submenu dynamically using `Menu.buildFromTemplate`), `preload.js` (expose an IPC call so the renderer can be notified when a recent file is chosen), `renderer.js` (handle the IPC event to open the timeline file).
- **Status:** REQUESTED — not yet coded.

### Feature: Hashtag and [[bracket]] annotation search with visual highlighting
- **What it does:**
  - In any bubble's annotation text, you can write `#tag` or `[[tag name]]`
  - A search panel lets you search across all tags in the current song *or* across your whole library of `.atl` files
  - Clicking a search result jumps directly to that bubble/annotation and selects it
  - All bubbles matching the searched tag are temporarily highlighted in a distinct colour
- **Why it's useful:** Makes it easy to find recurring patterns across a piece of music (e.g. search `#cadence` to jump to every cadence point, or `[[chorus]]` to highlight all chorus sections).
- **Status:** REQUESTED — not yet started.

---

## Version history

All session-1 and session-2 changes were committed to git on 2026-02-23.
Commit hash: `70c1238` (approximate — run `git log --oneline` to confirm).

The session-3 waveform overlay fixes (AIFF support, placeholder peaks, always-call setWaveformData) were committed on 2026-02-23.
