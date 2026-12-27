/**
 * Cross-browser Fullscreen API helper (standard + WebKit prefix fallback).
 */

interface FullscreenDocument extends Document {
  webkitFullscreenEnabled?: boolean;
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
}

interface FullscreenElement extends HTMLElement {
  webkitRequestFullscreen?: () => Promise<void> | void;
}

export function isFullscreenSupported(): boolean {
  if (typeof document === 'undefined') return false;
  const doc = document as FullscreenDocument;
  const el = document.documentElement as FullscreenElement;
  if (doc.fullscreenEnabled === false && !doc.webkitFullscreenEnabled) return false;
  return Boolean(
    typeof el.requestFullscreen === 'function' ||
      typeof el.webkitRequestFullscreen === 'function'
  );
}

export function isFullscreen(): boolean {
  if (typeof document === 'undefined') return false;
  const doc = document as FullscreenDocument;
  return Boolean(doc.fullscreenElement || doc.webkitFullscreenElement);
}

export type FullscreenToggleResult = 'entered' | 'exited' | 'unsupported';

export async function toggleFullscreen(): Promise<FullscreenToggleResult> {
  if (typeof document === 'undefined') return 'unsupported';
  const doc = document as FullscreenDocument;
  const el = document.documentElement as FullscreenElement;
  try {
    if (isFullscreen()) {
      if (typeof doc.exitFullscreen === 'function') {
        await doc.exitFullscreen();
      } else if (typeof doc.webkitExitFullscreen === 'function') {
        await doc.webkitExitFullscreen();
      }
      return 'exited';
    }
    if (typeof el.requestFullscreen === 'function') {
      await el.requestFullscreen({ navigationUI: 'hide' }).catch(() => el.requestFullscreen());
      return isFullscreen() ? 'entered' : 'unsupported';
    }
    if (typeof el.webkitRequestFullscreen === 'function') {
      await el.webkitRequestFullscreen();
      return isFullscreen() ? 'entered' : 'unsupported';
    }
    return 'unsupported';
  } catch {
    return isFullscreen() ? 'entered' : 'unsupported';
  }
}

export function onFullscreenChange(cb: () => void): () => void {
  if (typeof document === 'undefined') return () => {};
  document.addEventListener('fullscreenchange', cb);
  document.addEventListener('webkitfullscreenchange', cb);
  return () => {
    document.removeEventListener('fullscreenchange', cb);
    document.removeEventListener('webkitfullscreenchange', cb);
  };
}
