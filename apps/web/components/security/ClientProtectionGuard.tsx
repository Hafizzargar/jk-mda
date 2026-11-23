'use client';

import { useEffect } from 'react';

/**
 * ClientProtectionGuard
 * Protects web content, map intelligence, and source code against casual browser inspection:
 * 1. Disables Right-Click Context Menu ("Inspect", "Inspect Element", "View Source").
 * 2. Disables Developer Tools keyboard shortcuts:
 *    - F12 (DevTools toggle)
 *    - Ctrl+Shift+I / Cmd+Option+I (Inspect DOM)
 *    - Ctrl+Shift+J / Cmd+Option+J (Console)
 *    - Ctrl+Shift+C / Cmd+Option+C (Element picker)
 *    - Ctrl+U / Cmd+Option+U (View Page Source)
 *    - Ctrl+S / Cmd+S (Save webpage HTML)
 * 3. Disables Drag-and-Drop copying of images/SVGs/map canvases.
 */
export function ClientProtectionGuard() {
  useEffect(() => {
    if (typeof window === 'undefined') return;

    // 1. Disable Right-Click Context Menu
    const handleContextMenu = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      // Allow right-click on editable input/textarea fields
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }
      e.preventDefault();
      return false;
    };

    // 2. Disable DevTools Keyboard Shortcuts
    const handleKeyDown = (e: KeyboardEvent) => {
      const isMac = navigator.platform.toUpperCase().indexOf('MAC') >= 0;
      const ctrlOrCmd = isMac ? e.metaKey : e.ctrlKey;

      // F12 key
      if (e.key === 'F12' || e.keyCode === 123) {
        e.preventDefault();
        e.stopPropagation();
        return false;
      }

      // Ctrl+Shift+I / Cmd+Option+I (Inspect)
      // Ctrl+Shift+J / Cmd+Option+J (Console)
      // Ctrl+Shift+C / Cmd+Option+C (Inspect Element)
      if (
        ctrlOrCmd &&
        (e.shiftKey || (isMac && e.altKey)) &&
        (e.key === 'I' ||
          e.key === 'i' ||
          e.key === 'J' ||
          e.key === 'j' ||
          e.key === 'C' ||
          e.key === 'c')
      ) {
        e.preventDefault();
        e.stopPropagation();
        return false;
      }

      // Ctrl+U / Cmd+Option+U (View Source)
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
    };

    // 3. Prevent dragging images, SVGs, or canvas elements
    const handleDragStart = (e: DragEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'IMG' ||
          target.tagName === 'SVG' ||
          target.tagName === 'CANVAS')
      ) {
        e.preventDefault();
      }
    };

    document.addEventListener('contextmenu', handleContextMenu, { capture: true });
    window.addEventListener('keydown', handleKeyDown, { capture: true });
    document.addEventListener('dragstart', handleDragStart, { capture: true });

    return () => {
      document.removeEventListener('contextmenu', handleContextMenu, { capture: true });
      window.removeEventListener('keydown', handleKeyDown, { capture: true });
      document.removeEventListener('dragstart', handleDragStart, { capture: true });
    };
  }, []);

  return null;
}
