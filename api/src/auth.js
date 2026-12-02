// Identity. Roles: admin | viewer (signed in, not an admin) | guest.
//
// AUTH_MODE=access (default): Cloudflare Access (Zero Trust) guards /api/* at the edge with email one-time PIN.
//   Every request Access lets through carries a signed JWT in Cf-Access-Jwt-Assertion; we verify it here
//   (signature against the team's public keys, issuer, AUD). A verified Access user IS an admin: the Access
//   policy's email list is the only admin list. Never widen that policy beyond the admins.
//   ADMIN_EMAILS / data/admins.json apply only to the session modes below.
// AUTH_MODE=google: Google Identity Services -> our own signed session cookie (kept as an alternative).
// DEV_LOGIN (never in production): sign in as any email locally, via our own session cookie.
import { createRemoteJWKSet, jwtVerify, SignJWT } from 'jose';

const SESSION_COOKIE = 'cb_session';

export function createAuth(config, repo) {
  const access = config.authMode === 'access' && config.access.teamDomain
    ? { jwks: createRemoteJWKSet(new URL(`${config.access.teamDomain}/cdn-cgi/access/certs`)), issuer: config.access.teamDomain, audience: config.access.aud }
    : null;
  const google = config.authMode === 'google' && config.googleClientId
    ? createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'))
    : null;

  async function adminSet() {
    return new Set([...config.admins, ...(await repo.getAdmins())]);
  }
  async function roleOf(email) {
    if (!email) return 'guest';
    return (await adminSet()).has(email) ? 'admin' : 'viewer';
  }

  /** Cloudflare Access application token -> {email} or null. */
  async function fromAccess(req) {
    if (!access) return null;
    const token = req.headers['cf-access-jwt-assertion'];
    if (!token) return null;
    try {
      const { payload } = await jwtVerify(String(token), access.jwks, { issuer: access.issuer, audience: access.audience, algorithms: ['RS256'] });
      // service tokens have no email; they never become admins
      return payload.email ? { email: String(payload.email).toLowerCase(), name: '' } : null;
    } catch (e) {
      console.warn(`[auth] rejected Access token: ${e.code || e.message}`);
      return null;
    }
  }

  async function fromSession(req) {
    const m = (req.headers.cookie || '').match(new RegExp(`(?:^|;\\s*)${SESSION_COOKIE}=([^;]+)`));
    if (!m) return null;
    try {
      const { payload } = await jwtVerify(m[1], config.sessionSecret, { algorithms: ['HS256'] });
      return { email: payload.email, name: payload.name || '' };
    } catch { return null; }
  }

  async function userFrom(req) {
    const viaAccess = await fromAccess(req);
    if (viaAccess) return { role: 'admin', user: viaAccess, authMode: config.authMode };
    const user = (google || config.devLogin) ? await fromSession(req) : null;
    if (!user) return { role: 'guest', user: null, authMode: config.authMode };
    return { role: await roleOf(user.email), user, authMode: config.authMode };
  }

  async function verifyGoogle(credential) {
    if (!google) throw Object.assign(new Error('Google sign-in is not enabled (AUTH_MODE=google + GOOGLE_CLIENT_ID)'), { status: 501 });
    const { payload } = await jwtVerify(credential, google, { issuer: ['https://accounts.google.com', 'accounts.google.com'], audience: config.googleClientId });
    if (!payload.email || payload.email_verified === false) throw Object.assign(new Error('Unverified Google account'), { status: 401 });
    return { email: String(payload.email).toLowerCase(), name: payload.name || '' };
  }

  async function issue(user) {
    return new SignJWT({ email: user.email, name: user.name })
      .setProtectedHeader({ alg: 'HS256' }).setIssuedAt().setExpirationTime(`${config.sessionDays}d`)
      .sign(config.sessionSecret);
  }

  function cookieHeader(token, req) {
    const secure = config.production || req.headers['x-forwarded-proto'] === 'https' || String(req.headers['cf-visitor'] || '').includes('https');
    return `${SESSION_COOKIE}=${token || ''}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${token ? config.sessionDays * 86400 : 0}${secure ? '; Secure' : ''}`;
  }

  return { userFrom, roleOf, verifyGoogle, issue, cookieHeader, accessEnabled: !!access, googleEnabled: !!google };
}
