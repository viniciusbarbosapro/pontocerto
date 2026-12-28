import type { AlarmTone } from '../types/work';

let sharedAudioContext: AudioContext | null = null;
let activeNodes: Array<{ stop: () => void; disconnect: () => void }> = [];

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioContext) {
    sharedAudioContext = new AudioCtx();
  }
  return sharedAudioContext;
}

export async function unlockAudio(): Promise<boolean> {
  try {
    const ctx = getAudioContext();
    if (!ctx) return false;
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }
    return ctx.state === 'running';
  } catch {
    return false;
  }
}

export function stopAlarmSound(): void {
  for (const node of activeNodes) {
    try {
      node.stop();
    } catch {
      // Oscillator may already have stopped
    }
    try {
      node.disconnect();
    } catch {
      // Ignore disconnect errors
    }
  }
  activeNodes = [];
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      navigator.vibrate(0);
    } catch {
      // Ignore vibration errors
    }
  }
}

/**
 * Generates loud, punchy, unmistakable alert sounds using a dynamics compressor
 * and mid-high presence frequencies (1–3.5 kHz) engineered to cut through music
 * and background noise. Works 100% offline.
 */
export async function playAlarmSound(tone: AlarmTone = 'alarm', volume = 1.0): Promise<void> {
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }
  } catch {
    return;
  }

  stopAlarmSound();

  const safeVolume = Math.max(0.1, Math.min(1, volume));
  const now = ctx.currentTime;

  // Trigger haptic alert pattern on mobile devices
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      navigator.vibrate([450, 150, 450, 150, 600]);
    } catch {
      // Ignore unsupported vibrate errors
    }
  }

  // Dynamics compressor boosts perceived loudness without harsh digital clipping
  const compressor = ctx.createDynamicsCompressor();
  compressor.threshold.setValueAtTime(-14, now);
  compressor.knee.setValueAtTime(10, now);
  compressor.ratio.setValueAtTime(12, now);
  compressor.attack.setValueAtTime(0.003, now);
  compressor.release.setValueAtTime(0.12, now);

  const masterGain = ctx.createGain();
  masterGain.gain.setValueAtTime(Math.min(1.65, 1.45 * safeVolume), now);

  compressor.connect(masterGain);
  masterGain.connect(ctx.destination);

  const scheduleTone = (
    frequency: number,
    startOffset: number,
    duration: number,
    type: OscillatorType,
    peakGain: number
  ) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(frequency, now + startOffset);

    const startTime = now + startOffset;
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(peakGain, startTime + 0.012);
    gain.gain.setValueAtTime(peakGain, Math.max(startTime + 0.015, startTime + duration - 0.03));
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    osc.connect(gain);
    gain.connect(compressor);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.04);

    activeNodes.push({
      stop: () => osc.stop(),
      disconnect: () => {
        osc.disconnect();
        gain.disconnect();
      },
    });
  };

  if (tone === 'alarm') {
    // Urgent alternating alarm bursts (2.8 seconds, cuts right through music)
    const bursts = 4;
    for (let b = 0; b < bursts; b++) {
      const base = b * 0.72;
      // Double sharp high-presence alternating siren pulses
      scheduleTone(1980, base + 0.0, 0.14, 'sawtooth', 0.55);
      scheduleTone(990, base + 0.0, 0.14, 'square', 0.32);

      scheduleTone(2640, base + 0.16, 0.14, 'sawtooth', 0.55);
      scheduleTone(1320, base + 0.16, 0.14, 'square', 0.32);

      scheduleTone(1980, base + 0.32, 0.14, 'sawtooth', 0.55);
      scheduleTone(990, base + 0.32, 0.14, 'square', 0.32);

      scheduleTone(2640, base + 0.48, 0.18, 'sawtooth', 0.58);
      scheduleTone(1320, base + 0.48, 0.18, 'square', 0.34);
    }
  } else if (tone === 'bell') {
    // Loud rapid metallic school/desk bell ring (2.4 seconds)
    for (let ring = 0; ring < 2; ring++) {
      const base = ring * 1.15;
      const strikes = 11;
      for (let i = 0; i < strikes; i++) {
        const offset = base + i * 0.085;
        scheduleTone(1480, offset, 0.08, 'triangle', 0.75);
        scheduleTone(2960, offset, 0.075, 'square', 0.34);
        scheduleTone(4440, offset, 0.06, 'sine', 0.25);
      }
    }
  } else if (tone === 'beep') {
    // Forceful high-frequency triple-beep digital alarm (2.6 seconds)
    for (let group = 0; group < 3; group++) {
      const base = group * 0.88;
      for (let i = 0; i < 3; i++) {
        const offset = base + i * 0.21;
        scheduleTone(2200, offset, 0.15, 'square', 0.52);
        scheduleTone(1100, offset, 0.15, 'sawtooth', 0.35);
      }
    }
  } else {
    // Louder, higher-octave resonant alert chime played twice (2.7 seconds)
    for (let pass = 0; pass < 2; pass++) {
      const base = pass * 1.35;
      scheduleTone(1046.5, base + 0.0, 0.42, 'triangle', 0.75);
      scheduleTone(2093.0, base + 0.0, 0.32, 'sine', 0.38);

      scheduleTone(1318.5, base + 0.22, 0.42, 'triangle', 0.75);
      scheduleTone(2637.0, base + 0.22, 0.32, 'sine', 0.38);

      scheduleTone(1568.0, base + 0.44, 0.45, 'triangle', 0.78);
      scheduleTone(3136.0, base + 0.44, 0.35, 'sine', 0.4);

      scheduleTone(2093.0, base + 0.68, 0.65, 'triangle', 0.82);
      scheduleTone(1046.5, base + 0.68, 0.65, 'sine', 0.45);
    }
  }
}

export async function requestNotificationPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  if (Notification.permission === 'granted') return 'granted';
  try {
    return await Notification.requestPermission();
  } catch {
    return 'denied';
  }
}

export function showBrowserNotification(title: string, body: string): void {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;
  try {
    new Notification(title, {
      body,
      icon: '/pwa-192x192.png',
      tag: 'pontocerto-alarm',
      requireInteraction: true,
    });
  } catch {
    // Some mobile browsers require ServiceWorkerRegistration.showNotification
  }
}
