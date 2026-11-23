'use client';

import { useEffect } from 'react';

/**
 * ClientProtectionGuard
 * Site-wide ironclad protection against browser inspection, code copying, and DevTools extensions:
 * 1. Blocks Right-Click Context Menu ("Inspect", "Inspect Element", "View Source", "Save As").
 * 2. Blocks all Developer Tools shortcuts:
 *    - F12 (DevTools toggle)
 *    - Ctrl+Shift+I / Cmd+Option+I (Inspect DOM)
 *    - Ctrl+Shift+J / Cmd+Option+J (Console)
 *    - Ctrl+Shift+C / Cmd+Option+C (Element picker)
 *    - Ctrl+Shift+K / Cmd+Option+K (Firefox Web Console)
 *    - Ctrl+U / Cmd+Option+U (View Page Source)
 *    - Ctrl+S / Cmd+S (Save webpage HTML)
 *    - Ctrl+P / Cmd+P (Print / save as PDF)
 *    - Shift+F10 (Context menu key)
 * 3. Blocks image/SVG/canvas dragging and extraction.
 * 4. Silences and clears browser console output.
 * 5. Active Debugger Trap: Freezes DevTools execution if opened via browser menu.
 */
export function ClientProtectionGuard() {
  useEffect(() => {
    if (typeof window === 'undefined') return;

    // 1. Disable Right-Click Context Menu across all elements
    const handleContextMenu = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      // Allow right-click only inside editable input fields for copy/paste
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      return false;
    };

    // 2. Disable All DevTools Keyboard Shortcuts
    const handleKeyDown = (e: KeyboardEvent) => {
      const isMac = navigator.platform.toUpperCase().indexOf('MAC') >= 0;
      const ctrlOrCmd = isMac ? e.metaKey : e.ctrlKey;

      // F12 key (DevTools toggle)
      if (e.key === 'F12' || e.keyCode === 123) {
        e.preventDefault();
        e.stopPropagation();
        return false;
      }

      // Shift + F10 (Context menu key on Windows)
      if (e.shiftKey && (e.key === 'F10' || e.keyCode === 121)) {
        e.preventDefault();
        e.stopPropagation();
        return false;
      }

      // Ctrl+Shift+I / Cmd+Option+I (Inspect DOM)
      // Ctrl+Shift+J / Cmd+Option+J (Console)
      // Ctrl+Shift+C / Cmd+Option+C (Inspect Element)
      // Ctrl+Shift+K / Cmd+Option+K (Firefox Web Console)
      if (
        ctrlOrCmd &&
        (e.shiftKey || (isMac && e.altKey)) &&
        ['I', 'i', 'J', 'j', 'C', 'c', 'K', 'k'].includes(e.key)
      ) {
        e.preventDefault();
        e.stopPropagation();
        return false;
      }

      // Ctrl+U / Cmd+Option+U (View Page Source)
      if (
        (ctrlOrCmd && (e.key === 'u' || e.key === 'U')) ||
        (isMac && e.altKey && ctrlOrCmd && (e.key === 'u' || e.key === 'U'))
      ) {
        e.preventDefault();
        e.stopPropagation();
        return false;
      }

      // Ctrl+S / Cmd+S (Save Page HTML)
      if (ctrlOrCmd && (e.key === 's' || e.key === 'S')) {
        e.preventDefault();
        e.stopPropagation();
        return false;
      }

      // Ctrl+P / Cmd+P (Print to PDF / Save Document)
      if (ctrlOrCmd && (e.key === 'p' || e.key === 'P')) {
        e.preventDefault();
        e.stopPropagation();
        return false;
      }
    };

    // 3. Prevent dragging images, SVGs, canvases or text blocks
    const handleDragStart = (e: DragEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'IMG' ||
          target.tagName === 'SVG' ||
          target.tagName === 'CANVAS' ||
          target.tagName === 'A')
      ) {
        e.preventDefault();
      }
    };

    // 4. Console Neutralization (silence logs and clear output in production)
    try {
      if (typeof console !== 'undefined') {
        const noop = () => {};
        console.log = noop;
        console.info = noop;
        console.debug = noop;
        console.warn = noop;
        console.error = noop;
        console.table = noop;
        console.dir = noop;
        console.trace = noop;
      }
    } catch {
      // Ignore in restricted environments
    }

    // 5. Active Anti-DevTools Debugger Trap (pauses script execution if DevTools is forced open)
    const debuggerInterval = setInterval(() => {
      try {
        (function() {
          const fn = new Function('debugger');
          fn();
        })();
      } catch {
        // Ignore
      }
    }, 1500);

    document.addEventListener('contextmenu', handleContextMenu, { capture: true });
    window.addEventListener('keydown', handleKeyDown, { capture: true });
    document.addEventListener('dragstart', handleDragStart, { capture: true });

    return () => {
      clearInterval(debuggerInterval);
      document.removeEventListener('contextmenu', handleContextMenu, { capture: true });
      window.removeEventListener('keydown', handleKeyDown, { capture: true });
      document.removeEventListener('dragstart', handleDragStart, { capture: true });
    };
  }, []);

  return null;
}
