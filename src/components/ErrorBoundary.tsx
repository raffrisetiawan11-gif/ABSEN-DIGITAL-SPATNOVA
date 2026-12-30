import React from 'react';
import { getFirebaseProjectLinks, isQuotaExceededError } from '../lib/firebase';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
  isQuota: boolean;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '', isQuota: false };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let message = error.message || 'Terjadi kesalahan pada aplikasi.';
    try {
      const parsed = JSON.parse(error.message);
      if (parsed && typeof parsed.error === 'string') {
        message = parsed.error;
      }
    } catch {
      // Keep original message
    }
    return {
      hasError: true,
      message,
      isQuota: isQuotaExceededError(message),
    };
  }

  componentDidCatch(error: Error) {
    console.error('App ErrorBoundary caught:', error);
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const { upgradeUrl } = getFirebaseProjectLinks();

    return (
      <div className="min-h-screen bg-[#F7F8FA] flex items-center justify-center p-6">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-6">
          <h2 className="text-lg font-semibold text-slate-900">
            {this.state.isQuota ? 'Kuota Database Harian Tercapai' : 'Terjadi Gangguan'}
          </h2>
          <p className="mt-2 text-sm text-slate-600 leading-relaxed">
            {this.state.isQuota
              ? 'Batas penggunaan harian gratis Firestore telah tercapai. Kuota akan direset besok tengah malam waktu Pasifik.'
              : this.state.message}
          </p>
          {this.state.isQuota && (
            <p className="mt-2 text-xs text-slate-500">
              Cek penggunaan di{' '}
              <a
                href={upgradeUrl}
                target="_blank"
                rel="noreferrer"
                className="text-teal-700 underline underline-offset-2"
              >
                Konsol Firestore
              </a>
              .
            </p>
          )}
          <div className="mt-5 flex items-center gap-3">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2.5 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors cursor-pointer"
            >
              Muat Ulang Halaman
            </button>
          </div>
        </div>
      </div>
    );
  }
}
