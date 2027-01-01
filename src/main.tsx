import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

// Clear any stale Service Worker left behind from earlier dev preview sessions
// so preview reloads never hit mismatched cached chunks or blank white screens.
if (import.meta.env.DEV && typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
  navigator.serviceWorker
    .getRegistrations()
    .then((regs) => Promise.all(regs.map((r) => r.unregister())))
    .catch(() => {});
  if (typeof caches !== 'undefined') {
    caches
      .keys()
      .then((keys) => Promise.all(keys.map((k) => caches.delete(k))))
      .catch(() => {});
  }
}

class GameErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error?.message || 'Unexpected error while starting the game.' };
  }

  componentDidCatch() {
    // Handled gracefully by the recovery UI below
  }

  private handleReload = async () => {
    try {
      if ('serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((r) => r.unregister()));
      }
      if (typeof caches !== 'undefined') {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      }
    } catch {
      // ignore cleanup errors
    }
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex h-screen w-screen flex-col items-center justify-center bg-[#121417] p-6 text-center text-stone-100">
          <div className="max-w-sm rounded-xl border border-white/10 bg-[#1c2026] p-5 shadow-2xl">
            <h1 className="text-base font-semibold text-amber-300">Pakistani Real Life Simulator</h1>
            <p className="mt-2 text-xs text-stone-300">
              Preview load mein rukawat aa gayi. Cache clear karke dobara open karein:
            </p>
            <p className="mt-1.5 rounded bg-black/40 px-2.5 py-1.5 text-[11px] text-stone-400">
              {this.state.message}
            </p>
            <button
              onClick={this.handleReload}
              className="mt-4 w-full rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500"
            >
              Reload Game
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

createRoot(document.getElementById('root')!).render(
  <GameErrorBoundary>
    <App />
  </GameErrorBoundary>,
);
