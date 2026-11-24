'use client';

import { useEffect } from 'react';

/**
 * ClientProtectionGuard
 * Lightweight content protection for production:
 * - Prevents unintended dragging of content and image extraction
 * - Completely disabled on localhost and development environments
 * - NO debugger traps or execution freezes
 */
export function ClientProtectionGuard() {
  useEffect(() => {
    if (typeof window === 'undefined') return;

    // Disable all client protections on localhost, loopback, or in non-production
    const isLocalhost =
      window.location.hostname === 'localhost' ||
      window.location.hostname === '127.0.0.1' ||
      window.location.hostname.endsWith('.local');

    if (process.env.NODE_ENV !== 'production' || isLocalhost) {
      return;
    }

    // Prevent dragging images, SVGs, canvases or text blocks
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

    document.addEventListener('dragstart', handleDragStart, { capture: true });

    return () => {
      document.removeEventListener('dragstart', handleDragStart, { capture: true });
    };
  }, []);

  return null;
}
