import { WeaponId } from './gameData';

type SfxKey = 'booyah' | 'fire' | 'reload' | 'terrorist_win' | 'walking';

const SFX_URLS: Record<SfxKey, string> = {
  booyah: '/assets/audio/sfx_booyah.mp3',
  fire: '/assets/audio/sfx_fire.mp3',
  reload: '/assets/audio/sfx_reload.mp3',
  terrorist_win: '/assets/audio/sfx_terrorist_win.mp3',
  walking: '/assets/audio/sfx_walking.mp3',
};

class AudioManager {
  private ctx: AudioContext | null = null;
  private buffers: Partial<Record<SfxKey, AudioBuffer>> = {};
  private loading = false;
  private walkSource: AudioBufferSourceNode | null = null;
  private walkGain: GainNode | null = null;
  private muted = false;

  public unlock(): void {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    if (!this.loading && this.ctx) {
      this.loading = true;
      void this.preloadAll();
    }
  }

  private async preloadAll(): Promise<void> {
    if (!this.ctx) return;
    const entries = Object.entries(SFX_URLS) as [SfxKey, string][];
    await Promise.all(
      entries.map(async ([key, url]) => {
        try {
          const res = await fetch(url);
          if (!res.ok) return;
          const arr = await res.arrayBuffer();
          if (this.ctx) {
            this.buffers[key] = await this.ctx.decodeAudioData(arr);
          }
        } catch {
          // Fallback synth handles missing/failed audio decoding gracefully
        }
      })
    );
  }

  public setMuted(m: boolean): void {
    this.muted = m;
    if (m) this.stopWalking();
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public playFire(weaponId: WeaponId, volume = 0.55): void {
    if (this.muted) return;
    this.unlock();
    let pitch = 0.97 + Math.random() * 0.08;
    if (weaponId === 'm1887') pitch = 0.84 + Math.random() * 0.06;
    else if (weaponId === 'awm') pitch = 0.75 + Math.random() * 0.05;
    else if (weaponId === 'ump') pitch = 1.12 + Math.random() * 0.08;

    if (this.playBuffer('fire', volume, pitch, 0.01)) return;
    this.playSynthShot(pitch, volume * 0.5);
  }

  public playReload(): void {
    if (this.muted) return;
    this.unlock();
    this.playBuffer('reload', 0.5, 1.0, 0.22);
  }

  public playBooyah(): void {
    if (this.muted) return;
    this.unlock();
    this.playBuffer('booyah', 0.75, 1.0, 0.05);
  }

  public playEliminated(): void {
    if (this.muted) return;
    this.unlock();
    this.playBuffer('terrorist_win', 0.7, 1.0, 0.02);
  }

  public updateWalking(active: boolean, speed: number, crouching: boolean, dashBoost: boolean): void {
    if (this.muted || !active || !this.ctx || !this.buffers.walking) {
      this.stopWalking();
      return;
    }

    let rate = 1.02;
    let vol = 0.32;
    if (crouching) {
      rate = 0.8;
      vol = 0.16;
    } else if (speed > 6.4) {
      rate = dashBoost ? 1.44 : 1.28;
      vol = 0.42;
    }

    if (!this.walkSource) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.buffers.walking;
      src.loop = true;
      src.loopStart = 0.29;
      src.loopEnd = Math.min(4.32, this.buffers.walking.duration);
      src.playbackRate.value = rate;

      const gain = this.ctx.createGain();
      gain.gain.value = vol;
      src.connect(gain).connect(this.ctx.destination);
      src.start(0, 0.29);
      this.walkSource = src;
      this.walkGain = gain;
    } else {
      this.walkSource.playbackRate.setTargetAtTime(rate, this.ctx.currentTime, 0.05);
      if (this.walkGain) {
        this.walkGain.gain.setTargetAtTime(vol, this.ctx.currentTime, 0.05);
      }
    }
  }

  public stopWalking(): void {
    if (this.walkSource) {
      try {
        this.walkSource.stop();
        this.walkSource.disconnect();
      } catch {
        // already stopped
      }
      this.walkSource = null;
    }
    if (this.walkGain) {
      try {
        this.walkGain.disconnect();
      } catch {
        // ignore
      }
      this.walkGain = null;
    }
  }

  private activeFireVoices = 0;

  private playBuffer(key: SfxKey, volume: number, pitch: number, offsetSec: number): boolean {
    if (!this.ctx || this.ctx.state !== 'running') return false;
    const buf = this.buffers[key];
    if (!buf) return false;
    if (key === 'fire' && this.activeFireVoices >= 5) return true;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = pitch;
    const gain = this.ctx.createGain();
    gain.gain.value = volume;
    src.connect(gain).connect(this.ctx.destination);
    if (key === 'fire') this.activeFireVoices++;
    src.onended = () => {
      if (key === 'fire') this.activeFireVoices = Math.max(0, this.activeFireVoices - 1);
      try {
        src.disconnect();
        gain.disconnect();
      } catch {
        // already disconnected
      }
    };
    src.start(0, Math.min(offsetSec, Math.max(0, buf.duration - 0.05)));
    return true;
  }

  private playSynthShot(pitch: number, volume: number): void {
    if (!this.ctx || this.ctx.state !== 'running') return;
    if (this.activeFireVoices >= 4) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(190 * pitch, t);
    osc.frequency.exponentialRampToValueAtTime(42, t + 0.11);
    gain.gain.setValueAtTime(volume, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
    osc.connect(gain).connect(this.ctx.destination);
    this.activeFireVoices++;
    osc.onended = () => {
      this.activeFireVoices = Math.max(0, this.activeFireVoices - 1);
      try {
        osc.disconnect();
        gain.disconnect();
      } catch {
        // already disconnected
      }
    };
    osc.start(t);
    osc.stop(t + 0.12);
  }
}

export const audioManager = new AudioManager();
