import React from 'react';
import {
  CheckCircle2,
  Download,
  ExternalLink,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  X,
} from 'lucide-react';
import {
  AppReleaseInfo,
  formatBytesMb,
  GITHUB_REPO,
  NativeUpdateProgressEvent,
  triggerAppUpdateDownload,
  triggerInstallDownloadedApk,
} from '../utils/appUpdater';

interface AppUpdateModalProps {
  release: AppReleaseInfo;
  progress: NativeUpdateProgressEvent;
  onClose: () => void;
}

export const AppUpdateModal: React.FC<AppUpdateModalProps> = ({
  release,
  progress,
  onClose,
}) => {
  const isDownloading = progress.status === 'downloading';
  const needsPermission = progress.status === 'need_permission';
  const isInstalling = progress.status === 'installing';

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={() => {
        if (!isDownloading) onClose();
      }}
    >
      <div
        className="w-full max-w-md bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="bg-gradient-to-br from-rose-600 to-rose-800 px-5 py-4 text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-white/15 flex items-center justify-center">
              <Sparkles className="w-5 h-5 text-white" />
            </div>
            <div>
              <h3 className="font-extrabold text-base leading-tight">
                Update OKIPOS Tersedia
              </h3>
              <p className="text-[11px] text-rose-100 font-mono">
                v{release.currentVersion} → v{release.latestVersion}
              </p>
            </div>
          </div>
          {!isDownloading && (
            <button
              onClick={onClose}
              className="p-1.5 rounded-xl hover:bg-white/15 text-white cursor-pointer"
              title="Tutup"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        {/* Body */}
        <div className="p-5 space-y-4">
          <div className="flex items-center justify-between text-xs bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5">
            <div>
              <div className="font-bold text-slate-800">{release.releaseName}</div>
              <div className="text-[11px] text-slate-500 font-mono">
                github.com/{GITHUB_REPO}
              </div>
            </div>
            {release.apkSize > 0 && (
              <span className="px-2 py-1 rounded-lg bg-rose-50 text-rose-700 font-mono font-bold text-[11px]">
                {formatBytesMb(release.apkSize)}
              </span>
            )}
          </div>

          {/* Release Notes */}
          <div className="max-h-40 overflow-y-auto rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs text-slate-700 whitespace-pre-wrap leading-relaxed">
            {release.releaseNotes}
          </div>

          {/* Live Download Progress */}
          {progress.status !== 'idle' && (
            <div
              className={`rounded-xl p-3 border text-xs space-y-2 ${
                progress.status === 'error'
                  ? 'bg-red-50 border-red-200 text-red-700'
                  : needsPermission
                  ? 'bg-amber-50 border-amber-200 text-amber-900'
                  : 'bg-sky-50 border-sky-200 text-sky-900'
              }`}
            >
              <div className="flex items-center justify-between font-bold">
                <span className="flex items-center gap-1.5">
                  {isDownloading && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                  {needsPermission && <ShieldAlert className="w-3.5 h-3.5" />}
                  {isInstalling && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />}
                  {progress.message}
                </span>
                {isDownloading && (
                  <span className="font-mono">{progress.progress}%</span>
                )}
              </div>
              {(isDownloading || isInstalling) && (
                <div className="w-full h-2 rounded-full bg-sky-200 overflow-hidden">
                  <div
                    className="h-full bg-rose-600 transition-all duration-150"
                    style={{ width: `${Math.max(4, progress.progress)}%` }}
                  />
                </div>
              )}
            </div>
          )}

          {/* Actions */}
          <div className="flex items-center gap-2 pt-1">
            {needsPermission ? (
              <button
                onClick={() => triggerInstallDownloadedApk()}
                className="flex-1 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer shadow-sm"
              >
                <Download className="w-4 h-4" /> Pasang Sekarang
              </button>
            ) : (
              <button
                onClick={() => triggerAppUpdateDownload(release)}
                disabled={isDownloading}
                className="flex-1 py-3 rounded-xl bg-rose-700 hover:bg-rose-800 disabled:opacity-60 text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer shadow-sm"
              >
                <Download className="w-4 h-4" />
                {isDownloading
                  ? `Mengunduh (${progress.progress}%)...`
                  : release.apkUrl
                  ? 'Download & Update Sekarang'
                  : 'Buka Halaman Release'}
              </button>
            )}
            <a
              href={release.htmlUrl}
              target="_blank"
              rel="noreferrer"
              className="px-3.5 py-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs flex items-center gap-1"
              title="Lihat detail di GitHub"
            >
              <ExternalLink className="w-4 h-4" />
            </a>
          </div>
        </div>
      </div>
    </div>
  );
};
