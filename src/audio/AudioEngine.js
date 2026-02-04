/**
 * AudioEngine - Handles audio playback using Web Audio API
 */
export class AudioEngine {
  constructor() {
    this.audioContext = null;
    this.audioBuffer = null;
    this.sourceNode = null;
    this.gainNode = null;
    this.isPlaying = false;
    this.startTime = 0;
    this.pauseTime = 0;
    this.duration = 0;
    this.volume = 1;
    this.onTimeUpdate = null;
    this.onEnded = null;
    this.animationFrame = null;
  }

  /**
   * Initialize the audio context
   */
  async init() {
    if (!this.audioContext) {
      this.audioContext = new (window.AudioContext || window.webkitAudioContext)();
      this.gainNode = this.audioContext.createGain();
      this.gainNode.connect(this.audioContext.destination);
    }
    // Resume context if suspended (required for user interaction policy)
    if (this.audioContext.state === 'suspended') {
      await this.audioContext.resume();
    }
  }

  /**
   * Load an audio file from an ArrayBuffer
   * @param {ArrayBuffer} arrayBuffer - The audio file data
   * @returns {Promise<Float32Array>} - The audio samples for waveform rendering
   */
  async loadAudio(arrayBuffer) {
    console.log('AudioEngine.loadAudio called, buffer size:', arrayBuffer?.byteLength);

    await this.init();
    console.log('AudioContext initialized, state:', this.audioContext.state);

    // Stop any currently playing audio
    this.stop();

    // Create a blob URL from the array buffer
    const blob = new Blob([arrayBuffer], { type: 'audio/mpeg' });
    this.blobUrl = URL.createObjectURL(blob);
    console.log('Blob URL created:', this.blobUrl);

    // Use HTML5 Audio element to get duration (more reliable)
    const tempAudio = new Audio();
    tempAudio.src = this.blobUrl;

    await new Promise((resolve, reject) => {
      tempAudio.onloadedmetadata = () => {
        console.log('Audio metadata loaded, duration:', tempAudio.duration);
        this.duration = tempAudio.duration;
        resolve();
      };
      tempAudio.onerror = (e) => {
        console.error('Audio load error:', e);
        reject(new Error('Failed to load audio file'));
      };
    });

    // Store the blob URL for playback
    this.audioElement = tempAudio;
    this.pauseTime = 0;

    // For waveform, we'll decode a small portion or skip heavy decode
    // Return null for now - we'll generate a simple waveform placeholder
    console.log('Audio loaded successfully, duration:', this.duration);
    return null;
  }

  /**
   * Get waveform data from the audio buffer
   * @returns {Float32Array} - Normalized audio samples
   */
  getWaveformData() {
    if (!this.audioBuffer) return null;

    // Get the first channel's data
    const channelData = this.audioBuffer.getChannelData(0);

    // If stereo, average both channels
    let samples;
    if (this.audioBuffer.numberOfChannels > 1) {
      const channel2 = this.audioBuffer.getChannelData(1);
      samples = new Float32Array(channelData.length);
      for (let i = 0; i < channelData.length; i++) {
        samples[i] = (channelData[i] + channel2[i]) / 2;
      }
    } else {
      samples = channelData;
    }

    return samples;
  }

  /**
   * Start or resume playback
   */
  play() {
    if (!this.audioElement || this.isPlaying) return;

    this.audioElement.currentTime = this.pauseTime;
    this.audioElement.volume = this.volume;
    this.audioElement.play();
    this.isPlaying = true;

    this.audioElement.onended = () => {
      this.isPlaying = false;
      this.pauseTime = 0;
      if (this.onEnded) this.onEnded();
    };

    this.startTimeUpdate();
  }

  /**
   * Pause playback
   */
  pause() {
    if (!this.isPlaying || !this.audioElement) return;

    this.pauseTime = this.audioElement.currentTime;
    this.audioElement.pause();
    this.isPlaying = false;

    this.stopTimeUpdate();
  }

  /**
   * Stop playback and reset position
   */
  stop() {
    if (this.audioElement) {
      try {
        this.audioElement.pause();
        this.audioElement.currentTime = 0;
      } catch (e) {
        // Ignore errors
      }
    }
    this.isPlaying = false;
    this.pauseTime = 0;
    this.stopTimeUpdate();
  }

  /**
   * Toggle play/pause
   */
  togglePlayPause() {
    if (this.isPlaying) {
      this.pause();
    } else {
      this.play();
    }
    return this.isPlaying;
  }

  /**
   * Seek to a specific time
   * @param {number} time - Time in seconds
   */
  seek(time) {
    this.pauseTime = Math.max(0, Math.min(time, this.duration));

    if (this.audioElement) {
      this.audioElement.currentTime = this.pauseTime;
    }

    if (this.onTimeUpdate) {
      this.onTimeUpdate(this.pauseTime, this.duration);
    }
  }

  /**
   * Seek by a relative amount
   * @param {number} delta - Time delta in seconds
   */
  seekRelative(delta) {
    const newTime = this.getCurrentTime() + delta;
    this.seek(newTime);
  }

  /**
   * Get current playback time
   * @returns {number} - Current time in seconds
   */
  getCurrentTime() {
    if (this.isPlaying && this.audioElement) {
      return this.audioElement.currentTime;
    }
    return this.pauseTime;
  }

  /**
   * Get total duration
   * @returns {number} - Duration in seconds
   */
  getDuration() {
    return this.duration;
  }

  /**
   * Set volume
   * @param {number} value - Volume from 0 to 1
   */
  setVolume(value) {
    this.volume = Math.max(0, Math.min(1, value));
    if (this.audioElement) {
      this.audioElement.volume = this.volume;
    }
  }

  /**
   * Get current volume
   * @returns {number} - Volume from 0 to 1
   */
  getVolume() {
    return this.volume;
  }

  /**
   * Start the time update loop
   */
  startTimeUpdate() {
    const update = () => {
      if (this.isPlaying && this.onTimeUpdate) {
        const currentTime = this.getCurrentTime();
        this.onTimeUpdate(currentTime, this.duration);
      }
      if (this.isPlaying) {
        this.animationFrame = requestAnimationFrame(update);
      }
    };
    update();
  }

  /**
   * Stop the time update loop
   */
  stopTimeUpdate() {
    if (this.animationFrame) {
      cancelAnimationFrame(this.animationFrame);
      this.animationFrame = null;
    }
  }

  /**
   * Check if audio is loaded
   * @returns {boolean}
   */
  isLoaded() {
    return this.audioElement !== null && this.duration > 0;
  }

  /**
   * Get the sample rate
   * @returns {number}
   */
  getSampleRate() {
    return this.audioBuffer ? this.audioBuffer.sampleRate : 44100;
  }
}
