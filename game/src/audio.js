// Synthesized sound only: every effect is an oscillator or filtered noise built in WebAudio,
// so the game ships no audio files and needs no network. The context starts on the first user
// gesture (browsers refuse audio before one); until then every call is a silent no-op.

export function createAudio() {
  let context = null;
  let master = null;
  let thrustNodes = null;
  let muted = false;

  function ensure() {
    if (context) return true;
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return false;
      context = new AudioContext();
      master = context.createGain();
      master.gain.value = 0.22;
      master.connect(context.destination);
      return true;
    } catch {
      return false;
    }
  }

  /** Call from any user gesture: unlocks audio and resumes a suspended context. */
  function unlock() {
    if (ensure() && context.state === 'suspended') context.resume().catch(() => {});
  }

  function tone(freq, seconds, type, volume, slideTo) {
    if (!ensure() || muted) return;
    const now = context.currentTime;
    const osc = context.createOscillator();
    const gain = context.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), now + seconds);
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + seconds);
    osc.connect(gain);
    gain.connect(master);
    osc.start(now);
    osc.stop(now + seconds + 0.02);
  }

  function noise(seconds, volume, filterFreq) {
    if (!ensure() || muted) return;
    const now = context.currentTime;
    const length = Math.max(1, Math.floor(context.sampleRate * seconds));
    const buffer = context.createBuffer(1, length, context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
    const source = context.createBufferSource();
    source.buffer = buffer;
    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = filterFreq;
    const gain = context.createGain();
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + seconds);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    source.start(now);
  }

  return {
    unlock,
    toggleMute() {
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : 0.22;
      if (thrustNodes) this.setThrust(false);
      return muted;
    },
    isMuted() {
      return muted;
    },
    /** The engine hum while thrusting: a low sawtooth plus filtered noise, held until stopped. */
    setThrust(on) {
      if (!ensure()) return;
      if (on && !thrustNodes) {
        const osc = context.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.value = 52;
        const filter = context.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = 320;
        const gain = context.createGain();
        gain.gain.value = muted ? 0 : 0.12;
        osc.connect(filter);
        filter.connect(gain);
        gain.connect(master);
        osc.start();
        thrustNodes = { osc, gain };
      } else if (!on && thrustNodes) {
        try { thrustNodes.osc.stop(); } catch { /* already stopped */ }
        thrustNodes.gain.disconnect();
        thrustNodes = null;
      }
    },
    blip() { tone(880, 0.09, 'sine', 0.25, 1320); },
    scanPing() { tone(1180, 0.35, 'sine', 0.2, 1760); },
    mineTick() { tone(340, 0.07, 'square', 0.12, 520); },
    coin() { tone(660, 0.1, 'sine', 0.22, 990); tone(990, 0.16, 'sine', 0.18, 1320); },
    hit() { noise(0.22, 0.5, 420); tone(90, 0.25, 'sine', 0.4, 45); },
    dock() { tone(523, 0.12, 'sine', 0.2); tone(659, 0.12, 'sine', 0.2); tone(784, 0.22, 'sine', 0.22); },
    victory() {
      [523, 659, 784, 1047].forEach((freq, i) => {
        setTimeout(() => tone(freq, 0.4, 'sine', 0.22), i * 140);
      });
    },
  };
}
