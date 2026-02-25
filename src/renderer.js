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

    // Color palette for color picker — all bright/saturated so they
    // stand out clearly on the dark background
    this.colorPalette = [
      '#5BA8FF', '#5C6BC0', '#7E57C2', '#AB47BC', '#EC407A', '#FF6060',
      '#FF7043', '#FFA726', '#FFCA28', '#FFEE58', '#D4E157', '#91D44B',
      '#66BB6A', '#2DD4BF', '#26C6DA', '#29B6F6', '#42A5F5', '#80DEEA',
      '#FFAB91', '#BDBDBD', '#80CBC4', '#FF8A65', '#CE93D8', '#90CAF9'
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
      btnEmoji: document.getElementById('btn-emoji'),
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
      propsFontFamily: document.getElementById('props-font-family'),
      propsFontSize: document.getElementById('props-font-size'),
      propsFontSizeValue: document.getElementById('props-font-size-value'),
      propsFontBold: document.getElementById('props-font-bold'),
      propsFontItalic: document.getElementById('props-font-italic'),
      levelVisibilityList: document.getElementById('level-visibility-list'),
      propsCancel: document.getElementById('props-cancel'),
      propsSave: document.getElementById('props-save'),

      // Layers modal
      layersModal: document.getElementById('layers-modal'),
      layersModalClose: document.getElementById('layers-modal-close'),
      layersList: document.getElementById('layers-list'),
      btnAddLayer: document.getElementById('btn-add-layer'),
      layersDone: document.getElementById('layers-done'),
      btnLayers: document.getElementById('btn-layers'),

      labelModal: document.getElementById('label-modal'),
      labelModalClose: document.getElementById('label-modal-close'),
      labelInput: document.getElementById('label-input'),
      labelCancel: document.getElementById('label-cancel'),
      labelSave: document.getElementById('label-save'),

      // Emoji picker modal
      emojiModal: document.getElementById('emoji-modal'),
      emojiModalClose: document.getElementById('emoji-modal-close'),
      emojiGrid: document.getElementById('emoji-grid')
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

    // Timeline renderer zoom change (from scroll wheel)
    this.timelineRenderer.onZoomChange = (zoom) => {
      this.zoom = zoom;
      this.elements.zoomLabel.textContent = `${Math.round(zoom * 100)}%`;
      this.waveformRenderer.setZoom(zoom);
    };

    // Timeline renderer seek (click on timeline area or drag playhead)
    // Only seek when audio is NOT playing — clicking while playing should do nothing
    this.timelineRenderer.onSeek = (time) => {
      if (!this.audioEngine.isPlaying) {
        this.audioEngine.seek(time);
      }
    };

    // Give the timeline renderer a way to check if audio is playing
    // (used to block timeline-area clicks during playback)
    this.timelineRenderer.getIsPlaying = () => this.audioEngine.isPlaying;

    // Timeline renderer bubble click (seek to bubble start when not playing)
    this.timelineRenderer.onBubbleClick = (bubble) => {
      if (!this.audioEngine.isPlaying) {
        const startTp = this.timeline.timepoints.find(tp => tp.id === bubble.startTimepointId);
        if (startTp) {
          this.audioEngine.seek(startTp.time);
        }
      }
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

    // Progress bar — only seek when NOT playing
    this.elements.progressBar.addEventListener('click', (e) => {
      if (!this.audioEngine.isPlaying) {
        const rect = this.elements.progressBar.getBoundingClientRect();
        const percent = (e.clientX - rect.left) / rect.width;
        this.audioEngine.seek(percent * this.audioEngine.getDuration());
      }
    });

    // Waveform canvas click to seek — only when NOT playing
    this.elements.waveformCanvas.addEventListener('click', (e) => {
      if (!this.audioEngine.isPlaying) {
        const time = this.waveformRenderer.getTimeFromX(e.offsetX);
        this.audioEngine.seek(time);
      }
    });

    // Toolbar buttons
    this.elements.btnAdd.addEventListener('click', () => this.addTimepointOrDivide());
    this.elements.btnMarker.addEventListener('click', () => this.addMarker());
    this.elements.btnDelete.addEventListener('click', () => this.deleteSelected());
    this.elements.btnGroup.addEventListener('click', () => this.groupSelected());
    this.elements.btnColor.addEventListener('click', () => this.showColorModal());
    this.elements.btnProps.addEventListener('click', () => this.showPropertiesModal());
    this.elements.btnEmoji.addEventListener('click', () => this.showEmojiModal());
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

    // Font size slider
    this.elements.propsFontSize.addEventListener('input', (e) => {
      this.elements.propsFontSizeValue.textContent = `${e.target.value}px`;
    });

    // Layers modal
    this.elements.btnLayers.addEventListener('click', () => this.showLayersModal());
    this.elements.layersModalClose.addEventListener('click', () => this.hideLayersModal());
    this.elements.layersDone.addEventListener('click', () => this.hideLayersModal());
    this.elements.btnAddLayer.addEventListener('click', () => this.addNewLayer());
    this.elements.layersModal.addEventListener('click', (e) => {
      if (e.target === this.elements.layersModal) this.hideLayersModal();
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

    // Emoji modal
    this.elements.emojiModalClose.addEventListener('click', () => this.hideEmojiModal());
    this.elements.emojiModal.addEventListener('click', (e) => {
      if (e.target === this.elements.emojiModal) this.hideEmojiModal();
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

    window.electronAPI.onMenuCopyAudioToProject(() => this.copyAudioToProjectFolder());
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
    // Ignore if typing in an input/textarea or if any modal is open
    const tag = e.target.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
      return;
    }
    const anyModalOpen = document.querySelector('.modal[style*="display: flex"], .modal[style*="display:flex"]');
    if (anyModalOpen) {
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
      case 'e':
      case 'E':
        this.showEmojiModal();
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

      // Color shortcuts (1-6 for quick color assignment)
      case '1':
      case '2':
      case '3':
      case '4':
      case '5':
      case '6':
        if (!e.metaKey && !e.ctrlKey) {
          const colorIndex = parseInt(e.key) - 1;
          const color = this.timeline.settings.levelColors[colorIndex];
          if (color && this.timeline.selectedBubbles.size > 0) {
            this.timeline.setSelectedBubblesColor(color);
          }
        }
        break;

      // Navigate between bubbles at same level
      case 'Tab':
        e.preventDefault();
        if (e.shiftKey) {
          this.timeline.selectNextBubble(-1); // Previous
        } else {
          this.timeline.selectNextBubble(1); // Next
        }
        this.timelineRenderer.render();
        break;

      // Toggle level visibility
      case 'h':
        if (e.metaKey || e.ctrlKey) {
          e.preventDefault();
          this.toggleSelectedLevelVisibility();
        }
        break;

      // Hide all levels except selected
      case 'H':
        if (e.shiftKey && (e.metaKey || e.ctrlKey)) {
          e.preventDefault();
          this.showOnlySelectedLevel();
        }
        break;

      // Show all levels
      case 'a':
        if (e.shiftKey && (e.metaKey || e.ctrlKey)) {
          e.preventDefault();
          this.showAllLevels();
        }
        break;
    }
  }

  /**
   * Toggle visibility of the level containing selected bubble
   */
  toggleSelectedLevelVisibility() {
    if (this.timeline.selectedBubbles.size !== 1) return;
    const bubbleId = Array.from(this.timeline.selectedBubbles)[0];
    const bubble = this.timeline.getBubble(bubbleId);
    if (bubble) {
      this.timeline.toggleLevelVisibility(bubble.level);
    }
  }

  /**
   * Show only the level of the selected bubble
   */
  showOnlySelectedLevel() {
    if (this.timeline.selectedBubbles.size !== 1) return;
    const bubbleId = Array.from(this.timeline.selectedBubbles)[0];
    const bubble = this.timeline.getBubble(bubbleId);
    if (bubble) {
      const allLevels = this.timeline.getAllLevels();
      for (const level of allLevels) {
        if (level !== bubble.level) {
          this.timeline.settings.hiddenLevels.add(level);
        } else {
          this.timeline.settings.hiddenLevels.delete(level);
        }
      }
      this.timeline.notifyChange();
    }
  }

  /**
   * Show all levels
   */
  showAllLevels() {
    this.timeline.settings.hiddenLevels.clear();
    this.timeline.notifyChange();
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
        // Preserve existing timeline data if we already have bubbles/timepoints loaded
        const hasTimelineData = this.timeline.bubbles.length > 0 || this.timeline.timepoints.length > 0;
        await this.loadAudio(result.buffer, result.path, hasTimelineData);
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
      // In Electron, dropped files have a .path property with the full filesystem path
      const filePath = file.path || file.name;
      await this.loadAudio(buffer, filePath);
    } catch (error) {
      console.error('Error loading audio file:', error);
      alert(`Error loading audio file: ${error.message}`);
    }
  }

  /**
   * Load audio from buffer
   */
  async loadAudio(arrayBuffer, filePath, preserveTimeline = false) {
    try {
      console.log('Loading audio, buffer size:', arrayBuffer.byteLength);

      // Load into audio engine
      const waveformData = await this.audioEngine.loadAudio(arrayBuffer);
      console.log('Audio loaded, duration:', this.audioEngine.getDuration());

      const duration = this.audioEngine.getDuration();

      // Update timeline - only clear if not preserving existing data
      if (!preserveTimeline) {
        this.timeline.clear();
      }
      this.timeline.setAudioInfo(filePath, duration);

      // Show timeline UI first so containers have dimensions
      this.elements.dropZone.style.display = 'none';
      this.elements.timelineWrapper.style.display = 'flex';
      this.elements.playbackControls.style.display = 'flex';
      this.elements.annotationPane.style.display = 'flex';

      // Wait for layout to complete
      await new Promise(resolve => requestAnimationFrame(resolve));

      // Update waveform renderer (waveformData may be null for MP3/AAC files)
      if (waveformData) {
        this.waveformRenderer.setAudioData(waveformData, duration);
      } else {
        // Placeholder for the (currently hidden) separate waveform panel
        this.waveformRenderer.setPlaceholderData(duration);
      }

      // Always notify the timeline renderer — even when waveformData is null.
      // If there are no real samples, TimelineRenderer draws a decorative
      // placeholder shape automatically so the waveform area is never blank.
      this.timelineRenderer.setWaveformData(waveformData, duration);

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

        // Always show the timeline UI once we have valid timeline data
        this.elements.dropZone.style.display = 'none';
        this.elements.timelineWrapper.style.display = 'flex';
        this.elements.playbackControls.style.display = 'flex';
        this.elements.annotationPane.style.display = 'flex';
        this.elements.timeTotal.textContent = this.formatTime(this.timeline.audioDuration);

        // Try to load associated audio file using multiple path strategies
        let audioLoaded = false;
        if (result.data.audioFile) {
          const pathsToTry = [result.data.audioFile];

          // If the stored path isn't absolute, also try resolving it relative to the timeline file
          const isAbsolute = result.data.audioFile.startsWith('/') || /^[A-Z]:\\/.test(result.data.audioFile);
          if (!isAbsolute && result.path) {
            try {
              const resolved = await window.electronAPI.resolvePath(result.path, result.data.audioFile);
              pathsToTry.push(resolved);
            } catch (e) {
              // ignore
            }
          }

          for (const tryPath of pathsToTry) {
            try {
              const exists = await window.electronAPI.fileExists(tryPath);
              if (!exists) continue;
              const audioResult = await window.electronAPI.readAudioFile(tryPath);
              if (audioResult.success) {
                const waveformData = await this.audioEngine.loadAudio(audioResult.data);
                this.waveformRenderer.setAudioData(waveformData, this.timeline.audioDuration);
                // Always pass to timeline renderer — handles null by showing placeholder peaks
                this.timelineRenderer.setWaveformData(waveformData, this.timeline.audioDuration);
                // Update the audio path to the one that worked
                this.timeline.audioFile = tryPath;
                this.fileManager.setAudioFilePath(tryPath);
                audioLoaded = true;
                break;
              }
            } catch (audioError) {
              console.warn('Could not load audio from:', tryPath, audioError);
            }
          }
        }

        if (!audioLoaded) {
          // Show placeholder waveform so the timeline is still usable
          this.waveformRenderer.setPlaceholderData(this.timeline.audioDuration);
          alert('Timeline loaded, but the associated audio file could not be found. Use File > Open Audio to load it manually.');
        }

        this.isModified = false;
        this.updateTitle();

        // Wait for layout then render
        await new Promise(resolve => requestAnimationFrame(resolve));
        this.timelineRenderer.resize();
        this.waveformRenderer.resize();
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
   * Add timepoint or divide bubble at playhead.
   * During playback, always splits the lowest-level bubble at the current time
   * so you can rapid-fire Enter without needing to select anything.
   */
  addTimepointOrDivide() {
    if (!this.audioEngine.isLoaded()) return;

    const time = this.audioEngine.getCurrentTime();

    // If a single bubble is selected and the playhead is inside it, split that specific bubble
    if (this.timeline.selectedBubbles.size === 1) {
      const bubbleId = Array.from(this.timeline.selectedBubbles)[0];
      const newBubble = this.timeline.divideBubble(bubbleId, time);
      if (newBubble) {
        this.timeline.selectBubble(newBubble.id, false);
        return;
      }
    }

    // Otherwise (no selection, or selected bubble doesn't contain playhead):
    // Always split the lowest-level bubble at the current time
    const newTimepoint = this.timeline.addTimepointAtLowestLevel(time);
    if (newTimepoint) {
      // Find and select the right-half bubble at the lowest level
      const rightBubble = this.timeline.bubbles
        .filter(b => b.startTimepointId === newTimepoint.id)
        .sort((a, b) => a.level - b.level)[0];
      if (rightBubble) {
        this.timeline.selectBubble(rightBubble.id, false);
      }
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

    // Note: the playhead line is drawn directly on the timeline canvas
    // by TimelineRenderer.renderPlayhead() — no separate CSS element needed.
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

    // Font settings
    this.elements.propsFontFamily.value = this.timeline.settings.fontFamily || 'system';
    this.elements.propsFontSize.value = this.timeline.settings.fontSize || 13;
    this.elements.propsFontSizeValue.textContent = `${this.timeline.settings.fontSize || 13}px`;
    this.elements.propsFontBold.checked = this.timeline.settings.fontBold || false;
    this.elements.propsFontItalic.checked = this.timeline.settings.fontItalic || false;

    const shapeRadios = document.querySelectorAll('input[name="bubble-shape"]');
    shapeRadios.forEach(radio => {
      radio.checked = radio.value === this.timeline.settings.bubbleShape;
    });

    // Populate level visibility list
    this.populateLevelVisibilityList();

    this.elements.propsModal.style.display = 'flex';
  }

  /**
   * Populate level visibility list
   */
  populateLevelVisibilityList() {
    const levels = this.timeline.getAllLevels();
    const container = this.elements.levelVisibilityList;
    container.innerHTML = '';

    if (levels.length === 0) {
      container.innerHTML = '<div class="level-visibility-empty">No levels yet. Add timepoints to create bubbles.</div>';
      return;
    }

    for (const level of levels) {
      const color = this.timeline.getColorForLevel(level);
      const isVisible = this.timeline.isLevelVisible(level);
      const showTimecodes = this.timeline.showTimecodesForLevel(level);

      const item = document.createElement('div');
      item.className = 'level-visibility-item';
      item.innerHTML = `
        <label>
          <input type="checkbox" data-level="${level}" ${isVisible ? 'checked' : ''}>
          <span class="level-color" style="background: ${color}"></span>
          Level ${level}
        </label>
        <button class="timecode-toggle ${showTimecodes ? '' : 'hidden'}" data-level="${level}">
          Timecodes
        </button>
      `;

      // Visibility checkbox
      const checkbox = item.querySelector('input[type="checkbox"]');
      checkbox.addEventListener('change', (e) => {
        this.timeline.toggleLevelVisibility(parseInt(e.target.dataset.level));
      });

      // Timecode toggle
      const timecodeBtn = item.querySelector('.timecode-toggle');
      timecodeBtn.addEventListener('click', (e) => {
        const lvl = parseInt(e.target.dataset.level);
        this.timeline.toggleTimecodeForLevel(lvl);
        e.target.classList.toggle('hidden');
      });

      container.appendChild(item);
    }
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

    // Save font settings
    this.timeline.setFontSettings({
      fontFamily: this.elements.propsFontFamily.value,
      fontSize: parseInt(this.elements.propsFontSize.value),
      fontBold: this.elements.propsFontBold.checked,
      fontItalic: this.elements.propsFontItalic.checked
    });

    this.updateTitle();
    this.hidePropertiesModal();
  }

  /**
   * Show layers modal
   */
  showLayersModal() {
    this.populateLayersList();
    this.elements.layersModal.style.display = 'flex';
  }

  /**
   * Hide layers modal
   */
  hideLayersModal() {
    this.elements.layersModal.style.display = 'none';
  }

  /**
   * Populate layers list
   */
  populateLayersList() {
    const container = this.elements.layersList;
    container.innerHTML = '';

    for (const layer of this.timeline.analysisLayers) {
      const isActive = layer.id === this.timeline.currentLayerId;
      // Opacity stored 0–1 in the data; display as a 5–95% integer for the slider
      const opacityPct = Math.round((layer.opacity ?? 0.35) * 100);

      const item = document.createElement('div');
      item.className = `layer-item ${isActive ? 'active' : ''}`;
      item.innerHTML = `
        <div class="layer-row-top">
          <input type="radio" name="layer" value="${layer.id}" ${isActive ? 'checked' : ''}>
          <input type="text" value="${layer.name}" data-layer-id="${layer.id}">
          ${this.timeline.analysisLayers.length > 1 ? `
            <button class="btn-delete-layer" data-layer-id="${layer.id}" title="Delete layer">
              <svg viewBox="0 0 24 24" width="16" height="16">
                <path fill="currentColor" d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z"/>
              </svg>
            </button>
          ` : ''}
        </div>
        <div class="layer-row-opacity">
          <label class="layer-opacity-label">Opacity</label>
          <input type="range" class="layer-opacity-slider" min="5" max="95"
                 value="${opacityPct}" data-layer-id="${layer.id}">
          <span class="layer-opacity-value">${opacityPct}%</span>
        </div>
      `;

      // Radio button to switch layer
      const radio = item.querySelector('input[type="radio"]');
      radio.addEventListener('change', (e) => {
        this.timeline.switchToLayer(e.target.value);
        this.populateLayersList();
        this.timelineRenderer.render(); // Refresh opacity immediately when switching
      });

      // Name input
      const nameInput = item.querySelector('input[type="text"]');
      nameInput.addEventListener('change', (e) => {
        const layerToUpdate = this.timeline.analysisLayers.find(l => l.id === e.target.dataset.layerId);
        if (layerToUpdate) {
          layerToUpdate.name = e.target.value;
        }
      });

      // Opacity slider — live preview while dragging
      const opacitySlider = item.querySelector('.layer-opacity-slider');
      const opacityValueEl = item.querySelector('.layer-opacity-value');
      opacitySlider.addEventListener('input', (e) => {
        const pct = parseInt(e.target.value, 10);
        const layerToUpdate = this.timeline.analysisLayers.find(l => l.id === e.target.dataset.layerId);
        if (layerToUpdate) {
          layerToUpdate.opacity = pct / 100;
          opacityValueEl.textContent = `${pct}%`;
          this.timelineRenderer.render(); // Live update on the canvas
        }
      });

      // Delete button
      const deleteBtn = item.querySelector('.btn-delete-layer');
      if (deleteBtn) {
        deleteBtn.addEventListener('click', (e) => {
          const layerId = e.currentTarget.dataset.layerId;
          this.deleteLayer(layerId);
        });
      }

      container.appendChild(item);
    }
  }

  /**
   * Add new layer
   */
  addNewLayer() {
    const layer = this.timeline.addAnalysisLayer();
    this.timeline.switchToLayer(layer.id);
    this.populateLayersList();
    this.timelineRenderer.render(); // Show the new layer immediately on the canvas
  }

  /**
   * Delete a layer
   */
  deleteLayer(layerId) {
    const index = this.timeline.analysisLayers.findIndex(l => l.id === layerId);
    if (index === -1 || this.timeline.analysisLayers.length <= 1) return;

    this.timeline.analysisLayers.splice(index, 1);

    // If we deleted the current layer, switch to another
    if (this.timeline.currentLayerId === layerId) {
      this.timeline.switchToLayer(this.timeline.analysisLayers[0].id);
    }

    this.populateLayersList();
  }

  /**
   * Show label edit modal
   *
   * Works for both bubble labels and marker labels.
   * Pass isMarker = true when editing a marker — the modal title changes
   * so you know what you're editing.
   */
  showLabelModal(item, isMarker = false) {
    this.editingItem = item;
    this.editingIsMarker = isMarker;

    // Explicitly clear then set the value.
    // The double-step (clear → set) forces the browser to treat this as a
    // fresh value and prevents Chromium's autocomplete from "ghosting" in
    // a recently-typed bubble label over the top of the empty marker field.
    this.elements.labelInput.value = '';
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
    // Clear the input so the browser has nothing to "remember" for autocomplete
    this.elements.labelInput.value = '';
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

  // ─── Emoji picker ─────────────────────────────────────────────────────────

  // The full list of emojis that appear in the picker
  get emojiList() {
    return [
      '🎵','🎶','🎸','🎹','🎺','🎻','🥁','🎤','🎧','🎼',
      '❤️','💛','💚','💙','💜','⭐','💫','✨','🔥','💥',
      '⬆️','⬇️','↗️','↘️','↩️','↪️','🔁','🌊','⚡','💡',
      '❗','❓','✅','❌','📌','👍','👎','👏','🤔','😮',
      '1️⃣','2️⃣','3️⃣','4️⃣','5️⃣','6️⃣','7️⃣','8️⃣','9️⃣','🔟'
    ];
  }

  /**
   * Build the emoji grid inside the modal (called once on first open)
   */
  initEmojiPicker() {
    if (this._emojiPickerReady) return;
    this._emojiPickerReady = true;

    const grid = this.elements.emojiGrid;
    grid.innerHTML = '';

    for (const em of this.emojiList) {
      const btn = document.createElement('button');
      btn.className = 'emoji-btn';
      btn.textContent = em;
      btn.title = 'Place ' + em + ' at current time';
      btn.addEventListener('click', () => {
        this.placeEmoji(em);
        this.hideEmojiModal();
      });
      grid.appendChild(btn);
    }
  }

  /**
   * Show the emoji picker modal
   */
  showEmojiModal() {
    if (!this.audioEngine.isLoaded()) return;
    this.initEmojiPicker();
    this.elements.emojiModal.style.display = 'flex';
  }

  /**
   * Hide the emoji picker modal
   */
  hideEmojiModal() {
    this.elements.emojiModal.style.display = 'none';
  }

  /**
   * Place the chosen emoji at the current playback time
   */
  placeEmoji(emojiChar) {
    if (!this.audioEngine.isLoaded()) return;
    const time = this.audioEngine.getCurrentTime();
    this.timeline.addEmoji(time, emojiChar);
  }

  // ─── Copy audio to project folder ─────────────────────────────────────────

  /**
   * Copy the loaded audio file into the same folder as the saved .atl file.
   * The original audio file is NOT moved or deleted.
   *
   * If no .atl file has been saved yet, we tell the user to save first.
   * If the audio is already in the project folder, we let them know.
   */
  async copyAudioToProjectFolder() {
    const audioPath = this.fileManager.getAudioFilePath();
    const atlPath   = this.fileManager.getCurrentFilePath();

    if (!audioPath) {
      alert('No audio file is loaded.');
      return;
    }
    if (!atlPath) {
      alert('Please save the timeline first (Cmd+S), then use "Copy Audio to Project Folder" again.');
      return;
    }

    try {
      const atlDir       = await window.electronAPI.pathDirname(atlPath);
      const audioName    = await window.electronAPI.pathBasename(audioPath);
      const destPath     = atlDir + '/' + audioName;

      // If the audio is already in the project folder, nothing to do
      if (audioPath === destPath) {
        alert('The audio file is already in the project folder.');
        return;
      }

      // Check if a file with that name already exists there
      const alreadyExists = await window.electronAPI.fileExists(destPath);
      if (alreadyExists) {
        alert(`A file named "${audioName}" already exists in the project folder.\nNothing was copied.`);
        return;
      }

      // Copy the file (original stays in place)
      const result = await window.electronAPI.copyFile(audioPath, destPath);
      if (!result.success) throw new Error(result.error);

      // Update the stored audio path so the app finds it going forward
      this.timeline.audioFile = destPath;
      this.fileManager.setAudioFilePath(destPath);

      // Save the timeline so it remembers the new relative location
      await this.saveTimeline();

      alert(`Audio copied to:\n${destPath}\n\nThe original file has NOT been moved.`);
    } catch (err) {
      console.error('copyAudioToProjectFolder error:', err);
      alert(`Could not copy the audio file:\n${err.message}`);
    }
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
