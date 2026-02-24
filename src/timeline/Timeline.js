/**
 * Timeline - Main data model for the timeline
 */
export class Timeline {
  constructor() {
    this.id = this.generateId();
    this.title = 'Untitled Timeline';
    this.description = '';
    this.audioFile = null;
    this.audioDuration = 0;
    this.timepoints = [];
    this.bubbles = [];
    this.markers = [];
    this.settings = {
      bubbleShape: 'rounded',
      colorScheme: 'default',
      // Brighter, more saturated colours — easier to distinguish on the dark background
      levelColors: ['#5BA8FF', '#91D44B', '#FFB830', '#C97ED8', '#2DD4BF', '#FF6060'],
      // Font settings
      fontSize: 13,
      fontFamily: 'system',
      fontBold: false,
      fontItalic: false,
      // Visibility settings
      hiddenLevels: new Set(),
      showTimecodes: true,
      timecodeHiddenLevels: new Set()
    };
    this.selectedBubbles = new Set();
    this.selectedTimepoint = null;
    this.selectedMarker = null;
    this.selectedEmoji = null;
    this.onChange = null;

    // Emoji markers — small emoji placed at specific moments inside bubbles
    this.emojis = [];

    // Multiple analysis layers support
    // opacity: how transparent the bubble fills are (0 = invisible, 1 = solid)
    this.analysisLayers = [{ id: 'default', name: 'Analysis 1', visible: true, opacity: 0.35 }];
    this.currentLayerId = 'default';

    // Undo/Redo stacks
    this.undoStack = [];
    this.redoStack = [];
    this.maxUndoSteps = 50;
  }

  /**
   * Save current state for undo
   */
  saveState() {
    const state = {
      timepoints: JSON.parse(JSON.stringify(this.timepoints)),
      bubbles: JSON.parse(JSON.stringify(this.bubbles)),
      markers: JSON.parse(JSON.stringify(this.markers)),
      emojis: JSON.parse(JSON.stringify(this.emojis || []))
    };
    this.undoStack.push(state);
    if (this.undoStack.length > this.maxUndoSteps) {
      this.undoStack.shift();
    }
    // Clear redo stack on new action
    this.redoStack = [];
  }

  /**
   * Undo last action
   */
  undo() {
    if (this.undoStack.length === 0) return false;

    // Save current state to redo stack
    const currentState = {
      timepoints: JSON.parse(JSON.stringify(this.timepoints)),
      bubbles: JSON.parse(JSON.stringify(this.bubbles)),
      markers: JSON.parse(JSON.stringify(this.markers))
    };
    this.redoStack.push(currentState);

    // Restore previous state
    const prevState = this.undoStack.pop();
    this.timepoints = prevState.timepoints;
    this.bubbles = prevState.bubbles;
    this.markers = prevState.markers;
    this.emojis = prevState.emojis || [];

    this.clearSelection();
    this.notifyChange();
    return true;
  }

  /**
   * Redo last undone action
   */
  redo() {
    if (this.redoStack.length === 0) return false;

    // Save current state to undo stack
    const currentState = {
      timepoints: JSON.parse(JSON.stringify(this.timepoints)),
      bubbles: JSON.parse(JSON.stringify(this.bubbles)),
      markers: JSON.parse(JSON.stringify(this.markers))
    };
    this.undoStack.push(currentState);

    // Restore redo state
    const redoState = this.redoStack.pop();
    this.timepoints = redoState.timepoints;
    this.bubbles = redoState.bubbles;
    this.markers = redoState.markers;
    this.emojis = redoState.emojis || [];

    this.clearSelection();
    this.notifyChange();
    return true;
  }

  /**
   * Check if undo is available
   */
  canUndo() {
    return this.undoStack.length > 0;
  }

  /**
   * Check if redo is available
   */
  canRedo() {
    return this.redoStack.length > 0;
  }

  /**
   * Generate a unique ID
   */
  generateId() {
    return 'id_' + Math.random().toString(36).substr(2, 9);
  }

  /**
   * Set audio information
   */
  setAudioInfo(filePath, duration) {
    this.audioFile = filePath;
    this.audioDuration = duration;

    // Create initial timepoints at start and end if none exist
    if (this.timepoints.length === 0) {
      this.timepoints.push({
        id: this.generateId(),
        time: 0,
        label: ''
      });
      this.timepoints.push({
        id: this.generateId(),
        time: duration,
        label: ''
      });

      // Create initial bubble
      this.bubbles.push({
        id: this.generateId(),
        startTimepointId: this.timepoints[0].id,
        endTimepointId: this.timepoints[1].id,
        level: 1,
        label: '',
        color: this.settings.levelColors[0],
        annotation: ''
      });
    }

    this.notifyChange();
  }

  /**
   * Add a timepoint at a specific time
   */
  addTimepoint(time, label = '') {
    // Don't add if too close to existing timepoint
    const minDistance = this.audioDuration * 0.01; // 1% of duration
    for (const tp of this.timepoints) {
      if (Math.abs(tp.time - time) < minDistance) {
        return null;
      }
    }

    // Save state for undo
    this.saveState();

    const newTimepoint = {
      id: this.generateId(),
      time,
      label
    };

    // Find the bubble that contains this time
    const containingBubble = this.bubbles.find(b => {
      const startTp = this.timepoints.find(tp => tp.id === b.startTimepointId);
      const endTp = this.timepoints.find(tp => tp.id === b.endTimepointId);
      return startTp && endTp && time > startTp.time && time < endTp.time;
    });

    if (containingBubble) {
      // Split the bubble
      const newBubble = {
        id: this.generateId(),
        startTimepointId: newTimepoint.id,
        endTimepointId: containingBubble.endTimepointId,
        level: containingBubble.level,
        label: '',
        color: this.getColorForLevel(containingBubble.level),
        annotation: ''
      };

      containingBubble.endTimepointId = newTimepoint.id;

      this.bubbles.push(newBubble);
    }

    this.timepoints.push(newTimepoint);
    this.sortTimepoints();
    this.notifyChange();

    return newTimepoint;
  }

  /**
   * Add a timepoint that always splits the lowest-level bubble at the given time.
   * Designed for rapid-fire splitting during playback.
   * Uses a tight minimum distance (0.5s) so quick successive presses work.
   */
  addTimepointAtLowestLevel(time) {
    // Don't add if too close to existing timepoint (0.5 second minimum)
    const minDistance = 0.5;
    for (const tp of this.timepoints) {
      if (Math.abs(tp.time - time) < minDistance) {
        return null;
      }
    }

    // Find ALL bubbles containing this time, then pick the lowest level
    const containingBubbles = this.bubbles.filter(b => {
      const startTp = this.timepoints.find(tp => tp.id === b.startTimepointId);
      const endTp = this.timepoints.find(tp => tp.id === b.endTimepointId);
      return startTp && endTp && time > startTp.time && time < endTp.time;
    });

    if (containingBubbles.length === 0) return null;

    // Sort by level ascending — lowest level first
    containingBubbles.sort((a, b) => a.level - b.level);
    const targetBubble = containingBubbles[0];

    this.saveState();

    const newTimepoint = {
      id: this.generateId(),
      time,
      label: ''
    };

    // Split the lowest-level bubble
    const newBubble = {
      id: this.generateId(),
      startTimepointId: newTimepoint.id,
      endTimepointId: targetBubble.endTimepointId,
      level: targetBubble.level,
      label: '',
      color: this.getColorForLevel(targetBubble.level),
      annotation: ''
    };

    targetBubble.endTimepointId = newTimepoint.id;
    this.bubbles.push(newBubble);

    this.timepoints.push(newTimepoint);
    this.sortTimepoints();
    this.notifyChange();

    return newTimepoint;
  }

  /**
   * Add a marker (non-boundary annotation point)
   */
  addMarker(time, label = '') {
    this.saveState();
    const marker = {
      id: this.generateId(),
      time,
      label
    };
    this.markers.push(marker);
    this.markers.sort((a, b) => a.time - b.time);
    this.notifyChange();
    return marker;
  }

  /**
   * Delete a timepoint and merge all adjacent bubbles at every level.
   * (Fixed to handle multiple levels — old version only merged one pair.)
   */
  deleteTimepoint(id) {
    const index = this.timepoints.findIndex(tp => tp.id === id);
    if (index === -1) return false;

    // Don't delete first or last timepoint (they're the audio boundaries)
    if (index === 0 || index === this.timepoints.length - 1) {
      return false;
    }

    this.saveState();

    // Find ALL bubbles ending here and ALL bubbles starting here
    const endingHere = this.bubbles.filter(b => b.endTimepointId === id);
    const startingHere = this.bubbles.filter(b => b.startTimepointId === id);

    // For each level: extend the left bubble to cover the right bubble, then remove the right
    for (const leftBubble of endingHere) {
      const rightBubble = startingHere.find(b => b.level === leftBubble.level);
      if (rightBubble) {
        leftBubble.endTimepointId = rightBubble.endTimepointId;
        const ri = this.bubbles.indexOf(rightBubble);
        this.bubbles.splice(ri, 1);
      }
    }

    // Remove the timepoint itself
    this.timepoints.splice(index, 1);
    this.notifyChange();
    return true;
  }

  /**
   * Delete a bubble by merging it into an adjacent neighbor at the same level.
   * If no neighbor exists (standalone group bubble), just removes it.
   */
  deleteBubble(id) {
    const bubble = this.getBubble(id);
    if (!bubble) return false;

    // Look for an adjacent bubble at the same level
    const leftNeighbor = this.bubbles.find(b =>
      b.id !== id && b.level === bubble.level && b.endTimepointId === bubble.startTimepointId
    );
    const rightNeighbor = this.bubbles.find(b =>
      b.id !== id && b.level === bubble.level && b.startTimepointId === bubble.endTimepointId
    );

    if (leftNeighbor) {
      // Extend the left neighbor to cover this bubble's space
      leftNeighbor.endTimepointId = bubble.endTimepointId;
    } else if (rightNeighbor) {
      // Extend the right neighbor backward to cover this bubble's space
      rightNeighbor.startTimepointId = bubble.startTimepointId;
    }
    // If no neighbors: it's a standalone group bubble — just remove it

    const idx = this.bubbles.findIndex(b => b.id === id);
    if (idx !== -1) this.bubbles.splice(idx, 1);

    return true;
  }

  /**
   * Delete a marker
   */
  deleteMarker(id) {
    const index = this.markers.findIndex(m => m.id === id);
    if (index !== -1) {
      this.saveState();
      this.markers.splice(index, 1);
      this.notifyChange();
      return true;
    }
    return false;
  }

  /**
   * Add an emoji marker at a specific time.
   * Emojis appear inside the bubble at that time, above the text label.
   * @param {number} time - Time in seconds
   * @param {string} emojiChar - The emoji character (e.g. "🎵")
   */
  addEmoji(time, emojiChar) {
    this.saveState();
    const em = {
      id: this.generateId(),
      time: Math.max(0, Math.min(this.audioDuration, time)),
      emoji: emojiChar
    };
    this.emojis.push(em);
    this.emojis.sort((a, b) => a.time - b.time);
    this.notifyChange();
    return em;
  }

  /**
   * Delete an emoji marker by ID
   */
  deleteEmoji(id) {
    const index = this.emojis.findIndex(e => e.id === id);
    if (index !== -1) {
      this.saveState();
      this.emojis.splice(index, 1);
      this.notifyChange();
      return true;
    }
    return false;
  }

  /**
   * Select an emoji (clears all other selections first)
   */
  selectEmoji(id) {
    this.clearSelection();
    this.selectedEmoji = id;
    this.notifyChange();
  }

  /**
   * Delete whatever is currently selected:
   * timepoint, marker, emoji, or one/more bubbles.
   */
  deleteSelected() {
    if (this.selectedTimepoint) {
      const tp = this.selectedTimepoint;
      this.selectedTimepoint = null;
      return this.deleteTimepoint(tp);
    }

    if (this.selectedMarker) {
      const m = this.selectedMarker;
      this.selectedMarker = null;
      return this.deleteMarker(m);
    }

    if (this.selectedEmoji) {
      const em = this.selectedEmoji;
      this.selectedEmoji = null;
      return this.deleteEmoji(em);
    }

    if (this.selectedBubbles.size > 0) {
      // Save state once for the whole batch delete
      this.saveState();
      const ids = Array.from(this.selectedBubbles);
      this.selectedBubbles.clear();
      for (const id of ids) {
        this.deleteBubble(id);
      }
      this.notifyChange();
      return true;
    }

    return false;
  }

  /**
   * Move a timepoint to a new time
   */
  moveTimepoint(id, newTime) {
    const tp = this.timepoints.find(t => t.id === id);
    if (!tp) return false;

    // Only save state on first move (not during drag)
    if (!this._isDragging) {
      this.saveState();
      this._isDragging = true;
    }

    const index = this.timepoints.indexOf(tp);

    // Constrain to valid range
    const minTime = index > 0 ? this.timepoints[index - 1].time + 0.1 : 0;
    const maxTime = index < this.timepoints.length - 1
      ? this.timepoints[index + 1].time - 0.1
      : this.audioDuration;

    tp.time = Math.max(minTime, Math.min(maxTime, newTime));
    this.notifyChange();
    return true;
  }

  /**
   * End timepoint drag operation
   */
  endTimepointDrag() {
    this._isDragging = false;
  }

  /**
   * Move a marker to a new time
   */
  moveMarker(id, newTime) {
    const marker = this.markers.find(m => m.id === id);
    if (!marker) return false;

    // Only save state on first move (not during drag)
    if (!this._isMarkerDragging) {
      this.saveState();
      this._isMarkerDragging = true;
    }

    // Clamp to valid range
    newTime = Math.max(0, Math.min(this.audioDuration, newTime));
    marker.time = newTime;
    this.markers.sort((a, b) => a.time - b.time);
    this.notifyChange();
    return true;
  }

  /**
   * End marker drag operation
   */
  endMarkerDrag() {
    this._isMarkerDragging = false;
  }

  /**
   * Sort timepoints by time
   */
  sortTimepoints() {
    this.timepoints.sort((a, b) => a.time - b.time);
  }

  /**
   * Select a bubble
   */
  selectBubble(id, addToSelection = false) {
    if (!addToSelection) {
      this.clearSelection();
    }
    this.selectedBubbles.add(id);
    this.notifyChange();
  }

  /**
   * Select a timepoint
   */
  selectTimepoint(id) {
    this.clearSelection();
    this.selectedTimepoint = id;
    this.notifyChange();
  }

  /**
   * Select a marker
   */
  selectMarker(id) {
    this.clearSelection();
    this.selectedMarker = id;
    this.notifyChange();
  }

  /**
   * Clear all selections
   */
  clearSelection() {
    this.selectedBubbles.clear();
    this.selectedTimepoint = null;
    this.selectedMarker = null;
    this.selectedEmoji = null;
    this.notifyChange();
  }

  /**
   * Get a bubble by ID
   */
  getBubble(id) {
    return this.bubbles.find(b => b.id === id);
  }

  /**
   * Get bubble at a specific time and level
   */
  getBubbleAtTime(time, level = null) {
    return this.bubbles.find(b => {
      const startTp = this.timepoints.find(tp => tp.id === b.startTimepointId);
      const endTp = this.timepoints.find(tp => tp.id === b.endTimepointId);

      if (!startTp || !endTp) return false;

      const inTimeRange = time >= startTp.time && time < endTp.time;
      const matchesLevel = level === null || b.level === level;

      return inTimeRange && matchesLevel;
    });
  }

  /**
   * Divide a specific bubble into two at the given time
   * This is context-sensitive - only divides the selected bubble, not others
   */
  divideBubble(bubbleId, time) {
    const bubble = this.getBubble(bubbleId);
    if (!bubble) return null;

    // Get the bubble's timepoints
    const startTp = this.timepoints.find(tp => tp.id === bubble.startTimepointId);
    const endTp = this.timepoints.find(tp => tp.id === bubble.endTimepointId);

    // Validate time is within bubble bounds
    if (!startTp || !endTp || time <= startTp.time || time >= endTp.time) {
      return null; // Time not within bubble
    }

    // Don't divide if too close to existing boundaries (0.5 second minimum)
    const minDistance = 0.5;
    if (Math.abs(time - startTp.time) < minDistance || Math.abs(time - endTp.time) < minDistance) {
      return null;
    }

    this.saveState(); // For undo

    // Create new timepoint at the division point
    const newTimepoint = {
      id: this.generateId(),
      time: time,
      label: ''
    };
    this.timepoints.push(newTimepoint);
    this.sortTimepoints();

    // Create new bubble for the second half (same level, inherit color)
    const newBubble = {
      id: this.generateId(),
      startTimepointId: newTimepoint.id,
      endTimepointId: bubble.endTimepointId,
      level: bubble.level,          // SAME level as original
      label: '',
      color: bubble.color,          // Inherit color from original
      annotation: ''
    };

    // Adjust original bubble to end at the new timepoint
    bubble.endTimepointId = newTimepoint.id;

    this.bubbles.push(newBubble);
    this.notifyChange();
    return newBubble;
  }

  /**
   * Get bubble at time with level higher than given level
   */
  getBubbleAtTimeAbove(time, currentLevel) {
    // Find all bubbles containing this time
    const bubblesAtTime = this.bubbles.filter(b => {
      const startTp = this.timepoints.find(tp => tp.id === b.startTimepointId);
      const endTp = this.timepoints.find(tp => tp.id === b.endTimepointId);
      if (!startTp || !endTp) return false;
      return time >= startTp.time && time < endTp.time;
    });

    // Find the lowest level above currentLevel
    const aboveBubbles = bubblesAtTime
      .filter(b => b.level > currentLevel)
      .sort((a, b) => a.level - b.level);

    return aboveBubbles.length > 0 ? aboveBubbles[0] : null;
  }

  /**
   * Get bubble at time with level lower than given level
   */
  getBubbleAtTimeBelow(time, currentLevel) {
    // Find all bubbles containing this time
    const bubblesAtTime = this.bubbles.filter(b => {
      const startTp = this.timepoints.find(tp => tp.id === b.startTimepointId);
      const endTp = this.timepoints.find(tp => tp.id === b.endTimepointId);
      if (!startTp || !endTp) return false;
      return time >= startTp.time && time < endTp.time;
    });

    // Find the highest level below currentLevel
    const belowBubbles = bubblesAtTime
      .filter(b => b.level < currentLevel)
      .sort((a, b) => b.level - a.level);

    return belowBubbles.length > 0 ? belowBubbles[0] : null;
  }

  /**
   * Update bubble label
   */
  setBubbleLabel(id, label) {
    const bubble = this.getBubble(id);
    if (bubble) {
      this.saveState();
      bubble.label = label;
      this.notifyChange();
    }
  }

  /**
   * Update bubble annotation
   */
  setBubbleAnnotation(id, annotation) {
    const bubble = this.getBubble(id);
    if (bubble) {
      // Don't save state for every keystroke - use debounced version
      if (!this._annotationTimer) {
        this.saveState();
      }
      clearTimeout(this._annotationTimer);
      this._annotationTimer = setTimeout(() => {
        this._annotationTimer = null;
      }, 1000);
      bubble.annotation = annotation;
      this.notifyChange();
    }
  }

  /**
   * Update bubble color
   */
  setBubbleColor(id, color) {
    const bubble = this.getBubble(id);
    if (bubble) {
      this.saveState();
      bubble.color = color;
      this.notifyChange();
    }
  }

  /**
   * Move bubble up a level
   */
  moveBubbleUp(id) {
    const bubble = this.getBubble(id);
    if (bubble && bubble.level < 5) {
      this.saveState();
      bubble.level++;
      this.notifyChange();
    }
  }

  /**
   * Move bubble down a level
   */
  moveBubbleDown(id) {
    const bubble = this.getBubble(id);
    if (bubble && bubble.level > 1) {
      this.saveState();
      bubble.level--;
      this.notifyChange();
    }
  }

  /**
   * Get color for a level
   */
  getColorForLevel(level) {
    const index = (level - 1) % this.settings.levelColors.length;
    return this.settings.levelColors[index];
  }

  /**
   * Group selected bubbles
   */
  groupSelectedBubbles() {
    if (this.selectedBubbles.size < 1) return false;

    this.saveState();
    const selectedArray = Array.from(this.selectedBubbles);
    const bubbles = selectedArray.map(id => this.getBubble(id)).filter(Boolean);

    // Find the time range
    let minTime = Infinity;
    let maxTime = -Infinity;
    let maxLevel = 0;

    for (const bubble of bubbles) {
      const startTp = this.timepoints.find(tp => tp.id === bubble.startTimepointId);
      const endTp = this.timepoints.find(tp => tp.id === bubble.endTimepointId);

      if (startTp && startTp.time < minTime) minTime = startTp.time;
      if (endTp && endTp.time > maxTime) maxTime = endTp.time;
      if (bubble.level > maxLevel) maxLevel = bubble.level;
    }

    // Find or create timepoints for the group
    const startTp = this.timepoints.find(tp => tp.time === minTime);
    const endTp = this.timepoints.find(tp => tp.time === maxTime);

    if (!startTp || !endTp) return false;

    // Create group bubble at a higher level
    const groupBubble = {
      id: this.generateId(),
      startTimepointId: startTp.id,
      endTimepointId: endTp.id,
      level: maxLevel + 1,
      label: '',
      color: this.getColorForLevel(maxLevel + 1),
      annotation: ''
    };

    this.bubbles.push(groupBubble);
    this.clearSelection();
    this.selectBubble(groupBubble.id);
    this.notifyChange();

    return groupBubble;
  }

  /**
   * Set timeline title
   */
  setTitle(title) {
    this.title = title;
    this.notifyChange();
  }

  /**
   * Set timeline description
   */
  setDescription(description) {
    this.description = description;
    this.notifyChange();
  }

  /**
   * Set bubble shape
   */
  setBubbleShape(shape) {
    this.settings.bubbleShape = shape;
    this.notifyChange();
  }

  /**
   * Set color scheme
   */
  setColorScheme(scheme) {
    const schemes = {
      // All schemes use brighter, higher-contrast colours for dark-mode readability
      default:    ['#5BA8FF', '#91D44B', '#FFB830', '#C97ED8', '#2DD4BF', '#FF6060'],
      warm:       ['#FF6060', '#FF8C42', '#FFB830', '#FFD966', '#FFE9A0', '#FFCBA0'],
      cool:       ['#5BA8FF', '#44CFEA', '#2DD4BF', '#6EE7B7', '#A5F3D0', '#BAE6FF'],
      monochrome: ['#9CA3AF', '#6B7280', '#4B5563', '#D1D5DB', '#E5E7EB', '#F3F4F6'],
      colorblind: ['#0099CC', '#44BBEE', '#00AA88', '#EE8833', '#DD3311', '#EE3388']
    };

    this.settings.colorScheme = scheme;
    this.settings.levelColors = schemes[scheme] || schemes.default;
    this.notifyChange();
  }

  /**
   * Get max level used
   */
  getMaxLevel() {
    return Math.max(...this.bubbles.map(b => b.level), 1);
  }

  /**
   * Notify change listeners
   */
  notifyChange() {
    if (this.onChange) {
      this.onChange(this);
    }
  }

  /**
   * Export to JSON
   */
  toJSON() {
    return {
      version: '1.1',
      title: this.title,
      description: this.description,
      audioFile: this.audioFile,
      audioDuration: this.audioDuration,
      settings: {
        ...this.settings,
        hiddenLevels: Array.from(this.settings.hiddenLevels),
        timecodeHiddenLevels: Array.from(this.settings.timecodeHiddenLevels)
      },
      timepoints: this.timepoints.map(tp => ({ ...tp })),
      bubbles: this.bubbles.map(b => ({ ...b })),
      markers: this.markers.map(m => ({ ...m })),
      emojis: (this.emojis || []).map(e => ({ ...e })),
      analysisLayers: this.analysisLayers,
      currentLayerId: this.currentLayerId
    };
  }

  /**
   * Load from JSON
   */
  fromJSON(data) {
    if (data.version !== '1.0' && data.version !== '1.1') {
      console.warn('Unknown timeline version:', data.version);
    }

    this.title = data.title || 'Untitled Timeline';
    this.description = data.description || '';
    this.audioFile = data.audioFile;
    this.audioDuration = data.audioDuration || 0;

    // Merge settings, converting arrays back to Sets
    const loadedSettings = data.settings || {};
    this.settings = {
      ...this.settings,
      ...loadedSettings,
      hiddenLevels: new Set(loadedSettings.hiddenLevels || []),
      timecodeHiddenLevels: new Set(loadedSettings.timecodeHiddenLevels || [])
    };

    this.timepoints = data.timepoints || [];
    this.bubbles = data.bubbles || [];
    this.markers = data.markers || [];
    this.emojis = data.emojis || [];

    // Load analysis layers
    if (data.analysisLayers) {
      this.analysisLayers = data.analysisLayers;
      this.currentLayerId = data.currentLayerId || 'default';
    }

    this.notifyChange();
  }

  /**
   * Clear the timeline
   */
  clear() {
    this.title = 'Untitled Timeline';
    this.description = '';
    this.audioFile = null;
    this.audioDuration = 0;
    this.timepoints = [];
    this.bubbles = [];
    this.markers = [];
    this.emojis = [];
    this.clearSelection();
    this.notifyChange();
  }

  /**
   * Toggle level visibility
   */
  toggleLevelVisibility(level) {
    if (this.settings.hiddenLevels.has(level)) {
      this.settings.hiddenLevels.delete(level);
    } else {
      this.settings.hiddenLevels.add(level);
    }
    this.notifyChange();
  }

  /**
   * Check if level is visible
   */
  isLevelVisible(level) {
    return !this.settings.hiddenLevels.has(level);
  }

  /**
   * Toggle timecode visibility for a level
   */
  toggleTimecodeForLevel(level) {
    if (this.settings.timecodeHiddenLevels.has(level)) {
      this.settings.timecodeHiddenLevels.delete(level);
    } else {
      this.settings.timecodeHiddenLevels.add(level);
    }
    this.notifyChange();
  }

  /**
   * Check if timecodes should show for level
   */
  showTimecodesForLevel(level) {
    return this.settings.showTimecodes && !this.settings.timecodeHiddenLevels.has(level);
  }

  /**
   * Set font settings
   */
  setFontSettings(settings) {
    this.settings.fontSize = settings.fontSize || this.settings.fontSize;
    this.settings.fontFamily = settings.fontFamily || this.settings.fontFamily;
    this.settings.fontBold = settings.fontBold !== undefined ? settings.fontBold : this.settings.fontBold;
    this.settings.fontItalic = settings.fontItalic !== undefined ? settings.fontItalic : this.settings.fontItalic;
    this.notifyChange();
  }

  /**
   * Add a new analysis layer
   */
  addAnalysisLayer(name) {
    const layer = {
      id: this.generateId(),
      name: name || `Analysis ${this.analysisLayers.length + 1}`,
      visible: true,
      opacity: 0.35  // Same default as the initial layer
    };
    this.analysisLayers.push(layer);
    return layer;
  }

  /**
   * Switch to analysis layer
   */
  switchToLayer(layerId) {
    const layer = this.analysisLayers.find(l => l.id === layerId);
    if (layer) {
      this.currentLayerId = layerId;
      this.notifyChange();
    }
  }

  /**
   * Get bubbles for current layer
   */
  getBubblesForCurrentLayer() {
    return this.bubbles.filter(b => !b.layerId || b.layerId === this.currentLayerId);
  }

  /**
   * Select next bubble at same level (left/right navigation)
   */
  selectNextBubble(direction = 1) {
    if (this.selectedBubbles.size !== 1) return null;

    const currentId = Array.from(this.selectedBubbles)[0];
    const currentBubble = this.getBubble(currentId);
    if (!currentBubble) return null;

    // Get bubbles at same level, sorted by start time
    const sameLevelBubbles = this.bubbles
      .filter(b => b.level === currentBubble.level)
      .map(b => {
        const startTp = this.timepoints.find(tp => tp.id === b.startTimepointId);
        return { bubble: b, startTime: startTp ? startTp.time : 0 };
      })
      .sort((a, b) => a.startTime - b.startTime);

    const currentIndex = sameLevelBubbles.findIndex(item => item.bubble.id === currentId);
    if (currentIndex === -1) return null;

    const nextIndex = currentIndex + direction;
    if (nextIndex >= 0 && nextIndex < sameLevelBubbles.length) {
      const nextBubble = sameLevelBubbles[nextIndex].bubble;
      this.selectBubble(nextBubble.id, false);
      return nextBubble;
    }
    return null;
  }

  /**
   * Apply color to all selected bubbles
   */
  setSelectedBubblesColor(color) {
    if (this.selectedBubbles.size === 0) return;
    this.saveState();
    for (const id of this.selectedBubbles) {
      const bubble = this.getBubble(id);
      if (bubble) {
        bubble.color = color;
      }
    }
    this.notifyChange();
  }

  /**
   * Get all unique levels in use
   */
  getAllLevels() {
    const levels = new Set(this.bubbles.map(b => b.level));
    return Array.from(levels).sort((a, b) => a - b);
  }
}
