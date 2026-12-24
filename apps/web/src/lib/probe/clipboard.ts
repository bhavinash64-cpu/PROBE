'use client';

/**
 * Reliable cross-surface clipboard write helper:
 * 1. Native Electron IPC clipboard (Probe Desktop — immune to focus/permission quirks)
 * 2. Browser async Clipboard API
 * 3. Synchronous hidden-textarea fallback for restricted webviews
 */
export async function copyTextReliable(text: string): Promise<boolean> {
  if (!text) return false;

  try {
    if (typeof window !== 'undefined' && window.probeDesktop?.writeClipboard) {
      await window.probeDesktop.writeClipboard(text);
      return true;
    }
  } catch {
    // Fall through to browser clipboard APIs
  }

  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to execCommand fallback
  }

  try {
    if (typeof document !== 'undefined') {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', 'true');
      ta.style.position = 'fixed';
      ta.style.top = '-9999px';
      ta.style.left = '-9999px';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    }
  } catch {
    return false;
  }

  return false;
}
