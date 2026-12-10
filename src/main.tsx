import React, { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';
import { emitDebugLog } from './utils/bluetoothPrinter';

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { error: Error | null }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    emitDebugLog('ERR', `React ErrorBoundary caught: ${error.message}`, {
      stack: error.stack,
      componentStack: info.componentStack,
    });
  }

  render() {
    if (this.state.error) {
      return (
        <div className="h-screen w-screen bg-slate-950 text-white flex flex-col items-center justify-center p-6 text-center gap-4">
          <div className="text-lg font-extrabold text-amber-300">
            Terjadi Error UI (Terekam di Log Debug)
          </div>
          <pre className="max-w-xl bg-slate-900 border border-slate-700 rounded-xl p-4 text-xs font-mono text-red-300 overflow-auto text-left">
            {this.state.error.message}
          </pre>
          <button
            onClick={() => window.location.reload()}
            className="px-5 py-2.5 rounded-xl bg-rose-700 hover:bg-rose-600 font-bold text-sm"
          >
            Muat Ulang Aplikasi
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppErrorBoundary>
      <App />
    </AppErrorBoundary>
  </StrictMode>
);
