import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Fingerprint,
  KeyRound,
  Loader2,
  Lock,
  ShieldAlert,
  Unlock,
  X,
} from 'lucide-react';
import { getStoredGasUrl, getStoredLastLoginId } from '../../constants/config';
import { usePinLockout } from '../../hooks/usePinLockout';
import { loginUser } from '../../services/gasApi';

interface RoomChangeLockModalProps {
  isOpen: boolean;
  roomDisplayTitle: string;
  onClose: () => void;
  onConfirmReset: () => void;
}

const HOLD_DURATION_MS = 3000;

export const RoomChangeLockModal: React.FC<RoomChangeLockModalProps> = ({
  isOpen,
  roomDisplayTitle,
  onClose,
  onConfirmReset,
}) => {
  const gasUrl = getStoredGasUrl();
  const [mode, setMode] = useState<'hold' | 'pin'>('hold');

  // 3초 길게 누르기 상태 (폴링/시계 리렌더링과 무관한 useRef 기반 고정밀 타이머)
  const [holdProgress, setHoldProgress] = useState<number>(0);
  const [isHolding, setIsHolding] = useState<boolean>(false);
  const startTimeRef = useRef<number | null>(null);
  const rafIdRef = useRef<number | null>(null);
  const unlockedRef = useRef<boolean>(false);
  const activePointerIdRef = useRef<number | null>(null);
  const holdButtonRef = useRef<HTMLButtonElement | null>(null);

  const onCloseRef = useRef(onClose);
  const onConfirmResetRef = useRef(onConfirmReset);
  onCloseRef.current = onClose;
  onConfirmResetRef.current = onConfirmReset;

  // 교직원 PIN 인증 상태
  const [identifier, setIdentifier] = useState<string>(() => getStoredLastLoginId());
  const [pin, setPin] = useState<string>('');
  const [verifying, setVerifying] = useState<boolean>(false);
  const [pinError, setPinError] = useState<string>('');

  const trimmedId = identifier.trim();
  const {
    isLockedOut,
    lockBannerTitle,
    lockBannerMessage,
    applyPinError,
    resetLockout,
  } = usePinLockout({
    scopeKey: trimmedId ? `user:${trimmedId}` : 'room_change_default',
    serverIdentifier: trimmedId || undefined,
    enabled: isOpen && mode === 'pin',
    syncDebounceMs: 450,
    onUnlock: () => setPinError(''),
  });

  const releaseActivePointerCapture = useCallback(() => {
    const btn = holdButtonRef.current;
    const pointerId = activePointerIdRef.current;
    if (btn && pointerId !== null) {
      try {
        if (btn.hasPointerCapture(pointerId)) {
          btn.releasePointerCapture(pointerId);
        }
      } catch {
        // 포인터가 이미 해제된 경우 무시
      }
    }
    activePointerIdRef.current = null;
  }, []);

  const cancelHold = useCallback(() => {
    if (rafIdRef.current !== null) {
      window.cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }
    startTimeRef.current = null;
    releaseActivePointerCapture();
    setIsHolding(false);
    if (!unlockedRef.current) {
      setHoldProgress(0);
    }
  }, [releaseActivePointerCapture]);

  useEffect(() => {
    if (!isOpen) {
      cancelHold();
      unlockedRef.current = false;
      setMode('hold');
      setPin('');
      setPinError('');
      setVerifying(false);
      return;
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCloseRef.current();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      cancelHold();
    };
  }, [isOpen, cancelHold]);

  if (!isOpen) return null;

  const startHold = () => {
    if (unlockedRef.current) return;
    if (rafIdRef.current !== null) {
      window.cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }
    startTimeRef.current = performance.now();
    setIsHolding(true);

    const step = (now: number) => {
      if (startTimeRef.current === null || unlockedRef.current) return;
      const elapsed = now - startTimeRef.current;
      const ratio = Math.min(1, Math.max(0, elapsed / HOLD_DURATION_MS));
      setHoldProgress(ratio);

      if (ratio >= 1) {
        unlockedRef.current = true;
        startTimeRef.current = null;
        rafIdRef.current = null;
        releaseActivePointerCapture();
        setIsHolding(false);
        onConfirmResetRef.current();
        return;
      }
      rafIdRef.current = window.requestAnimationFrame(step);
    };

    rafIdRef.current = window.requestAnimationFrame(step);
  };

  const progressPercent = Math.min(100, Math.max(0, holdProgress * 100));
  const elapsedSeconds = Math.min(HOLD_DURATION_MS / 1000, holdProgress * (HOLD_DURATION_MS / 1000));

  const handlePinUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (verifying || isLockedOut) return;
    if (!gasUrl) {
      setPinError('GAS 연동이 되어 있지 않습니다. [3초 길게 누르기]로 잠금을 해제해 주세요.');
      return;
    }
    const cleanId = identifier.trim();
    const cleanPin = pin.trim();
    if (!cleanId || !/^\d{4}$/.test(cleanPin)) {
      setPinError('교직원 이름(또는 ID)과 4자리 PIN 번호를 입력해 주세요.');
      return;
    }

    setVerifying(true);
    setPinError('');
    try {
      const res = await loginUser(gasUrl, cleanId, cleanPin);
      if (res.ok) {
        resetLockout();
        onConfirmReset();
      } else {
        setPinError('인증에 실패했습니다. 이름(ID)과 PIN을 확인해 주세요.');
      }
    } catch (err) {
      const result = applyPinError(err, 'PIN 번호가 올바르지 않습니다.');
      if (result.handled) {
        setPin('');
      }
      setPinError(result.locked ? '' : result.message);
    } finally {
      setVerifying(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="room-change-lock-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 text-slate-100 shadow-2xl">
        {/* 헤더 */}
        <div className="flex items-center justify-between border-b border-slate-800 bg-[#14325C] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <ShieldAlert className="h-5 w-5 text-amber-300" />
            <div>
              <h3
                id="room-change-lock-title"
                className="font-display text-base font-bold text-white"
              >
                고정 교실 변경 (교사 전용 잠금)
              </h3>
              <p className="text-[11px] text-amber-200/90">현재 고정: {roomDisplayTitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="닫기"
            className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <p className="text-xs leading-relaxed text-slate-300">
            학생이 임의로 교실을 변경하지 못하도록 보호되어 있습니다. 아래 방법 중 하나로 잠금을 해제하면 고정 교실이 초기화되고 교실 선택 화면으로 돌아갑니다.
          </p>

          {/* 잠금 해제 방식 전환 탭 */}
          <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-950 p-1 border border-slate-800">
            <button
              type="button"
              onClick={() => {
                cancelHold();
                setMode('hold');
              }}
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold transition-colors cursor-pointer ${
                mode === 'hold'
                  ? 'bg-[#14325C] text-amber-100 ring-1 ring-amber-400/40'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Fingerprint className="h-3.5 w-3.5" />
              3초 길게 누르기
            </button>
            <button
              type="button"
              onClick={() => {
                cancelHold();
                setMode('pin');
              }}
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold transition-colors cursor-pointer ${
                mode === 'pin'
                  ? 'bg-[#14325C] text-amber-100 ring-1 ring-amber-400/40'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <KeyRound className="h-3.5 w-3.5" />
              교직원 PIN 인증
            </button>
          </div>

          {mode === 'hold' ? (
            <div className="space-y-3">
              <button
                ref={holdButtonRef}
                type="button"
                draggable={false}
                onPointerDown={(e) => {
                  if (e.pointerType === 'mouse' && e.button !== 0) return;
                  e.preventDefault();
                  try {
                    e.currentTarget.setPointerCapture(e.pointerId);
                    activePointerIdRef.current = e.pointerId;
                  } catch {
                    // pointer capture 미지원 환경 무시
                  }
                  startHold();
                }}
                onPointerUp={(e) => {
                  try {
                    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                      e.currentTarget.releasePointerCapture(e.pointerId);
                    }
                  } catch {
                    // ignore
                  }
                  activePointerIdRef.current = null;
                  cancelHold();
                }}
                onPointerCancel={(e) => {
                  try {
                    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                      e.currentTarget.releasePointerCapture(e.pointerId);
                    }
                  } catch {
                    // ignore
                  }
                  activePointerIdRef.current = null;
                  cancelHold();
                }}
                onDragStart={(e) => e.preventDefault()}
                onKeyDown={(e) => {
                  if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) {
                    e.preventDefault();
                    startHold();
                  }
                }}
                onKeyUp={(e) => {
                  if (e.key === ' ' || e.key === 'Enter') {
                    e.preventDefault();
                    cancelHold();
                  }
                }}
                onContextMenu={(e) => e.preventDefault()}
                aria-label="3초간 길게 눌러 고정 교실 변경"
                className="relative w-full overflow-hidden rounded-xl border border-amber-400/60 bg-slate-950 py-5 px-4 text-center select-none touch-none cursor-pointer transition-colors hover:border-amber-300"
              >
                {/* 좌측 → 우측 실시간 진행률 배경 채움 */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 left-0 bg-gradient-to-r from-amber-500/35 via-amber-400/40 to-yellow-400/45"
                  style={{ width: `${progressPercent.toFixed(1)}%` }}
                />
                {/* 하단 실시간 진행률 프로그레스 바 */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute bottom-0 left-0 right-0 h-1.5 bg-slate-800/80"
                >
                  <div
                    className="h-full bg-gradient-to-r from-amber-400 via-yellow-400 to-amber-300"
                    style={{ width: `${progressPercent.toFixed(1)}%` }}
                  />
                </div>
                <div className="relative z-10 flex flex-col items-center justify-center gap-1.5">
                  {holdProgress >= 1 ? (
                    <Unlock className="h-6 w-6 text-emerald-300" />
                  ) : (
                    <Lock
                      className={`h-6 w-6 ${
                        isHolding ? 'text-amber-300' : 'text-slate-300'
                      }`}
                    />
                  )}
                  <span className="text-sm font-bold text-white font-mono-tabular">
                    {isHolding
                      ? `잠금 해제 중... (${elapsedSeconds.toFixed(1)}초 / 3.0초)`
                      : '여기를 3초간 길게 눌러 교실 변경'}
                  </span>
                  <span className="text-[11px] text-slate-400">
                    마우스 클릭 유지 또는 터치 유지 · 중간에 떼면 취소됩니다.
                  </span>
                </div>
              </button>
            </div>
          ) : (
            <form onSubmit={(e) => void handlePinUnlock(e)} className="space-y-3">
              {isLockedOut && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-xl border border-rose-500/40 bg-rose-500/15 p-3 text-xs text-rose-200 break-keep"
                >
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                  <div>
                    <p className="font-bold text-rose-100">{lockBannerTitle}</p>
                    <p className="mt-0.5 font-mono-tabular text-rose-200">{lockBannerMessage}</p>
                  </div>
                </div>
              )}

              <div>
                <label
                  htmlFor="unlock-staff-id"
                  className="mb-1 block text-xs font-semibold text-slate-300"
                >
                  교직원 이름 또는 사용자 ID
                </label>
                <input
                  id="unlock-staff-id"
                  type="text"
                  disabled={verifying || isLockedOut}
                  value={identifier}
                  onChange={(e) => {
                    setIdentifier(e.target.value);
                    setPinError('');
                  }}
                  placeholder="예: 홍길동 또는 admin"
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-sky-500 focus:outline-none disabled:opacity-50"
                />
              </div>

              <div>
                <label
                  htmlFor="unlock-staff-pin"
                  className="mb-1 block text-xs font-semibold text-slate-300"
                >
                  교직원 PIN 4자리
                </label>
                <input
                  id="unlock-staff-pin"
                  type="password"
                  inputMode="numeric"
                  maxLength={4}
                  disabled={verifying || isLockedOut}
                  value={pin}
                  onChange={(e) => {
                    setPin(e.target.value.replace(/\D/g, '').slice(0, 4));
                    setPinError('');
                  }}
                  placeholder="숫자 4자리"
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-center font-mono-tabular text-lg tracking-[0.4em] text-white placeholder:tracking-normal placeholder:text-sm placeholder:text-slate-500 focus:border-sky-500 focus:outline-none disabled:opacity-50"
                />
              </div>

              {pinError && !isLockedOut && (
                <p className="text-xs font-medium text-rose-400 break-keep" role="alert">
                  {pinError}
                </p>
              )}

              <button
                type="submit"
                disabled={verifying || isLockedOut}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-amber-500 py-2.5 text-sm font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-50 transition-colors cursor-pointer"
              >
                {verifying ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    교직원 확인 중...
                  </>
                ) : (
                  <>
                    <Unlock className="h-4 w-4" />
                    인증 후 교실 다시 선택하기
                  </>
                )}
              </button>
            </form>
          )}

          <button
            type="button"
            onClick={onClose}
            className="w-full rounded-xl border border-slate-700 bg-slate-800/80 py-2.5 text-xs font-semibold text-slate-300 hover:bg-slate-800 hover:text-white transition-colors cursor-pointer"
          >
            취소 (현재 교실 유지)
          </button>
        </div>
      </div>
    </div>
  );
};
