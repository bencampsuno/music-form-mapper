import { TimFormatConverter } from './TimFormatConverter.js';

/**
 * FileManager - Handles file operations for the timeline
 */
export class FileManager {
  constructor() {
    this.currentFilePath = null;
    this.audioFilePath = null;
  }

  /**
   * Open an audio file
   * @returns {Promise<{path: string, buffer: ArrayBuffer} | null>}
   */
  async openAudioFile() {
    const result = await window.electronAPI.openAudioDialog();

    if (result.canceled || result.filePaths.length === 0) {
      return null;
    }

    const filePath = result.filePaths[0];
    const fileResult = await window.electronAPI.readAudioFile(filePath);

    if (!fileResult.success) {
      throw new Error(`Failed to read audio file: ${fileResult.error}`);
    }

    this.audioFilePath = filePath;

    return {
      path: filePath,
      buffer: fileResult.data
    };
  }

  /**
   * Open a timeline file
   * @returns {Promise<{path: string, data: object} | null>}
   */
  async openTimelineFile() {
    const result = await window.electronAPI.openTimelineDialog();

    if (result.canceled || result.filePaths.length === 0) {
      return null;
    }

    const filePath = result.filePaths[0];
    const fileResult = await window.electronAPI.readFile(filePath);

    if (!fileResult.success) {
      throw new Error(`Failed to read timeline file: ${fileResult.error}`);
    }

    this.currentFilePath = filePath;

    // Detect format: .tim (XML) vs .atl/.json (JSON)
    const content = fileResult.data;

    if (TimFormatConverter.isTimFormat(content)) {
      try {
        const data = TimFormatConverter.importTim(content);
        return { path: filePath, data };
      } catch (e) {
        throw new Error(`Failed to parse .tim file: ${e.message}`);
      }
    }

    try {
      const data = JSON.parse(content);
      return { path: filePath, data };
    } catch (e) {
      throw new Error('Invalid timeline file format');
    }
  }

  /**
   * Save timeline to current file or prompt for new file
   * @param {object} timelineData - Timeline data to save
   * @returns {Promise<string | null>} - File path or null if canceled
   */
  async saveTimeline(timelineData) {
    if (this.currentFilePath) {
      return this.saveTimelineToPath(timelineData, this.currentFilePath);
    }
    return this.saveTimelineAs(timelineData);
  }

  /**
   * Save timeline to a new file
   * @param {object} timelineData - Timeline data to save
   * @returns {Promise<string | null>} - File path or null if canceled
   */
  async saveTimelineAs(timelineData) {
    const defaultName = timelineData.title
      ? `${timelineData.title.replace(/[^a-z0-9]/gi, '_')}.atl`
      : 'untitled.atl';

    const result = await window.electronAPI.saveTimelineDialog(defaultName);

    if (result.canceled || !result.filePath) {
      return null;
    }

    return this.saveTimelineToPath(timelineData, result.filePath);
  }

  /**
   * Save timeline to a specific path
   * @param {object} timelineData - Timeline data to save
   * @param {string} filePath - Path to save to
   * @returns {Promise<string>} - File path
   */
  async saveTimelineToPath(timelineData, filePath) {
    // Determine format based on file extension
    const isTim = filePath.toLowerCase().endsWith('.tim');
    const content = isTim
      ? TimFormatConverter.exportTim(timelineData)
      : JSON.stringify(timelineData, null, 2);

    const result = await window.electronAPI.writeFile(filePath, content);

    if (!result.success) {
      throw new Error(`Failed to save timeline: ${result.error}`);
    }

    this.currentFilePath = filePath;
    return filePath;
  }

  /**
   * Export timeline as HTML
   * @param {object} timelineData - Timeline data
   * @param {Float32Array} waveformData - Waveform samples for visualization
   * @returns {Promise<string | null>} - File path or null if canceled
   */
  async exportAsHtml(timelineData, waveformData) {
    const defaultName = timelineData.title
      ? `${timelineData.title.replace(/[^a-z0-9]/gi, '_')}.html`
      : 'timeline.html';

    const result = await window.electronAPI.exportHtmlDialog(defaultName);

    if (result.canceled || !result.filePath) {
      return null;
    }

    const html = this.generateHtml(timelineData);
    const writeResult = await window.electronAPI.writeFile(result.filePath, html);

    if (!writeResult.success) {
      throw new Error(`Failed to export HTML: ${writeResult.error}`);
    }

    return result.filePath;
  }

  /**
   * Generate HTML export
   * @param {object} timelineData - Timeline data
   * @returns {string} - HTML string
   */
  generateHtml(timelineData) {
    const bubblesByLevel = {};
    for (const bubble of timelineData.bubbles) {
      if (!bubblesByLevel[bubble.level]) {
        bubblesByLevel[bubble.level] = [];
      }
      bubblesByLevel[bubble.level].push(bubble);
    }

    const levels = Object.keys(bubblesByLevel).sort((a, b) => b - a);

    let bubblesHtml = '';
    for (const level of levels) {
      bubblesHtml += `<div class="level level-${level}">`;

      for (const bubble of bubblesByLevel[level]) {
        const startTp = timelineData.timepoints.find(tp => tp.id === bubble.startTimepointId);
        const endTp = timelineData.timepoints.find(tp => tp.id === bubble.endTimepointId);

        if (startTp && endTp) {
          const startPercent = (startTp.time / timelineData.audioDuration) * 100;
          const widthPercent = ((endTp.time - startTp.time) / timelineData.audioDuration) * 100;

          bubblesHtml += `
            <div class="bubble" style="left: ${startPercent}%; width: ${widthPercent}%; background-color: ${bubble.color};"
                 data-annotation="${this.escapeHtml(bubble.annotation || '')}"
                 data-start="${startTp.time}" data-end="${endTp.time}">
              <span class="bubble-label">${this.escapeHtml(bubble.label || '')}</span>
            </div>
          `;
        }
      }

      bubblesHtml += '</div>';
    }

    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${this.escapeHtml(timelineData.title || 'Timeline')}</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      background: #1a1a2e;
      color: #fff;
      padding: 40px;
      min-height: 100vh;
    }
    .container { max-width: 1200px; margin: 0 auto; }
    h1 { font-size: 24px; margin-bottom: 8px; }
    .description { color: #a0aec0; margin-bottom: 24px; }
    .timeline {
      background: #16213e;
      border-radius: 12px;
      padding: 20px;
      margin-bottom: 24px;
    }
    .level {
      position: relative;
      height: 50px;
      margin-bottom: 8px;
    }
    .bubble {
      position: absolute;
      height: 100%;
      border-radius: 8px;
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      transition: transform 0.15s ease, box-shadow 0.15s ease;
    }
    .bubble:hover {
      transform: translateY(-2px);
      box-shadow: 0 4px 12px rgba(0,0,0,0.3);
    }
    .bubble-label {
      font-size: 13px;
      font-weight: 500;
      text-overflow: ellipsis;
      overflow: hidden;
      white-space: nowrap;
      padding: 0 8px;
    }
    .annotation-pane {
      background: #16213e;
      border-radius: 12px;
      padding: 20px;
    }
    .annotation-title {
      font-size: 14px;
      font-weight: 500;
      margin-bottom: 8px;
      color: #a0aec0;
    }
    .annotation-text {
      font-size: 14px;
      line-height: 1.6;
      color: #fff;
    }
    .time-info {
      font-size: 12px;
      color: #718096;
      margin-top: 8px;
    }
    footer {
      text-align: center;
      color: #718096;
      font-size: 12px;
      margin-top: 40px;
    }
  </style>
</head>
<body>
  <div class="container">
    <h1>${this.escapeHtml(timelineData.title || 'Untitled Timeline')}</h1>
    ${timelineData.description ? `<p class="description">${this.escapeHtml(timelineData.description)}</p>` : ''}

    <div class="timeline">
      ${bubblesHtml}
    </div>

    <div class="annotation-pane">
      <div class="annotation-title">Click a section to see its annotation</div>
      <div class="annotation-text" id="annotation-text">Select a bubble above to view its annotation.</div>
      <div class="time-info" id="time-info"></div>
    </div>

    <footer>
      Created with Audio Timeliner
    </footer>
  </div>

  <script>
    document.querySelectorAll('.bubble').forEach(bubble => {
      bubble.addEventListener('click', () => {
        const annotation = bubble.dataset.annotation || 'No annotation available.';
        const start = parseFloat(bubble.dataset.start);
        const end = parseFloat(bubble.dataset.end);

        document.getElementById('annotation-text').textContent = annotation;
        document.getElementById('time-info').textContent =
          'Time: ' + formatTime(start) + ' - ' + formatTime(end);

        document.querySelectorAll('.bubble').forEach(b => b.style.outline = 'none');
        bubble.style.outline = '2px solid white';
      });
    });

    function formatTime(seconds) {
      const m = Math.floor(seconds / 60);
      const s = Math.floor(seconds % 60);
      return m + ':' + s.toString().padStart(2, '0');
    }
  </script>
</body>
</html>`;
  }

  /**
   * Escape HTML special characters
   */
  escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  }

  /**
   * Get current file path
   */
  getCurrentFilePath() {
    return this.currentFilePath;
  }

  /**
   * Get audio file path
   */
  getAudioFilePath() {
    return this.audioFilePath;
  }

  /**
   * Set audio file path (used when loading a timeline)
   */
  setAudioFilePath(path) {
    this.audioFilePath = path;
  }

  /**
   * Clear current file path
   */
  clearCurrentFile() {
    this.currentFilePath = null;
  }

  /**
   * Get filename from path
   */
  getFilename(path) {
    if (!path) return null;
    return path.split('/').pop().split('\\').pop();
  }
}
