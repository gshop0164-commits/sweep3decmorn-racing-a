// Engine and drift sounds, synthesized live with WebAudio — no audio files.
// A low oscillator follows the car's speed, a filtered noise burst plays while
// drifting, and short blips mark the countdown, laps and pickups.

export function makeAudio() {
  return {
    ctx: null,
    engineOsc: null,
    engineGain: null,
    noiseSrc: null,
    noiseGain: null,
    muted: false,
  };
}

export function ensureAudio(audio) {
  if (audio.ctx) {
    if (audio.ctx.state === 'suspended') audio.ctx.resume();
    return;
  }
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    audio.ctx = new Ctx();
    audio.engineOsc = audio.ctx.createOscillator();
    audio.engineOsc.type = 'sawtooth';
    audio.engineOsc.frequency.value = 60;
    const filter = audio.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 900;
    audio.engineGain = audio.ctx.createGain();
    audio.engineGain.gain.value = 0.0;
    audio.engineOsc.connect(filter).connect(audio.engineGain).connect(audio.ctx.destination);
    audio.engineOsc.start();

    const len = audio.ctx.sampleRate * 1;
    const buffer = audio.ctx.createBuffer(1, len, audio.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    audio.noiseSrc = audio.ctx.createBufferSource();
    audio.noiseSrc.buffer = buffer;
    audio.noiseSrc.loop = true;
    const noiseFilter = audio.ctx.createBiquadFilter();
    noiseFilter.type = 'bandpass';
    noiseFilter.frequency.value = 1400;
    noiseFilter.Q.value = 0.8;
    audio.noiseGain = audio.ctx.createGain();
    audio.noiseGain.gain.value = 0;
    audio.noiseSrc.connect(noiseFilter).connect(audio.noiseGain).connect(audio.ctx.destination);
    audio.noiseSrc.start();
  } catch {
    audio.ctx = null;
  }
}

export function updateEngineSound(audio, speed, drifting, racing) {
  if (!audio.ctx || audio.muted) return;
  const t = audio.ctx.currentTime;
  const rpm = 55 + (speed / 760) * 190;
  audio.engineOsc.frequency.setTargetAtTime(rpm, t, 0.08);
  audio.engineGain.gain.setTargetAtTime(racing ? 0.045 + (speed / 760) * 0.05 : 0.0, t, 0.1);
  audio.noiseGain.gain.setTargetAtTime(drifting ? 0.09 : 0.0, t, 0.06);
}

export function playBlip(audio, freq, duration = 0.12, type = 'sine', volume = 0.12) {
  if (!audio.ctx || audio.muted) return;
  const osc = audio.ctx.createOscillator();
  const gain = audio.ctx.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(volume, audio.ctx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, audio.ctx.currentTime + duration);
  osc.connect(gain).connect(audio.ctx.destination);
  osc.start();
  osc.stop(audio.ctx.currentTime + duration);
}
