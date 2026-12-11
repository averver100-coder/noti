import { useEffect, useState } from 'react';

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

interface PwaInstallState {
  deferredPrompt: BeforeInstallPromptEvent | null;
  isInstalled: boolean;
  isIOS: boolean;
  isAndroid: boolean;
}

function checkStandaloneMode(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (window.self !== window.top) {
      return false;
    }
  } catch {
    return false;
  }
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

function detectPlatformFlags() {
  if (typeof window === 'undefined') {
    return { isIOS: false, isAndroid: false };
  }
  const ua = window.navigator.userAgent.toLowerCase();
  const isIOSDevice =
    /iphone|ipad|ipod/.test(ua) ||
    (window.navigator.platform === 'MacIntel' && window.navigator.maxTouchPoints > 1);
  const isAndroidDevice = /android/.test(ua);
  return { isIOS: isIOSDevice, isAndroid: isAndroidDevice };
}

const platformFlags = detectPlatformFlags();

let globalState: PwaInstallState = {
  deferredPrompt: null,
  isInstalled: checkStandaloneMode(),
  isIOS: platformFlags.isIOS,
  isAndroid: platformFlags.isAndroid,
};

const listeners = new Set<(next: PwaInstallState) => void>();

function notifyListeners() {
  const snapshot = { ...globalState };
  listeners.forEach((listener) => listener(snapshot));
}

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e: Event) => {
    e.preventDefault();
    globalState = {
      ...globalState,
      deferredPrompt: e as BeforeInstallPromptEvent,
    };
    notifyListeners();
  });

  window.addEventListener('appinstalled', () => {
    globalState = {
      ...globalState,
      isInstalled: true,
      deferredPrompt: null,
    };
    notifyListeners();
  });

  const mediaQuery = window.matchMedia('(display-mode: standalone)');
  const handleDisplayModeChange = () => {
    globalState = {
      ...globalState,
      isInstalled: checkStandaloneMode(),
    };
    notifyListeners();
  };
  if (typeof mediaQuery.addEventListener === 'function') {
    mediaQuery.addEventListener('change', handleDisplayModeChange);
  }
}

export function usePWAInstall() {
  const [state, setState] = useState<PwaInstallState>(() => ({
    ...globalState,
    isInstalled: checkStandaloneMode(),
  }));

  useEffect(() => {
    const sync = (next: PwaInstallState) => setState(next);
    listeners.add(sync);
    setState({
      ...globalState,
      isInstalled: checkStandaloneMode(),
    });
    return () => {
      listeners.delete(sync);
    };
  }, []);

  const install = async (): Promise<'accepted' | 'dismissed' | 'unavailable'> => {
    const promptEvent = globalState.deferredPrompt;
    if (!promptEvent) return 'unavailable';
    try {
      await promptEvent.prompt();
      const { outcome } = await promptEvent.userChoice;
      globalState = {
        ...globalState,
        isInstalled: outcome === 'accepted' ? true : globalState.isInstalled,
        deferredPrompt: null,
      };
      notifyListeners();
      return outcome === 'accepted' ? 'accepted' : 'dismissed';
    } catch {
      globalState = {
        ...globalState,
        deferredPrompt: null,
      };
      notifyListeners();
      return 'unavailable';
    }
  };

  return {
    isInstallable: Boolean(state.deferredPrompt),
    isInstalled: state.isInstalled,
    isIOS: state.isIOS,
    isAndroid: state.isAndroid,
    install,
  };
}
