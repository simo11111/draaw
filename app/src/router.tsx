import { useCallback, useEffect, useState } from 'react';

let previousPath: string | null = null;

export function currentPath(): string {
  const hash = window.location.hash.replace(/^#/, '');
  return hash || '/';
}

export function navigate(to: string): void {
  const from = currentPath();
  if (from === to) return;
  previousPath = from;
  window.location.hash = to;
  window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
}

/** Go back to the previous in-app page, or to /lobby if there is none. */
export function goBack(fallback = '/lobby'): void {
  if (previousPath && previousPath !== currentPath()) {
    navigate(previousPath);
    return;
  }
  navigate(fallback);
}

/** Open the Lobby with the create-room panel already shown. */
export function openCreatePanel(): void {
  navigate('/lobby?create=1');
}

export function useRoute(): string {
  const [path, setPath] = useState(currentPath);
  useEffect(() => {
    const onChange = () => {
      // track previous on browser back/forward too
      setPath((prev) => {
        previousPath = prev;
        return currentPath();
      });
    };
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
  // The root shows the Cloudflare "blocked" interstitial (the captured original).
  if (!clean) return { page: 'blocked' };
  const [first, second] = clean.split('/');
  // /create is retired: Lobby owns room creation.
  if (first === 'create') return { page: 'create-redirect' };
  const known = ['home', 'lobby', 'room', 'profile', 'rankings', 'achievements', 'friends', 'settings', 'admin', 'how-to-play', 'legal', 'support', 'confirm', 'blocked'];
  if (!known.includes(first)) return { page: 'notfound' };
  return { page: first, param: second };
}
