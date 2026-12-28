import { useCallback, useEffect, useState } from 'react';

const pathStack: string[] = [];
let suppressPush = false;

export function currentPath(): string {
  const hash = window.location.hash.replace(/^#/, '');
  return hash || '/';
}

export function navigate(to: string): void {
  const from = currentPath();
  if (from === to) return;
  pathStack.push(from);
  if (pathStack.length > 30) pathStack.shift();
  window.location.hash = to;
  window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
}

/** Go back through the in-app history stack (never into a room you left),
 *  falling back to /lobby. Repeated presses keep walking back instead of
 *  toggling between the last two pages. */
export function goBack(fallback = '/lobby'): void {
  const here = currentPath();
  while (pathStack.length) {
    const target = pathStack[pathStack.length - 1];
    if (target === here || target.startsWith('/room/')) {
      pathStack.pop();
      continue;
    }
    pathStack.pop();
    suppressPush = true;
    window.location.hash = target;
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    return;
  }
  navigate(fallback);
}

/** Navigate by REPLACING the current history entry (no Back trap). Used when
 *  leaving a room so browser/in-app Back cannot bounce the player back in. */
export function replaceNavigate(to: string): void {
  pathStack.length = 0;
  suppressPush = true;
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
      setPath((prev) => {
        const cur = currentPath();
        if (cur !== prev) {
          if (suppressPush) {
            suppressPush = false;
          } else if (pathStack[pathStack.length - 1] === prev) {
            // navigate() already recorded where we came from.
          } else if (pathStack[pathStack.length - 1] === cur) {
            pathStack.pop(); // browser Back/Forward
          } else {
            pathStack.push(prev);
          }
        }
        return cur;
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
