import { emitDebugLog } from './bluetoothPrinter';

export interface HidScanEvent {
  code: string;
  length: number;
  durationMs: number;
  ts: string;
}

/**
 * Decode a KeyboardEvent from an Android Bluetooth HID Barcode Scanner.
 * Handles Android Chrome quirk where e.key may be 'Unidentified' while e.code is populated.
 */
export function decodeHidKey(e: KeyboardEvent): string | 'ENTER' | null {
  if (e.key === 'Enter' || e.code === 'Enter' || e.code === 'NumpadEnter') {
    return 'ENTER';
  }
  if (e.key === 'Tab' || e.code === 'Tab') {
    return 'ENTER';
  }
  if (e.ctrlKey || e.metaKey || e.altKey) {
    return null;
  }

  // Standard single printable character
  if (e.key && e.key.length === 1 && e.key !== ' ') {
    return e.key;
  }
  if (e.key === ' ') {
    return ' ';
  }

  // Android Chrome fallback when e.key === 'Unidentified' or 'Process'
  const code = e.code || '';
  if (code.startsWith('Digit') && code.length === 6) {
    return code[5];
  }
  if (code.startsWith('Numpad') && code.length === 7 && /\d/.test(code[6])) {
    return code[6];
  }
  if (code.startsWith('Key') && code.length === 4) {
    const ch = code[3];
    return e.shiftKey ? ch.toUpperCase() : ch.toLowerCase();
  }
  if (code === 'Minus' || code === 'NumpadSubtract') {
    return e.shiftKey ? '_' : '-';
  }
  if (code === 'Period' || code === 'NumpadDecimal') {
    return '.';
  }
  if (code === 'Slash' || code === 'NumpadDivide') {
    return '/';
  }

  // Fallback to deprecated keyCode if Android WebView/Chrome emits only keyCode
  const kc = e.keyCode || e.which;
  if (kc === 13) return 'ENTER';
  if (kc >= 48 && kc <= 57) return String.fromCharCode(kc);
  if (kc >= 65 && kc <= 90) {
    const ch = String.fromCharCode(kc);
    return e.shiftKey ? ch : ch.toLowerCase();
  }
  if (kc === 189 || kc === 109) return '-';

  return null;
}

export function createHidScannerController(options: {
  onScan: (event: HidScanEvent) => void;
  shouldIgnoreTarget?: (target: HTMLElement | null) => boolean;
  maxGapMs?: number;
}) {
  const maxGapMs = options.maxGapMs ?? 600; // Tolerates BLE HID wake-up lag on first chars
  let buffer = '';
  let lastKeyTime = 0;
  let scanStartTime = 0;
  let idleFlushTimer: ReturnType<typeof setTimeout> | null = null;

  const flush = (trigger: string) => {
    if (idleFlushTimer) {
      clearTimeout(idleFlushTimer);
      idleFlushTimer = null;
    }
    const raw = buffer.trim();
    const durationMs = scanStartTime ? Math.round(Date.now() - scanStartTime) : 0;
    buffer = '';
    scanStartTime = 0;

    if (raw.length >= 2) {
      const ev: HidScanEvent = {
        code: raw,
        length: raw.length,
        durationMs,
        ts: new Date().toLocaleTimeString('id-ID', { hour12: false }),
      };
      emitDebugLog('HID', `Barcode scanned (${trigger}): "${raw}"`, {
        length: raw.length,
        durationMs,
      });
      options.onScan(ev);
    }
  };

  const handleKeyDown = (e: KeyboardEvent) => {
    const target = e.target as HTMLElement | null;
    if (options.shouldIgnoreTarget?.(target)) {
      return;
    }

    const decoded = decodeHidKey(e);
    if (!decoded) {
      // Log unusual non-modifier keys for debugging Android HID quirks
      if (
        e.key !== 'Shift' &&
        e.key !== 'Control' &&
        e.key !== 'Alt' &&
        e.key !== 'Meta' &&
        e.key !== 'CapsLock'
      ) {
        emitDebugLog('HID', `Unhandled keydown`, {
          key: e.key,
          code: e.code,
          keyCode: e.keyCode,
        });
      }
      return;
    }

    const now = Date.now();
    const delta = lastKeyTime ? now - lastKeyTime : 0;

    if (decoded === 'ENTER') {
      if (buffer.length >= 2) {
        e.preventDefault();
        flush('ENTER');
      } else {
        buffer = '';
        scanStartTime = 0;
      }
      return;
    }

    if (lastKeyTime && delta > maxGapMs) {
      buffer = '';
      scanStartTime = 0;
    }

    if (!buffer) {
      scanStartTime = now;
    }
    buffer += decoded;
    lastKeyTime = now;

    // Debug log first & periodic keystrokes without spamming overly
    if (buffer.length <= 2) {
      emitDebugLog('HID', `Key "${decoded}" (bufLen=${buffer.length})`, {
        key: e.key,
        code: e.code,
        keyCode: e.keyCode,
        deltaMs: delta,
      });
    }

    // Safety fallback: if scanner is configured WITHOUT Enter suffix, auto-flush after 180ms once >= 4 chars are scanned fast
    if (idleFlushTimer) clearTimeout(idleFlushTimer);
    if (buffer.length >= 4 && now - scanStartTime < 1200) {
      idleFlushTimer = setTimeout(() => {
        if (buffer.length >= 4) {
          flush('AUTO-IDLE');
        }
      }, 220);
    }
  };

  return {
    attach() {
      window.addEventListener('keydown', handleKeyDown, true);
    },
    detach() {
      if (idleFlushTimer) clearTimeout(idleFlushTimer);
      window.removeEventListener('keydown', handleKeyDown, true);
    },
  };
}
