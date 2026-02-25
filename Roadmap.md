# Changes to Make

A running list of changes I want to make. These have NOT been made yet — just ideas and plans.

---

## Implementation Plan

Here's the order I'll tackle each change and what file(s) I'll need to touch:

---

### Step 1 — Fix: "Open Audio File" crash (`main.js`, line 49)
**What's wrong:** When you click File > Open Audio File, the app tries to open a dialog using the window — but the window reference it's using has already been closed or garbage-collected. It's like trying to use a door that's already been removed.
**Fix:** Before opening the dialog, check that the window still exists. If it does, proceed. If not, grab the current active window instead.
**File:** `main.js` (~line 49)

---

### Step 2 — Fix: Can't delete demarkations, bubbles, or layers (`renderer.js`, `TimelineRenderer.js`)
**What's wrong:** The delete functions exist in the data model (`Timeline.js`) but the keyboard/UI events in the renderer aren't correctly wired up to call them for all item types.
**Fix:** Make sure pressing Delete or Backspace (when an item is selected) calls the right delete function for timepoints, bubbles, and layer bubbles.
**Files:** `src/renderer.js`, `src/timeline/TimelineRenderer.js`

---

### Step 3 — Fix: Playback behavior when clicking the timeline (`renderer.js`, `TimelineRenderer.js`)
**What's wrong:** Clicking on the waveform or timeline while playing interrupts playback.
**Fix:** In the click handler that moves the playback head, first check if audio is currently playing. If yes → do nothing. If no → move the playhead to where you clicked.
**Files:** `src/renderer.js`, `src/timeline/TimelineRenderer.js`

---

### Step 4 — Visual: Make bubbles more transparent (`TimelineRenderer.js`)
**What's wrong:** Bubbles are drawn with solid or near-solid fill colors.
**Fix:** Reduce the alpha (transparency) value when drawing bubble fills so they're see-through. Labels and borders stay the same.
**File:** `src/timeline/TimelineRenderer.js`

---

### Step 5 — Visual: Overlay waveform on the lowest bubble layer (`TimelineRenderer.js`, `WaveformRenderer.js`)
**What's wrong:** The waveform and bubbles are drawn on separate canvases — you can't see them together.
**Fix:** Draw the waveform directly onto the timeline canvas, behind the lowest layer of bubbles. Adjust the waveform's color and opacity so both are clearly visible at the same time.
**Files:** `src/timeline/TimelineRenderer.js`, `src/audio/WaveformRenderer.js`

---

### Step 6 — Visual: Waveform updates at higher resolution when zoomed (`WaveformRenderer.js`, `renderer.js`)
**What's wrong:** When you zoom in, the waveform stays at the same low resolution — you can't see fine details like transients (sharp spikes from drum hits, consonants, etc.).
**Fix:** When zoom level changes, recompute the waveform peaks at the new higher resolution so more detail is visible.
**Files:** `src/audio/WaveformRenderer.js`, `src/renderer.js`

---

### Step 7 — Feature: Copy audio file into analysis folder (`FileManager.js`, `main.js`, `preload.js`)
**What it does:** Adds a menu option (or button in the save dialog) that copies the original audio file into the same folder as your `.atl` analysis file. Never moves or deletes the original.
**Files:** `src/io/FileManager.js`, `main.js`, `preload.js`

---

### Step 8 — Feature: Add emoji markers inside bubbles (`Timeline.js`, `TimelineRenderer.js`, `renderer.js`, `index.html`)
**What it does:** Lets you place an emoji at a specific moment. It appears inside the existing bubble at that time, above the bubble's text label. No new bubble layer needed.
**Files:** `src/timeline/Timeline.js`, `src/timeline/TimelineRenderer.js`, `src/renderer.js`, `index.html`

---

## Pending Changes

### Playback Behavior
- [ ] While audio is playing: clicking on the waveform or timeline should do nothing — don't interrupt playback and don't move the playback head
- [ ] While audio is NOT playing: clicking a clip or point on the timeline should move the playback head to that spot

### Bugs to Fix
- [ ] NEEDS TESTING — Can't delete demarkations, bubbles, or layers of bubbles — deleting should work for all of these
- [ ] NEEDS TESTING — "File > Open Audio File" crashes with a JavaScript error: `TypeError: Object has been destroyed` — error is in `main.js` line 49. App throws an "Uncaught Exception" when trying to open an audio file.

### Visual Changes
- [ ] NEEDS TESTING — Bubbles should be more transparent
- [ ] NEEDS TESTING — Overlay the waveform on the lowest layer of bubbles — visually adjusted so both the waveform and bubbles are easy to see at the same time
- [ ] NEEDS TESTING — Waveform should update to higher resolution when zooming in, so individual transients (sudden spikes/hits in the audio) are visible

### New Features
- [ ] NEEDS TESTING — Add an option to save the audio file into the same folder as the analysis file — copy it from wherever it was originally stored, do NOT move or delete the original
- [ ] NEEDS TESTING — Add ability to place an emoji at a specific moment in time — does NOT need its own full bubble layer. The emoji should appear inside the bubble, above the bubble's text label.
