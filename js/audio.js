// =========================================================
// WEB AUDIO API: 2-MOOD BGM (AMBIENT / FOCUS) & KIT-MATCHED SFX
// =========================================================

const AudioCore = (() => {
  let ctx = null;
  let bgmGain = null;
  let bgmTimer = null;
  let currentMood = "ambient"; // 'ambient' (hampa/santai) | 'focus' (santai fokus)
  let stepIdx = 0;
  let unlocked = false;

  function ensureCtx() {
    if (!ctx && (window.AudioContext || window.webkitAudioContext)) {
      const AC = window.AudioContext || window.webkitAudioContext;
      ctx = new AC();
      bgmGain = ctx.createGain();
      bgmGain.gain.setValueAtTime(state.soundMuted ? 0 : 0.52, ctx.currentTime);
      bgmGain.connect(ctx.destination);
    }
    if (ctx && ctx.state === "suspended") {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function playBgmNote(freq, dur, type, vol, cutoff = 1100, attack = 0.08) {
    const c = ensureCtx();
    if (!c || !bgmGain || state.soundMuted) return;

    const now = c.currentTime;
    const osc = c.createOscillator();
    const filter = c.createBiquadFilter();
    const g = c.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);

    filter.type = "lowpass";
    filter.frequency.setValueAtTime(cutoff, now);

    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(vol, now + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    osc.connect(filter);
    filter.connect(g);
    g.connect(bgmGain);

    osc.start(now);
    osc.stop(now + dur + 0.05);
  }

  // Chord & arpeggio progressions
  const AMBIENT_CHORDS = [
    [220.0, 261.63, 329.63, 392.0], // Am7
    [174.61, 220.0, 261.63, 329.63], // Fmaj7
    [130.81, 196.0, 246.94, 329.63], // Cmaj7
    [164.81, 196.0, 246.94, 293.66], // Em7
  ];

  const FOCUS_PATTERN = [
    { bass: 146.83, arp: [293.66, 349.23, 440.0, 523.25] }, // Dm7
    { bass: 116.54, arp: [233.08, 293.66, 349.23, 440.0] }, // Bbmaj7
    { bass: 130.81, arp: [261.63, 329.63, 392.0, 493.88] }, // Cmaj7
    { bass: 110.0, arp: [220.0, 261.63, 329.63, 392.0] },   // Am7
  ];

  function tickBgm() {
    if (state.soundMuted) return;
    if (currentMood === "ambient") {
      const chord = AMBIENT_CHORDS[stepIdx % AMBIENT_CHORDS.length];
      chord.forEach((f) => playBgmNote(f, 3.6, "sine", 0.11, 880, 0.7));
      const chime = chord[Math.floor(Math.random() * chord.length)] * 2;
      setTimeout(() => {
        if (currentMood === "ambient" && !state.soundMuted) {
          playBgmNote(chime, 1.8, "triangle", 0.055, 1450, 0.12);
        }
      }, 1100);
      stepIdx++;
    } else {
      const bar = Math.floor(stepIdx / 4) % FOCUS_PATTERN.length;
      const beat = stepIdx % 4;
      const pat = FOCUS_PATTERN[bar];
      if (beat === 0 || beat === 2) {
        playBgmNote(pat.bass, 0.75, "triangle", 0.145, 620, 0.03);
      }
      const note = pat.arp[beat];
      playBgmNote(note, 0.55, "sine", 0.1, 1550, 0.02);
      if (beat === 3) {
        playBgmNote(pat.arp[1] * 2, 0.35, "sine", 0.06, 1750, 0.02);
      }
      stepIdx++;
    }
  }

  function startLoop() {
    if (bgmTimer) clearInterval(bgmTimer);
    if (!unlocked || state.soundMuted) return;
    tickBgm();
    const interval = currentMood === "ambient" ? 3200 : 540;
    bgmTimer = setInterval(tickBgm, interval);
  }

  function setMood(mood) {
    if (currentMood === mood && bgmTimer) return;
    currentMood = mood;
    stepIdx = 0;
    if (unlocked && !state.soundMuted) {
      startLoop();
    }
  }

  function unlock() {
    ensureCtx();
    if (ctx && ctx.state === "running") {
      unlocked = true;
      if (!state.soundMuted && !bgmTimer) {
        startLoop();
      }
    } else if (ctx && ctx.state === "suspended") {
      ctx
        .resume()
        .then(() => {
          unlocked = true;
          if (!state.soundMuted && !bgmTimer) {
            startLoop();
          }
        })
        .catch(() => {});
    }
  }

  function setMuted(muted) {
    ensureCtx();
    if (bgmGain && ctx) {
      bgmGain.gain.setTargetAtTime(muted ? 0 : 0.52, ctx.currentTime, 0.08);
    }
    if (muted) {
      if (bgmTimer) {
        clearInterval(bgmTimer);
        bgmTimer = null;
      }
    } else if (unlocked || (ctx && ctx.state === "running")) {
      unlocked = true;
      startLoop();
    }
  }

  return { ensureCtx, setMood, unlock, setMuted, isUnlocked: () => unlocked };
})();

if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
  const tryUnlockAudio = () => {
    if (!AudioCore.isUnlocked()) AudioCore.unlock();
  };
  window.addEventListener("pointerdown", tryUnlockAudio);
  window.addEventListener("keydown", tryUnlockAudio);
  window.addEventListener("input", tryUnlockAudio);
}

const SFX = (() => {
  function tone(freq, dur = 0.08, type = "sine", vol = 0.06, slideTo = null, delayMs = 0) {
    if (state.soundMuted) return;
    const c = AudioCore.ensureCtx();
    if (!c) return;
    const start = c.currentTime + delayMs / 1000;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (slideTo) {
      osc.frequency.exponentialRampToValueAtTime(slideTo, start + dur);
    }
    const boostedVol = Math.min(0.38, vol * 2.6);
    gain.gain.setValueAtTime(boostedVol, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + dur);
    osc.connect(gain);
    gain.connect(c.destination);
    osc.start(start);
    osc.stop(start + dur + 0.02);
  }

  return {
    click: () => tone(520, 0.05, "triangle", 0.05),
    swap: () => tone(360, 0.09, "sine", 0.06, 620),
    buy: () => {
      tone(523, 0.07, "triangle", 0.06);
      tone(659, 0.09, "triangle", 0.06, null, 60);
    },
    craft: () => {
      tone(440, 0.08, "sawtooth", 0.04);
      tone(660, 0.08, "triangle", 0.06, null, 70);
      tone(880, 0.14, "triangle", 0.07, null, 150);
    },
    overdrive: () => {
      tone(523, 0.08, "triangle", 0.06);
      tone(659, 0.08, "triangle", 0.06, null, 70);
      tone(784, 0.08, "triangle", 0.06, null, 140);
      tone(1046, 0.18, "sine", 0.07, null, 210);
    },
    // Kit-Matched Combat SFX:
    buff: () => {
      tone(540, 0.11, "sine", 0.05, 780);
      tone(810, 0.12, "triangle", 0.04, 980, 75);
    },
    shield: () => {
      tone(320, 0.1, "sine", 0.055, 520);
      tone(640, 0.15, "triangle", 0.045, 720, 55);
    },
    bite: () => {
      tone(280, 0.07, "sawtooth", 0.06, 110);
      tone(340, 0.08, "square", 0.04, 130, 65);
    },
    trigger: () => {
      tone(480, 0.07, "triangle", 0.05, 920);
      tone(980, 0.08, "sine", 0.045, 620, 65);
    },
    finisher: () => {
      tone(240, 0.12, "sine", 0.06, 520);
      tone(190, 0.16, "sawtooth", 0.065, 70, 95);
    },
    plasma: () => {
      tone(820, 0.12, "sawtooth", 0.05, 210);
      tone(640, 0.1, "sine", 0.04, 300, 40);
    },
    aoeEpic: () => {
      tone(261.63, 0.22, "sawtooth", 0.045, 523.25);
      tone(392.0, 0.24, "triangle", 0.055, 784.0, 50);
      tone(140, 0.25, "sine", 0.07, 65, 110);
    },
    enemyHit: () => {
      tone(160, 0.1, "sawtooth", 0.055, 65);
      tone(120, 0.08, "square", 0.035, 55, 45);
    },
    jam: () => tone(160, 0.14, "square", 0.04, 110),
    hit: () => tone(190, 0.09, "sawtooth", 0.055, 80),
    readyPing: () => {
      tone(784, 0.08, "triangle", 0.05);
      tone(1046, 0.14, "sine", 0.055, null, 90);
    },
    victory: () => {
      [523, 659, 784, 1046].forEach((f, i) =>
        tone(f, 0.14, "triangle", 0.07, null, i * 95),
      );
    },
  };
})();

function toggleMute() {
  state.soundMuted = !state.soundMuted;
  AudioCore.setMuted(state.soundMuted);
  document.querySelectorAll(".mute-toggle-btn").forEach((btn) => {
    btn.innerText = state.soundMuted ? "🔇" : "🔊";
  });
}
