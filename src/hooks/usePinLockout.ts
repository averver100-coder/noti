import { useCallback, useEffect, useRef, useState } from 'react';
import {
  LOGIN_LOCKOUT_MS,
  LOGIN_MAX_FAILURES,
  type LoginCooldownState,
  formatKoreanLockoutRemaining,
  getStoredGasUrl,
  loadLoginCooldown,
  saveLoginCooldown,
} from '../constants/config';
import { GasApiError, fetchPinLockStatus } from '../services/gasApi';

export interface UsePinLockoutOptions {
  /** 로컬 저장소 및 서버 잠금 조회용 스코프 ('class_setup' 또는 'user:...' 등) */
  scopeKey: string;
  /** 서버 조회 파라미터 */
  serverScope?: 'class_setup';
  serverDeviceId?: string;
  serverRoomId?: string;
  serverUserId?: string;
  serverIdentifier?: string;
  /** 잠금 상태일 때 서버 해제 여부를 자동 확인할 주기(ms). 0이면 비활성 */
  pollWhileLockedMs?: number;
  /** 모달/화면이 열려 있는지 여부 (false일 때는 서버 조회 및 타이머 일시 중지) */
  enabled?: boolean;
  /** 타이핑 중인 자유 입력 필드일 경우 서버 조회 디바운스(ms) */
  syncDebounceMs?: number;
  /** 잠금 해제 시 호출할 콜백 (예: 에러 문구 초기화) */
  onUnlock?: () => void;
}

export interface PinErrorResult {
  handled: boolean;
  locked: boolean;
  message: string;
}

const DEFAULT_LOCKED_HEADER = 'PIN 입력 오류가 5회 누적되어 10분간 입력이 제한됩니다.';

export function usePinLockout({
  scopeKey,
  serverScope,
  serverDeviceId,
  serverRoomId,
  serverUserId,
  serverIdentifier,
  pollWhileLockedMs = 0,
  enabled = true,
  syncDebounceMs = 0,
  onUnlock,
}: UsePinLockoutOptions) {
  const normalizedScope = scopeKey.trim().toLowerCase() || 'default';
  const [cooldown, setCooldown] = useState<LoginCooldownState>(() =>
    loadLoginCooldown(normalizedScope),
  );
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const onUnlockRef = useRef(onUnlock);
  onUnlockRef.current = onUnlock;
  const wasLockedRef = useRef<boolean>(false);

  // 스코프 변경 시 로컬 저장소 상태 복원
  useEffect(() => {
    setCooldown(loadLoginCooldown(normalizedScope));
    setNowMs(Date.now());
  }, [normalizedScope, enabled]);

  const syncFromServer = useCallback(async (): Promise<{
    ok: boolean;
    locked: boolean;
    remainingSeconds: number;
  } | null> => {
    const gasUrl = getStoredGasUrl();
    if (!gasUrl) return null;

    const cleanDeviceId = serverDeviceId?.trim() || '';
    const cleanRoomId = serverRoomId?.trim() || '';
    const cleanUserId = serverUserId?.trim() || '';
    const cleanIdentifier = serverIdentifier?.trim() || '';
    if (!serverScope && !cleanDeviceId && !cleanRoomId && !cleanUserId && !cleanIdentifier) {
      return null;
    }

    try {
      const res = await fetchPinLockStatus(gasUrl, {
        scope: serverScope,
        deviceId: cleanDeviceId || undefined,
        roomId: cleanRoomId || undefined,
        userId: cleanUserId || undefined,
        identifier: cleanIdentifier || undefined,
      });
      if (!res.ok) return null;
      const now = Date.now();
      if (res.locked && res.remainingSeconds > 0) {
        const nextState: LoginCooldownState = {
          failCount: LOGIN_MAX_FAILURES,
          lockedUntil: now + res.remainingSeconds * 1000,
        };
        setCooldown(nextState);
        saveLoginCooldown(nextState, normalizedScope);
        setNowMs(now);
        wasLockedRef.current = true;
        return { ok: true, locked: true, remainingSeconds: res.remainingSeconds };
      }

      const cleared: LoginCooldownState = {
        failCount: typeof res.failCount === 'number' ? Math.max(0, res.failCount) : 0,
        lockedUntil: 0,
      };
      setCooldown(cleared);
      saveLoginCooldown(cleared, normalizedScope);
      setNowMs(now);
      if (wasLockedRef.current) {
        wasLockedRef.current = false;
        onUnlockRef.current?.();
      }
      return { ok: true, locked: false, remainingSeconds: 0 };
    } catch {
      return null;
    }
  }, [normalizedScope, serverScope, serverDeviceId, serverRoomId, serverUserId, serverIdentifier]);

  // 서버 측 잠금 상태 동기화 (새로고침·탭 재오픈·localStorage 초기화에도 서버 잠금 즉시 반영)
  useEffect(() => {
    if (!enabled) return;
    const cleanDeviceId = serverDeviceId?.trim() || '';
    const cleanRoomId = serverRoomId?.trim() || '';
    const cleanUserId = serverUserId?.trim() || '';
    const cleanIdentifier = serverIdentifier?.trim() || '';
    if (!serverScope && !cleanDeviceId && !cleanRoomId && !cleanUserId && !cleanIdentifier) {
      return;
    }

    let cancelled = false;
    const runSync = () => {
      if (cancelled) return;
      void syncFromServer();
    };

    if (syncDebounceMs > 0) {
      const timer = window.setTimeout(runSync, syncDebounceMs);
      return () => {
        cancelled = true;
        window.clearTimeout(timer);
      };
    }

    runSync();
    return () => {
      cancelled = true;
    };
  }, [
    enabled,
    serverScope,
    serverDeviceId,
    serverRoomId,
    serverUserId,
    serverIdentifier,
    syncDebounceMs,
    syncFromServer,
  ]);

  // 1초 카운트다운 타이머 및 만료 자동 해제
  useEffect(() => {
    if (!enabled || cooldown.lockedUntil <= 0) return;

    const tick = () => {
      const current = Date.now();
      setNowMs(current);
      if (current >= cooldown.lockedUntil) {
        const cleared: LoginCooldownState = { failCount: 0, lockedUntil: 0 };
        setCooldown(cleared);
        saveLoginCooldown(cleared, normalizedScope);
        onUnlockRef.current?.();
      }
    };

    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [enabled, cooldown.lockedUntil, normalizedScope]);

  const isLockedOut = cooldown.lockedUntil > nowMs;
  wasLockedRef.current = isLockedOut;
  const remainingMs = Math.max(0, cooldown.lockedUntil - nowMs);
  const remainingText = formatKoreanLockoutRemaining(remainingMs);
  const lockBannerMessage = `보안을 위해 ${remainingText} 동안 입력이 제한됩니다.`;

  // 잠금 상태 중 서버 해제 여부를 주기적으로 폴링 (+ 탭 복귀/포커스 시 즉시 확인)
  useEffect(() => {
    if (!enabled || !isLockedOut || pollWhileLockedMs <= 0) return;

    const timer = window.setInterval(() => {
      void syncFromServer();
    }, pollWhileLockedMs);

    const handleFocusOrVisible = () => {
      if (document.visibilityState === 'visible') {
        void syncFromServer();
      }
    };
    window.addEventListener('focus', handleFocusOrVisible);
    document.addEventListener('visibilitychange', handleFocusOrVisible);

    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', handleFocusOrVisible);
      document.removeEventListener('visibilitychange', handleFocusOrVisible);
    };
  }, [enabled, isLockedOut, pollWhileLockedMs, syncFromServer]);
  const remainingAttempts = isLockedOut
    ? 0
    : Math.max(1, LOGIN_MAX_FAILURES - cooldown.failCount);

  const resetLockout = useCallback(() => {
    const cleared: LoginCooldownState = { failCount: 0, lockedUntil: 0 };
    setCooldown(cleared);
    saveLoginCooldown(cleared, normalizedScope);
  }, [normalizedScope]);

  const applyPinError = useCallback(
    (err: unknown, fallbackPrefix = 'PIN 번호가 올바르지 않습니다.'): PinErrorResult => {
      if (!(err instanceof GasApiError)) {
        return {
          handled: false,
          locked: false,
          message: err instanceof Error ? err.message : '인증 처리 중 오류가 발생했습니다.',
        };
      }

      const now = Date.now();
      const maxAttempts =
        typeof err.maxAttempts === 'number' && err.maxAttempts > 0
          ? err.maxAttempts
          : LOGIN_MAX_FAILURES;

      // 1) 서버가 명시적으로 잠금(locked: true)을 반환한 경우
      if (err.locked) {
        const seconds =
          typeof err.remainingSeconds === 'number' && err.remainingSeconds > 0
            ? err.remainingSeconds
            : Math.ceil(LOGIN_LOCKOUT_MS / 1000);
        const nextState: LoginCooldownState = {
          failCount: maxAttempts,
          lockedUntil: now + seconds * 1000,
        };
        setCooldown(nextState);
        saveLoginCooldown(nextState, normalizedScope);
        setNowMs(now);
        return {
          handled: true,
          locked: true,
          message: err.message || DEFAULT_LOCKED_HEADER,
        };
      }

      // 2) PIN 불일치(authFailed: true)
      if (err.authFailed) {
        const nextFailCount =
          typeof err.failCount === 'number' && err.failCount > 0
            ? err.failCount
            : cooldown.failCount + 1;

        if (nextFailCount >= maxAttempts) {
          const nextState: LoginCooldownState = {
            failCount: maxAttempts,
            lockedUntil: now + LOGIN_LOCKOUT_MS,
          };
          setCooldown(nextState);
          saveLoginCooldown(nextState, normalizedScope);
          setNowMs(now);
          return {
            handled: true,
            locked: true,
            message: DEFAULT_LOCKED_HEADER,
          };
        }

        const nextRemaining =
          typeof err.remainingAttempts === 'number'
            ? Math.max(0, err.remainingAttempts)
            : Math.max(0, maxAttempts - nextFailCount);
        const nextState: LoginCooldownState = {
          failCount: nextFailCount,
          lockedUntil: 0,
        };
        setCooldown(nextState);
        saveLoginCooldown(nextState, normalizedScope);

        const formattedMessage = err.message.includes('남은 시도')
          ? err.message
          : `${fallbackPrefix} (남은 시도: ${nextRemaining}/${maxAttempts}회)`;

        return {
          handled: true,
          locked: false,
          message: formattedMessage,
        };
      }

      return {
        handled: false,
        locked: false,
        message: err.message || '인증 처리 중 오류가 발생했습니다.',
      };
    },
    [cooldown.failCount, normalizedScope],
  );

  return {
    isLockedOut,
    remainingMs,
    remainingText,
    lockBannerTitle: DEFAULT_LOCKED_HEADER,
    lockBannerMessage,
    failCount: cooldown.failCount,
    remainingAttempts,
    applyPinError,
    resetLockout,
    syncFromServer,
  };
}
