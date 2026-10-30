const ALLOWED_SUFFIXES = ['.youtrack.cloud', '.myjetbrains.com'];
const ALLOWED_HOSTS = ['youtrack.jetbrains.com'];
const CONTEXT_PATH = /^(\/[A-Za-z0-9._-]+)*$/;

export function parseExtraHosts(raw: string | undefined): string[] {
  return (raw ?? '')
    .split(',')
    .map((host) => host.trim().toLowerCase())
    .filter(Boolean);
}

/**
 * The base URL comes from the client and the backend calls it with the user's token,
 * so only https YouTrack hosts from the allowlist are accepted (SSRF protection).
 * Returns the normalized `https://host[/contextPath]` or null if the URL is not allowed.
 */
export function normalizeBaseUrl(raw: string, extraHosts: string[] = []): string | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }

  if (url.protocol !== 'https:') return null;
  if (url.username || url.password || url.port || url.search || url.hash) return null;

  const host = url.hostname.toLowerCase();
  const allowed =
    ALLOWED_HOSTS.includes(host) ||
    extraHosts.includes(host) ||
    ALLOWED_SUFFIXES.some((suffix) => host.endsWith(suffix));
  if (!allowed) return null;

  const path = url.pathname.replace(/\/+$/, '');
  // The URL parser has already resolved any "." and ".." segments.
  if (!CONTEXT_PATH.test(path)) return null;

  return `https://${host}${path}`;
}
