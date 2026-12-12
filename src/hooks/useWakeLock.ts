import { useCallback, useEffect, useRef, useState } from 'react';

export function useWakeLock(enabled = true) {
  const [supported] = useState<boolean>(
    () => typeof navigator !== 'undefined' && 'wakeLock' in navigator,
  );
  const [active, setActive] = useState(false);
  const sentinelRef = useRef<WakeLockSentinel | null>(null);
  const enabledRef = useRef<boolean>(enabled);
  enabledRef.current = enabled;

  const requestLock = useCallback(async () => {
    if (!supported || !enabledRef.current) return;
    if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
    try {
      if (sentinelRef.current && !sentinelRef.current.released) {
        setActive(true);
        return;
      }
      const sentinel = await navigator.wakeLock.request('screen');
      if (!enabledRef.current) {
        try {
          await sentinel.release();
        } catch {
          // 무시
        }
        sentinelRef.current = null;
        setActive(false);
        return;
      }
      sentinelRef.current = sentinel;
      setActive(true);
      sentinel.addEventListener('release', () => {
        if (sentinelRef.current === sentinel) {
          sentinelRef.current = null;
        }
        setActive(false);
      });
    } catch {
      setActive(false);
    }
  }, [supported]);

  const releaseLock = useCallback(async () => {
    const sentinel = sentinelRef.current;
    sentinelRef.current = null;
    try {
      if (sentinel && !sentinel.released) {
        await sentinel.release();
      }
    } catch {
      // 무시
    } finally {
      setActive(false);
    }
  }, []);

  useEffect(() => {
    if (enabled) {
      void requestLock();
    } else {
      void releaseLock();
    }
  }, [enabled, requestLock, releaseLock]);

  useEffect(() => {
    if (!supported || !enabled) {
      return undefined;
    }

    const ensureLock = () => {
      if (enabledRef.current && document.visibilityState === 'visible') {
        if (!sentinelRef.current || sentinelRef.current.released) {
          void requestLock();
        }
      }
    };

    document.addEventListener('visibilitychange', ensureLock);
    window.addEventListener('pointerdown', ensureLock, { passive: true });
    window.addEventListener('click', ensureLock, { passive: true });
    window.addEventListener('keydown', ensureLock, { passive: true });

    return () => {
      document.removeEventListener('visibilitychange', ensureLock);
      window.removeEventListener('pointerdown', ensureLock);
      window.removeEventListener('click', ensureLock);
      window.removeEventListener('keydown', ensureLock);
      void releaseLock();
    };
  }, [supported, enabled, requestLock, releaseLock]);

  return { supported, enabled, active };
}
