import { Component, type ErrorInfo, type ReactNode } from 'react';

/**
 * MD-31: last-resort boundary so one render exception (e.g. from a
 * malformed/version-skewed server payload) shows a recovery screen instead
 * of a blank page.
 */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('MIMO DRAW render error', error, info.componentStack);
  }

  render(): ReactNode {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="grid min-h-[100dvh] place-items-center px-6 text-center">
        <div>
          <h1 className="font-display text-xl font-bold">Something went wrong</h1>
          <p className="mt-2 text-sm opacity-70">The game hit an unexpected error. Reloading usually fixes it.</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-4 rounded-xl bg-[#A3162D] px-4 py-2.5 text-sm font-semibold text-white"
          >
            Reload MIMO DRAW
          </button>
        </div>
      </div>
    );
  }
}
