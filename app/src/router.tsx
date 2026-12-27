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

/** Go back to the previous in-app page, or to /lobby if there is none.
 *  A room you explicitly left is never re-entered from Back: the floating
 *  "Back to room" pill is the deliberate way back in. */
export function goBack(fallback = '/lobby'): void {
  if (previousPath && previousPath !== currentPath() && !previousPath.startsWith('/room/')) {
    navigate(previousPath);
    return;
  }
  navigate(fallback);
}

/** Navigate by REPLACING the current history entry (no Back trap). Used when
 *  leaving a room so browser/in-app Back cannot bounce the player back in. */
export function replaceNavigate(to: string): void {
  previousPath = null;
  const url = `${window.location.pathname}${window.location.search}#${to}`;
  window.history.replaceState(null, '', url);
  window.dispatchEvent(new HashChangeEvent('hashchange'));
  window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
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
  if (!clean) return { page: 'home' };
  const [first, second] = clean.split('/');
  // /create is retired: Lobby owns room creation.
  if (first === 'create') return { page: 'create-redirect' };
  const known = ['home', 'lobby', 'room', 'profile', 'rankings', 'achievements', 'friends', 'settings', 'admin', 'vip', 'how-to-play', 'legal', 'support', 'confirm', 'blocked'];
  if (!known.includes(first)) return { page: 'notfound' };
  return { page: first, param: second };
}
