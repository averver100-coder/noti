import { useCallback, useEffect, useRef, useState } from 'react';
import { STORAGE_KEYS } from '../constants/config';

export function useWakeLock() {
  const [supported] = useState<boolean>(
    () => typeof navigator !== 'undefined' && 'wakeLock' in navigator,
  );
  const [enabled, setEnabled] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.WAKE_LOCK_ENABLED);
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });
  const [active, setActive] = useState(false);
  const sentinelRef = useRef<WakeLockSentinel | null>(null);

  const requestLock = useCallback(async () => {
    if (!supported || document.visibilityState !== 'visible') return;
    try {
      if (sentinelRef.current && !sentinelRef.current.released) {
        setActive(true);
        return;
      }
      const sentinel = await navigator.wakeLock.request('screen');
      sentinelRef.current = sentinel;
      setActive(true);
      sentinel.addEventListener('release', () => {
        setActive(false);
      });
    } catch {
      setActive(false);
    }
  }, [supported]);

  const releaseLock = useCallback(async () => {
    try {
      if (sentinelRef.current && !sentinelRef.current.released) {
        await sentinelRef.current.release();
      }
    } catch {
      // 무시
    } finally {
      sentinelRef.current = null;
      setActive(false);
    }
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.WAKE_LOCK_ENABLED, String(enabled));
    } catch {
      // 무시
    }

    if (enabled) {
      void requestLock();
    } else {
      void releaseLock();
    }
  }, [enabled, requestLock, releaseLock]);

  useEffect(() => {
    const handleVisibility = () => {
      if (enabled && document.visibilityState === 'visible') {
        void requestLock();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      void releaseLock();
    };
  }, [enabled, requestLock, releaseLock]);

  const toggle = useCallback(() => {
    setEnabled((prev) => !prev);
  }, []);

  return { supported, enabled, active, toggle };
}
