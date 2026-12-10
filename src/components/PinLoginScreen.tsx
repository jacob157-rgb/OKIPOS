import React, { useState } from 'react';
import {
  Delete,
  KeyRound,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import { AppConfig, UserRole, UserSession } from '../types/pos';

interface PinLoginScreenProps {
  config: AppConfig;
  onLogin: (session: UserSession) => void;
}

export const PinLoginScreen: React.FC<PinLoginScreenProps> = ({
  config,
  onLogin,
}) => {
  const [selectedRole, setSelectedRole] = useState<UserRole>('kasir');
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');

  const handleDigit = (digit: string) => {
    if (pin.length >= 4) return;
    const next = pin + digit;
    setPin(next);
    setError('');

    if (next.length === 4) {
      verifyPin(next, selectedRole);
    }
  };

  const verifyPin = (enteredPin: string, role: UserRole) => {
    const expected = role === 'admin' ? config.adminPin : config.kasirPin;
    if (enteredPin === expected) {
      onLogin({
        role,
        name: role === 'admin' ? 'Bu Oki (Admin)' : 'Rina',
        pin: enteredPin,
      });
    } else {
      setError(
        `PIN ${role === 'admin' ? 'Admin Bu Oki' : 'Kasir'} salah. Coba lagi.`
      );
      setTimeout(() => setPin(''), 420);
    }
  };

  const handleBackspace = () => {
    setPin((prev) => prev.slice(0, -1));
    setError('');
  };

  const handleQuickLogin = (role: UserRole) => {
    const quickPin = role === 'admin' ? config.adminPin : config.kasirPin;
    onLogin({
      role,
      name: role === 'admin' ? 'Bu Oki (Admin)' : 'Rina',
      pin: quickPin,
    });
  };

  return (
    <div className="h-full w-full flex bg-[#F7F5F2] overflow-hidden">
      {/* Left Brand / Store Panel */}
      <div className="w-[46%] bg-gradient-to-br from-rose-950 via-rose-900 to-slate-900 text-white p-10 flex flex-col justify-between relative overflow-hidden">
        <div className="absolute -right-24 -top-24 w-72 h-72 rounded-full bg-rose-500/20 blur-3xl pointer-events-none" />
        <div className="absolute -left-20 -bottom-20 w-80 h-80 rounded-full bg-amber-400/10 blur-3xl pointer-events-none" />

        <div className="relative z-10">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/10 border border-white/15 text-rose-100 text-xs font-medium tracking-wide mb-6">
            <Sparkles className="w-3.5 h-3.5 text-amber-300" />
            Tablet Landscape POS · Offline-First + Google Sheets
          </div>
          <div className="flex items-center gap-3.5 mb-4">
            <div className="w-13 h-13 rounded-2xl bg-white/15 backdrop-blur border border-white/20 flex items-center justify-center shadow-lg">
              <ShoppingBag className="w-7 h-7 text-rose-200" />
            </div>
            <div>
              <h1 className="text-3xl font-extrabold tracking-tight">
                {config.storeName}
              </h1>
              <p className="text-rose-200/85 text-sm">{config.storeAddress}</p>
            </div>
          </div>
          <p className="text-rose-100/80 text-sm leading-relaxed max-w-md mt-4">
            Sistem kasir tablet, manajemen stok 3 tingkat harga (Kulak, Bakul,
            Eceran), konsinyasi &amp; retur bakul, serta cetak label barcode
            terenkripsi 30×20mm.
          </p>
        </div>

        {/* Role Capability Preview */}
        <div className="relative z-10 space-y-3">
          <p className="text-xs uppercase tracking-wider text-rose-200/70 font-semibold">
            Akses Cepat Demo UI
          </p>
          <div className="grid grid-cols-2 gap-3">
            <button
              onClick={() => handleQuickLogin('kasir')}
              className="text-left p-3.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 transition cursor-pointer group"
            >
              <div className="flex items-center justify-between mb-1">
                <span className="font-semibold text-sm">Masuk Kasir</span>
                <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-white/15">
                  PIN {config.kasirPin}
                </span>
              </div>
              <p className="text-[11px] text-rose-100/75">
                POS, Retur Bakul, Cetak Struk &amp; Label. HPP &amp; Profit
                disembunyikan.
              </p>
            </button>
            <button
              onClick={() => handleQuickLogin('admin')}
              className="text-left p-3.5 rounded-xl bg-amber-400/15 hover:bg-amber-400/25 border border-amber-300/30 transition cursor-pointer group"
            >
              <div className="flex items-center justify-between mb-1">
                <span className="font-semibold text-sm text-amber-100">
                  Masuk Bu Oki
                </span>
                <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-amber-300/20 text-amber-100">
                  PIN {config.adminPin}
                </span>
              </div>
              <p className="text-[11px] text-amber-100/80">
                Akses penuh: HPP Kulak, Laba Bersih, Sandi Harga Bakul &amp;
                Override.
              </p>
            </button>
          </div>
        </div>
      </div>

      {/* Right PIN Pad Panel */}
      <div className="flex-1 flex flex-col items-center justify-center p-8">
        <div className="w-full max-w-md bg-white rounded-3xl shadow-xl shadow-slate-200/70 border border-slate-200/80 p-7">
          <div className="flex items-center gap-2 text-slate-500 text-xs font-semibold uppercase tracking-wider mb-3">
            <KeyRound className="w-4 h-4 text-rose-600" />
            Pilih Akun &amp; Masukkan 4-Digit PIN
          </div>

          {/* Role Toggle */}
          <div className="grid grid-cols-2 gap-2.5 p-1.5 bg-slate-100 rounded-2xl mb-6">
            <button
              onClick={() => {
                setSelectedRole('kasir');
                setPin('');
                setError('');
              }}
              className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-sm font-semibold transition cursor-pointer ${
                selectedRole === 'kasir'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              <UserCheck className="w-4 h-4 text-rose-600" />
              Kasir (Rina)
            </button>
            <button
              onClick={() => {
                setSelectedRole('admin');
                setPin('');
                setError('');
              }}
              className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-sm font-semibold transition cursor-pointer ${
                selectedRole === 'admin'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              <ShieldCheck className="w-4 h-4 text-amber-600" />
              Admin (Bu Oki)
            </button>
          </div>

          {/* PIN Dots */}
          <div className="flex flex-col items-center mb-6">
            <div className="flex items-center gap-4 mb-2">
              {[0, 1, 2, 3].map((idx) => (
                <div
                  key={idx}
                  className={`w-12 h-12 rounded-2xl border-2 flex items-center justify-center transition-all ${
                    error
                      ? 'border-red-500 bg-red-50'
                      : pin.length > idx
                      ? 'border-rose-600 bg-rose-50'
                      : 'border-slate-200 bg-slate-50'
                  }`}
                >
                  {pin.length > idx && (
                    <div className="w-3.5 h-3.5 rounded-full bg-rose-700" />
                  )}
                </div>
              ))}
            </div>
            <div className="h-5 text-xs font-medium text-center">
              {error ? (
                <span className="text-red-600">{error}</span>
              ) : (
                <span className="text-slate-400">
                  Demo PIN{' '}
                  {selectedRole === 'admin' ? config.adminPin : config.kasirPin}
                </span>
              )}
            </div>
          </div>

          {/* Numeric Keypad */}
          <div className="grid grid-cols-3 gap-2.5">
            {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((num) => (
              <button
                key={num}
                onClick={() => handleDigit(num)}
                className="h-14 rounded-2xl bg-slate-50 hover:bg-rose-50 active:scale-95 border border-slate-200/80 text-xl font-bold text-slate-800 transition cursor-pointer"
              >
                {num}
              </button>
            ))}
            <button
              onClick={() => {
                setPin('');
                setError('');
              }}
              className="h-14 rounded-2xl bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-600 transition cursor-pointer"
            >
              HAPUS
            </button>
            <button
              onClick={() => handleDigit('0')}
              className="h-14 rounded-2xl bg-slate-50 hover:bg-rose-50 active:scale-95 border border-slate-200/80 text-xl font-bold text-slate-800 transition cursor-pointer"
            >
              0
            </button>
            <button
              onClick={handleBackspace}
              className="h-14 rounded-2xl bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-700 transition cursor-pointer"
              title="Hapus satu digit"
            >
              <Delete className="w-5 h-5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
