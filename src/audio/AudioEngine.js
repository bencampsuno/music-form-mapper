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
   * @returns {Promise<Float32Array|null>} - The raw audio samples for waveform rendering, or null on failure
   */
  async loadAudio(arrayBuffer) {
    console.log('AudioEngine.loadAudio called, buffer size:', arrayBuffer?.byteLength);

    await this.init();
    console.log('AudioContext initialized, state:', this.audioContext.state);

    // Stop any currently playing audio
    this.stop();

    // Step 1: Create the Blob for playback FIRST.
    // The Blob constructor copies the data into its own internal storage,
    // so after this line, the Blob owns its own copy and arrayBuffer is still valid.
    const blob = new Blob([arrayBuffer], { type: 'audio/mpeg' });
    this.blobUrl = URL.createObjectURL(blob);
    console.log('Blob URL created:', this.blobUrl);

    // Step 2: Set up HTML5 Audio element for playback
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

    // Store the audio element for playback
    this.audioElement = tempAudio;
    this.pauseTime = 0;

    // Step 3: Try to extract raw PCM samples for the waveform overlay.
    // We use pure-JavaScript parsers here instead of decodeAudioData().
    // Reason: decodeAudioData() runs native (C++) code inside Electron's audio
    // decoder and can cause a hard process crash on certain files — a crash that
    // bypasses JavaScript try/catch and kills the whole app.
    //
    // Both parsers are 100% JavaScript, so they can never crash the process.
    // For MP3 / AAC and other compressed formats they return null, and the
    // waveform area will display a placeholder instead.

    // Try WAV first (most common on Windows / cross-platform)
    let samples = this.parseWavSamples(arrayBuffer);
    if (samples) {
      console.log('WAV samples extracted, length:', samples.length);
    } else {
      // Try AIFF (common on Mac — Logic Pro, GarageBand, and Pro Tools export AIFF)
      samples = this.parseAiffSamples(arrayBuffer);
      if (samples) {
        console.log('AIFF samples extracted, length:', samples.length);
      } else {
        console.log('Not a WAV or AIFF file — waveform will show a placeholder.');
      }
    }
    return samples;
  }

  /**
   * Parse a WAV file's raw PCM samples — pure JavaScript, no native decoding.
   * Returns a Float32Array of mono samples (values between -1 and +1),
   * or null if the data is not a supported WAV file.
   *
   * Supported: PCM 8-bit, 16-bit, 24-bit, 32-bit, and 32-bit float WAV files.
   * Not supported: compressed WAV variants (GSM, μ-law, etc.) or non-WAV files.
   *
   * @param {ArrayBuffer} arrayBuffer
   * @returns {Float32Array|null}
   */
  parseWavSamples(arrayBuffer) {
    try {
      const view = new DataView(arrayBuffer);

      // --- Check the RIFF/WAVE header ---
      const riff = String.fromCharCode(view.getUint8(0), view.getUint8(1), view.getUint8(2), view.getUint8(3));
      const wave = String.fromCharCode(view.getUint8(8), view.getUint8(9), view.getUint8(10), view.getUint8(11));
      if (riff !== 'RIFF' || wave !== 'WAVE') return null; // Not a WAV file

      // --- Walk the chunks to find 'fmt ' and 'data' ---
      let fmtOffset = -1;
      let dataOffset = -1;
      let dataSize   = 0;
      let offset = 12; // Start after the 12-byte RIFF header

      while (offset + 8 <= arrayBuffer.byteLength) {
        const id   = String.fromCharCode(view.getUint8(offset), view.getUint8(offset+1), view.getUint8(offset+2), view.getUint8(offset+3));
        const size = view.getUint32(offset + 4, true); // little-endian

        if (id === 'fmt ') {
          fmtOffset = offset + 8; // payload starts here
        } else if (id === 'data') {
          dataOffset = offset + 8;
          dataSize   = size;
        }

        offset += 8 + size + (size % 2); // chunks are padded to even byte boundaries
        if (fmtOffset !== -1 && dataOffset !== -1) break;
      }

      if (fmtOffset === -1 || dataOffset === -1) return null; // Couldn't find required chunks

      // --- Parse the fmt chunk ---
      const audioFormat = view.getUint16(fmtOffset,     true); // 1=PCM, 3=IEEE float
      const numChannels = view.getUint16(fmtOffset + 2, true);
      // sampleRate     = view.getUint32(fmtOffset + 4, true); // not needed here
      const bitsPerSample = view.getUint16(fmtOffset + 14, true);

      // Only handle standard PCM (format 1) and 32-bit float (format 3)
      if (audioFormat !== 1 && audioFormat !== 3) return null;

      const bytesPerSample = bitsPerSample / 8;
      const totalSamples   = Math.floor(dataSize / (bytesPerSample * numChannels));

      // --- Extract samples (mix down to mono) ---
      const mono = new Float32Array(totalSamples);

      for (let i = 0; i < totalSamples; i++) {
        let sum = 0;

        for (let ch = 0; ch < numChannels; ch++) {
          const bytePos = dataOffset + (i * numChannels + ch) * bytesPerSample;

          if (audioFormat === 3 && bitsPerSample === 32) {
            // 32-bit float — already in -1..+1 range
            sum += view.getFloat32(bytePos, true);
          } else if (bitsPerSample === 8) {
            // 8-bit unsigned PCM: 0–255, centre at 128
            sum += (view.getUint8(bytePos) - 128) / 128;
          } else if (bitsPerSample === 16) {
            // 16-bit signed PCM
            sum += view.getInt16(bytePos, true) / 32768;
          } else if (bitsPerSample === 24) {
            // 24-bit signed PCM (no native Int24, so read 3 bytes manually)
            let val = view.getUint8(bytePos) | (view.getUint8(bytePos+1) << 8) | (view.getUint8(bytePos+2) << 16);
            if (val & 0x800000) val |= 0xFF000000; // sign-extend
            sum += val / 8388608;
          } else if (bitsPerSample === 32 && audioFormat === 1) {
            // 32-bit signed integer PCM
            sum += view.getInt32(bytePos, true) / 2147483648;
          }
        }

        mono[i] = sum / numChannels; // Average the channels to mono
      }

      return mono;
    } catch (e) {
      console.warn('WAV parse error:', e);
      return null;
    }
  }

  /**
   * Parse an AIFF file's raw PCM samples — pure JavaScript, no native decoding.
   * Returns a Float32Array of mono samples (values between -1 and +1),
   * or null if the data is not a supported AIFF file.
   *
   * AIFF uses big-endian byte order (opposite of WAV).
   * Supported: PCM 8-bit, 16-bit, 24-bit, 32-bit uncompressed AIFF.
   * Not supported: AIFF-C compressed variants (gsm, alaw, ulaw, etc.).
   *
   * @param {ArrayBuffer} arrayBuffer
   * @returns {Float32Array|null}
   */
  parseAiffSamples(arrayBuffer) {
    try {
      const view = new DataView(arrayBuffer);

      // --- Check the FORM/AIFF header ---
      const form = String.fromCharCode(view.getUint8(0), view.getUint8(1), view.getUint8(2), view.getUint8(3));
      const aiff = String.fromCharCode(view.getUint8(8), view.getUint8(9), view.getUint8(10), view.getUint8(11));
      if (form !== 'FORM' || aiff !== 'AIFF') return null; // Not an AIFF file

      // --- Walk the chunks (AIFF uses big-endian sizes) ---
      let commOffset = -1;
      let ssndOffset = -1;
      let ssndSize   = 0;
      let offset = 12; // Start after the 12-byte FORM header

      while (offset + 8 <= arrayBuffer.byteLength) {
        const id   = String.fromCharCode(view.getUint8(offset), view.getUint8(offset+1), view.getUint8(offset+2), view.getUint8(offset+3));
        const size = view.getUint32(offset + 4, false); // big-endian!

        if (id === 'COMM') {
          commOffset = offset + 8; // payload starts here
        } else if (id === 'SSND') {
          ssndOffset = offset + 8;
          ssndSize   = size;
        }

        offset += 8 + size + (size % 2); // chunks padded to even byte boundaries
        if (commOffset !== -1 && ssndOffset !== -1) break;
      }

      if (commOffset === -1 || ssndOffset === -1) return null; // Required chunks missing

      // --- Parse the COMM chunk (all big-endian) ---
      const numChannels = view.getInt16(commOffset,     false); // 2 bytes
      // numSampleFrames = view.getUint32(commOffset + 2, false); // 4 bytes (not needed)
      const sampleSize  = view.getInt16(commOffset + 6, false); // 2 bytes = bits per sample
      // sampleRate is a 10-byte 80-bit IEEE extended float at commOffset + 8 — we skip it

      // Only handle standard integer PCM bit depths
      if (sampleSize !== 8 && sampleSize !== 16 && sampleSize !== 24 && sampleSize !== 32) return null;

      const bytesPerSample = sampleSize / 8;

      // --- Parse the SSND chunk ---
      // SSND has an 8-byte header (4-byte offset + 4-byte blockSize) before the sample data
      const dataOffset   = ssndOffset + 8;
      const dataSize     = ssndSize   - 8;
      const totalSamples = Math.floor(dataSize / (bytesPerSample * numChannels));

      // --- Extract samples (mix down to mono, big-endian byte order) ---
      const mono = new Float32Array(totalSamples);

      for (let i = 0; i < totalSamples; i++) {
        let sum = 0;

        for (let ch = 0; ch < numChannels; ch++) {
          const bytePos = dataOffset + (i * numChannels + ch) * bytesPerSample;

          if (sampleSize === 8) {
            // 8-bit signed PCM (AIFF is signed, unlike WAV's unsigned 8-bit)
            sum += view.getInt8(bytePos) / 128;
          } else if (sampleSize === 16) {
            // 16-bit signed big-endian PCM
            sum += view.getInt16(bytePos, false) / 32768;
          } else if (sampleSize === 24) {
            // 24-bit signed big-endian PCM (read 3 bytes manually)
            let val = (view.getUint8(bytePos) << 16) | (view.getUint8(bytePos+1) << 8) | view.getUint8(bytePos+2);
            if (val & 0x800000) val |= 0xFF000000; // sign-extend to 32-bit
            sum += val / 8388608;
          } else if (sampleSize === 32) {
            // 32-bit signed big-endian PCM
            sum += view.getInt32(bytePos, false) / 2147483648;
          }
        }

        mono[i] = sum / numChannels; // Average channels to mono
      }

      return mono;
    } catch (e) {
      console.warn('AIFF parse error:', e);
      return null;
    }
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
