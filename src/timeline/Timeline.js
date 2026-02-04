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
      levelColors: ['#4A90D9', '#7CB342', '#FFA726', '#AB47BC', '#26A69A', '#EF5350']
    };
    this.selectedBubbles = new Set();
    this.selectedTimepoint = null;
    this.selectedMarker = null;
    this.onChange = null;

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
      markers: JSON.parse(JSON.stringify(this.markers))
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
   * Delete a timepoint
   */
  deleteTimepoint(id) {
    const index = this.timepoints.findIndex(tp => tp.id === id);
    if (index === -1) return false;

    const timepoint = this.timepoints[index];

    // Don't delete first or last timepoint
    if (index === 0 || index === this.timepoints.length - 1) {
      return false;
    }

    this.saveState();

    // Find bubbles that use this timepoint
    const leftBubble = this.bubbles.find(b => b.endTimepointId === id);
    const rightBubble = this.bubbles.find(b => b.startTimepointId === id);

    if (leftBubble && rightBubble) {
      // Merge bubbles
      leftBubble.endTimepointId = rightBubble.endTimepointId;

      // Remove right bubble
      const rightIndex = this.bubbles.indexOf(rightBubble);
      this.bubbles.splice(rightIndex, 1);
    }

    // Remove the timepoint
    this.timepoints.splice(index, 1);
    this.notifyChange();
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
   * Delete selected bubbles
   */
  deleteSelected() {
    if (this.selectedTimepoint) {
      this.deleteTimepoint(this.selectedTimepoint);
      this.selectedTimepoint = null;
      return true;
    }

    if (this.selectedMarker) {
      this.deleteMarker(this.selectedMarker);
      this.selectedMarker = null;
      return true;
    }

    // Can't really delete bubbles without deleting timepoints
    // Instead, we could merge adjacent bubbles by removing their shared timepoint
    if (this.selectedBubbles.size > 0) {
      // For now, just clear selection
      this.clearSelection();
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

    // Don't divide if too close to existing boundaries
    const minDistance = this.audioDuration * 0.01; // 1% of duration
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
    if (this.selectedBubbles.size < 2) return false;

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
      default: ['#4A90D9', '#7CB342', '#FFA726', '#AB47BC', '#26A69A', '#EF5350'],
      warm: ['#EF5350', '#FF7043', '#FFA726', '#FFCA28', '#FFE082', '#FFCC80'],
      cool: ['#42A5F5', '#29B6F6', '#26C6DA', '#26A69A', '#66BB6A', '#9CCC65'],
      monochrome: ['#424242', '#616161', '#757575', '#9E9E9E', '#BDBDBD', '#E0E0E0'],
      colorblind: ['#0077BB', '#33BBEE', '#009988', '#EE7733', '#CC3311', '#EE3377']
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
      version: '1.0',
      title: this.title,
      description: this.description,
      audioFile: this.audioFile,
      audioDuration: this.audioDuration,
      settings: { ...this.settings },
      timepoints: this.timepoints.map(tp => ({ ...tp })),
      bubbles: this.bubbles.map(b => ({ ...b })),
      markers: this.markers.map(m => ({ ...m }))
    };
  }

  /**
   * Load from JSON
   */
  fromJSON(data) {
    if (data.version !== '1.0') {
      console.warn('Unknown timeline version:', data.version);
    }

    this.title = data.title || 'Untitled Timeline';
    this.description = data.description || '';
    this.audioFile = data.audioFile;
    this.audioDuration = data.audioDuration || 0;
    this.settings = { ...this.settings, ...data.settings };
    this.timepoints = data.timepoints || [];
    this.bubbles = data.bubbles || [];
    this.markers = data.markers || [];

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
    this.clearSelection();
    this.notifyChange();
  }
}
