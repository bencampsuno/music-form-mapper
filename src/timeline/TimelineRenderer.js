/**
 * TimelineRenderer - Renders the bubble timeline to canvas
 */
export class TimelineRenderer {
  constructor(canvas, timeline) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.timeline = timeline;
    this.currentTime = 0;
    this.zoom = 1;
    this.scrollOffset = 0;
    this.initialized = false;

    // Layout settings
    this.padding = { top: 20, right: 20, bottom: 40, left: 20 };
    this.levelHeight = 50;
    this.levelGap = 8;
    this.timepointRadius = 6;
    this.markerRadius = 4;

    // Visual settings
    this.colors = {
      background: '#1a1a2e',
      timelineLine: '#4a5568',
      timepoint: '#ffffff',
      timepointSelected: '#f43f5e',
      marker: '#f59e0b',
      markerSelected: '#f43f5e',
      text: '#a0aec0',
      textLight: '#718096',
      selection: 'rgba(99, 102, 241, 0.3)',
      playhead: '#f43f5e'
    };

    // Interaction state
    this.hoveredBubble = null;
    this.hoveredTimepoint = null;
    this.hoveredMarker = null;
    this.draggingTimepoint = null;
    this.draggingMarker = null;

    // Drag-select (marquee) state
    this.isDragSelecting = false;
    this.dragSelectStart = null;  // {x, y}
    this.dragSelectCurrent = null; // {x, y}

    // Playhead dragging state
    this.draggingPlayhead = false;

    // Waveform overlay data (raw samples stored here so it can be redrawn at full zoom resolution)
    this.waveformSamples = null;
    this.waveformDuration = 0;
    this._cachedWaveformPeaks = null;  // peaks recomputed when zoom/canvas size changes
    this._cachedWaveformKey = null;    // used to detect when cache is stale

    // Callback: called with no args, returns true if audio is currently playing.
    // Set by renderer.js so we can avoid seeking while audio plays.
    this.getIsPlaying = null;

    // Bind resize handler
    this.resizeObserver = new ResizeObserver(() => {
      if (this.initialized) {
        this.resize();
      }
    });
    this.resizeObserver.observe(canvas.parentElement);

    // Set up event listeners
    this.setupEventListeners();

    // Scroll wheel zoom
    this.setupWheelZoom();
  }

  /**
   * Setup mouse event listeners
   */
  setupEventListeners() {
    this.canvas.addEventListener('mousemove', (e) => this.handleMouseMove(e));
    this.canvas.addEventListener('mousedown', (e) => this.handleMouseDown(e));
    this.canvas.addEventListener('mouseup', (e) => this.handleMouseUp(e));
    this.canvas.addEventListener('mouseleave', () => this.handleMouseLeave());
    this.canvas.addEventListener('dblclick', (e) => this.handleDoubleClick(e));
  }

  /**
   * Setup scroll wheel zoom
   */
  setupWheelZoom() {
    this.canvas.addEventListener('wheel', (e) => {
      // Only zoom if Ctrl/Cmd is held, or if it's a pinch gesture (ctrlKey is true for pinch)
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();

        const oldZoom = this.zoom;
        const scrollContainer = this.canvas.parentElement;

        // Mouse position within the scroll container's viewport
        const containerRect = scrollContainer.getBoundingClientRect();
        const mouseXInViewport = e.clientX - containerRect.left;

        // Mouse position within the full (scrolled) canvas
        const mouseXInCanvas = mouseXInViewport + scrollContainer.scrollLeft;

        // Determine zoom direction — use a gentle factor for smooth pinch zoom
        const delta = e.deltaY > 0 ? -1 : 1;
        const zoomFactor = 1.02; // Slow, smooth zoom (was 1.1)

        if (delta > 0) {
          this.zoom = Math.min(10, this.zoom * zoomFactor);
        } else {
          this.zoom = Math.max(1, this.zoom / zoomFactor);
        }

        // Notify zoom change
        if (this.onZoomChange) {
          this.onZoomChange(this.zoom);
        }

        // Resize the canvas to the new zoom level
        this.resize();

        // Adjust scroll so the point under the mouse stays anchored
        const scale = this.zoom / oldZoom;
        scrollContainer.scrollLeft = (mouseXInCanvas * scale) - mouseXInViewport;
      }
    }, { passive: false });
  }

  /**
   * Get mouse position relative to canvas
   */
  getMousePos(e) {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top
    };
  }

  /**
   * Handle mouse move
   */
  handleMouseMove(e) {
    const pos = this.getMousePos(e);

    // Handle playhead dragging
    if (this.draggingPlayhead) {
      const time = this.getTimeFromX(pos.x);
      if (this.onSeek) {
        this.onSeek(time);
      }
      this.render();
      return;
    }

    // Handle drag-select
    if (this.isDragSelecting) {
      this.dragSelectCurrent = pos;
      this.updateDragSelection();
      this.render();
      return;
    }

    // Handle timepoint dragging
    if (this.draggingTimepoint) {
      const time = this.getTimeFromX(pos.x);
      this.timeline.moveTimepoint(this.draggingTimepoint, time);
      this.render();
      return;
    }

    // Handle marker dragging
    if (this.draggingMarker) {
      const time = this.getTimeFromX(pos.x);
      this.timeline.moveMarker(this.draggingMarker, time);
      this.render();
      return;
    }

    // Check for playhead hover
    if (this.isNearPlayhead(pos.x, pos.y)) {
      this.hoveredTimepoint = null;
      this.hoveredMarker = null;
      this.hoveredBubble = null;
      this.canvas.style.cursor = 'ew-resize';
      this.render();
      return;
    }

    // Check for timepoint hover
    const timepoint = this.getTimepointAtPosition(pos.x, pos.y);
    if (timepoint) {
      this.hoveredTimepoint = timepoint.id;
      this.hoveredMarker = null;
      this.hoveredBubble = null;
      this.canvas.style.cursor = 'ew-resize';
    } else {
      this.hoveredTimepoint = null;

      // Check for marker hover
      const marker = this.getMarkerAtPosition(pos.x, pos.y);
      if (marker) {
        this.hoveredMarker = marker.id;
        this.hoveredBubble = null;
        this.canvas.style.cursor = 'grab';
      } else {
        this.hoveredMarker = null;

        // Check for bubble hover
        const bubble = this.getBubbleAtPosition(pos.x, pos.y);
        if (bubble) {
          this.hoveredBubble = bubble.id;
          this.canvas.style.cursor = 'pointer';
        } else {
          this.hoveredBubble = null;
          // Show pointer cursor on timeline baseline area to indicate click-to-seek
          if (this.isOnTimelineArea(pos.x, pos.y)) {
            this.canvas.style.cursor = 'pointer';
          } else {
            this.canvas.style.cursor = 'default';
          }
        }
      }
    }

    this.render();
  }

  /**
   * Handle mouse down
   */
  handleMouseDown(e) {
    const pos = this.getMousePos(e);

    // Check for playhead grab (highest priority)
    if (this.isNearPlayhead(pos.x, pos.y)) {
      this.draggingPlayhead = true;
      this.canvas.style.cursor = 'ew-resize';
      return;
    }

    // Check for timepoint click
    const timepoint = this.getTimepointAtPosition(pos.x, pos.y);
    if (timepoint) {
      this.draggingTimepoint = timepoint.id;
      this.timeline.selectTimepoint(timepoint.id);
      return;
    }

    // Check for marker click
    const marker = this.getMarkerAtPosition(pos.x, pos.y);
    if (marker) {
      this.draggingMarker = marker.id;
      this.timeline.selectMarker(marker.id);
      this.canvas.style.cursor = 'grabbing';
      return;
    }

    // Check for emoji click (before bubbles — emojis are small targets)
    const emojiHit = this.getEmojiAtPosition(pos.x, pos.y);
    if (emojiHit) {
      this.timeline.selectEmoji(emojiHit.id);
      this.render();
      return;
    }

    // Check for bubble click
    const bubble = this.getBubbleAtPosition(pos.x, pos.y);
    if (bubble) {
      const addToSelection = e.shiftKey;
      this.timeline.selectBubble(bubble.id, addToSelection);
      if (this.onBubbleSelect) {
        this.onBubbleSelect(bubble);
      }
      // Seek to bubble start when not playing
      if (this.onBubbleClick) {
        this.onBubbleClick(bubble);
      }
    } else if (this.isOnTimelineArea(pos.x, pos.y)) {
      // Click on timeline baseline area → seek to that time, but ONLY when paused
      const isPlaying = this.getIsPlaying ? this.getIsPlaying() : false;
      if (!isPlaying) {
        const time = this.getTimeFromX(pos.x);
        if (this.onSeek) {
          this.onSeek(time);
        }
      }
    } else {
      // Start drag-select on empty space above timeline
      this.timeline.clearSelection();
      this.isDragSelecting = true;
      this.dragSelectStart = pos;
      this.dragSelectCurrent = pos;
      this.canvas.style.cursor = 'crosshair';
    }

    this.render();
  }

  /**
   * Handle mouse up
   */
  handleMouseUp(e) {
    if (this.draggingPlayhead) {
      this.draggingPlayhead = false;
      this.canvas.style.cursor = 'default';
      this.render();
      return;
    }
    if (this.isDragSelecting) {
      this.isDragSelecting = false;
      this.dragSelectStart = null;
      this.dragSelectCurrent = null;
      this.canvas.style.cursor = 'default';
      this.render();
      return;
    }
    if (this.draggingTimepoint) {
      this.timeline.endTimepointDrag();
    }
    if (this.draggingMarker) {
      this.timeline.endMarkerDrag();
    }
    this.draggingTimepoint = null;
    this.draggingMarker = null;
    // Reset cursor based on current hover state
    if (this.hoveredMarker) {
      this.canvas.style.cursor = 'grab';
    }
  }

  /**
   * Handle mouse leave
   */
  handleMouseLeave() {
    this.hoveredBubble = null;
    this.hoveredTimepoint = null;
    this.hoveredMarker = null;
    this.draggingPlayhead = false;
    if (this.isDragSelecting) {
      this.isDragSelecting = false;
      this.dragSelectStart = null;
      this.dragSelectCurrent = null;
    }
    if (this.draggingTimepoint) {
      this.timeline.endTimepointDrag();
    }
    if (this.draggingMarker) {
      this.timeline.endMarkerDrag();
    }
    this.draggingTimepoint = null;
    this.draggingMarker = null;
    this.canvas.style.cursor = 'default';
    this.render();
  }

  /**
   * Handle double click (for editing labels)
   */
  handleDoubleClick(e) {
    const pos = this.getMousePos(e);
    const bubble = this.getBubbleAtPosition(pos.x, pos.y);

    if (bubble && this.onBubbleDoubleClick) {
      this.onBubbleDoubleClick(bubble);
    }
  }

  /**
   * Update selection based on current drag-select rectangle
   */
  updateDragSelection() {
    if (!this.dragSelectStart || !this.dragSelectCurrent) return;

    const x1 = Math.min(this.dragSelectStart.x, this.dragSelectCurrent.x);
    const x2 = Math.max(this.dragSelectStart.x, this.dragSelectCurrent.x);
    const y1 = Math.min(this.dragSelectStart.y, this.dragSelectCurrent.y);
    const y2 = Math.max(this.dragSelectStart.y, this.dragSelectCurrent.y);

    // Clear current selection and find all bubbles intersecting the rectangle
    this.timeline.selectedBubbles.clear();
    this.timeline.selectedTimepoint = null;
    this.timeline.selectedMarker = null;

    for (const bubble of this.timeline.bubbles) {
      if (!this.timeline.isLevelVisible(bubble.level)) continue;

      const bounds = this.getBubbleBounds(bubble);
      if (!bounds) continue;

      // Check if bubble bounds intersect with selection rectangle
      const bx1 = bounds.x;
      const bx2 = bounds.x + bounds.width;
      const by1 = bounds.y;
      const by2 = bounds.baseY;

      const intersects = bx1 < x2 && bx2 > x1 && by1 < y2 && by2 > y1;
      if (intersects) {
        this.timeline.selectedBubbles.add(bubble.id);
      }
    }
  }

  /**
   * Render the drag-select marquee rectangle
   */
  renderDragSelectRect() {
    if (!this.isDragSelecting || !this.dragSelectStart || !this.dragSelectCurrent) return;

    const x = Math.min(this.dragSelectStart.x, this.dragSelectCurrent.x);
    const y = Math.min(this.dragSelectStart.y, this.dragSelectCurrent.y);
    const w = Math.abs(this.dragSelectCurrent.x - this.dragSelectStart.x);
    const h = Math.abs(this.dragSelectCurrent.y - this.dragSelectStart.y);

    // Fill
    this.ctx.fillStyle = 'rgba(99, 102, 241, 0.15)';
    this.ctx.fillRect(x, y, w, h);

    // Border
    this.ctx.strokeStyle = 'rgba(99, 102, 241, 0.6)';
    this.ctx.lineWidth = 1;
    this.ctx.setLineDash([4, 4]);
    this.ctx.strokeRect(x, y, w, h);
    this.ctx.setLineDash([]);
  }

  /**
   * Check if position is near the playhead (triangle + line)
   */
  isNearPlayhead(x, y) {
    const playheadX = this.getXFromTime(this.currentTime);
    const lineY = this.getTimelineLineY();
    const maxLevel = this.timeline.getMaxLevel();
    const topY = lineY - this.padding.top - (maxLevel * (this.levelHeight + this.levelGap)) - 10;

    // Check if near the playhead line (within 8px horizontally, between topY and lineY)
    const nearLine = Math.abs(x - playheadX) < 8 && y >= topY - 5 && y <= lineY + 5;
    // Check if near the triangle (within 10px of the triangle tip area)
    const nearTriangle = Math.abs(x - playheadX) < 10 && y >= topY - 5 && y <= topY + 15;

    return nearLine || nearTriangle;
  }

  /**
   * Check if position is on the timeline baseline area (for click-to-seek)
   */
  isOnTimelineArea(x, y) {
    const lineY = this.getTimelineLineY();
    // The timeline area is the baseline region: from 20px above the line to 30px below
    return y >= lineY - 20 && y <= lineY + 30 &&
           x >= this.padding.left && x <= (this.canvas.width / (window.devicePixelRatio || 1)) - this.padding.right;
  }

  /**
   * Find timepoint at position
   */
  getTimepointAtPosition(x, y) {
    const lineY = this.getTimelineLineY();
    const hitRadius = this.timepointRadius + 4;

    for (const tp of this.timeline.timepoints) {
      const tpX = this.getXFromTime(tp.time);
      const distance = Math.sqrt((x - tpX) ** 2 + (y - lineY) ** 2);

      if (distance <= hitRadius) {
        return tp;
      }
    }

    return null;
  }

  /**
   * Find marker at position
   */
  getMarkerAtPosition(x, y) {
    const lineY = this.getTimelineLineY();
    const maxLevel = this.timeline.getMaxLevel();
    // Marker dot sits at the same height as the playhead triangle —
    // above all bubbles, not at a hardcoded 100 px
    const topY = lineY - this.padding.top - (maxLevel * (this.levelHeight + this.levelGap)) - 10;
    const hitRadius = this.markerRadius + 8;

    for (const marker of this.timeline.markers) {
      const markerX = this.getXFromTime(marker.time);
      const distance = Math.sqrt((x - markerX) ** 2 + (y - topY) ** 2);

      // Also check if clicking anywhere along the vertical dashed line
      const onLine = Math.abs(x - markerX) < 6 && y >= topY && y <= lineY;

      if (distance <= hitRadius || onLine) {
        return marker;
      }
    }
    return null;
  }

  /**
   * Find bubble at position
   * Check from lowest level to highest (front to back in visual order)
   */
  getBubbleAtPosition(x, y) {
    // Check from lowest level first (they're visually in front)
    const sortedBubbles = [...this.timeline.bubbles].sort((a, b) => a.level - b.level);

    for (const bubble of sortedBubbles) {
      const bounds = this.getBubbleBounds(bubble);
      if (bounds && x >= bounds.x && x <= bounds.x + bounds.width &&
        y >= bounds.y && y <= bounds.baseY) {
        return bubble;
      }
    }

    return null;
  }

  /**
   * Get the bounds of a bubble (nested arc style)
   * All bubbles share the same baseline, higher levels are taller arcs
   */
  getBubbleBounds(bubble) {
    const startTp = this.timeline.timepoints.find(tp => tp.id === bubble.startTimepointId);
    const endTp = this.timeline.timepoints.find(tp => tp.id === bubble.endTimepointId);

    if (!startTp || !endTp) return null;

    const x = this.getXFromTime(startTp.time);
    const endX = this.getXFromTime(endTp.time);
    const width = endX - x;

    const lineY = this.getTimelineLineY();
    // All bubbles start from the same baseline
    // Higher levels = taller arcs that enclose lower levels
    const baseY = lineY - 10; // Small gap above timeline
    const arcHeight = bubble.level * this.levelHeight;
    const y = baseY - arcHeight;
    const height = arcHeight;

    return { x, y, width, height, baseY };
  }

  /**
   * Resize the canvas
   */
  resize() {
    const rect = this.canvas.parentElement.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;

    const dpr = window.devicePixelRatio || 1;
    const minWidth = Math.max(rect.width, this.getMinWidth());

    // Calculate required height based on maximum level
    // For nested arcs: highest level determines total arc height
    const maxLevel = Math.max(this.timeline.getMaxLevel(), 2); // At least 2 levels of space
    const requiredHeight = this.padding.bottom + this.padding.top +
      (maxLevel * this.levelHeight) + 30; // No gaps needed - nested arcs share baseline
    const height = Math.max(rect.height, requiredHeight);

    this.canvas.width = minWidth * dpr;
    this.canvas.height = height * dpr;
    this.canvas.style.width = `${minWidth}px`;
    this.canvas.style.height = `${height}px`;

    // Reset transform and apply new scale
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.ctx.scale(dpr, dpr);

    this.initialized = true;
    // Canvas size changed → waveform peaks must be recomputed at new resolution
    this._cachedWaveformPeaks = null;
    this._cachedWaveformKey = null;
    this.render();
  }

  /**
   * Get minimum width based on zoom
   */
  getMinWidth() {
    const rect = this.canvas.parentElement.getBoundingClientRect();
    return rect.width * this.zoom;
  }

  /**
   * Get the Y position of the timeline line
   */
  getTimelineLineY() {
    const height = this.canvas.height / (window.devicePixelRatio || 1);
    return height - this.padding.bottom;
  }

  /**
   * Convert time to X position
   */
  getXFromTime(time) {
    if (this.timeline.audioDuration === 0) return this.padding.left;

    const width = this.canvas.width / (window.devicePixelRatio || 1);
    const availableWidth = width - this.padding.left - this.padding.right;
    const position = time / this.timeline.audioDuration;

    return this.padding.left + (position * availableWidth) - this.scrollOffset;
  }

  /**
   * Convert X position to time
   */
  getTimeFromX(x) {
    const width = this.canvas.width / (window.devicePixelRatio || 1);
    const availableWidth = width - this.padding.left - this.padding.right;
    const position = (x + this.scrollOffset - this.padding.left) / availableWidth;

    return Math.max(0, Math.min(this.timeline.audioDuration, position * this.timeline.audioDuration));
  }

  /**
   * Set current playback time
   */
  setCurrentTime(time) {
    this.currentTime = time;
    this.render();
  }

  /**
   * Store the raw audio samples so the waveform can be drawn inside the timeline
   * at the correct zoom resolution.
   * @param {Float32Array} samples - Raw audio samples
   * @param {number} duration - Audio duration in seconds
   */
  setWaveformData(samples, duration) {
    this.waveformSamples = samples;
    this.waveformDuration = duration;
    this._cachedWaveformPeaks = null; // Force recompute
    this._cachedWaveformKey = null;
    this.render();
  }

  /**
   * Compute one min/max peak per CSS pixel across the full timeline canvas width.
   * Results are cached by canvas width (which changes with zoom) so we only
   * recompute when the canvas is resized.
   */
  _computeWaveformPeaks() {
    if (!this.waveformSamples || !this.waveformDuration) {
      this._cachedWaveformPeaks = null;
      return;
    }

    const dpr = window.devicePixelRatio || 1;
    const cssWidth = this.canvas.width / dpr;
    const availableWidth = Math.ceil(cssWidth - this.padding.left - this.padding.right);
    const samples = this.waveformSamples;
    const peaks = new Array(availableWidth);

    for (let i = 0; i < availableWidth; i++) {
      // Map this pixel to a time range
      const t1 = (i / availableWidth) * this.waveformDuration;
      const t2 = ((i + 1) / availableWidth) * this.waveformDuration;

      // Map times to sample indices
      const s1 = Math.floor((t1 / this.waveformDuration) * samples.length);
      const s2 = Math.min(
        Math.ceil((t2 / this.waveformDuration) * samples.length),
        samples.length
      );

      let min = 0, max = 0;
      for (let j = s1; j < s2; j++) {
        if (samples[j] < min) min = samples[j];
        if (samples[j] > max) max = samples[j];
      }
      peaks[i] = { min, max };
    }

    this._cachedWaveformPeaks = peaks;
    this._cachedWaveformKey = cssWidth;
  }

  /**
   * Set zoom level
   */
  setZoom(zoom) {
    this.zoom = Math.max(1, Math.min(10, zoom));
    this.resize();
  }

  /**
   * Set scroll offset
   */
  setScrollOffset(offset) {
    this.scrollOffset = offset;
    this.render();
  }

  /**
   * Render the timeline
   */
  render() {
    const width = this.canvas.width / (window.devicePixelRatio || 1);
    const height = this.canvas.height / (window.devicePixelRatio || 1);

    // Clear canvas
    this.ctx.fillStyle = this.colors.background;
    this.ctx.fillRect(0, 0, width, height);

    if (this.timeline.audioDuration === 0) {
      this.renderEmpty();
      return;
    }

    // Draw timeline line
    this.renderTimelineLine();

    // Pass 1: draw bubble FILLS only (semi-transparent shapes + borders, no text yet)
    this.renderBubbleFills();

    // Pass 2: draw waveform ON TOP of fills — now visible through all levels
    this.renderWaveformOverlay();

    // Pass 3: draw bubble LABELS on top of the waveform — text always readable
    this.renderBubbleLabels();

    // Draw emoji markers on top of everything
    this.renderEmojis();

    // Draw timepoints
    this.renderTimepoints();

    // Draw markers
    this.renderMarkers();

    // Draw playhead
    this.renderPlayhead();

    // Draw time labels
    this.renderTimeLabels();

    // Draw drag-select marquee (on top of everything)
    this.renderDragSelectRect();
  }

  /**
   * Render empty state
   */
  renderEmpty() {
    const width = this.canvas.width / (window.devicePixelRatio || 1);
    const height = this.canvas.height / (window.devicePixelRatio || 1);

    this.ctx.fillStyle = this.colors.textLight;
    this.ctx.font = '14px -apple-system, BlinkMacSystemFont, sans-serif';
    this.ctx.textAlign = 'center';
    this.ctx.fillText('Load an audio file to begin', width / 2, height / 2);
  }

  /**
   * Render the main timeline line
   */
  renderTimelineLine() {
    const width = this.canvas.width / (window.devicePixelRatio || 1);
    const lineY = this.getTimelineLineY();

    this.ctx.strokeStyle = this.colors.timelineLine;
    this.ctx.lineWidth = 2;
    this.ctx.beginPath();
    this.ctx.moveTo(this.padding.left, lineY);
    this.ctx.lineTo(width - this.padding.right, lineY);
    this.ctx.stroke();
  }

  /**
   * Pass 1 — draw only the filled shapes and borders for every bubble.
   * Text is deliberately omitted here so the waveform can be drawn on top
   * of the fills before labels are painted.
   */
  renderBubbleFills() {
    // Sort DESCENDING so higher levels (wider arcs) render first / in back
    const sortedBubbles = [...this.timeline.bubbles]
      .filter(b => this.timeline.isLevelVisible(b.level))
      .sort((a, b) => b.level - a.level);

    for (const bubble of sortedBubbles) {
      this.renderBubbleFill(bubble);
    }
  }

  /**
   * Pass 3 — draw only the text labels for every bubble, in the same order
   * as the fills. Called AFTER renderWaveformOverlay() so labels sit on top.
   */
  renderBubbleLabels() {
    const sortedBubbles = [...this.timeline.bubbles]
      .filter(b => this.timeline.isLevelVisible(b.level))
      .sort((a, b) => b.level - a.level);

    for (const bubble of sortedBubbles) {
      this.renderBubbleLabel(bubble);
    }
  }

  /**
   * Draw the filled shape and border for a single bubble (no text).
   */
  renderBubbleFill(bubble) {
    const bounds = this.getBubbleBounds(bubble);
    if (!bounds || bounds.width < 1 || bounds.height < 1) return;

    const isSelected = this.timeline.selectedBubbles.has(bubble.id);
    const isHovered = this.hoveredBubble === bubble.id;

    const { x, y, width, height, baseY } = bounds;

    // Arc curve radius - proportional to height
    const curveRadius = Math.min(width / 2, height * 0.8);

    // Create gradient for depth effect
    const gradient = this.ctx.createLinearGradient(x, y, x, baseY);
    gradient.addColorStop(0, this.lightenColor(bubble.color, 20));
    gradient.addColorStop(0.3, bubble.color);
    gradient.addColorStop(1, this.darkenColor(bubble.color, 10));

    this.ctx.fillStyle = gradient;
    this.ctx.beginPath();

    // Draw dome/arc shape
    // Start at bottom-left, go up the left side, curve across top, down right side
    this.ctx.moveTo(x, baseY);  // Bottom-left
    this.ctx.lineTo(x, y + curveRadius);  // Up left side

    // Top-left curve
    this.ctx.quadraticCurveTo(x, y, x + curveRadius, y);

    // Top edge
    this.ctx.lineTo(x + width - curveRadius, y);

    // Top-right curve
    this.ctx.quadraticCurveTo(x + width, y, x + width, y + curveRadius);

    // Down right side
    this.ctx.lineTo(x + width, baseY);  // Bottom-right

    this.ctx.closePath();

    // Fill at the opacity set on the current analysis layer.
    // Bright-white borders are drawn after so they stay fully visible
    // regardless of how transparent the fill is.
    const activeLayer = this.timeline.analysisLayers.find(l => l.id === this.timeline.currentLayerId);
    const fillOpacity = activeLayer ? (activeLayer.opacity ?? 0.35) : 0.35;
    this.ctx.globalAlpha = fillOpacity;
    this.ctx.fill();
    this.ctx.globalAlpha = 1.0; // Reset before drawing border and text

    // Draw border — always bright white so it reads clearly on the dark background.
    // (Previously it darkened the fill colour, which made it nearly invisible.)
    this.ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
    this.ctx.lineWidth = 1.5;
    this.ctx.stroke();

    // Draw selection/hover border
    if (isSelected) {
      this.ctx.strokeStyle = '#ffffff';
      this.ctx.lineWidth = 3;
      this.ctx.stroke();

      // Selection glow
      this.ctx.shadowColor = 'rgba(255, 255, 255, 0.5)';
      this.ctx.shadowBlur = 10;
      this.ctx.stroke();
      this.ctx.shadowBlur = 0;
      this.ctx.shadowColor = 'transparent'; // prevent glow bleeding into waveform
    } else if (isHovered) {
      this.ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
      this.ctx.lineWidth = 2;
      this.ctx.stroke();
    }
    // Note: text is drawn in a separate pass (renderBubbleLabel) AFTER the
    // waveform overlay, so it always sits on top of the waveform bars.
  }

  /**
   * Draw the text label for a single bubble.
   * Called after renderWaveformOverlay() so labels render on top of waveform bars.
   *
   * Each label is positioned 12 px below its OWN bubble's top edge, so outer
   * (higher-level) bubbles have their text near their own top, and inner
   * (lower-level) bubbles have their text near theirs — giving a clear visual
   * hierarchy instead of every label sitting on the same horizontal line.
   */
  renderBubbleLabel(bubble) {
    if (!bubble.label) return;

    const bounds = this.getBubbleBounds(bubble);
    if (!bounds || bounds.width < 1 || bounds.height < 1) return;

    const { x, y, width } = bounds;

    const baseFontSize = this.timeline.settings.fontSize || 13;
    const fontFamily   = this.getFontFamily();
    const fontWeight   = this.timeline.settings.fontBold   ? 'bold'   : 'normal';
    const fontStyle    = this.timeline.settings.fontItalic ? 'italic' : 'normal';

    const padding  = 8;
    const maxWidth = Math.max(0, width - padding * 2);
    if (maxWidth <= 6) return;

    // 12 px below this bubble's own top — each level gets its own "row"
    const labelY = y + 12;

    this.ctx.fillStyle   = '#ffffff';
    this.ctx.shadowColor = 'rgba(0, 0, 0, 0.85)';
    this.ctx.shadowBlur  = 4;
    this.ctx.font        = `${fontStyle} ${fontWeight} ${baseFontSize}px ${fontFamily}`;
    this.ctx.textAlign   = 'center';
    this.ctx.textBaseline = 'middle';

    const labelWidth = this.ctx.measureText(bubble.label).width;

    if (labelWidth <= maxWidth) {
      this.ctx.fillText(bubble.label, x + width / 2, labelY);
    } else {
      // Truncate with ellipsis
      const ellipsis = '…';
      let label = bubble.label;
      let truncatedWidth = this.ctx.measureText(label + ellipsis).width;

      while (truncatedWidth > maxWidth && label.length > 1) {
        label = label.slice(0, -1);
        truncatedWidth = this.ctx.measureText(label + ellipsis).width;
      }

      if (label.length >= 1 && this.ctx.measureText(label + ellipsis).width <= maxWidth) {
        this.ctx.fillText(label + ellipsis, x + width / 2, labelY);
      } else if (this.ctx.measureText(ellipsis).width <= maxWidth) {
        this.ctx.fillText(ellipsis, x + width / 2, labelY);
      }
    }

    // Always reset shadow after text so it doesn't bleed into other elements
    this.ctx.shadowBlur  = 0;
    this.ctx.shadowColor = 'transparent';
  }


  /**
   * Get font family based on settings
   */
  getFontFamily() {
    const families = {
      system: '-apple-system, BlinkMacSystemFont, sans-serif',
      serif: 'Georgia, Times New Roman, serif',
      mono: 'SF Mono, Menlo, monospace',
      sans: 'Helvetica Neue, Arial, sans-serif'
    };
    return families[this.timeline.settings.fontFamily] || families.system;
  }

  /**
   * Render timepoints
   */
  renderTimepoints() {
    const lineY = this.getTimelineLineY();

    for (const tp of this.timeline.timepoints) {
      const x = this.getXFromTime(tp.time);
      const isSelected = this.timeline.selectedTimepoint === tp.id;
      const isHovered = this.hoveredTimepoint === tp.id;

      // Draw timepoint marker
      this.ctx.beginPath();
      this.ctx.arc(x, lineY, this.timepointRadius, 0, Math.PI * 2);

      if (isSelected) {
        this.ctx.fillStyle = this.colors.timepointSelected;
        this.ctx.shadowColor = this.colors.timepointSelected;
        this.ctx.shadowBlur = 8;
      } else if (isHovered) {
        this.ctx.fillStyle = this.colors.timepoint;
        this.ctx.shadowColor = this.colors.timepoint;
        this.ctx.shadowBlur = 4;
      } else {
        this.ctx.fillStyle = this.colors.timepoint;
        this.ctx.shadowBlur = 0;
      }

      this.ctx.fill();
      this.ctx.shadowBlur = 0;

      // Draw label if exists
      if (tp.label) {
        this.ctx.fillStyle = this.colors.text;
        this.ctx.font = '11px -apple-system, BlinkMacSystemFont, sans-serif';
        this.ctx.textAlign = 'center';
        this.ctx.fillText(tp.label, x, lineY + 20);
      }
    }
  }

  /**
   * Render markers
   *
   * Each marker is drawn as a dashed vertical line that runs from the very TOP
   * of the canvas (above the highest bubble, same level as the playhead triangle)
   * down to the timeline baseline.  This way markers are always clearly visible
   * no matter how many bubble levels are stacked underneath.
   *
   * Marker labels are only shown when the mouse hovers over that marker —
   * this keeps the timeline clean when you have many markers.
   */
  renderMarkers() {
    const lineY = this.getTimelineLineY();
    const maxLevel = this.timeline.getMaxLevel();
    // Put the marker dot at the same height as the playhead triangle —
    // above all bubbles.  Using the exact same formula as renderPlayhead().
    const topY = lineY - this.padding.top - (maxLevel * (this.levelHeight + this.levelGap)) - 10;

    for (const marker of this.timeline.markers) {
      const x = this.getXFromTime(marker.time);
      const isSelected = this.timeline.selectedMarker === marker.id;
      const isHovered  = this.hoveredMarker === marker.id;

      // Choose colour based on selection/hover state
      const colour = isSelected ? this.colors.markerSelected : this.colors.marker;

      // --- Dashed vertical line from top down to the timeline baseline ---
      this.ctx.strokeStyle = colour;
      this.ctx.lineWidth = 2;
      this.ctx.setLineDash([4, 4]);
      this.ctx.beginPath();
      this.ctx.moveTo(x, topY);
      this.ctx.lineTo(x, lineY);
      this.ctx.stroke();
      this.ctx.setLineDash([]);  // always reset dash pattern after use

      // --- Small circle (the "dot") at the very top of the line ---
      this.ctx.beginPath();
      this.ctx.arc(x, topY, this.markerRadius, 0, Math.PI * 2);
      this.ctx.fillStyle = colour;
      this.ctx.fill();

      // --- Label — ONLY shown on hover so the timeline stays uncluttered ---
      // When you mouse over a marker the label pops up just above the dot.
      if (marker.label && isHovered) {
        this.ctx.fillStyle   = colour;
        this.ctx.font        = '11px -apple-system, BlinkMacSystemFont, sans-serif';
        this.ctx.textAlign   = 'center';
        this.ctx.textBaseline = 'bottom';
        // A tiny dark halo makes the text readable over any background
        this.ctx.shadowColor = 'rgba(0, 0, 0, 0.9)';
        this.ctx.shadowBlur  = 3;
        this.ctx.fillText(marker.label, x, topY - 6);
        // Always reset shadow so it doesn't bleed into other elements
        this.ctx.shadowBlur  = 0;
        this.ctx.shadowColor = 'transparent';
        this.ctx.textBaseline = 'alphabetic'; // restore default
      }
    }
  }

  /**
   * Render playhead
   */
  renderPlayhead() {
    const x = this.getXFromTime(this.currentTime);
    const lineY = this.getTimelineLineY();
    const maxLevel = this.timeline.getMaxLevel();
    const topY = lineY - this.padding.top - (maxLevel * (this.levelHeight + this.levelGap)) - 10;

    // Draw playhead line
    this.ctx.strokeStyle = this.colors.playhead;
    this.ctx.lineWidth = 2;
    this.ctx.beginPath();
    this.ctx.moveTo(x, topY);
    this.ctx.lineTo(x, lineY);
    this.ctx.stroke();

    // Draw playhead triangle
    this.ctx.fillStyle = this.colors.playhead;
    this.ctx.beginPath();
    this.ctx.moveTo(x - 6, topY);
    this.ctx.lineTo(x + 6, topY);
    this.ctx.lineTo(x, topY + 10);
    this.ctx.closePath();
    this.ctx.fill();
  }

  /**
   * Render time labels
   */
  renderTimeLabels() {
    const width = this.canvas.width / (window.devicePixelRatio || 1);
    const lineY = this.getTimelineLineY();

    this.ctx.fillStyle = this.colors.textLight;
    this.ctx.font = '11px SF Mono, Menlo, monospace';
    this.ctx.textAlign = 'center';

    // Calculate optimal interval
    const duration = this.timeline.audioDuration;
    const intervals = [1, 5, 10, 15, 30, 60, 120, 300, 600];
    const targetLabels = 10;
    const pixelsPerSecond = (width - this.padding.left - this.padding.right) / duration;
    const minPixelsBetweenLabels = 60;

    let interval = intervals[0];
    for (const i of intervals) {
      if (i * pixelsPerSecond >= minPixelsBetweenLabels) {
        interval = i;
        break;
      }
    }

    // Draw labels
    for (let time = 0; time <= duration; time += interval) {
      const x = this.getXFromTime(time);
      const label = this.formatTime(time);

      // Draw tick
      this.ctx.strokeStyle = this.colors.timelineLine;
      this.ctx.lineWidth = 1;
      this.ctx.beginPath();
      this.ctx.moveTo(x, lineY);
      this.ctx.lineTo(x, lineY + 6);
      this.ctx.stroke();

      // Draw label
      this.ctx.fillText(label, x, lineY + 20);
    }
  }

  /**
   * Format time as MM:SS or H:MM:SS
   */
  formatTime(seconds) {
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = Math.floor(seconds % 60);

    if (h > 0) {
      return `${h}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
    }
    return `${m}:${s.toString().padStart(2, '0')}`;
  }

  /**
   * Lighten a hex color
   */
  lightenColor(color, percent) {
    const num = parseInt(color.replace('#', ''), 16);
    const amt = Math.round(2.55 * percent);
    const R = Math.min(255, (num >> 16) + amt);
    const G = Math.min(255, (num >> 8 & 0x00FF) + amt);
    const B = Math.min(255, (num & 0x0000FF) + amt);

    return '#' + (0x1000000 + R * 0x10000 + G * 0x100 + B).toString(16).slice(1);
  }

  /**
   * Darken a hex color
   */
  darkenColor(color, percent) {
    const num = parseInt(color.replace('#', ''), 16);
    const amt = Math.round(2.55 * percent);
    const R = Math.max(0, (num >> 16) - amt);
    const G = Math.max(0, (num >> 8 & 0x00FF) - amt);
    const B = Math.max(0, (num & 0x0000FF) - amt);

    return '#' + (0x1000000 + R * 0x10000 + G * 0x100 + B).toString(16).slice(1);
  }

  /**
   * Get contrasting text color
   */
  getContrastColor(bgColor) {
    const hex = bgColor.replace('#', '');
    const r = parseInt(hex.substr(0, 2), 16);
    const g = parseInt(hex.substr(2, 2), 16);
    const b = parseInt(hex.substr(4, 2), 16);
    const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;

    return luminance > 0.5 ? '#000000' : '#ffffff';
  }

  /**
   * Generate a fake-looking waveform shape for files where we couldn't
   * extract real sample data (e.g. MP3, AAC).  Uses overlapping sine waves
   * at different frequencies to create a natural-looking result.
   * Results are cached the same way as real peaks.
   *
   * @param {number} cssWidth - Canvas width in CSS pixels
   */
  _generatePlaceholderPeaks(cssWidth) {
    const availableWidth = Math.ceil(cssWidth - this.padding.left - this.padding.right);
    const peaks = new Array(availableWidth);

    for (let i = 0; i < availableWidth; i++) {
      const t = i / availableWidth;

      // Fade in slightly at the very start and out at the very end
      const envelope = 0.3 + 0.65 * Math.sin(t * Math.PI);

      // Four sine waves at different speeds create a believable pseudo-random shape
      const variation = Math.abs(
        Math.sin(t * 47)  * 0.40 +
        Math.sin(t * 113) * 0.30 +
        Math.sin(t * 223) * 0.20 +
        Math.sin(t * 311) * 0.10
      );

      peaks[i] = { min: 0, max: Math.min(0.95, envelope * variation) };
    }

    this._cachedWaveformPeaks = peaks;
    this._cachedWaveformKey   = cssWidth;
  }

  /**
   * Draw the audio waveform behind the lowest layer of bubbles.
   * Uses cached peaks (recomputed automatically when zoom changes) so it
   * shows more detail as you zoom in.
   *
   * If no real sample data is available (e.g. the file is an MP3 or AAC),
   * a visually similar placeholder is drawn instead so the area never looks empty.
   */
  renderWaveformOverlay() {
    // We only need the duration to know where to draw.
    // waveformSamples may be null — that's OK, we'll use a placeholder.
    if (!this.waveformDuration) return;

    const dpr = window.devicePixelRatio || 1;
    const cssWidth = this.canvas.width / dpr;

    // Recompute peaks if the canvas size changed (e.g. after a zoom)
    if (this._cachedWaveformKey !== cssWidth || !this._cachedWaveformPeaks) {
      if (this.waveformSamples) {
        // Real audio data — compute accurate peaks from the actual samples
        this._computeWaveformPeaks();
      } else {
        // No real samples (MP3, AAC, etc.) — generate a decorative placeholder
        this._generatePlaceholderPeaks(cssWidth);
      }
    }

    const peaks = this._cachedWaveformPeaks;
    if (!peaks || peaks.length === 0) return;

    const lineY = this.getTimelineLineY();

    // Anchor the waveform to the BOTTOM of the level-1 bubble band.
    // This is the same baseY used in getBubbleBounds() for level-1 bubbles.
    const baseY = lineY - 10;

    // Waveform bars grow upward from the baseline.
    // Cap at 65% of level height (~32 px) so level-1 bubble text (y + 12 ≈ baseY - 38)
    // always sits above the tallest bars and the two don't overlap.
    const maxHeight = this.levelHeight * 0.65;

    // Current-time pixel position — bars to the left are "played" (brighter colour)
    const currentTimePx = this.getXFromTime(this.currentTime) - this.padding.left;

    for (let i = 0; i < peaks.length; i++) {
      const peak = peaks[i];
      const isPlayed = i < currentTimePx;

      // peak.max is the loudest positive sample in this pixel column (0 → 1).
      // Map it to a pixel height and draw a bar growing UP from the baseline.
      const barHeight = Math.max(1, peak.max * maxHeight);
      const barY = baseY - barHeight; // top-left corner of the bar

      // Played portion is bright lavender; unplayed is a softer purple.
      // Both are semi-transparent so the bubble colour still shows on top.
      this.ctx.fillStyle = isPlayed
        ? 'rgba(210, 175, 255, 0.90)'   // bright lavender — played
        : 'rgba(150, 120, 240, 0.55)';  // softer purple — unplayed

      this.ctx.fillRect(this.padding.left + i, barY, 1, barHeight);
    }
  }

  /**
   * Draw all emoji markers on top of the bubbles they belong to.
   * Each emoji appears above the text label, at the emoji's time position.
   */
  renderEmojis() {
    if (!this.timeline.emojis || this.timeline.emojis.length === 0) return;

    for (const em of this.timeline.emojis) {
      const bubble = this.getLowestLevelBubbleAtTime(em.time);
      if (!bubble) continue;

      const bounds = this.getBubbleBounds(bubble);
      if (!bounds) continue;

      const x = this.getXFromTime(em.time);
      // Position: above the label text (which sits near the top of the bubble arc)
      const curveRadius = Math.min(bounds.width / 2, bounds.height * 0.8);
      const labelY = bounds.y + Math.min(curveRadius, bounds.height * 0.4);
      const emojiY = labelY - 18; // 18px above the label

      // Draw the emoji
      this.ctx.font = '15px serif';
      this.ctx.textAlign = 'center';
      this.ctx.textBaseline = 'middle';
      this.ctx.fillStyle = 'white'; // fallback colour (emoji ignores fill in most engines)
      this.ctx.fillText(em.emoji, x, emojiY);

      // If selected, draw a highlight box around it
      if (this.timeline.selectedEmoji === em.id) {
        this.ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
        this.ctx.lineWidth = 1.5;
        this.ctx.setLineDash([3, 3]);
        this.ctx.strokeRect(x - 11, emojiY - 11, 22, 22);
        this.ctx.setLineDash([]);
      }
    }
  }

  /**
   * Find the lowest-level (level 1) bubble whose time range contains the given time.
   * Used for positioning emoji markers.
   */
  getLowestLevelBubbleAtTime(time) {
    const containing = this.timeline.bubbles.filter(b => {
      const startTp = this.timeline.timepoints.find(tp => tp.id === b.startTimepointId);
      const endTp   = this.timeline.timepoints.find(tp => tp.id === b.endTimepointId);
      return startTp && endTp && time >= startTp.time && time < endTp.time;
    });
    if (!containing.length) return null;
    // Return the one with the smallest level number (lowest in the stack = level 1)
    return containing.sort((a, b) => a.level - b.level)[0];
  }

  /**
   * Check if an x,y position is on top of a rendered emoji.
   * Returns the emoji object or null.
   */
  getEmojiAtPosition(x, y) {
    if (!this.timeline.emojis) return null;

    for (const em of this.timeline.emojis) {
      const bubble = this.getLowestLevelBubbleAtTime(em.time);
      if (!bubble) continue;
      const bounds = this.getBubbleBounds(bubble);
      if (!bounds) continue;

      const ex = this.getXFromTime(em.time);
      const curveRadius = Math.min(bounds.width / 2, bounds.height * 0.8);
      const labelY = bounds.y + Math.min(curveRadius, bounds.height * 0.4);
      const ey = labelY - 18;

      // 14px hit radius around the emoji centre
      if (Math.abs(x - ex) < 14 && Math.abs(y - ey) < 14) {
        return em;
      }
    }
    return null;
  }

  /**
   * Destroy the renderer
   */
  destroy() {
    this.resizeObserver.disconnect();
  }
}
