// Micro frontends: other apps shown inside this one in an <iframe>.
//
// Each remote app runs and deploys on its own; this app only needs its URL.
// The apps talk through window.postMessage; every message carries `source`
// so each side can ignore messages that are not meant for it.

export type WaveformMode = 'fdsn' | 'local';

export interface WaveformViewerMessage {
  source: 'waveform-viewer';
  type: 'mode-changed';
  mode: WaveformMode;
}

export interface HostMessage {
  source: 'station-quality';
  type: 'set-mode';
  mode: WaveformMode;
}

// Full URL of the waveform viewer, including its base path, for example
// http://localhost:5174/interactive-seismogram-viewer
export const WAVEFORM_VIEWER_URL = (
  import.meta.env.VITE_WAVEFORM_VIEWER_URL || ''
).replace(/\/+$/, '');

function originOf(url: string): string {
  try {
    return url ? new URL(url).origin : '';
  } catch {
    return '';
  }
}

export const WAVEFORM_VIEWER_ORIGIN = originOf(WAVEFORM_VIEWER_URL);

export function toWaveformMode(value: string | null | undefined): WaveformMode {
  return value === 'local' ? 'local' : 'fdsn';
}
