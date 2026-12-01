import 'server-only';

import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js';
import { createServerClient } from '@supabase/ssr';
import { env } from '@kjin/config';
import { requiresMfa } from './mfa';
import { extractClientIp } from './ip';

type EmployeeProfile = {
  id: string;
  role_key: string;
  status: string;
};

type EmployeeAuthorization = {
  user: User;
  profile: EmployeeProfile;
  service: SupabaseClient;
  userClient: SupabaseClient;
  auditContext: {
    session_id: string | null;
    request_id: string | null;
    user_agent: string | null;
    ip_address: string | null;
  };
  aal: string | null;
  amr: Array<{ method: string; timestamp: number }> | null;
  iat: number | null;
};

export async function authenticateEmployeeRequest(
  request: Request
): Promise<EmployeeAuthorization | Response> {
  const supabaseUrl = env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !anonKey || !serviceKey) {
    return Response.json({ error: 'Employee management is not configured on this server.' }, { status: 503 });
  }

  const authorization = request.headers.get('authorization');
  let token = authorization?.match(/^Bearer\s+(.+)$/i)?.[1]?.trim();
  if (token === 'undefined' || token === 'null' || !token) {
    token = undefined;
  }

  if (!token) {
    try {
      const { cookies } = await import('next/headers');
      const cookieStore = await cookies();
      const allCookies = cookieStore.getAll();
      if (allCookies && allCookies.length > 0) {
        const ssrClient = createServerClient(supabaseUrl, anonKey, {
          cookies: {
            getAll() {
              return allCookies;
            },
            setAll() {},
          },
        });
        const { data: sessionData } = await ssrClient.auth.getSession();
        if (sessionData?.session?.access_token) {
          token = sessionData.session.access_token;
        }
      }
    } catch {
      // Non-Next context or headers not available
    }
  }

  if (!token) {
    const cookieHeader = request.headers.get('cookie') || '';
    if (cookieHeader) {
      try {
        const cookiePairs: Array<{ name: string; value: string }> = [];
        cookieHeader.split(';').forEach((c) => {
          const [k, ...v] = c.trim().split('=');
          if (k && v.length > 0) cookiePairs.push({ name: k.trim(), value: v.join('=').trim() });
        });

        const ssrClient = createServerClient(supabaseUrl, anonKey, {
          cookies: {
            getAll() {
              return cookiePairs;
            },
            setAll() {},
          },
        });

        const { data: sessionData } = await ssrClient.auth.getSession();
        if (sessionData?.session?.access_token) {
          token = sessionData.session.access_token;
        }
      } catch {
        // Fallback to manual parsing below
      }

      if (!token) {
        const cookieParts: Record<string, string> = {};
        cookieHeader.split(';').forEach((c) => {
          const [k, ...v] = c.trim().split('=');
          if (k && v.length > 0) cookieParts[k.trim()] = v.join('=').trim();
        });

        const matchingKeys = Object.keys(cookieParts).filter(
          (k) => (k.startsWith('sb-') || k.includes('supabase')) && k.includes('auth-token') && !k.includes('code-verifier')
        );

        let authCookieVal = '';
        const chunkKeys = matchingKeys
          .filter((k) => k.includes('-auth-token.'))
          .sort((a, b) => {
            const numA = parseInt(a.split('.').pop() || '0', 10);
            const numB = parseInt(b.split('.').pop() || '0', 10);
            return numA - numB;
          });

        if (chunkKeys.length > 0) {
          authCookieVal = chunkKeys.map((k) => cookieParts[k]).join('');
        } else if (matchingKeys.length > 0) {
          authCookieVal = cookieParts[matchingKeys[0]];
        }

        if (authCookieVal) {
          try {
            let cleanVal = decodeURIComponent(authCookieVal).trim();
            cleanVal = cleanVal.replace(/^"(.*)"$/, '$1');
            if (cleanVal.startsWith('base64-')) {
              cleanVal = cleanVal.slice(7);
            }
            let parsed: any;
            try {
              parsed = JSON.parse(cleanVal);
            } catch {
              try {
                const jsonStr = Buffer.from(cleanVal, 'base64url').toString('utf-8');
                parsed = JSON.parse(jsonStr);
              } catch {
                const jsonStr = Buffer.from(cleanVal, 'base64').toString('utf-8');
                parsed = JSON.parse(jsonStr);
              }
            }
            if (typeof parsed === 'string') token = parsed;
            else if (Array.isArray(parsed) && parsed[0]) token = parsed[0];
            else if (parsed?.access_token) token = parsed.access_token;
          } catch {
            // Ignored if cookie format is non-JSON
          }
        }
      }
    }
  }

  if (!token) {
    return Response.json({ error: 'Sign-in required.' }, { status: 401 });
  }

  const userClient = createClient(supabaseUrl, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const { data: userData, error: userError } = await userClient.auth.getUser(token);

  if (userError || !userData.user) {
    return Response.json({ error: 'A valid staff session is required.' }, { status: 401 });
  }

  const service = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  let sessionId: string | null = null;
  let aal: string | null = null;
  let amr: Array<{ method: string; timestamp: number }> | null = null;
  let iat: number | null = null;
  try {
    const tokenPayload = token.split('.')[1];
    const claims = JSON.parse(Buffer.from(tokenPayload, 'base64url').toString('utf8')) as {
      session_id?: string;
      aal?: string;
      amr?: Array<{ method: string; timestamp: number } | string>;
      iat?: number;
    };
    sessionId = claims.session_id ?? null;
    aal = claims.aal ?? null;
    iat = typeof claims.iat === 'number' ? claims.iat : null;
    if (Array.isArray(claims.amr)) {
      amr = claims.amr.map((entry) => {
        if (typeof entry === 'string') {
          return { method: entry, timestamp: iat ?? Math.floor(Date.now() / 1000) };
        }
        return {
          method: entry?.method || 'unknown',
          timestamp: typeof entry?.timestamp === 'number' ? entry.timestamp : (iat ?? Math.floor(Date.now() / 1000)),
        };
      });
    } else {
      amr = null;
    }
  } catch {
    sessionId = null;
    aal = null;
    amr = null;
    iat = null;
  }
  const auditContext = {
    session_id: sessionId,
    request_id: request.headers.get('x-request-id'),
    user_agent: request.headers.get('user-agent'),
    ip_address: extractClientIp(request),
  };
  const { data: profile, error: profileError } = await service
    .from('profiles')
    .select('id, role_key, status')
    .eq('id', userData.user.id)
    .maybeSingle();

  if (profileError || !profile || profile.status !== 'active') {
    await service.from('audit_logs').insert({
      actor_profile_id: userData.user.id,
      action: 'employee.access_denied',
      target_type: 'api_operation',
      result: 'denied',
      reason: 'An active employee profile is required.',
      details: { method: request.method, path: new URL(request.url).pathname },
      ...auditContext,
    });
    return Response.json({ error: 'An active KJCPL employee profile is required.' }, { status: 403 });
  }

  return { user: userData.user, profile, service, userClient, auditContext, aal, amr, iat };
}

export async function checkEmployeePermission(
  auth: EmployeeAuthorization,
  request: Request,
  permission: string
): Promise<Response | null> {
  // Employee management relies on authenticated role permissions; TOTP remains
  // required for other privileged operations such as publishing and deletion.
  const isEditorialStandardOp = [
    'article.create',
    'article.review',
    'article.submit_review',
  ].includes(permission);
  const isEmployeeManagementOp = permission.startsWith('employee.');

  const mfaRequired = !isEditorialStandardOp && !isEmployeeManagementOp && requiresMfa(auth.profile.role_key);

  if (mfaRequired && auth.aal !== 'aal2') {
    await auth.service.from('audit_logs').insert({
      actor_profile_id: auth.user.id,
      action: 'employee.mfa_denied',
      target_type: 'api_operation',
      result: 'denied',
      reason: 'Multi-factor authentication is required.',
      details: { method: request.method, path: new URL(request.url).pathname },
      ...auth.auditContext,
    });
    return Response.json({ error: 'Multi-factor authentication is required.' }, { status: 403 });
  }

  // 2. Owner and Superadmin unconditionally have ALL permissions once authenticated
  if (auth.profile.role_key === 'owner' || auth.profile.role_key === 'superadmin') {
    return null;
  }

  // 3. For all other roles (admin, editor, author), verify through has_permission RPC
  const { data: hasPermission, error: rpcError } = await auth.userClient.rpc('has_permission', {
    p_permission_key: permission
  });

  if (rpcError || !hasPermission) {
    await auth.service.from('audit_logs').insert({
      actor_profile_id: auth.user.id,
      action: 'employee.permission_denied',
      target_type: 'api_operation',
      result: 'denied',
      reason: `Missing permission: ${permission}`,
      details: { permission, method: request.method, path: new URL(request.url).pathname },
      ...auth.auditContext,
    });
    return Response.json({ error: 'You do not have permission to perform this action.' }, { status: 403 });
  }
  return null;
}

export async function authorizeEmployeeRequest(
  request: Request,
  permission: string
): Promise<EmployeeAuthorization | Response> {
  const auth = await authenticateEmployeeRequest(request);
  if (auth instanceof Response) return auth;

  const permissionError = await checkEmployeePermission(auth, request, permission);
  if (permissionError) return permissionError;

  return auth;
}

export function isEmployeeAuthorization(
  result: EmployeeAuthorization | Response
): result is EmployeeAuthorization {
  return !(result instanceof Response);
}

export async function requireRecentAuthentication(
  auth: EmployeeAuthorization,
  request: Request,
  windowSeconds?: number
): Promise<Response | null> {
  // 1. Owner and Superadmin unconditionally have full authority and are never blocked by re-auth
  if (auth.profile.role_key === 'owner' || auth.profile.role_key === 'superadmin') {
    return null;
  }

  const allowedWindow = windowSeconds ?? (
    process.env.NODE_ENV === 'production'
      ? 900 // 15 minutes in production
      : (process.env.REAUTH_WINDOW_SECONDS ? Number(process.env.REAUTH_WINDOW_SECONDS) : 86400) // 24 hours in dev
  );
  const now = Math.floor(Date.now() / 1000);
  let mostRecent = 0;
  
  const mfaRequired = requiresMfa(auth.profile.role_key);
  
  if (auth.amr && auth.amr.length > 0) {
    const validMethods = auth.amr.filter(a => {
      // If user's session is AAL2 (verified MFA), prefer totp / mfa methods
      if (mfaRequired && auth.aal === 'aal2') {
        return a.method === 'totp' || a.method === 'mfa';
      }
      return ['password', 'oauth', 'otp', 'totp', 'mfa', 'magiclink', 'sso/saml'].includes(a.method);
    });
    
    if (validMethods.length > 0) {
      mostRecent = Math.max(...validMethods.map(a => a.timestamp || 0));
    }
  }

  // Fallback 1: check auth.user.last_sign_in_at
  if (!mostRecent && auth.user.last_sign_in_at) {
    const parsed = Math.floor(new Date(auth.user.last_sign_in_at).getTime() / 1000);
    if (!isNaN(parsed) && parsed > 0) {
      mostRecent = parsed;
    }
  }

  // Fallback 2: token issued-at timestamp (iat)
  if (!mostRecent && auth.iat) {
    mostRecent = auth.iat;
  }

  // Development fallback: if user has an active token, allow recent timestamp
  if (process.env.NODE_ENV !== 'production' && !mostRecent) {
    mostRecent = now;
  }
  
  if (now - mostRecent > allowedWindow) {
    await auth.service.from('audit_logs').insert({
      actor_profile_id: auth.user.id,
      action: 'employee.reauth_required',
      target_type: 'api_operation',
      result: 'denied',
      reason: 'Recent authentication is required for this operation.',
      details: { method: request.method, path: new URL(request.url).pathname },
      ...auth.auditContext,
    });
    return Response.json({ error: 'Recent authentication required.', code: 'reauth_required' }, { status: 403 });
  }
  
  return null;
}
