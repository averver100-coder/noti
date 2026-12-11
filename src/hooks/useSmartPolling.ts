import { useCallback, useEffect, useRef } from 'react';

interface UseSmartPollingOptions {
  enabled: boolean;
  intervalMs: number;
  onPoll: (reason: 'init' | 'interval' | 'visibility' | 'online' | 'manual') => Promise<void> | void;
  skipVisibilityPoll?: boolean;
}

/**
 * 절전(대기 모드) 해제 즉시 감지 및 스마트 폴링 훅:
 * 1. 화면이 visible 상태가 되는 즉시 지연 없이 강제 폴링 실행 (skipVisibilityPoll 미지정 시)
 * 2. 네트워크(online) 복구 시 즉시 강제 폴링 실행
 * 3. 화면이 visible 상태일 때만 intervalMs 간격으로 폴링, hidden 시 타이머 완전 정지
 */
export function useSmartPolling({
  enabled,
  intervalMs,
  onPoll,
  skipVisibilityPoll = false,
}: UseSmartPollingOptions) {
  const onPollRef = useRef(onPoll);
  onPollRef.current = onPoll;

  const timerRef = useRef<number | null>(null);
  const inFlightRef = useRef(false);

  const runPoll = useCallback(async (reason: 'init' | 'interval' | 'visibility' | 'online' | 'manual') => {
    if (inFlightRef.current && reason === 'interval') {
      return;
    }
    inFlightRef.current = true;
    try {
      await onPollRef.current(reason);
    } finally {
      inFlightRef.current = false;
    }
  }, []);

  const stopTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const startTimer = useCallback(() => {
    stopTimer();
    if (!enabled) return;
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
      return;
    }
    timerRef.current = window.setInterval(() => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        void runPoll('interval');
      }
    }, intervalMs);
  }, [enabled, intervalMs, runPoll, stopTimer]);

  useEffect(() => {
    if (!enabled) {
      stopTimer();
      return;
    }

    if (typeof document === 'undefined' || document.visibilityState === 'visible') {
      void runPoll('init');
      startTimer();
    }

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        // 대기/절전 해제 시 타이머 재개 (+ 옵션에 따라 즉시 폴링)
        if (!skipVisibilityPoll) {
          void runPoll('visibility');
        }
        startTimer();
      } else {
        // 화면 꺼짐 시 불필요한 백그라운드 타이머 정지
        stopTimer();
      }
    };

    const handleOnline = () => {
      // Wi-Fi 절전 복구 직후 즉시 강제 폴링
      if (document.visibilityState === 'visible') {
        void runPoll('online');
        startTimer();
      }
    };

    const handleFocus = () => {
      if (!skipVisibilityPoll && document.visibilityState === 'visible') {
        void runPoll('visibility');
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('online', handleOnline);
    window.addEventListener('focus', handleFocus);

    return () => {
      stopTimer();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('focus', handleFocus);
    };
  }, [enabled, runPoll, skipVisibilityPoll, startTimer, stopTimer]);

  const triggerManualSync = useCallback(() => {
    return runPoll('manual');
  }, [runPoll]);

  return { triggerManualSync };
}
