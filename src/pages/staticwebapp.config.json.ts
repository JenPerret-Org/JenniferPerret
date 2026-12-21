import { deployEnvironment } from '../lib/brand-config.mjs';

export function GET() {
  const staging = deployEnvironment() === 'staging';
  const headers: Record<string, string> = {
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
  };
  if (staging) headers['X-Robots-Tag'] = 'noindex, nofollow';
  const config = {
    trailingSlash: 'auto',
    responseOverrides: {
      404: { rewrite: '/404.html' },
      ...(staging && { 401: { redirect: '/.auth/login/github?post_login_redirect_uri=/api/editor', statusCode: 302 } }),
    },
    ...(staging && {
      platform: { apiRuntime: 'node:22' },
      routes: ['/api/editor', '/api/editor/*'].map((route) => ({ route, allowedRoles: ['letter_editor'] })),
    }),
    globalHeaders: headers,
  };
  return new Response(`${JSON.stringify(config, null, 2)}\n`, {
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}
