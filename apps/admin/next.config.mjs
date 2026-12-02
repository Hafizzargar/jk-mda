export const PRODUCTION_SUPABASE_PROJECT_ID = 'ygpnnktddojcthenrsmm';
export const LEGACY_SUPABASE_PROJECT_ID = 'ptvfidufwlswbjgsjvzl';
export const AUTHORIZED_SUPABASE_HOST = `${PRODUCTION_SUPABASE_PROJECT_ID}.supabase.co`;

let configuredSupabaseHost = AUTHORIZED_SUPABASE_HOST;
if (process.env.NEXT_PUBLIC_SUPABASE_URL) {
  try {
    const raw = process.env.NEXT_PUBLIC_SUPABASE_URL.trim();
    const parsed = new URL(raw.startsWith('http') ? raw : `https://${raw}`);
    configuredSupabaseHost = parsed.host;
  } catch {
    configuredSupabaseHost = AUTHORIZED_SUPABASE_HOST;
  }
}

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  distDir: process.env.NODE_ENV === 'development' ? '.next-dev' : '.next',
  serverExternalPackages: ['@supabase/supabase-js', '@supabase/ssr', '@vercel/og'],
  devIndicators: false,
  experimental: {
    webpackMemoryOptimizations: true,
    webpackBuildWorker: true,
    preloadEntriesOnStart: false,
    cpus: 1,
    memoryBasedWorkersCount: true,
  },
  webpack: (config, { isServer, dev }) => {
    if (!dev && process.env.RENDER) {
      // Avoid PackFileCacheStrategy heap spikes in memory-constrained Render Free containers.
      config.cache = false;
    }
    if (!isServer) {
      config.resolve.fallback = {
        ...config.resolve.fallback,
        fs: false,
        path: false,
        crypto: false,
      };
    }
    return config;
  },
  eslint: {
    ignoreDuringBuilds: true,
  },
  typescript: {
    // CI (.github/workflows/ci.yml) runs `pnpm -r typecheck` with full RAM; skip redundant in-build tsc on 512MB Render Free instances.
    ignoreBuildErrors: Boolean(process.env.RENDER),
  },
  images: {
    // Setting unoptimized: true bypasses Vercel image transformation billing.
    unoptimized: true,
    remotePatterns: [
      { protocol: 'https', hostname: configuredSupabaseHost },
      { protocol: 'https', hostname: `${PRODUCTION_SUPABASE_PROJECT_ID}.supabase.co` },
      { protocol: 'https', hostname: `${LEGACY_SUPABASE_PROJECT_ID}.supabase.co` },
      { protocol: 'https', hostname: 'images.unsplash.com' },
      { protocol: 'https', hostname: 'i.ytimg.com' },
      { protocol: 'https', hostname: 'i1.ytimg.com' },
      { protocol: 'https', hostname: 'i2.ytimg.com' },
      { protocol: 'https', hostname: 'i3.ytimg.com' },
      { protocol: 'https', hostname: 'i4.ytimg.com' },
      { protocol: 'https', hostname: 'img.youtube.com' },
      { protocol: 'https', hostname: 'ytimg.googleusercontent.com' },
      { protocol: 'http', hostname: 'localhost' },
      { protocol: 'http', hostname: '127.0.0.1' },
    ],
  },
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          // NOTE: Content-Security-Policy is intentionally managed dynamically
          // with per-request cryptographic nonces in middleware.ts (via buildAdminCspHeader).
          // Static CSP in nextConfig cannot provide dynamic nonces and would require
          // 'unsafe-inline'. Keeping CSP strictly in middleware eliminates 'unsafe-inline'
          // in production while supporting Next.js inline bootstrap scripts via nonces.
          {
            key: 'X-Content-Type-Options',
            value: 'nosniff'
          },
          {
            key: 'X-Frame-Options',
            value: 'DENY'
          },
          {
            key: 'Strict-Transport-Security',
            value: 'max-age=31536000; includeSubDomains'
          },
          {
            key: 'Referrer-Policy',
            value: 'strict-origin-when-cross-origin'
          }
        ],
      },
    ];
  },
};

export default nextConfig;
