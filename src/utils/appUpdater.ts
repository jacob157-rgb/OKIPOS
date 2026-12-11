import { emitDebugLog } from './bluetoothPrinter';

export const GITHUB_REPO = 'jacob157-rgb/OKIPOS';
export const GITHUB_RELEASES_API = `https://api.github.com/repos/${GITHUB_REPO}/releases/latest`;
export const GITHUB_REPO_URL = `https://github.com/${GITHUB_REPO}`;
export const WEB_APP_VERSION = '1.2.1';

export interface AppReleaseInfo {
  hasUpdate: boolean;
  currentVersion: string;
  latestVersion: string;
  releaseName: string;
  releaseNotes: string;
  publishedAt: string;
  apkUrl: string | null;
  apkName: string | null;
  apkSize: number;
  htmlUrl: string;
}

export interface NativeUpdateProgressEvent {
  status: 'idle' | 'downloading' | 'need_permission' | 'installing' | 'error';
  progress: number;
  downloadedBytes: number;
  totalBytes: number;
  message: string;
}

interface AndroidUpdaterBridge {
  getVersionName: () => string;
  getVersionCode: () => number;
  canRequestPackageInstalls: () => boolean;
  openUnknownSourcesSettings: () => void;
  downloadAndInstall: (apkUrl: string, versionName: string) => void;
  installDownloadedApk: () => boolean;
}

declare global {
  interface Window {
    AndroidUpdater?: AndroidUpdaterBridge;
    __onAppUpdateEvent?: (event: NativeUpdateProgressEvent) => void;
  }
}

export function isNativeUpdaterAvailable(): boolean {
  return typeof window !== 'undefined' && Boolean(window.AndroidUpdater);
}

export function getCurrentAppVersion(): string {
  try {
    if (window.AndroidUpdater?.getVersionName) {
      return window.AndroidUpdater.getVersionName() || WEB_APP_VERSION;
    }
  } catch {
    // fallback
  }
  return WEB_APP_VERSION;
}

/**
 * Returns > 0 if version a > version b, 0 if equal, < 0 if a < b.
 */
export function compareSemver(a: string, b: string): number {
  const cleanA = a.replace(/^v/i, '').split('-')[0].split('.').map((n) => parseInt(n, 10) || 0);
  const cleanB = b.replace(/^v/i, '').split('-')[0].split('.').map((n) => parseInt(n, 10) || 0);
  const maxLen = Math.max(cleanA.length, cleanB.length, 3);
  for (let i = 0; i < maxLen; i++) {
    const na = cleanA[i] || 0;
    const nb = cleanB[i] || 0;
    if (na !== nb) return na - nb;
  }
  return 0;
}

export function formatBytesMb(bytes: number): string {
  if (!bytes || bytes <= 0) return '';
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export async function checkGitHubRelease(): Promise<{
  ok: boolean;
  release?: AppReleaseInfo;
  error?: string;
}> {
  const currentVersion = getCurrentAppVersion();
  try {
    const res = await fetch(GITHUB_RELEASES_API, {
      headers: { Accept: 'application/vnd.github+json' },
      cache: 'no-store',
    });

    if (res.status === 404) {
      return {
        ok: true,
        release: {
          hasUpdate: false,
          currentVersion,
          latestVersion: currentVersion,
          releaseName: `v${currentVersion}`,
          releaseNotes: 'Belum ada GitHub Release yang dipublikasikan.',
          publishedAt: '',
          apkUrl: null,
          apkName: null,
          apkSize: 0,
          htmlUrl: `${GITHUB_REPO_URL}/releases`,
        },
      };
    }

    if (!res.ok) {
      return { ok: false, error: `GitHub API HTTP ${res.status}` };
    }

    const data = (await res.json()) as {
      tag_name?: string;
      name?: string;
      body?: string;
      published_at?: string;
      html_url?: string;
      assets?: Array<{
        name: string;
        size: number;
        browser_download_url: string;
      }>;
    };

    const latestVersion = (data.tag_name || currentVersion).replace(/^v/i, '');
    const apkAsset =
      (data.assets || []).find((a) => a.name.toLowerCase().endsWith('.apk')) ||
      null;
    const hasUpdate = compareSemver(latestVersion, currentVersion) > 0;

    emitDebugLog('SYS', `GitHub release check: current=${currentVersion}, latest=${latestVersion}, hasUpdate=${hasUpdate}`);

    return {
      ok: true,
      release: {
        hasUpdate,
        currentVersion,
        latestVersion,
        releaseName: data.name || `v${latestVersion}`,
        releaseNotes:
          (data.body || '').trim() ||
          'Pembaruan fitur dan perbaikan stabilitas OKIPOS.',
        publishedAt: data.published_at || '',
        apkUrl: apkAsset?.browser_download_url || null,
        apkName: apkAsset?.name || null,
        apkSize: apkAsset?.size || 0,
        htmlUrl: data.html_url || `${GITHUB_REPO_URL}/releases`,
      },
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Gagal menghubungi GitHub',
    };
  }
}

export function triggerAppUpdateDownload(release: AppReleaseInfo): void {
  if (release.apkUrl && window.AndroidUpdater) {
    window.AndroidUpdater.downloadAndInstall(release.apkUrl, release.latestVersion);
    return;
  }
  window.open(release.apkUrl || release.htmlUrl, '_blank', 'noopener,noreferrer');
}

export function triggerInstallDownloadedApk(): boolean {
  if (window.AndroidUpdater) {
    return window.AndroidUpdater.installDownloadedApk();
  }
  return false;
}
