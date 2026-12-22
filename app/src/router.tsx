import { useCallback, useEffect, useState } from 'react';

export function currentPath(): string {
  const hash = window.location.hash.replace(/^#/, '');
  return hash || '/';
}

export function navigate(to: string): void {
  if (currentPath() === to) return;
  window.location.hash = to;
  window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
}

export function useRoute(): string {
  const [path, setPath] = useState(currentPath);
  useEffect(() => {
    const onChange = () => setPath(currentPath());
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return path;
}

export function useNavigate() {
  return useCallback((to: string) => navigate(to), []);
}

export function matchRoute(path: string): { page: string; param?: string } {
  const clean = path.split('?')[0].replace(/^\/+|\/+$/g, '');
  // The start page reproduces what the reference site actually served: the
  // Cloudflare "blocked" page. The product itself stays reachable at /home.
  if (!clean) return { page: 'blocked' };
  const [first, second] = clean.split('/');
  const known = ['home', 'lobby', 'create', 'room', 'profile', 'rankings', 'achievements', 'friends', 'settings', 'admin', 'how-to-play', 'legal', 'support', 'confirm', 'blocked'];
  if (!known.includes(first)) return { page: 'notfound' };
  return { page: first, param: second };
}
