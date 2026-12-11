import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  HelpCircle,
  KeyRound,
  Link2,
  Loader2,
  Lock,
  ShieldAlert,
  User,
} from 'lucide-react';
import {
  LOGIN_LOCKOUT_MS,
  LOGIN_MAX_FAILURES,
  getStoredGasUrl,
  getStoredLastLoginId,
  loadLoginCooldown,
  saveLastLoginId,
  saveLoginCooldown,
} from '../../constants/config';
import { GasApiError, loginUser, logoutUser } from '../../services/gasApi';
import type { AuthSession } from '../../types';
import { BrandLogo } from '../common/BrandLogo';
import { ChangePinModal } from '../common/ChangePinModal';
import { Footer } from '../common/Footer';
import { PWAInstallButton } from '../common/PWAInstallButton';

interface PinLockScreenProps {
  loginTrack?: 'my' | 'admin';
  onLoginSuccess: (session: AuthSession) => void;
  onOpenGasSettings: () => void;
  onOpenSuperLogin: () => void;
  onBackToDeviceSetup?: () => void;
  backButtonLabel?: string;
}

function formatRemainingTime(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  return `${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}

export const PinLockScreen: React.FC<PinLockScreenProps> = ({
  loginTrack = 'admin',
  onLoginSuccess,
  onOpenGasSettings,
  onOpenSuperLogin,
  onBackToDeviceSetup,
  backButtonLabel = '역할 선택 화면으로 돌아가기',
}) => {
  const isHomeroomTrack = loginTrack === 'my';
  const gasUrl = getStoredGasUrl();
  const [identifier, setIdentifier] = useState(() => getStoredLastLoginId());
  const [pin, setPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [showHelpGuide, setShowHelpGuide] = useState(false);
  const [isChangePinOpen, setIsChangePinOpen] = useState(false);
  const [pinChangeNotice, setPinChangeNotice] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [cooldown, setCooldown] = useState(() => loadLoginCooldown());
  const [nowMs, setNowMs] = useState(() => Date.now());

  const isLockedOut = cooldown.lockedUntil > nowMs;
  const remainingMs = Math.max(0, cooldown.lockedUntil - nowMs);

  useEffect(() => {
    if (cooldown.lockedUntil <= 0) return;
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
  }, [cooldown.lockedUntil]);

  const attemptLogin = async (pinToVerify: string) => {
    if (submitting || isLockedOut) return;

    const currentGasUrl = getStoredGasUrl();
    if (!currentGasUrl) {
      setError('먼저 하단의 [GAS 연동 설정]에서 웹 앱 URL을 연결해 주세요.');
      return;
    }

    const cleanId = identifier.trim();
    if (!cleanId) {
      setError('교직원 이름 또는 사용자 ID를 입력해 주세요.');
      return;
    }

    if (!/^\d{4}$/.test(pinToVerify)) {
      setError('개인 PIN 번호 4자리를 입력해 주세요.');
      return;
    }

    setSubmitting(true);
    setError('');
    setPinChangeNotice('');
    try {
      const res = await loginUser(currentGasUrl, cleanId, pinToVerify);
      if (res.ok && res.token && res.user) {
        if (loginTrack === 'admin' && res.user.role === 'TEACHER') {
          void logoutUser(currentGasUrl, res.token);
          setPin('');
          setError('담임선생님 전용 페이지(/my)를 이용해 주세요.');
          return;
        }
        saveLastLoginId(cleanId);
        const cleared = { failCount: 0, lockedUntil: 0 };
        setCooldown(cleared);
        saveLoginCooldown(cleared);
        onLoginSuccess({ token: res.token, user: res.user });
      } else {
        setError('로그인 응답을 확인할 수 없습니다.');
      }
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
        setError(err instanceof Error ? err.message : '로그인 중 오류가 발생했습니다.');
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
    <div className="min-h-screen flex flex-col bg-[#0B1120] text-slate-100">
      <div className="flex-1 flex items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-6 sm:p-7 shadow-2xl">
          {onBackToDeviceSetup && (
            <div className="mb-3 flex justify-start">
              <button
                type="button"
                onClick={onBackToDeviceSetup}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-950/70 px-3 py-1.5 text-xs font-semibold text-slate-300 hover:border-slate-700 hover:bg-slate-800 hover:text-white transition-colors cursor-pointer"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                {backButtonLabel}
              </button>
            </div>
          )}

          <div className="flex flex-col items-center border-b border-slate-800 pb-4 text-center">
            <BrandLogo sizeClass="h-16" />
            <span
              className={`mt-2.5 inline-flex items-center rounded-md border px-2.5 py-0.5 text-[11px] font-bold ${
                isHomeroomTrack
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                  : 'border-sky-500/40 bg-sky-500/10 text-sky-300'
              }`}
            >
              {isHomeroomTrack
                ? '/my · 담임 선생님 전용 (우리 반 알림)'
                : '/admin · 학교 관리자 (교감선생님 · 부장선생님)'}
            </span>
          </div>

          <div className="mt-5 flex items-center gap-3">
            <div
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                isHomeroomTrack
                  ? 'bg-emerald-500/15 text-emerald-400'
                  : 'bg-sky-500/15 text-sky-400'
              }`}
            >
              <Lock className="h-5 w-5" />
            </div>
            <div>
              <h1 className="font-display text-lg sm:text-xl font-bold text-white">
                {isHomeroomTrack ? '담임선생님 로그인' : '교감선생님 · 부장선생님 로그인'}
              </h1>
              <p className="mt-0.5 text-xs text-slate-400 break-keep">
                {isHomeroomTrack
                  ? '등록된 이름(또는 ID)과 개인 PIN 4자리로 우리 반 알림판에 접속하세요.'
                  : '등록된 이름(또는 ID)과 개인 PIN 4자리로 공지 관리 화면에 접속하세요.'}
              </p>
            </div>
          </div>

          {!gasUrl && (
            <div className="mt-4 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3.5 text-xs text-amber-200">
              <div className="flex items-start gap-2">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                <div className="flex-1">
                  <p className="font-bold">Google Apps Script 웹 앱 연동이 필요합니다.</p>
                  <p className="mt-0.5 text-amber-300/90">
                    최초 실행 시 <code className="font-mono">Code.gs</code>를 배포한 URL을 등록한 뒤 기본 관리자(<code className="font-mono">admin</code> / <code className="font-mono">2026</code>)로 로그인하세요.
                  </p>
                  <button
                    type="button"
                    onClick={onOpenGasSettings}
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
              className="mt-4 flex items-center gap-3 rounded-xl border border-rose-500/50 bg-rose-500/15 p-3.5 text-xs text-rose-200"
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

          {pinChangeNotice && (
            <div
              role="status"
              className="mt-4 flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3.5 py-2.5 text-xs font-medium text-emerald-200 break-keep"
            >
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
              <span>{pinChangeNotice}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-5 space-y-3.5">
            <div>
              <label
                htmlFor="login-identifier-input"
                className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-300"
              >
                <User className="h-3.5 w-3.5 text-sky-400" />
                교직원 이름 또는 사용자 ID
              </label>
              <input
                id="login-identifier-input"
                type="text"
                autoFocus
                disabled={submitting || isLockedOut}
                value={identifier}
                onChange={(e) => {
                  setIdentifier(e.target.value);
                  setError('');
                }}
                placeholder={isHomeroomTrack ? '예: 홍길동' : '예: 김부장 또는 교감선생님 ID'}
                className="h-12 w-full rounded-xl border border-slate-700 bg-slate-950 px-4 text-sm text-white placeholder:text-slate-500 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/30 disabled:opacity-50"
              />
            </div>

            <div>
              <label
                htmlFor="login-pin-input"
                className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-300"
              >
                <Lock className="h-3.5 w-3.5 text-sky-400" />
                개인 PIN 4자리
              </label>
              <div className="relative">
                <input
                  id="login-pin-input"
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
                  className="h-12 w-full rounded-xl border border-slate-700 bg-slate-950 pl-4 pr-11 text-sm font-mono-tabular tracking-widest text-white placeholder:font-sans placeholder:tracking-normal placeholder:text-slate-500 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/30 disabled:opacity-50"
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
              className={`mt-1 flex h-12 w-full items-center justify-center gap-2 rounded-xl text-sm font-bold text-white disabled:opacity-50 transition-colors cursor-pointer ${
                isHomeroomTrack
                  ? 'bg-emerald-600 hover:bg-emerald-500'
                  : 'bg-sky-600 hover:bg-sky-500'
              }`}
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  계정 인증 중...
                </>
              ) : (
                <>
                  {isHomeroomTrack ? '로그인하고 우리 반 알림판 열기' : '로그인하고 공지 관리 대시보드 열기'}
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>
          </form>

          {/* ID / PIN 분실 시 안내 아코디언 */}
          <div className="mt-3.5">
            <button
              type="button"
              aria-expanded={showHelpGuide}
              onClick={() => setShowHelpGuide((prev) => !prev)}
              className="flex w-full items-center justify-between rounded-xl border border-slate-800 bg-slate-950/60 px-3.5 py-2.5 text-xs font-semibold text-slate-300 hover:border-slate-700 hover:bg-slate-800/70 hover:text-white transition-colors cursor-pointer"
            >
              <span className="inline-flex items-center gap-1.5">
                <HelpCircle className="h-3.5 w-3.5 text-sky-400 shrink-0" />
                ID 또는 PIN 번호를 잊으셨나요?
              </span>
              {showHelpGuide ? (
                <ChevronUp className="h-4 w-4 text-slate-400 shrink-0" />
              ) : (
                <ChevronDown className="h-4 w-4 text-slate-400 shrink-0" />
              )}
            </button>

            {showHelpGuide && (
              <div className="mt-2 rounded-xl border border-slate-800 bg-slate-950/80 p-3.5 text-xs leading-relaxed text-slate-300 break-keep space-y-2">
                <p>
                  <strong className="text-sky-300">사용자 ID 안내:</strong> 등록된{' '}
                  <strong className="text-white">교직원 성함</strong>(예:{' '}
                  <code className="font-mono text-amber-300">홍길동</code>) 또는{' '}
                  <strong className="text-white">담임 코드</strong>(예:{' '}
                  <code className="font-mono text-amber-300">t_301</code>)를 그대로 입력하시면 됩니다.
                </p>
                <p>
                  <strong className="text-sky-300">PIN 초기화 안내:</strong> 개인 PIN 4자리를 분실하신 경우{' '}
                  <strong className="text-white">교육정보부(시스템 관리자)</strong>에 초기화를 요청해 주세요. (초기화 후 로그인하여 직접 원하는 번호로 변경할 수 있습니다.)
                </p>
              </div>
            )}
          </div>

          {/* 로그인 전 개인 PIN 번호 직접 변경하기 텍스트 버튼 */}
          <div className="mt-2.5 flex justify-center">
            <button
              type="button"
              disabled={isLockedOut}
              onClick={() => {
                setPinChangeNotice('');
                setIsChangePinOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold text-amber-300 hover:bg-slate-800/70 hover:text-amber-200 disabled:opacity-45 transition-colors cursor-pointer"
            >
              <KeyRound className="h-3.5 w-3.5" />
              개인 PIN 번호 변경하기
            </button>
          </div>

          {/* 로그인 버튼 하단: PWA 앱 설치 (PC/모바일) */}
          <div className="mt-3 border-t border-slate-800 pt-4">
            <PWAInstallButton variant="dark" fullWidth />
          </div>
        </div>
      </div>

      <Footer variant="dark" onOpenSuperLogin={onOpenSuperLogin} />

      <ChangePinModal
        isOpen={isChangePinOpen}
        defaultIdentifier={identifier}
        onClose={() => setIsChangePinOpen(false)}
        onSuccess={(changedId) => {
          setIsChangePinOpen(false);
          if (changedId) {
            setIdentifier(changedId);
          }
          setPin('');
          setError('');
          setPinChangeNotice('개인 PIN 번호가 성공적으로 변경되었습니다. 새 PIN 4자리로 로그인해 주세요.');
        }}
      />
    </div>
  );
};
