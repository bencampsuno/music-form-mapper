/**
 * Main renderer entry point
 * Orchestrates all components of the Audio Timeliner
 */

import { AudioEngine } from './audio/AudioEngine.js';
import { WaveformRenderer } from './audio/WaveformRenderer.js';
import { Timeline } from './timeline/Timeline.js';
import { TimelineRenderer } from './timeline/TimelineRenderer.js';
import { FileManager } from './io/FileManager.js';

class App {
  constructor() {
    // Core components
    this.audioEngine = new AudioEngine();
    this.timeline = new Timeline();
    this.fileManager = new FileManager();
    this.waveformRenderer = null;
    this.timelineRenderer = null;

    // State
    this.zoom = 1;
    this.isModified = false;

    // Color palette for color picker
    this.colorPalette = [
      '#4A90D9', '#5C6BC0', '#7E57C2', '#AB47BC', '#EC407A', '#EF5350',
      '#FF7043', '#FFA726', '#FFCA28', '#FFEE58', '#D4E157', '#9CCC65',
      '#66BB6A', '#26A69A', '#26C6DA', '#29B6F6', '#42A5F5', '#78909C',
      '#8D6E63', '#BDBDBD', '#607D8B', '#455A64', '#37474F', '#263238'
    ];

    // Initialize when DOM is ready
    this.init();
  }

  /**
   * Initialize the application
   */
  async init() {
    try {
      console.log('Initializing Audio Timeliner...');

      // Get DOM elements
      this.elements = {
      // Drop zone
      dropZone: document.getElementById('drop-zone'),
      timelineWrapper: document.getElementById('timeline-wrapper'),
      timelineContainer: document.getElementById('timeline-container'),
      timelineScrollContainer: document.getElementById('timeline-scroll-container'),

      // Canvases
      timelineCanvas: document.getElementById('timeline-canvas'),
      waveformCanvas: document.getElementById('waveform-canvas'),

      // Playback controls
      playbackControls: document.getElementById('playback-controls'),
      btnPlay: document.getElementById('btn-play'),
      btnPrev: document.getElementById('btn-prev'),
      btnNext: document.getElementById('btn-next'),
      playIcon: document.getElementById('play-icon'),
      pauseIcon: document.getElementById('pause-icon'),
      timeCurrent: document.getElementById('time-current'),
      timeTotal: document.getElementById('time-total'),
      progressBar: document.getElementById('progress-bar'),
      progressFill: document.getElementById('progress-fill'),
      progressHandle: document.getElementById('progress-handle'),
      volumeSlider: document.getElementById('volume-slider'),
      playhead: document.getElementById('playhead'),

      // Toolbar
      btnAdd: document.getElementById('btn-add'),
      btnMarker: document.getElementById('btn-marker'),
      btnDelete: document.getElementById('btn-delete'),
      btnGroup: document.getElementById('btn-group'),
      btnColor: document.getElementById('btn-color'),
      btnProps: document.getElementById('btn-props'),
      btnZoomIn: document.getElementById('btn-zoom-in'),
      btnZoomOut: document.getElementById('btn-zoom-out'),
      btnFit: document.getElementById('btn-fit'),
      zoomLabel: document.getElementById('zoom-label'),

      // Annotation pane
      annotationPane: document.getElementById('annotation-pane'),
      annotationToggle: document.getElementById('annotation-toggle'),
      annotationBubbleLabel: document.getElementById('annotation-bubble-label'),
      annotationText: document.getElementById('annotation-text'),

      // Timeline title
      timelineTitle: document.getElementById('timeline-title'),

      // Modals
      colorModal: document.getElementById('color-modal'),
      colorPalette: document.getElementById('color-palette'),
      colorModalClose: document.getElementById('color-modal-close'),

      propsModal: document.getElementById('props-modal'),
      propsModalClose: document.getElementById('props-modal-close'),
      propsTitle: document.getElementById('props-title'),
      propsDescription: document.getElementById('props-description'),
      propsColorScheme: document.getElementById('props-color-scheme'),
      propsCancel: document.getElementById('props-cancel'),
      propsSave: document.getElementById('props-save'),

      labelModal: document.getElementById('label-modal'),
      labelModalClose: document.getElementById('label-modal-close'),
      labelInput: document.getElementById('label-input'),
      labelCancel: document.getElementById('label-cancel'),
      labelSave: document.getElementById('label-save')
    };

    // Verify critical elements exist
    if (!this.elements.waveformCanvas) {
      throw new Error('Waveform canvas not found');
    }
    if (!this.elements.timelineCanvas) {
      throw new Error('Timeline canvas not found');
    }

    console.log('DOM elements found, initializing renderers...');

    // Initialize renderers
    this.waveformRenderer = new WaveformRenderer(this.elements.waveformCanvas);
    this.timelineRenderer = new TimelineRenderer(this.elements.timelineCanvas, this.timeline);

    console.log('Renderers initialized, setting up callbacks...');

    // Set up callbacks
    this.setupCallbacks();

    // Set up event listeners
    this.setupEventListeners();

    // Set up menu event listeners
    this.setupMenuListeners();

    // Initialize color palette
    this.initColorPalette();

    console.log('Audio Timeliner initialized successfully');
    } catch (error) {
      console.error('Failed to initialize Audio Timeliner:', error);
      alert(`Failed to initialize: ${error.message}`);
    }
  }

  /**
   * Set up component callbacks
   */
  setupCallbacks() {
    // Audio engine time update
    this.audioEngine.onTimeUpdate = (currentTime, duration) => {
      this.updatePlaybackUI(currentTime, duration);
      this.waveformRenderer.setCurrentTime(currentTime);
      this.timelineRenderer.setCurrentTime(currentTime);
    };

    // Audio engine ended
    this.audioEngine.onEnded = () => {
      this.updatePlayPauseButton(false);
    };

    // Timeline change
    this.timeline.onChange = () => {
      this.isModified = true;
      this.timelineRenderer.render();
      this.updateTitle();
    };

    // Timeline renderer bubble select
    this.timelineRenderer.onBubbleSelect = (bubble) => {
      this.showBubbleAnnotation(bubble);
    };

    // Timeline renderer bubble double click
    this.timelineRenderer.onBubbleDoubleClick = (bubble) => {
      this.showLabelModal(bubble);
    };
  }

  /**
   * Set up DOM event listeners
   */
  setupEventListeners() {
    // Drop zone
    this.elements.dropZone.addEventListener('click', () => this.openAudioFile());
    this.elements.dropZone.addEventListener('dragover', (e) => {
      e.preventDefault();
      this.elements.dropZone.classList.add('drag-over');
    });
    this.elements.dropZone.addEventListener('dragleave', () => {
      this.elements.dropZone.classList.remove('drag-over');
    });
    this.elements.dropZone.addEventListener('drop', (e) => {
      e.preventDefault();
      this.elements.dropZone.classList.remove('drag-over');
      const files = e.dataTransfer.files;
      if (files.length > 0) {
        this.loadAudioFromFile(files[0]);
      }
    });

    // Playback controls
    this.elements.btnPlay.addEventListener('click', () => this.togglePlayPause());
    this.elements.btnPrev.addEventListener('click', () => this.previousSection());
    this.elements.btnNext.addEventListener('click', () => this.nextSection());
    this.elements.volumeSlider.addEventListener('input', (e) => {
      this.audioEngine.setVolume(e.target.value / 100);
    });

    // Progress bar
    this.elements.progressBar.addEventListener('click', (e) => {
      const rect = this.elements.progressBar.getBoundingClientRect();
      const percent = (e.clientX - rect.left) / rect.width;
      this.audioEngine.seek(percent * this.audioEngine.getDuration());
    });

    // Waveform click to seek
    this.elements.waveformCanvas.addEventListener('click', (e) => {
      const time = this.waveformRenderer.getTimeFromX(e.offsetX);
      this.audioEngine.seek(time);
    });

    // Toolbar buttons
    this.elements.btnAdd.addEventListener('click', () => this.addTimepointOrDivide());
    this.elements.btnMarker.addEventListener('click', () => this.addMarker());
    this.elements.btnDelete.addEventListener('click', () => this.deleteSelected());
    this.elements.btnGroup.addEventListener('click', () => this.groupSelected());
    this.elements.btnColor.addEventListener('click', () => this.showColorModal());
    this.elements.btnProps.addEventListener('click', () => this.showPropertiesModal());
    this.elements.btnZoomIn.addEventListener('click', () => this.zoomIn());
    this.elements.btnZoomOut.addEventListener('click', () => this.zoomOut());
    this.elements.btnFit.addEventListener('click', () => this.fitToWindow());

    // Annotation pane
    this.elements.annotationText.addEventListener('input', (e) => {
      if (this.timeline.selectedBubbles.size === 1) {
        const bubbleId = Array.from(this.timeline.selectedBubbles)[0];
        this.timeline.setBubbleAnnotation(bubbleId, e.target.value);
      }
    });

    this.elements.annotationToggle.addEventListener('click', () => {
      this.elements.annotationPane.classList.toggle('collapsed');
    });

    // Color modal
    this.elements.colorModalClose.addEventListener('click', () => this.hideColorModal());
    this.elements.colorModal.addEventListener('click', (e) => {
      if (e.target === this.elements.colorModal) this.hideColorModal();
    });

    // Properties modal
    this.elements.propsModalClose.addEventListener('click', () => this.hidePropertiesModal());
    this.elements.propsCancel.addEventListener('click', () => this.hidePropertiesModal());
    this.elements.propsSave.addEventListener('click', () => this.saveProperties());
    this.elements.propsModal.addEventListener('click', (e) => {
      if (e.target === this.elements.propsModal) this.hidePropertiesModal();
    });

    // Label modal
    this.elements.labelModalClose.addEventListener('click', () => this.hideLabelModal());
    this.elements.labelCancel.addEventListener('click', () => this.hideLabelModal());
    this.elements.labelSave.addEventListener('click', () => this.saveLabel());
    this.elements.labelModal.addEventListener('click', (e) => {
      if (e.target === this.elements.labelModal) this.hideLabelModal();
    });
    this.elements.labelInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') this.saveLabel();
      if (e.key === 'Escape') this.hideLabelModal();
    });

    // Keyboard shortcuts
    document.addEventListener('keydown', (e) => this.handleKeydown(e));
  }

  /**
   * Set up menu event listeners
   */
  setupMenuListeners() {
    window.electronAPI.onMenuOpenAudio(() => this.openAudioFile());
    window.electronAPI.onMenuOpenTimeline(() => this.openTimelineFile());
    window.electronAPI.onMenuSaveTimeline(() => this.saveTimeline());
    window.electronAPI.onMenuSaveTimelineAs(() => this.saveTimelineAs());
    window.electronAPI.onMenuExportHtml(() => this.exportAsHtml());

    window.electronAPI.onTimelineAddTimepoint(() => this.addTimepoint());
    window.electronAPI.onTimelineAddMarker(() => this.addMarker());
    window.electronAPI.onTimelineDeleteSelected(() => this.deleteSelected());
    window.electronAPI.onTimelineMoveUp(() => this.moveSelectedUp());
    window.electronAPI.onTimelineMoveDown(() => this.moveSelectedDown());
    window.electronAPI.onTimelineGroup(() => this.groupSelected());
    window.electronAPI.onTimelineZoomIn(() => this.zoomIn());
    window.electronAPI.onTimelineZoomOut(() => this.zoomOut());
    window.electronAPI.onTimelineFitWindow(() => this.fitToWindow());

    window.electronAPI.onEditUndo(() => this.undo());
    window.electronAPI.onEditRedo(() => this.redo());
  }

  /**
   * Initialize color palette
   */
  initColorPalette() {
    this.elements.colorPalette.innerHTML = '';

    for (const color of this.colorPalette) {
      const swatch = document.createElement('div');
      swatch.className = 'color-swatch';
      swatch.style.backgroundColor = color;
      swatch.addEventListener('click', () => this.selectColor(color));
      this.elements.colorPalette.appendChild(swatch);
    }
  }

  /**
   * Handle keyboard shortcuts
   */
  handleKeydown(e) {
    // Ignore if typing in input
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') {
      return;
    }

    switch (e.key) {
      case ' ':
        e.preventDefault();
        this.togglePlayPause();
        break;
      case 'Enter':
        e.preventDefault();
        this.addTimepointOrDivide();
        break;
      case 'm':
      case 'M':
        this.addMarker();
        break;
      case 'Delete':
      case 'Backspace':
        e.preventDefault();
        this.deleteSelected();
        break;
      case 'ArrowLeft':
        if (e.shiftKey) {
          this.audioEngine.seekRelative(-1);
        } else {
          this.audioEngine.seekRelative(-5);
        }
        break;
      case 'ArrowRight':
        if (e.shiftKey) {
          this.audioEngine.seekRelative(1);
        } else {
          this.audioEngine.seekRelative(5);
        }
        break;
      case 'ArrowUp':
        e.preventDefault();
        if (e.metaKey || e.ctrlKey) {
          this.moveSelectedUp();  // Move bubble to higher level
        } else {
          this.selectBubbleAtHigherLevel();  // Navigate to higher level
        }
        break;
      case 'ArrowDown':
        e.preventDefault();
        if (e.metaKey || e.ctrlKey) {
          this.moveSelectedDown();  // Move bubble to lower level
        } else {
          this.selectBubbleAtLowerLevel();  // Navigate to lower level
        }
        break;
      case 'g':
        if (e.metaKey || e.ctrlKey) {
          e.preventDefault();
          this.groupSelected();
        }
        break;
      case 's':
        if (e.metaKey || e.ctrlKey) {
          e.preventDefault();
          if (e.shiftKey) {
            this.saveTimelineAs();
          } else {
            this.saveTimeline();
          }
        }
        break;
      case 'o':
        if (e.metaKey || e.ctrlKey) {
          e.preventDefault();
          if (e.shiftKey) {
            this.openTimelineFile();
          } else {
            this.openAudioFile();
          }
        }
        break;
      case '=':
      case '+':
        this.zoomIn();
        break;
      case '-':
        this.zoomOut();
        break;
      case '0':
        if (e.metaKey || e.ctrlKey) {
          e.preventDefault();
          this.fitToWindow();
        }
        break;
      case 'z':
        if (e.metaKey || e.ctrlKey) {
          e.preventDefault();
          if (e.shiftKey) {
            this.redo();
          } else {
            this.undo();
          }
        }
        break;
    }
  }

  /**
   * Undo last action
   */
  undo() {
    if (this.timeline.undo()) {
      this.timelineRenderer.render();
    }
  }

  /**
   * Redo last undone action
   */
  redo() {
    if (this.timeline.redo()) {
      this.timelineRenderer.render();
    }
  }

  /**
   * Open audio file dialog
   */
  async openAudioFile() {
    try {
      const result = await this.fileManager.openAudioFile();
      if (result) {
        await this.loadAudio(result.buffer, result.path);
      }
    } catch (error) {
      console.error('Error opening audio file:', error);
      alert(`Error opening audio file: ${error.message}`);
    }
  }

  /**
   * Load audio from dropped file
   */
  async loadAudioFromFile(file) {
    try {
      const buffer = await file.arrayBuffer();
      await this.loadAudio(buffer, file.name);
    } catch (error) {
      console.error('Error loading audio file:', error);
      alert(`Error loading audio file: ${error.message}`);
    }
  }

  /**
   * Load audio from buffer
   */
  async loadAudio(arrayBuffer, filePath) {
    try {
      console.log('Loading audio, buffer size:', arrayBuffer.byteLength);

      // Load into audio engine
      const waveformData = await this.audioEngine.loadAudio(arrayBuffer);
      console.log('Audio loaded, duration:', this.audioEngine.getDuration());

      const duration = this.audioEngine.getDuration();

      // Update timeline
      this.timeline.clear();
      this.timeline.setAudioInfo(filePath, duration);

      // Show timeline UI first so containers have dimensions
      this.elements.dropZone.style.display = 'none';
      this.elements.timelineWrapper.style.display = 'flex';
      this.elements.playbackControls.style.display = 'flex';
      this.elements.annotationPane.style.display = 'flex';

      // Wait for layout to complete
      await new Promise(resolve => requestAnimationFrame(resolve));

      // Update waveform renderer (waveformData may be null if we skipped decode)
      if (waveformData) {
        this.waveformRenderer.setAudioData(waveformData, duration);
      } else {
        // Create placeholder waveform
        this.waveformRenderer.setPlaceholderData(duration);
      }

      // Update UI
      this.elements.timeTotal.textContent = this.formatTime(duration);
      this.updateTitle();

      // Initial render
      this.timelineRenderer.resize();
      this.waveformRenderer.resize();

      console.log('Audio loading complete');
    } catch (error) {
      console.error('Error in loadAudio:', error);
      alert(`Error loading audio: ${error.message}`);
      throw error;
    }
  }

  /**
   * Open timeline file
   */
  async openTimelineFile() {
    try {
      const result = await this.fileManager.openTimelineFile();
      if (result) {
        // Load timeline data
        this.timeline.fromJSON(result.data);

        // Load associated audio file if exists
        if (result.data.audioFile) {
          try {
            const audioResult = await window.electronAPI.readAudioFile(result.data.audioFile);
            if (audioResult.success) {
              const waveformData = await this.audioEngine.loadAudio(audioResult.data);
              this.waveformRenderer.setAudioData(waveformData, this.timeline.audioDuration);

              // Show timeline UI
              this.elements.dropZone.style.display = 'none';
              this.elements.timelineWrapper.style.display = 'flex';
              this.elements.playbackControls.style.display = 'flex';
              this.elements.annotationPane.style.display = 'flex';

              this.elements.timeTotal.textContent = this.formatTime(this.timeline.audioDuration);
            }
          } catch (audioError) {
            console.warn('Could not load associated audio file:', audioError);
            alert('Timeline loaded, but the associated audio file could not be found. Please open the audio file manually.');
          }
        }

        this.isModified = false;
        this.updateTitle();
        this.timelineRenderer.resize();
      }
    } catch (error) {
      console.error('Error opening timeline file:', error);
      alert(`Error opening timeline file: ${error.message}`);
    }
  }

  /**
   * Save timeline
   */
  async saveTimeline() {
    if (!this.audioEngine.isLoaded()) return;

    try {
      const path = await this.fileManager.saveTimeline(this.timeline.toJSON());
      if (path) {
        this.isModified = false;
        this.updateTitle();
      }
    } catch (error) {
      console.error('Error saving timeline:', error);
      alert(`Error saving timeline: ${error.message}`);
    }
  }

  /**
   * Save timeline as new file
   */
  async saveTimelineAs() {
    if (!this.audioEngine.isLoaded()) return;

    try {
      this.fileManager.clearCurrentFile();
      const path = await this.fileManager.saveTimeline(this.timeline.toJSON());
      if (path) {
        this.isModified = false;
        this.updateTitle();
      }
    } catch (error) {
      console.error('Error saving timeline:', error);
      alert(`Error saving timeline: ${error.message}`);
    }
  }

  /**
   * Export as HTML
   */
  async exportAsHtml() {
    if (!this.audioEngine.isLoaded()) return;

    try {
      const path = await this.fileManager.exportAsHtml(
        this.timeline.toJSON(),
        this.audioEngine.getWaveformData()
      );
      if (path) {
        alert(`Timeline exported to ${path}`);
      }
    } catch (error) {
      console.error('Error exporting HTML:', error);
      alert(`Error exporting HTML: ${error.message}`);
    }
  }

  /**
   * Toggle play/pause
   */
  togglePlayPause() {
    if (!this.audioEngine.isLoaded()) return;

    const isPlaying = this.audioEngine.togglePlayPause();
    this.updatePlayPauseButton(isPlaying);
  }

  /**
   * Update play/pause button UI
   */
  updatePlayPauseButton(isPlaying) {
    this.elements.playIcon.style.display = isPlaying ? 'none' : 'block';
    this.elements.pauseIcon.style.display = isPlaying ? 'block' : 'none';
  }

  /**
   * Go to previous section
   */
  previousSection() {
    const currentTime = this.audioEngine.getCurrentTime();
    const timepoints = this.timeline.timepoints.slice().sort((a, b) => b.time - a.time);

    for (const tp of timepoints) {
      if (tp.time < currentTime - 0.5) {
        this.audioEngine.seek(tp.time);
        return;
      }
    }

    // Go to start
    this.audioEngine.seek(0);
  }

  /**
   * Go to next section
   */
  nextSection() {
    const currentTime = this.audioEngine.getCurrentTime();
    const timepoints = this.timeline.timepoints.slice().sort((a, b) => a.time - b.time);

    for (const tp of timepoints) {
      if (tp.time > currentTime + 0.5) {
        this.audioEngine.seek(tp.time);
        return;
      }
    }
  }

  /**
   * Add timepoint or divide selected bubble (context-sensitive)
   * If a single bubble is selected, divide it. Otherwise add global timepoint.
   */
  addTimepointOrDivide() {
    if (!this.audioEngine.isLoaded()) return;

    const time = this.audioEngine.getCurrentTime();

    if (this.timeline.selectedBubbles.size === 1) {
      // Context-sensitive: divide the selected bubble
      const bubbleId = Array.from(this.timeline.selectedBubbles)[0];
      this.timeline.divideBubble(bubbleId, time);
    } else {
      // No selection or multiple: add timepoint globally
      this.timeline.addTimepoint(time);
    }
  }

  /**
   * Add timepoint at current position (global, always splits lowest level)
   */
  addTimepoint() {
    if (!this.audioEngine.isLoaded()) return;

    const time = this.audioEngine.getCurrentTime();
    this.timeline.addTimepoint(time);
  }

  /**
   * Add marker at current position
   */
  addMarker() {
    if (!this.audioEngine.isLoaded()) return;

    const time = this.audioEngine.getCurrentTime();
    const marker = this.timeline.addMarker(time);
    if (marker) {
      this.showLabelModal(marker, true);
    }
  }

  /**
   * Delete selected items
   */
  deleteSelected() {
    this.timeline.deleteSelected();
  }

  /**
   * Group selected bubbles
   */
  groupSelected() {
    const group = this.timeline.groupSelectedBubbles();
    if (group) {
      this.showLabelModal(group);
    }
  }

  /**
   * Move selected bubbles up a level
   */
  moveSelectedUp() {
    for (const id of this.timeline.selectedBubbles) {
      this.timeline.moveBubbleUp(id);
    }
  }

  /**
   * Move selected bubbles down a level
   */
  moveSelectedDown() {
    for (const id of this.timeline.selectedBubbles) {
      this.timeline.moveBubbleDown(id);
    }
  }

  /**
   * Get the level of the currently selected bubble
   */
  getSelectedBubbleLevel() {
    if (this.timeline.selectedBubbles.size !== 1) return null;
    const bubbleId = Array.from(this.timeline.selectedBubbles)[0];
    const bubble = this.timeline.getBubble(bubbleId);
    return bubble ? bubble.level : null;
  }

  /**
   * Navigate selection to bubble at higher level (containing current time)
   */
  selectBubbleAtHigherLevel() {
    const time = this.audioEngine.getCurrentTime();
    const currentLevel = this.getSelectedBubbleLevel() || 0;
    const bubble = this.timeline.getBubbleAtTimeAbove(time, currentLevel);
    if (bubble) {
      this.timeline.selectBubble(bubble.id, false);
      this.timelineRenderer.render();
    }
  }

  /**
   * Navigate selection to bubble at lower level (containing current time)
   */
  selectBubbleAtLowerLevel() {
    const time = this.audioEngine.getCurrentTime();
    const currentLevel = this.getSelectedBubbleLevel() || 999;
    const bubble = this.timeline.getBubbleAtTimeBelow(time, currentLevel);
    if (bubble) {
      this.timeline.selectBubble(bubble.id, false);
      this.timelineRenderer.render();
    }
  }

  /**
   * Zoom in
   */
  zoomIn() {
    this.zoom = Math.min(10, this.zoom * 1.25);
    this.updateZoom();
  }

  /**
   * Zoom out
   */
  zoomOut() {
    this.zoom = Math.max(1, this.zoom / 1.25);
    this.updateZoom();
  }

  /**
   * Fit to window
   */
  fitToWindow() {
    this.zoom = 1;
    this.updateZoom();
  }

  /**
   * Update zoom level
   */
  updateZoom() {
    this.elements.zoomLabel.textContent = `${Math.round(this.zoom * 100)}%`;
    this.timelineRenderer.setZoom(this.zoom);
    this.waveformRenderer.setZoom(this.zoom);
  }

  /**
   * Update playback UI
   */
  updatePlaybackUI(currentTime, duration) {
    this.elements.timeCurrent.textContent = this.formatTime(currentTime);

    const percent = (currentTime / duration) * 100;
    this.elements.progressFill.style.width = `${percent}%`;
    this.elements.progressHandle.style.left = `${percent}%`;

    // Update playhead position
    const waveformRect = this.elements.waveformCanvas.getBoundingClientRect();
    const playheadX = this.waveformRenderer.getXFromTime(currentTime);
    this.elements.playhead.style.left = `${playheadX}px`;
  }

  /**
   * Show bubble annotation
   */
  showBubbleAnnotation(bubble) {
    this.elements.annotationBubbleLabel.textContent = bubble.label || 'Untitled Section';
    this.elements.annotationText.value = bubble.annotation || '';
    this.elements.annotationText.disabled = false;
  }

  /**
   * Show color modal
   */
  showColorModal() {
    if (this.timeline.selectedBubbles.size === 0) return;

    // Get current color of first selected bubble
    const bubbleId = Array.from(this.timeline.selectedBubbles)[0];
    const bubble = this.timeline.getBubble(bubbleId);

    // Update selected state in palette
    const swatches = this.elements.colorPalette.querySelectorAll('.color-swatch');
    swatches.forEach(swatch => {
      swatch.classList.toggle('selected', swatch.style.backgroundColor === bubble.color);
    });

    this.elements.colorModal.style.display = 'flex';
  }

  /**
   * Hide color modal
   */
  hideColorModal() {
    this.elements.colorModal.style.display = 'none';
  }

  /**
   * Select a color from palette
   */
  selectColor(color) {
    for (const id of this.timeline.selectedBubbles) {
      this.timeline.setBubbleColor(id, color);
    }
    this.hideColorModal();
  }

  /**
   * Show properties modal
   */
  showPropertiesModal() {
    this.elements.propsTitle.value = this.timeline.title;
    this.elements.propsDescription.value = this.timeline.description;
    this.elements.propsColorScheme.value = this.timeline.settings.colorScheme;

    const shapeRadios = document.querySelectorAll('input[name="bubble-shape"]');
    shapeRadios.forEach(radio => {
      radio.checked = radio.value === this.timeline.settings.bubbleShape;
    });

    this.elements.propsModal.style.display = 'flex';
  }

  /**
   * Hide properties modal
   */
  hidePropertiesModal() {
    this.elements.propsModal.style.display = 'none';
  }

  /**
   * Save properties from modal
   */
  saveProperties() {
    this.timeline.setTitle(this.elements.propsTitle.value);
    this.timeline.setDescription(this.elements.propsDescription.value);
    this.timeline.setColorScheme(this.elements.propsColorScheme.value);

    const selectedShape = document.querySelector('input[name="bubble-shape"]:checked');
    if (selectedShape) {
      this.timeline.setBubbleShape(selectedShape.value);
    }

    this.updateTitle();
    this.hidePropertiesModal();
  }

  /**
   * Show label edit modal
   */
  showLabelModal(item, isMarker = false) {
    this.editingItem = item;
    this.editingIsMarker = isMarker;
    this.elements.labelInput.value = item.label || '';
    this.elements.labelModal.style.display = 'flex';
    this.elements.labelInput.focus();
    this.elements.labelInput.select();
  }

  /**
   * Hide label modal
   */
  hideLabelModal() {
    this.elements.labelModal.style.display = 'none';
    this.editingItem = null;
  }

  /**
   * Save label from modal
   */
  saveLabel() {
    if (this.editingItem) {
      if (this.editingIsMarker) {
        this.editingItem.label = this.elements.labelInput.value;
        this.timeline.notifyChange();
      } else {
        this.timeline.setBubbleLabel(this.editingItem.id, this.elements.labelInput.value);
      }
    }
    this.hideLabelModal();
  }

  /**
   * Update window title
   */
  updateTitle() {
    const filename = this.fileManager.getFilename(this.fileManager.getCurrentFilePath()) || 'Untitled';
    const modified = this.isModified ? ' •' : '';
    this.elements.timelineTitle.textContent = this.timeline.title || 'Untitled Timeline';
    document.title = `${this.timeline.title || filename}${modified} - Audio Timeliner`;
  }

  /**
   * Format time as MM:SS
   */
  formatTime(seconds) {
    if (!isFinite(seconds)) return '0:00';
    const m = Math.floor(seconds / 60);
    const s = Math.floor(seconds % 60);
    return `${m}:${s.toString().padStart(2, '0')}`;
  }
}

// Initialize app when DOM is ready
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => {
    window.app = new App();
  });
} else {
  window.app = new App();
}
