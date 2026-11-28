// Pure TypeScript IP validator that runs universally on Edge Runtime (Cloudflare) and Node.js
const IPV4_REGEX = /^(?:(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\.){3}(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)$/;
const IPV6_REGEX = /^(([0-9a-fA-F]{1,4}:){7,7}[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,7}:|([0-9a-fA-F]{1,4}:){1,6}:[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,5}(:[0-9a-fA-F]{1,4}){1,2}|([0-9a-fA-F]{1,4}:){1,4}(:[0-9a-fA-F]{1,4}){1,3}|([0-9a-fA-F]{1,4}:){1,3}(:[0-9a-fA-F]{1,4}){1,4}|([0-9a-fA-F]{1,4}:){1,2}(:[0-9a-fA-F]{1,4}){1,5}|[0-9a-fA-F]{1,4}:((:[0-9a-fA-F]{1,4}){1,6})|:((:[0-9a-fA-F]{1,4}){1,7}|:)|fe80:(:[0-9a-fA-F]{0,4}){0,4}%[0-9a-zA-Z]{1,}|::(ffff(:0{1,4}){0,1}:){0,1}((25[0-5]|(2[0-4]|1{0,1}[0-9]){0,1}[0-9])\.){3,3}(25[0-5]|(2[0-4]|1{0,1}[0-9]){0,1}[0-9])|([0-9a-fA-F]{1,4}:){1,4}:((25[0-5]|(2[0-4]|1{0,1}[0-9]){0,1}[0-9])\.){3,3}(25[0-5]|(2[0-4]|1{0,1}[0-9]){0,1}[0-9]))$/;

export function isIP(ip: string): number {
  if (typeof ip !== 'string' || !ip) return 0;
  if (IPV4_REGEX.test(ip)) return 4;
  if (IPV6_REGEX.test(ip)) return 6;
  return 0;
}

export function extractClientIp(request: Request): string | null {
  // Cloudflare Edge header
  const cfIp = request.headers.get('cf-connecting-ip');
  if (cfIp !== null) {
    const ip = cfIp.split(',')[0].trim();
    if (isIP(ip)) return ip;
    return null;
  }

  // Vercel header
  const vercelIp = request.headers.get('x-vercel-forwarded-for');
  if (vercelIp !== null) {
    const ip = vercelIp.split(',')[0].trim();
    if (isIP(ip)) return ip;
    return null;
  }

  // Safe fallback for local development only
  if (process.env.NODE_ENV === 'development' || process.env.NODE_ENV === 'test') {
    const forwardedFor = request.headers.get('x-forwarded-for');
    if (forwardedFor) {
      const ip = forwardedFor.split(',')[0].trim();
      if (isIP(ip)) return ip;
    }
    return '127.0.0.1'; // Default local IP
  }

  return null;
}
