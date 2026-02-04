/**
 * WaveformRenderer - Renders audio waveform visualization to canvas
 */
export class WaveformRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.samples = null;
    this.peaks = null;
    this.duration = 0;
    this.currentTime = 0;
    this.zoom = 1;
    this.scrollOffset = 0;
    this.initialized = false;

    // Visual settings
    this.colors = {
      background: '#16213e',
      waveform: '#6366f1',
      waveformPlayed: '#a78bfa',
      centerLine: '#2d3748'
    };

    // Bind resize handler with debounce
    this.resizeObserver = new ResizeObserver(() => {
      if (this.initialized) {
        this.resize();
      }
    });
    this.resizeObserver.observe(canvas.parentElement);
  }

  /**
   * Set the audio samples for rendering
   * @param {Float32Array} samples - Raw audio samples
   * @param {number} duration - Audio duration in seconds
   */
  setAudioData(samples, duration) {
    this.samples = samples;
    this.duration = duration;
    this.computePeaks();
    this.render();
  }

  /**
   * Set placeholder data when we don't have real waveform samples
   * @param {number} duration - Audio duration in seconds
   */
  setPlaceholderData(duration) {
    this.duration = duration;
    // Generate a simple sine-wave-like placeholder
    const numPoints = 1000;
    this.peaks = [];
    for (let i = 0; i < numPoints; i++) {
      const t = i / numPoints;
      // Create a natural-looking waveform pattern
      const amplitude = 0.3 + 0.4 * Math.sin(t * Math.PI);
      const variation = Math.sin(t * 50) * 0.3 + Math.sin(t * 120) * 0.15 + Math.sin(t * 200) * 0.1;
      const value = amplitude * variation;
      this.peaks.push({ min: -Math.abs(value) - 0.1, max: Math.abs(value) + 0.1 });
    }
    this.samples = null; // Mark that we don't have real samples
    this.initialized = true;
    this.render();
  }

  /**
   * Compute peak data for efficient rendering
   */
  computePeaks() {
    if (!this.samples) return;

    const width = this.canvas.width;
    const samplesPerPixel = Math.max(1, Math.floor(this.samples.length / (width * this.zoom)));

    this.peaks = [];

    for (let i = 0; i < this.samples.length; i += samplesPerPixel) {
      let min = 0;
      let max = 0;

      for (let j = 0; j < samplesPerPixel && i + j < this.samples.length; j++) {
        const sample = this.samples[i + j];
        if (sample < min) min = sample;
        if (sample > max) max = sample;
      }

      this.peaks.push({ min, max });
    }
  }

  /**
   * Resize the canvas to fit container
   */
  resize() {
    const rect = this.canvas.parentElement.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;

    const dpr = window.devicePixelRatio || 1;

    this.canvas.width = rect.width * dpr;
    this.canvas.height = rect.height * dpr;
    this.canvas.style.width = `${rect.width}px`;
    this.canvas.style.height = `${rect.height}px`;

    // Reset transform and apply new scale
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.ctx.scale(dpr, dpr);

    this.initialized = true;
    this.computePeaks();
    this.render();
  }

  /**
   * Update the current playback time
   * @param {number} time - Current time in seconds
   */
  setCurrentTime(time) {
    this.currentTime = time;
    this.render();
  }

  /**
   * Set zoom level
   * @param {number} zoom - Zoom multiplier (1 = fit to window)
   */
  setZoom(zoom) {
    this.zoom = Math.max(1, Math.min(50, zoom));
    this.computePeaks();
    this.render();
  }

  /**
   * Set scroll offset
   * @param {number} offset - Offset in pixels
   */
  setScrollOffset(offset) {
    this.scrollOffset = offset;
    this.render();
  }

  /**
   * Render the waveform
   */
  render() {
    if (!this.peaks || this.peaks.length === 0) {
      this.renderEmpty();
      return;
    }

    const width = this.canvas.width / (window.devicePixelRatio || 1);
    const height = this.canvas.height / (window.devicePixelRatio || 1);
    const centerY = height / 2;
    const amplitude = height * 0.4; // 40% of height on each side

    // Clear canvas
    this.ctx.fillStyle = this.colors.background;
    this.ctx.fillRect(0, 0, width, height);

    // Draw center line
    this.ctx.strokeStyle = this.colors.centerLine;
    this.ctx.lineWidth = 1;
    this.ctx.beginPath();
    this.ctx.moveTo(0, centerY);
    this.ctx.lineTo(width, centerY);
    this.ctx.stroke();

    // Calculate visible range
    const totalWidth = width * this.zoom;
    const startPeak = Math.floor((this.scrollOffset / totalWidth) * this.peaks.length);
    const peaksPerPixel = this.peaks.length / totalWidth;
    const visiblePeaks = Math.ceil(width * peaksPerPixel) + 1;

    // Calculate progress position
    const progressX = this.duration > 0
      ? (this.currentTime / this.duration) * totalWidth - this.scrollOffset
      : 0;

    // Draw waveform
    for (let x = 0; x < width; x++) {
      const peakIndex = startPeak + Math.floor(x * peaksPerPixel);

      if (peakIndex >= 0 && peakIndex < this.peaks.length) {
        const peak = this.peaks[peakIndex];

        // Determine if this part has been played
        const isPlayed = x < progressX;

        // Create gradient effect for visual interest
        const gradient = this.ctx.createLinearGradient(x, centerY + peak.min * amplitude, x, centerY + peak.max * amplitude);

        if (isPlayed) {
          gradient.addColorStop(0, this.colors.waveformPlayed);
          gradient.addColorStop(0.5, this.lightenColor(this.colors.waveformPlayed, 20));
          gradient.addColorStop(1, this.colors.waveformPlayed);
        } else {
          gradient.addColorStop(0, this.colors.waveform);
          gradient.addColorStop(0.5, this.lightenColor(this.colors.waveform, 20));
          gradient.addColorStop(1, this.colors.waveform);
        }

        this.ctx.fillStyle = gradient;

        // Draw the bar
        const minY = centerY + peak.min * amplitude;
        const maxY = centerY + peak.max * amplitude;
        const barHeight = Math.max(2, maxY - minY);

        // Rounded bars for smoother look
        this.ctx.beginPath();
        this.ctx.roundRect(x, minY, 1, barHeight, 0.5);
        this.ctx.fill();
      }
    }
  }

  /**
   * Render empty state
   */
  renderEmpty() {
    const width = this.canvas.width / (window.devicePixelRatio || 1);
    const height = this.canvas.height / (window.devicePixelRatio || 1);

    this.ctx.fillStyle = this.colors.background;
    this.ctx.fillRect(0, 0, width, height);

    // Draw center line
    this.ctx.strokeStyle = this.colors.centerLine;
    this.ctx.lineWidth = 1;
    this.ctx.beginPath();
    this.ctx.moveTo(0, height / 2);
    this.ctx.lineTo(width, height / 2);
    this.ctx.stroke();
  }

  /**
   * Lighten a hex color
   * @param {string} color - Hex color
   * @param {number} percent - Percentage to lighten
   * @returns {string} - Lightened hex color
   */
  lightenColor(color, percent) {
    const num = parseInt(color.replace('#', ''), 16);
    const amt = Math.round(2.55 * percent);
    const R = (num >> 16) + amt;
    const G = (num >> 8 & 0x00FF) + amt;
    const B = (num & 0x0000FF) + amt;

    return '#' + (
      0x1000000 +
      (R < 255 ? (R < 1 ? 0 : R) : 255) * 0x10000 +
      (G < 255 ? (G < 1 ? 0 : G) : 255) * 0x100 +
      (B < 255 ? (B < 1 ? 0 : B) : 255)
    ).toString(16).slice(1);
  }

  /**
   * Get time from x position
   * @param {number} x - X position in pixels
   * @returns {number} - Time in seconds
   */
  getTimeFromX(x) {
    const width = this.canvas.width / (window.devicePixelRatio || 1);
    const totalWidth = width * this.zoom;
    const position = (x + this.scrollOffset) / totalWidth;
    return position * this.duration;
  }

  /**
   * Get x position from time
   * @param {number} time - Time in seconds
   * @returns {number} - X position in pixels
   */
  getXFromTime(time) {
    const width = this.canvas.width / (window.devicePixelRatio || 1);
    const totalWidth = width * this.zoom;
    const position = time / this.duration;
    return position * totalWidth - this.scrollOffset;
  }

  /**
   * Destroy the renderer
   */
  destroy() {
    this.resizeObserver.disconnect();
  }
}
