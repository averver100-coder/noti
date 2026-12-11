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

  // 3초 길게 누르기 상태
  const [holdProgress, setHoldProgress] = useState<number>(0);
  const [isHolding, setIsHolding] = useState<boolean>(false);
  const holdStartRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const unlockedRef = useRef<boolean>(false);

  // 교직원 PIN 인증 상태
  const [identifier, setIdentifier] = useState<string>(() => getStoredLastLoginId());
  const [pin, setPin] = useState<string>('');
  const [verifying, setVerifying] = useState<boolean>(false);
  const [pinError, setPinError] = useState<string>('');

  const cancelHold = useCallback(() => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    holdStartRef.current = null;
    setIsHolding(false);
    if (!unlockedRef.current) {
      setHoldProgress(0);
    }
  }, []);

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
        onClose();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      cancelHold();
    };
  }, [isOpen, onClose, cancelHold]);

  if (!isOpen) return null;

  const startHold = () => {
    if (unlockedRef.current) return;
    cancelHold();
    setIsHolding(true);
    holdStartRef.current = performance.now();

    const step = (now: number) => {
      if (holdStartRef.current === null) return;
      const elapsed = now - holdStartRef.current;
      const ratio = Math.min(1, elapsed / HOLD_DURATION_MS);
      setHoldProgress(ratio);

      if (ratio >= 1) {
        unlockedRef.current = true;
        setIsHolding(false);
        holdStartRef.current = null;
        rafRef.current = null;
        onConfirmReset();
        return;
      }
      rafRef.current = window.requestAnimationFrame(step);
    };

    rafRef.current = window.requestAnimationFrame(step);
  };

  const remainingSeconds = Math.max(0, ((1 - holdProgress) * HOLD_DURATION_MS) / 1000);

  const handlePinUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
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
        onConfirmReset();
      } else {
        setPinError('인증에 실패했습니다. 이름(ID)과 PIN을 확인해 주세요.');
      }
    } catch (err) {
      setPinError(err instanceof Error ? err.message : '교직원 인증 중 오류가 발생했습니다.');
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
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault();
                  startHold();
                }}
                onPointerUp={cancelHold}
                onPointerLeave={cancelHold}
                onPointerCancel={cancelHold}
                onContextMenu={(e) => e.preventDefault()}
                className="relative w-full overflow-hidden rounded-xl border border-amber-400/60 bg-slate-950 py-5 px-4 text-center select-none touch-none cursor-pointer transition-colors hover:border-amber-300"
              >
                {/* 진행 바 배경 */}
                <div
                  className="pointer-events-none absolute inset-y-0 left-0 bg-gradient-to-r from-amber-500/35 to-rose-500/45 transition-[width] duration-75"
                  style={{ width: `${Math.round(holdProgress * 100)}%` }}
                />
                <div className="relative z-10 flex flex-col items-center justify-center gap-1.5">
                  {holdProgress >= 1 ? (
                    <Unlock className="h-6 w-6 text-emerald-300" />
                  ) : (
                    <Lock
                      className={`h-6 w-6 ${
                        isHolding ? 'text-amber-300 animate-pulse' : 'text-slate-300'
                      }`}
                    />
                  )}
                  <span className="text-sm font-bold text-white">
                    {isHolding
                      ? `계속 누르고 있으세요... (${remainingSeconds.toFixed(1)}초)`
                      : '여기를 3초간 길게 눌러 교실 변경'}
                  </span>
                  <span className="text-[11px] text-slate-400">
                    중간에 손을 떼면 잠금 해제가 취소됩니다.
                  </span>
                </div>
              </button>
            </div>
          ) : (
            <form onSubmit={(e) => void handlePinUnlock(e)} className="space-y-3">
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
                  value={identifier}
                  onChange={(e) => {
                    setIdentifier(e.target.value);
                    setPinError('');
                  }}
                  placeholder="예: 홍길동 또는 admin"
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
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
                  value={pin}
                  onChange={(e) => {
                    setPin(e.target.value.replace(/\D/g, '').slice(0, 4));
                    setPinError('');
                  }}
                  placeholder="숫자 4자리"
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-center font-mono-tabular text-lg tracking-[0.4em] text-white placeholder:tracking-normal placeholder:text-sm placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
                />
              </div>

              {pinError && (
                <p className="text-xs font-medium text-rose-400" role="alert">
                  {pinError}
                </p>
              )}

              <button
                type="submit"
                disabled={verifying}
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
