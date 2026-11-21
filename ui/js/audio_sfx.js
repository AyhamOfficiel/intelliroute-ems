/**
 * audio_sfx.js — Zero-Asset Synthesized Cyberpunk Web Audio SFX
 * Unlocked cleanly on first user interaction; includes mute toggle.
 */
(function (root) {
  "use strict";
  root.IntelliRoute = root.IntelliRoute || {};

  let ctx = null;
  let muted = false;

  function ensureCtx() {
    if (muted) return null;
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
    }
    if (ctx.state === "suspended") {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function playTone(freq, freqEnd, dur, type, vol) {
    const ac = ensureCtx();
    if (!ac) return;
    const now = ac.currentTime;
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = type || "sawtooth";
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), now + dur);
    gain.gain.setValueAtTime(vol || 0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(gain);
    gain.connect(ac.destination);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  function playNoise(dur, filterFreq, vol) {
    const ac = ensureCtx();
    if (!ac) return;
    const bufSize = Math.floor(ac.sampleRate * dur);
    const buf = ac.createBuffer(1, bufSize, ac.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < bufSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufSize * 0.4));
    }
    const src = ac.createBufferSource();
    src.buffer = buf;
    const flt = ac.createBiquadFilter();
    flt.type = "lowpass";
    flt.frequency.value = filterFreq || 650;
    const gain = ac.createGain();
    gain.gain.value = vol || 0.14;
    src.connect(flt);
    flt.connect(gain);
    gain.connect(ac.destination);
    src.start();
  }

  root.IntelliRoute.AudioSFX = {
    isMuted() { return muted; },
    toggleMute() { muted = !muted; return muted; },
    playObstacle(type) {
      if (type === "flood") {
        playNoise(0.28, 900, 0.12);
        playTone(260, 140, 0.22, "sine", 0.06);
      } else if (type === "barricade") {
        playTone(420, 220, 0.10, "square", 0.06);
        playTone(300, 160, 0.14, "triangle", 0.06);
      } else if (type === "collapse") {
        playNoise(0.40, 320, 0.20);
        playTone(110, 42, 0.35, "sawtooth", 0.10);
      } else {
        // flaming crash
        playNoise(0.32, 520, 0.16);
        playTone(180, 65, 0.26, "sawtooth", 0.08);
      }
    },
    playClear() {
      playTone(340, 620, 0.12, "triangle", 0.06);
    },
    playReroute() {
      playTone(540, 880, 0.09, "square", 0.045);
      setTimeout(() => playTone(720, 1080, 0.11, "triangle", 0.04), 75);
    },
    playSelectUnit() {
      playTone(480, 760, 0.08, "sine", 0.055);
    },
    playZoomOut() {
      playTone(640, 320, 0.12, "sine", 0.05);
    }
  };
})(window);
