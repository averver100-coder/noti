import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, KeyRound, Loader2, Lock, ShieldAlert, User, X } from 'lucide-react';
import { getStoredGasUrl } from '../../constants/config';
import { usePinLockout } from '../../hooks/usePinLockout';
import { GasApiError, changePin } from '../../services/gasApi';

interface ChangePinModalProps {
  isOpen: boolean;
  authToken?: string;
  userId?: string;
  userName?: string;
  defaultIdentifier?: string;
  onClose: () => void;
  onSuccess: (changedIdentifier?: string) => void;
  onAuthError?: (err: unknown) => boolean;
}

export const ChangePinModal: React.FC<ChangePinModalProps> = ({
  isOpen,
  authToken,
  userId,
  userName,
  defaultIdentifier = '',
  onClose,
  onSuccess,
  onAuthError,
}) => {
  const isPreLogin = !authToken;

  const [identifier, setIdentifier] = useState(defaultIdentifier);
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const trimmedId = identifier.trim();
  const lockScope = userId?.trim()
    ? `user:${userId.trim()}`
    : trimmedId
      ? `user:${trimmedId}`
      : 'change_pin';

  const {
    isLockedOut,
    lockBannerTitle,
    lockBannerMessage,
    applyPinError,
    resetLockout,
  } = usePinLockout({
    scopeKey: lockScope,
    serverUserId: userId?.trim() || undefined,
    serverIdentifier: !userId?.trim() && trimmedId ? trimmedId : undefined,
    enabled: isOpen,
    syncDebounceMs: userId?.trim() ? 0 : 450,
    onUnlock: () => setError(''),
  });

  useEffect(() => {
    if (!isOpen) return;
    setIdentifier(defaultIdentifier);
    setCurrentPin('');
    setNewPin('');
    setConfirmPin('');
    setShowCurrent(false);
    setShowNew(false);
    setShowConfirm(false);
    setError('');
    setSubmitting(false);
  }, [isOpen, defaultIdentifier]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        onClose();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, submitting, onClose]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || isLockedOut) return;

    const gasUrl = getStoredGasUrl();
    if (!gasUrl) {
      setError('Google Apps Script 서버 주소가 설정되지 않았습니다.');
      return;
    }

    const cleanId = identifier.trim();
    if (isPreLogin && !cleanId) {
      setError('교직원 이름 또는 사용자 ID를 입력해 주세요.');
      return;
    }

    if (!/^\d{4,6}$/.test(currentPin)) {
      setError('PIN 번호는 숫자 4~6자리로 입력해 주세요.');
      return;
    }
    if (!/^\d{4,6}$/.test(newPin)) {
      setError('PIN 번호는 숫자 4~6자리로 입력해 주세요.');
      return;
    }
    if (!/^\d{4,6}$/.test(confirmPin)) {
      setError('PIN 번호는 숫자 4~6자리로 입력해 주세요.');
      return;
    }
    if (newPin !== confirmPin) {
      setError('새 PIN 번호와 확인 번호가 일치하지 않습니다.');
      return;
    }
    if (currentPin === newPin) {
      setError('새 PIN 번호는 현재 PIN과 다른 4~6자리 숫자로 입력해 주세요.');
      return;
    }

    setSubmitting(true);
    setError('');
    try {
      await changePin(gasUrl, {
        authToken,
        identifier: isPreLogin ? cleanId : undefined,
        currentPin,
        newPin,
      });
      resetLockout();
      onSuccess(isPreLogin ? cleanId : undefined);
    } catch (err) {
      if (err instanceof GasApiError && err.authRequired && onAuthError?.(err)) {
        return;
      }
      const result = applyPinError(err, '현재 PIN 번호가 올바르지 않습니다.');
      if (result.handled) {
        setCurrentPin('');
      }
      setError(result.locked ? '' : result.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-xs overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="change-pin-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) onClose();
      }}
    >
      <div className="my-auto w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white text-slate-900 shadow-2xl">
        {/* 상단 헤더 */}
        <div className="flex items-center justify-between border-b border-slate-200 bg-[#14325C] px-5 py-4 text-white">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-400/20 text-amber-300 ring-1 ring-amber-400/30">
              <KeyRound className="h-4 w-4" />
            </div>
            <div>
              <h2 id="change-pin-modal-title" className="font-display text-base font-bold">
                개인 PIN 변경 (4~6자리)
              </h2>
              <p className="text-[11px] text-slate-300">
                {isPreLogin
                  ? '사용자 정보와 현재 PIN 확인 후 새 번호로 변경합니다'
                  : `${userName || '내'} 계정 보안 설정`}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="닫기"
            className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10 hover:text-white disabled:opacity-40 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="p-5 sm:p-6 space-y-4">
          <p className="text-xs leading-relaxed text-slate-600 break-keep">
            {isPreLogin
              ? '등록된 이름(또는 ID)과 현재 PIN 번호를 확인한 뒤 새로 사용할 숫자 4~6자리 PIN 번호를 입력해 주세요.'
              : '현재 PIN 번호를 확인한 뒤 새로 사용할 숫자 4~6자리 PIN 번호를 입력해 주세요.'}
          </p>

          {isLockedOut && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800 break-keep"
            >
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
              <div>
                <p className="font-bold text-rose-900">{lockBannerTitle}</p>
                <p className="mt-0.5 font-mono-tabular text-rose-700">{lockBannerMessage}</p>
              </div>
            </div>
          )}

          {/* 0. 미로그인 상태일 때만 사용자 ID 입력칸 표시 */}
          {isPreLogin && (
            <div>
              <label
                htmlFor="change-pin-identifier"
                className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-700"
              >
                <User className="h-3.5 w-3.5 text-sky-600" />
                교직원 이름 또는 사용자 ID
              </label>
              <input
                id="change-pin-identifier"
                type="text"
                autoFocus
                disabled={submitting || isLockedOut}
                value={identifier}
                onChange={(e) => {
                  setIdentifier(e.target.value);
                  setError('');
                }}
                placeholder="예: 홍길동 또는 t_301"
                className="h-11 w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-500/20 disabled:opacity-50"
              />
            </div>
          )}

          {/* 1. 현재 PIN */}
          <div>
            <label
              htmlFor="change-pin-current"
              className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-700"
            >
              <Lock className="h-3.5 w-3.5 text-slate-400" />
              현재 PIN (4~6자리)
            </label>
            <div className="relative">
              <input
                id="change-pin-current"
                type={showCurrent ? 'text' : 'password'}
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={6}
                autoComplete="current-password"
                autoFocus={!isPreLogin}
                disabled={submitting || isLockedOut}
                value={currentPin}
                onChange={(e) => {
                  setCurrentPin(e.target.value.replace(/\D/g, '').slice(0, 6));
                  setError('');
                }}
                placeholder="현재 숫자 4~6자리"
                className="h-11 w-full rounded-xl border border-slate-300 bg-slate-50 pl-3.5 pr-10 text-sm font-mono-tabular tracking-widest text-slate-900 placeholder:font-sans placeholder:tracking-normal placeholder:text-slate-400 focus:border-sky-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-500/20 disabled:opacity-50"
              />
              <button
                type="button"
                onClick={() => setShowCurrent((prev) => !prev)}
                aria-label={showCurrent ? '현재 PIN 숨기기' : '현재 PIN 보기'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 cursor-pointer"
              >
                {showCurrent ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {/* 2. 새 PIN */}
          <div>
            <label
              htmlFor="change-pin-new"
              className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-700"
            >
              <KeyRound className="h-3.5 w-3.5 text-sky-600" />
              새 PIN (4~6자리)
            </label>
            <div className="relative">
              <input
                id="change-pin-new"
                type={showNew ? 'text' : 'password'}
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={6}
                autoComplete="new-password"
                disabled={submitting || isLockedOut}
                value={newPin}
                onChange={(e) => {
                  setNewPin(e.target.value.replace(/\D/g, '').slice(0, 6));
                  setError('');
                }}
                placeholder="새 숫자 4~6자리"
                className="h-11 w-full rounded-xl border border-slate-300 bg-slate-50 pl-3.5 pr-10 text-sm font-mono-tabular tracking-widest text-slate-900 placeholder:font-sans placeholder:tracking-normal placeholder:text-slate-400 focus:border-sky-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-500/20 disabled:opacity-50"
              />
              <button
                type="button"
                onClick={() => setShowNew((prev) => !prev)}
                aria-label={showNew ? '새 PIN 숨기기' : '새 PIN 보기'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 cursor-pointer"
              >
                {showNew ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {/* 3. 새 PIN 확인 */}
          <div>
            <label
              htmlFor="change-pin-confirm"
              className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-700"
            >
              <KeyRound className="h-3.5 w-3.5 text-emerald-600" />
              새 PIN 확인 (4~6자리)
            </label>
            <div className="relative">
              <input
                id="change-pin-confirm"
                type={showConfirm ? 'text' : 'password'}
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={6}
                autoComplete="new-password"
                disabled={submitting || isLockedOut}
                value={confirmPin}
                onChange={(e) => {
                  setConfirmPin(e.target.value.replace(/\D/g, '').slice(0, 6));
                  setError('');
                }}
                placeholder="새 숫자 4~6자리 다시 입력"
                className="h-11 w-full rounded-xl border border-slate-300 bg-slate-50 pl-3.5 pr-10 text-sm font-mono-tabular tracking-widest text-slate-900 placeholder:font-sans placeholder:tracking-normal placeholder:text-slate-400 focus:border-sky-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-500/20 disabled:opacity-50"
              />
              <button
                type="button"
                onClick={() => setShowConfirm((prev) => !prev)}
                aria-label={showConfirm ? '확인 PIN 숨기기' : '확인 PIN 보기'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 cursor-pointer"
              >
                {showConfirm ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {error && !isLockedOut && (
            <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 break-keep" role="alert">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs sm:text-sm font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
            >
              취소
            </button>
            <button
              type="submit"
              disabled={submitting || isLockedOut}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#14325C] px-5 py-2.5 text-xs sm:text-sm font-bold text-white hover:bg-[#1B4278] disabled:opacity-50 cursor-pointer"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  변경 저장 중...
                </>
              ) : (
                'PIN 변경하기'
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
