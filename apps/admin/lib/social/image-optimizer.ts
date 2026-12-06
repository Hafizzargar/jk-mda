export interface ScaledDimensions {
  width: number;
  height: number;
  resized: boolean;
}

export interface OptimizedImageResult {
  file: File;
  originalSizeBytes: number;
  optimizedSizeBytes: number;
  width: number;
  height: number;
  wasOptimized: boolean;
  format: string;
}

export interface ImageVerificationResult {
  ok: boolean;
  width?: number;
  height?: number;
  sizeKb?: number | null;
  error?: string;
}

/**
 * Computes target dimensions preserving aspect ratio without upscaling.
 */
export function calculateScaledDimensions(
  width: number,
  height: number,
  maxDimension = 1200
): ScaledDimensions {
  if (width <= 0 || height <= 0) {
    return { width: 0, height: 0, resized: false };
  }
  const longest = Math.max(width, height);
  if (longest <= maxDimension) {
    return { width, height, resized: false };
  }
  const scale = maxDimension / longest;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
    resized: true,
  };
}

export function formatKilobytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  const kb = bytes / 1024;
  return `${kb < 10 ? kb.toFixed(1) : Math.round(kb)} KB`;
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality: number
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, quality);
  });
}

function loadFileAsImage(file: File): Promise<{ width: number; height: number; source: CanvasImageSource; cleanup: () => void }> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new window.Image();
    img.onload = () => {
      resolve({
        width: img.naturalWidth || img.width,
        height: img.naturalHeight || img.height,
        source: img,
        cleanup: () => URL.revokeObjectURL(objectUrl),
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Could not decode image file in browser.'));
    };
    img.src = objectUrl;
  });
}

/**
 * Compresses and resizes an image in the browser to keep social & web assets lightweight (in KB).
 */
export async function compressImageForWeb(
  file: File,
  options?: {
    maxDimension?: number;
    targetMaxBytes?: number;
  }
): Promise<OptimizedImageResult> {
  const maxDimension = options?.maxDimension ?? 1200;
  const targetMaxBytes = options?.targetMaxBytes ?? 220 * 1024; // 220 KB target
  const originalSizeBytes = file.size;

  // Skip animated GIFs to preserve animation
  if (file.type === 'image/gif') {
    return {
      file,
      originalSizeBytes,
      optimizedSizeBytes: file.size,
      width: 0,
      height: 0,
      wasOptimized: false,
      format: 'gif',
    };
  }

  const loaded = await loadFileAsImage(file);
  try {
    const { width, height, resized } = calculateScaledDimensions(
      loaded.width,
      loaded.height,
      maxDimension
    );

    if (
      !resized &&
      originalSizeBytes <= targetMaxBytes &&
      (file.type === 'image/webp' || file.type === 'image/jpeg')
    ) {
      return {
        file,
        originalSizeBytes,
        optimizedSizeBytes: originalSizeBytes,
        width,
        height,
        wasOptimized: false,
        format: file.type === 'image/webp' ? 'webp' : 'jpeg',
      };
    }

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return {
        file,
        originalSizeBytes,
        optimizedSizeBytes: originalSizeBytes,
        width,
        height,
        wasOptimized: false,
        format: file.type.split('/')[1] || 'image',
      };
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(loaded.source, 0, 0, width, height);

    const qualities = [0.84, 0.74, 0.64, 0.54];
    let bestBlob: Blob | null = null;
    let outputMime = 'image/webp';

    for (const q of qualities) {
      const blob = await canvasToBlob(canvas, 'image/webp', q);
      if (blob && blob.type === 'image/webp') {
        bestBlob = blob;
        outputMime = 'image/webp';
        if (blob.size <= targetMaxBytes) break;
      } else {
        const jpegBlob = await canvasToBlob(canvas, 'image/jpeg', q);
        if (jpegBlob) {
          bestBlob = jpegBlob;
          outputMime = 'image/jpeg';
          if (jpegBlob.size <= targetMaxBytes) break;
        }
      }
    }

    if (!bestBlob || (!resized && bestBlob.size >= originalSizeBytes)) {
      return {
        file,
        originalSizeBytes,
        optimizedSizeBytes: originalSizeBytes,
        width,
        height,
        wasOptimized: false,
        format: file.type.split('/')[1] || 'image',
      };
    }

    const ext = outputMime === 'image/webp' ? 'webp' : 'jpg';
    const baseName = file.name.replace(/\.[^/.]+$/, '') || 'image';
    const optimizedFile = new File([bestBlob], `${baseName}.${ext}`, {
      type: outputMime,
      lastModified: Date.now(),
    });

    return {
      file: optimizedFile,
      originalSizeBytes,
      optimizedSizeBytes: optimizedFile.size,
      width,
      height,
      wasOptimized: true,
      format: ext,
    };
  } finally {
    loaded.cleanup();
  }
}

/**
 * Verifies that a remote or uploaded image URL loads cleanly and reports dimensions + KB size if accessible.
 */
export async function verifyImageUrl(url: string): Promise<ImageVerificationResult> {
  const cleanUrl = (url || '').trim();
  if (!cleanUrl.startsWith('http://') && !cleanUrl.startsWith('https://')) {
    return { ok: false, error: 'URL must start with http:// or https://' };
  }

  let sizeKb: number | null = null;
  try {
    const headRes = await fetch(cleanUrl, { method: 'HEAD' });
    if (headRes.ok) {
      const len = headRes.headers.get('content-length');
      if (len && Number(len) > 0) {
        sizeKb = Math.max(1, Math.round(Number(len) / 1024));
      }
    }
  } catch {
    // CORS may block HEAD on third-party hosts; still verify <img> load below.
  }

  return new Promise((resolve) => {
    const img = new window.Image();
    const timer = window.setTimeout(() => {
      resolve({ ok: false, error: 'Timed out loading image preview.' });
    }, 10000);

    img.onload = () => {
      window.clearTimeout(timer);
      resolve({
        ok: true,
        width: img.naturalWidth || img.width,
        height: img.naturalHeight || img.height,
        sizeKb,
      });
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      resolve({
        ok: false,
        error: 'Image failed to load (404, broken link, or blocked). Please upload or paste a working image.',
      });
    };
    img.src = cleanUrl;
  });
}
