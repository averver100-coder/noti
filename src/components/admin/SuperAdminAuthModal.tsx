import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Eye,
  EyeOff,
  Link2,
  Loader2,
  Lock,
  ShieldAlert,
  ShieldCheck,
  User,
  X,
} from 'lucide-react';
import {
  LOGIN_LOCKOUT_MS,
  LOGIN_MAX_FAILURES,
  getStoredGasUrl,
  loadLoginCooldown,
  saveLastLoginId,
  saveLoginCooldown,
} from '../../constants/config';
import { GasApiError, loginUser, logoutUser } from '../../services/gasApi';
import type { AuthSession } from '../../types';

interface SuperAdminAuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (session: AuthSession) => void;
  onOpenGasSettings: () => void;
}

function formatRemainingTime(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  return `${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}

export const SuperAdminAuthModal: React.FC<SuperAdminAuthModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  onOpenGasSettings,
}) => {
  const gasUrl = getStoredGasUrl();
  const [identifier, setIdentifier] = useState('');
  const [pin, setPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [cooldown, setCooldown] = useState(() => loadLoginCooldown());
  const [nowMs, setNowMs] = useState(() => Date.now());

  const isLockedOut = cooldown.lockedUntil > nowMs;
  const remainingMs = Math.max(0, cooldown.lockedUntil - nowMs);

  useEffect(() => {
    if (!isOpen) return;
    setPin('');
    setShowPin(false);
    setError('');
    setCooldown(loadLoginCooldown());
    setNowMs(Date.now());
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        onClose();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose, submitting]);

  useEffect(() => {
    if (!isOpen || cooldown.lockedUntil <= 0) return;
    const timer = window.setInterval(() => {
      const current = Date.now();
      setNowMs(current);
      if (current >= cooldown.lockedUntil) {
        const cleared = { failCount: 0, lockedUntil: 0 };
        setCooldown(cleared);
        saveLoginCooldown(cleared);
        setError('');
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isOpen, cooldown.lockedUntil]);

  if (!isOpen) return null;

  const attemptLogin = async (pinToVerify: string) => {
    if (submitting || isLockedOut) return;

    const currentGasUrl = getStoredGasUrl();
    if (!currentGasUrl) {
      setError('먼저 GAS 연동 설정에서 웹 앱 URL을 연결해 주세요.');
      return;
    }

    const cleanId = identifier.trim();
    if (!cleanId) {
      setError('최고관리자 ID 또는 이름을 입력해 주세요.');
      return;
    }

    if (!/^\d{4}$/.test(pinToVerify)) {
      setError('개인 PIN 번호 4자리를 입력해 주세요.');
      return;
    }

    setSubmitting(true);
    setError('');
    try {
      const res = await loginUser(currentGasUrl, cleanId, pinToVerify);
      if (!res.ok || !res.token || !res.user) {
        setError('로그인 응답을 확인할 수 없습니다.');
        return;
      }

      if (res.user.role !== 'SUPER') {
        void logoutUser(currentGasUrl, res.token);
        setPin('');
        setError('시스템 최고관리자(SUPER) 전용 접속 경로입니다.');
        return;
      }

      saveLastLoginId(cleanId);
      const cleared = { failCount: 0, lockedUntil: 0 };
      setCooldown(cleared);
      saveLoginCooldown(cleared);
      onSuccess({ token: res.token, user: res.user, portalMode: 'system' });
    } catch (err) {
      if (err instanceof GasApiError && err.authFailed) {
        const nextFail = cooldown.failCount + 1;
        if (nextFail >= LOGIN_MAX_FAILURES) {
          const lockedUntil = Date.now() + LOGIN_LOCKOUT_MS;
          const nextState = { failCount: nextFail, lockedUntil };
          setCooldown(nextState);
          saveLoginCooldown(nextState);
          setNowMs(Date.now());
          setError('로그인 5회 연속 실패로 3분간 입력이 잠금되었습니다.');
        } else {
          const nextState = { failCount: nextFail, lockedUntil: 0 };
          setCooldown(nextState);
          saveLoginCooldown(nextState);
          setError(
            `${err.message} (실패 ${nextFail}/${LOGIN_MAX_FAILURES}회 · 5회 실패 시 3분 잠금)`,
          );
        }
        setPin('');
      } else {
        setError(err instanceof Error ? err.message : '인증 중 오류가 발생했습니다.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void attemptLogin(pin);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="super-admin-auth-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) onClose();
      }}
    >
      <div className="my-auto w-full max-w-md overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 text-slate-100 shadow-2xl">
        {/* 상단 네이비 헤더 */}
        <div className="flex items-center justify-between border-b border-slate-800 bg-[#14325C] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-400/15 text-amber-300 ring-1 ring-amber-400/30">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <h2
                id="super-admin-auth-title"
                className="font-display text-base font-bold text-white"
              >
                🔐 시스템 최고관리자 인증
              </h2>
              <p className="text-[11px] text-slate-300">
                전자칠판·IP 관리 및 교직원 권한 설정 전용
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="모달 닫기"
            className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10 hover:text-white disabled:opacity-40 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 sm:p-6 space-y-4">
          <div className="rounded-xl border border-slate-800 bg-slate-950/70 px-3.5 py-2.5 text-xs leading-relaxed text-slate-300">
            <span className="font-bold text-amber-300">SUPER</span> 등급 계정으로 인증하면{' '}
            <strong className="text-white">[전자칠판 &amp; IP 관리]</strong> 및{' '}
            <strong className="text-white">[교직원 권한 관리]</strong>가 활성화된 전체 시스템 관리 화면으로 진입합니다.
          </div>

          {!gasUrl && (
            <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-200">
              <div className="flex items-start gap-2">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                <div className="flex-1">
                  <p className="font-bold">Google Apps Script 웹 앱 URL 연동이 필요합니다.</p>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenGasSettings();
                    }}
                    className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-amber-400 cursor-pointer"
                  >
                    <Link2 className="h-3.5 w-3.5" />
                    GAS 연동 설정 및 Code.gs 보기
                  </button>
                </div>
              </div>
            </div>
          )}

          {isLockedOut && (
            <div
              role="alert"
              className="flex items-center gap-3 rounded-xl border border-rose-500/50 bg-rose-500/15 p-3 text-xs text-rose-200"
            >
              <ShieldAlert className="h-5 w-5 shrink-0 text-rose-400" />
              <div>
                <p className="font-bold text-rose-100">
                  로그인 5회 연속 실패로 입력이 일시 잠금되었습니다.
                </p>
                <p className="mt-0.5 font-mono-tabular text-rose-300">
                  남은 대기 시간: <strong>{formatRemainingTime(remainingMs)}</strong>
                </p>
              </div>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3.5">
            <div>
              <label
                htmlFor="super-login-identifier"
                className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-300"
              >
                <User className="h-3.5 w-3.5 text-amber-300" />
                최고관리자 ID 또는 이름
              </label>
              <input
                id="super-login-identifier"
                type="text"
                autoFocus
                disabled={submitting || isLockedOut}
                value={identifier}
                onChange={(e) => {
                  setIdentifier(e.target.value);
                  setError('');
                }}
                placeholder="예: admin"
                className="h-12 w-full rounded-xl border border-slate-700 bg-slate-950 px-4 text-sm text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none focus:ring-2 focus:ring-amber-400/25 disabled:opacity-50"
              />
            </div>

            <div>
              <label
                htmlFor="super-login-pin"
                className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-300"
              >
                <Lock className="h-3.5 w-3.5 text-amber-300" />
                개인 PIN 4자리
              </label>
              <div className="relative">
                <input
                  id="super-login-pin"
                  type={showPin ? 'text' : 'password'}
                  inputMode="numeric"
                  pattern="[0-9]*"
                  maxLength={4}
                  autoComplete="current-password"
                  disabled={submitting || isLockedOut}
                  value={pin}
                  onChange={(e) => {
                    const digitsOnly = e.target.value.replace(/\D/g, '').slice(0, 4);
                    setPin(digitsOnly);
                    setError('');
                  }}
                  placeholder="숫자 4자리 입력"
                  className="h-12 w-full rounded-xl border border-slate-700 bg-slate-950 pl-4 pr-11 text-sm font-mono-tabular tracking-widest text-white placeholder:font-sans placeholder:tracking-normal placeholder:text-slate-500 focus:border-amber-400 focus:outline-none focus:ring-2 focus:ring-amber-400/25 disabled:opacity-50"
                />
                <button
                  type="button"
                  onClick={() => setShowPin((prev) => !prev)}
                  aria-label={showPin ? 'PIN 숨기기' : 'PIN 보기'}
                  title={showPin ? 'PIN 숨기기' : 'PIN 보기'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-200 transition-colors cursor-pointer"
                >
                  {showPin ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {error && !isLockedOut && (
              <p className="text-center text-xs font-medium text-rose-400" role="alert">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting || isLockedOut}
              className="mt-1 flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-amber-500 text-sm font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-50 transition-colors cursor-pointer"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  최고관리자 인증 중...
                </>
              ) : (
                <>
                  시스템 관리 대시보드 접속
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>
          </form>

          {gasUrl && (
            <div className="flex justify-end border-t border-slate-800 pt-3">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenGasSettings();
                }}
                className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-400 hover:text-amber-300 transition-colors cursor-pointer"
              >
                <Link2 className="h-3 w-3" />
                GAS 웹 앱 URL 및 Code.gs 설정
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
