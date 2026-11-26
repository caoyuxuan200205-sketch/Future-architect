import { safeStorage } from "../../lib/safeStorage";
const AUDIO_MUTED_STORAGE_KEY = "arch-sim-audio-muted-v1";

type AudioSettingsListener = () => void;

function readStoredMutedState(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return safeStorage.getItem(AUDIO_MUTED_STORAGE_KEY) === "true";
  } catch {
    return false;
  }
}

class AudioSettings {
  private muted = readStoredMutedState();
  private readonly listeners = new Set<AudioSettingsListener>();
  private readonly audioElements = new Set<HTMLAudioElement>();

  public getMuted = (): boolean => this.muted;

  public subscribe = (listener: AudioSettingsListener): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  public setMuted(muted: boolean) {
    if (this.muted === muted) return;
    this.muted = muted;

    try {
      safeStorage.setItem(AUDIO_MUTED_STORAGE_KEY, String(muted));
    } catch {
      // 隐私模式或存储受限时，当前页面内的静音仍然有效。
    }

    this.audioElements.forEach((audio) => {
      audio.muted = muted;
    });
    this.listeners.forEach((listener) => listener());
  }

  public toggle() {
    this.setMuted(!this.muted);
  }

  /** 将任意原生 Audio 元素纳入同一个全局静音开关。 */
  public register(audio: HTMLAudioElement): () => void {
    this.audioElements.add(audio);
    audio.muted = this.muted;
    return () => this.unregister(audio);
  }

  public unregister(audio: HTMLAudioElement) {
    this.audioElements.delete(audio);
  }
}

export const audioSettings = new AudioSettings();
