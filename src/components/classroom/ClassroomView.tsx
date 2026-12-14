import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Bell,
  Check,
  ClipboardList,
  Maximize2,
  Minus,
  Palette,
  Settings,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import {
  DEFAULT_STANDBY_WIDGETS,
  DEFAULT_SYSTEM_SETTINGS,
  DEFAULT_TTIME_API_URL,
  POLL_INTERVAL_MS,
  STORAGE_KEYS,
  getFixedRoom,
  getOrCreateDeviceId,
  getStoredGasUrl,
  loadCachedStandbyTheme,
  loadCachedWidgetOrder,
  parseWidgetOrder,
  sanitizeStandbyWidgetSettings,
  saveCachedStandbyTheme,
  saveCachedWidgetOrder,
  saveFixedRoom,
  serializeWidgetOrder,
  syncServerStandbyTheme,
} from '../../constants/config';
import {
  STANDBY_THEMES,
  STANDBY_THEME_LIST,
  parseStandbyTheme,
} from '../../constants/standbyThemes';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';
import { useSmartPolling } from '../../hooks/useSmartPolling';
import { useWakeLock } from '../../hooks/useWakeLock';
import { ackNotice, fetchBoardSync, sendBoardStateHeartbeat } from '../../services/gasApi';
import type {
  Notice,
  PendingAckItem,
  RoomInfo,
  StandbyThemeId,
  StandbyWidgetKey,
  SystemSettings,
} from '../../types';
import {
  formatClockHMS,
  formatKoreanDateFull,
  formatShortDateTime,
  isNoticeExpired,
  isSameLocalDay,
} from '../../utils/date';
import { evaluateNoticeSilence, findActiveClassPeriod } from '../../utils/schedule';
import { formatClassName } from '../../utils/room';
import {
  playNoticeChime,
  speakNoticeText,
  stopSpeaking,
  unlockAudioContext,
} from '../../utils/sound';
import { BrandLogo } from '../common/BrandLogo';
import { Footer } from '../common/Footer';
import { AckedNoticesModal } from './AckedNoticesModal';
import { NoticeOverlay } from './NoticeOverlay';
import { RoomChangeLockModal } from './RoomChangeLockModal';
import { StandbyWidgetsSection } from './StandbyWidgetsSection';

interface ClassroomViewProps {
  roomCode: string;
  initialRoomName?: string;
  isPreviewMode?: boolean;
  initialToastMessage?: string | null;
  onClearInitialToast?: () => void;
  onRemoteRoomChanged?: (newRoomCode: string, newRoomName: string) => void;
  onResetFixedRoom: () => void;
}

function loadLocalAckedIds(roomCode: string): string[] {
  try {
    const raw = localStorage.getItem(`${STORAGE_KEYS.ACKED_PREFIX}${roomCode}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : [];
  } catch {
    return [];
  }
}

function saveLocalAckedIds(roomCode: string, ids: string[]) {
  try {
    // 최근 200건만 유지하여 로컬스토리지 용량 최적화
    const trimmed = Array.from(new Set(ids)).slice(-200);
    localStorage.setItem(`${STORAGE_KEYS.ACKED_PREFIX}${roomCode}`, JSON.stringify(trimmed));
  } catch {
    // 무시
  }
}

function loadPendingAcks(roomCode: string): PendingAckItem[] {
  try {
    const raw = localStorage.getItem(`${STORAGE_KEYS.PENDING_ACKS_PREFIX}${roomCode}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function savePendingAcks(roomCode: string, items: PendingAckItem[]) {
  try {
    localStorage.setItem(`${STORAGE_KEYS.PENDING_ACKS_PREFIX}${roomCode}`, JSON.stringify(items));
  } catch {
    // 무시
  }
}

export const ClassroomView: React.FC<ClassroomViewProps> = ({
  roomCode,
  initialRoomName,
  isPreviewMode = false,
  initialToastMessage,
  onClearInitialToast,
  onRemoteRoomChanged,
  onResetFixedRoom,
}) => {
  const gasUrl = getStoredGasUrl();
  const isOnline = useOnlineStatus();
  const isAndroidDevice =
    typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent);
  const deviceId = useMemo(
    () => (isPreviewMode ? '' : getOrCreateDeviceId()),
    [isPreviewMode],
  );

  const [now, setNow] = useState<Date>(() => new Date());
  const [roomInfo, setRoomInfo] = useState<RoomInfo>(() => ({
    roomCode,
    roomName: (initialRoomName || '').trim() || roomCode,
    ip: '',
    registered: Boolean((initialRoomName || '').trim()),
  }));
  const [isRoomChangeModalOpen, setIsRoomChangeModalOpen] = useState(false);
  const [isAckedListOpen, setIsAckedListOpen] = useState(false);
  const [replayingNotice, setReplayingNotice] = useState<Notice | null>(null);
  const [notices, setNotices] = useState<Notice[]>([]);
  const [ackedIds, setAckedIds] = useState<string[]>(() => loadLocalAckedIds(roomCode));
  const [connectionState, setConnectionState] = useState<'connected' | 'error' | 'unconfigured'>(
    gasUrl ? 'connected' : 'unconfigured',
  );
  const [lastSyncAt, setLastSyncAt] = useState<string>('');
  const [syncError, setSyncError] = useState<string>('');
  const [isSyncing, setIsSyncing] = useState(false);
  const [isAckSubmitting, setIsAckSubmitting] = useState(false);
  const [widgetOrder, setWidgetOrder] = useState<StandbyWidgetKey[]>(() =>
    loadCachedWidgetOrder(),
  );
  const [activeThemeId, setActiveThemeId] = useState<StandbyThemeId>(() =>
    loadCachedStandbyTheme(),
  );
  const [serverThemeId, setServerThemeId] = useState<StandbyThemeId>(() =>
    loadCachedStandbyTheme(),
  );
  const [isThemeMenuOpen, setIsThemeMenuOpen] = useState(false);
  const themeMenuRef = useRef<HTMLDivElement | null>(null);
  const [systemSettings, setSystemSettings] = useState<SystemSettings>(() => {
    const initialOrder = loadCachedWidgetOrder();
    const initialTheme = loadCachedStandbyTheme();
    return {
      ...DEFAULT_SYSTEM_SETTINGS,
      widgetOrder: serializeWidgetOrder(initialOrder),
      standbyTheme: initialTheme,
      standbyWidgets: {
        ...DEFAULT_STANDBY_WIDGETS,
        order: initialOrder,
        theme: initialTheme,
      },
    };
  });
  const [isMiniBarMode, setIsMiniBarMode] = useState(false);
  const [minimizeToast, setMinimizeToast] = useState<string | null>(null);

  const activeTheme = STANDBY_THEMES[activeThemeId];

  useWakeLock(systemSettings.keepScreenAwake !== false);

  const [soundEnabled] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.SOUND_ENABLED);
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });

  const lastVersionRef = useRef<string>('');
  const widgetOrderKeyRef = useRef<string>(serializeWidgetOrder(widgetOrder));
  const playedNoticeIdsRef = useRef<Set<string>>(new Set());
  const minimizeToastTimerRef = useRef<number | null>(null);
  const prevWindowBoundsRef = useRef<{
    width: number;
    height: number;
    left: number;
    top: number;
    wasFullscreen: boolean;
  } | null>(null);

  // 1초 간격 실시간 디지털 시계
  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(new Date());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  // 첫 터치/클릭 시 Web Audio API 컨텍스트 자동 활성화
  useEffect(() => {
    const handleUnlock = async () => {
      await unlockAudioContext();
    };
    window.addEventListener('pointerdown', handleUnlock, { passive: true });
    window.addEventListener('keydown', handleUnlock, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', handleUnlock);
      window.removeEventListener('keydown', handleUnlock);
    };
  }, []);

  useEffect(() => {
    return () => {
      if (minimizeToastTimerRef.current !== null) {
        window.clearTimeout(minimizeToastTimerRef.current);
      }
    };
  }, []);

  // 테마 선택 팝오버 바깥 클릭 / ESC 닫기
  useEffect(() => {
    if (!isThemeMenuOpen) return;
    const handlePointerDown = (e: PointerEvent) => {
      if (themeMenuRef.current && !themeMenuRef.current.contains(e.target as Node)) {
        setIsThemeMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsThemeMenuOpen(false);
      }
    };
    window.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isThemeMenuOpen]);

  const handleSelectTheme = useCallback((nextThemeId: StandbyThemeId) => {
    const normalized = saveCachedStandbyTheme(nextThemeId);
    setActiveThemeId(normalized);
    setIsThemeMenuOpen(false);
  }, []);

  // 오프라인 동안 쌓인 미전송 확인 로그 재전송
  const flushPendingAcks = useCallback(async () => {
    if (!gasUrl || !navigator.onLine) return;
    const pending = loadPendingAcks(roomCode);
    if (pending.length === 0) return;

    const remaining: PendingAckItem[] = [];
    for (const item of pending) {
      try {
        await ackNotice(gasUrl, item.roomCode, item.noticeId);
      } catch {
        remaining.push(item);
      }
    }
    savePendingAcks(roomCode, remaining);
  }, [gasUrl, roomCode]);

  const syncWithServer = useCallback(
    async (reason: string, explicitState?: 'visible' | 'hidden') => {
      const currentGasUrl = getStoredGasUrl();
      if (!currentGasUrl) {
        setConnectionState('unconfigured');
        return;
      }

      const currentScreenState: 'visible' | 'hidden' =
        explicitState ||
        (typeof document !== 'undefined' && document.visibilityState === 'hidden'
          ? 'hidden'
          : 'visible');

      setIsSyncing(true);
      try {
        await flushPendingAcks();
        const res = await fetchBoardSync(
          currentGasUrl,
          roomCode,
          currentScreenState,
          deviceId || undefined,
        );
        setConnectionState('connected');
        setSyncError('');
        setLastSyncAt(formatClockHMS(new Date()));

        // 관리자가 서버에서 이 기기의 할당 학급을 원격 변경한 경우 PIN/새로고침 없이 즉시 자동 전환
        const reassignedRoomId = (res.assignedRoomId || '').trim();
        if (
          !isPreviewMode &&
          res.roomChanged &&
          reassignedRoomId &&
          reassignedRoomId !== roomCode
        ) {
          const reassignedRoomName = (
            res.assignedRoomName ||
            res.roomInfo?.roomName ||
            reassignedRoomId
          ).trim();
          onRemoteRoomChanged?.(reassignedRoomId, reassignedRoomName);
          return;
        }

        if (res.roomInfo) {
          setRoomInfo(res.roomInfo);
          if (!isPreviewMode && res.roomInfo.registered && getFixedRoom() === roomCode) {
            saveFixedRoom(roomCode, formatClassName(res.roomInfo.roomName));
          }
        }

        // 시스템 설정(원격 새로고침 토큰 · 시험/수업 자동 무음)은 공지 버전과 무관하게 매 폴링마다 즉시 반영
        if (res.systemSettings) {
          const incomingToken = (res.systemSettings.clientReloadToken || '').trim();
          if (incomingToken) {
            let shouldReload = false;
            try {
              const storedToken = localStorage.getItem(STORAGE_KEYS.RELOAD_TOKEN);
              if (!storedToken) {
                localStorage.setItem(STORAGE_KEYS.RELOAD_TOKEN, incomingToken);
              } else if (storedToken !== incomingToken) {
                localStorage.setItem(STORAGE_KEYS.RELOAD_TOKEN, incomingToken);
                shouldReload = true;
              }
            } catch {
              // 로컬 스토리지 접근 불가 시 무한 새로고침 방지를 위해 건너뜀
            }
            if (shouldReload) {
              window.location.reload();
              return;
            }
          }
          const incomingOrder = parseWidgetOrder(
            res.systemSettings.widgetOrder ?? res.systemSettings.standbyWidgets?.order,
          );
          const incomingOrderKey = serializeWidgetOrder(incomingOrder);
          saveCachedWidgetOrder(incomingOrder);
          if (incomingOrderKey !== widgetOrderKeyRef.current) {
            widgetOrderKeyRef.current = incomingOrderKey;
            setWidgetOrder(incomingOrder);
          }

          const rawServerTheme =
            res.systemSettings.standbyTheme ?? res.systemSettings.standbyWidgets?.theme;
          if (rawServerTheme) {
            const normalizedServerTheme = parseStandbyTheme(rawServerTheme);
            setServerThemeId((prev) =>
              prev === normalizedServerTheme ? prev : normalizedServerTheme,
            );
            const resolvedTheme = syncServerStandbyTheme(normalizedServerTheme);
            setActiveThemeId((prev) => (prev === resolvedTheme ? prev : resolvedTheme));
          }

          setSystemSettings((prev) =>
            JSON.stringify(prev) === JSON.stringify(res.systemSettings)
              ? prev
              : res.systemSettings!,
          );
        }

        // 버전 변경 여부 또는 강제 동기화 여부 확인 후 불필요한 리렌더링 방지
        const incomingVersion = res.version || '';
        const shouldUpdateData =
          incomingVersion === '' ||
          incomingVersion !== lastVersionRef.current ||
          reason === 'init' ||
          reason === 'manual' ||
          reason === 'visibility' ||
          reason === 'online';

        if (shouldUpdateData) {
          lastVersionRef.current = incomingVersion;
          setNotices(res.notices || []);

          if (Array.isArray(res.ackedNoticeIds) && res.ackedNoticeIds.length > 0) {
            setAckedIds((prev) => {
              const merged = Array.from(new Set([...prev, ...res.ackedNoticeIds!]));
              saveLocalAckedIds(roomCode, merged);
              return merged;
            });
          }
        }
      } catch (err) {
        setConnectionState('error');
        setSyncError(err instanceof Error ? err.message : '서버 연결에 실패했습니다.');
      } finally {
        setIsSyncing(false);
      }
    },
    [deviceId, flushPendingAcks, isPreviewMode, onRemoteRoomChanged, roomCode],
  );

  const { triggerManualSync } = useSmartPolling({
    enabled: Boolean(gasUrl),
    intervalMs: POLL_INTERVAL_MS,
    onPoll: syncWithServer,
    skipVisibilityPoll: true,
  });

  // 화면 ON/OFF(또는 판서·다른 앱 전환) 시 2초 디바운스로 현재 visibilityState 즉시 보고
  const visibilityDebounceRef = useRef<number | null>(null);
  useEffect(() => {
    const handleVisibilityReport = () => {
      if (visibilityDebounceRef.current !== null) {
        window.clearTimeout(visibilityDebounceRef.current);
      }
      visibilityDebounceRef.current = window.setTimeout(() => {
        visibilityDebounceRef.current = null;
        const currentGasUrl = getStoredGasUrl();
        if (!currentGasUrl) return;
        const nextState: 'visible' | 'hidden' =
          document.visibilityState === 'hidden' ? 'hidden' : 'visible';
        if (nextState === 'visible') {
          void syncWithServer('visibility', 'visible');
        } else {
          void sendBoardStateHeartbeat(
            currentGasUrl,
            roomCode,
            'hidden',
            deviceId || undefined,
          );
        }
      }, 2000);
    };

    document.addEventListener('visibilitychange', handleVisibilityReport);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityReport);
      if (visibilityDebounceRef.current !== null) {
        window.clearTimeout(visibilityDebounceRef.current);
        visibilityDebounceRef.current = null;
      }
    };
  }, [deviceId, roomCode, syncWithServer]);

  // 미확인 활성 공지 필터링 (긴급공지 우선 정렬)
  const unackedNotices = useMemo(() => {
    const ackedSet = new Set(ackedIds);
    const list = notices.filter((n) => n.active && !ackedSet.has(n.id));
    return list.sort((a, b) => {
      if (a.type === '긴급공지' && b.type !== '긴급공지') return -1;
      if (a.type !== '긴급공지' && b.type === '긴급공지') return 1;
      return (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0);
    });
  }, [notices, ackedIds]);

  const currentAlertNotice = unackedNotices[0] || null;

  // 확인 완료(닫힘) 처리된 공지 중 아직 만료되지 않은 유효 공지 목록 (다시 보기용)
  const expiryCheckBucket = Math.floor(now.getTime() / 10000);
  const validAckedNotices = useMemo(() => {
    const ackedSet = new Set(ackedIds);
    const nowMs = expiryCheckBucket * 10000;
    return notices
      .filter((n) => n.active && ackedSet.has(n.id) && !isNoticeExpired(n.expiresAt, nowMs))
      .sort((a, b) => (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0));
  }, [notices, ackedIds, expiryCheckBucket]);

  // 새 미확인 공지가 도착하면 열려 있던 다시 보기 목록/오버레이를 즉시 닫아 새 공지를 최우선 표시
  useEffect(() => {
    if (!currentAlertNotice) return;
    setIsAckedListOpen(false);
    setReplayingNotice(null);
  }, [currentAlertNotice]);

  // 대기 화면 하단 티커용: 오늘 발송(또는 예약 도래)된 공지 및 일반안내
  const tickerNotices = useMemo(() => {
    return notices.filter(
      (n) => n.active && (n.type === '일반안내' || isSameLocalDay(n.scheduledAt || n.createdAt)),
    );
  }, [notices]);

  // 현재 시각 기준 진행 중인 수업 교시 판별 (분 단위 갱신)
  const currentMinuteBucket = now.getHours() * 60 + now.getMinutes();
  const activeClassPeriod = useMemo(
    () => findActiveClassPeriod(systemSettings.classPeriods, new Date()),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [systemSettings.classPeriods, currentMinuteBucket],
  );

  // 시험 기간 전체 무음 모드 진입 시 재생 중인 TTS 즉시 중단
  useEffect(() => {
    if (systemSettings.examSilentMode) {
      stopSpeaking();
    }
  }, [systemSettings.examSilentMode]);

  // 새 미확인 공지가 화면에 표출될 때 효과음 / TTS 재생 (시험 기간 · 수업 시간 자동 무음 적용)
  useEffect(() => {
    if (!currentAlertNotice) return;
    if (playedNoticeIdsRef.current.has(currentAlertNotice.id)) return;

    playedNoticeIdsRef.current.add(currentAlertNotice.id);

    const silence = evaluateNoticeSilence(
      currentAlertNotice.type,
      soundEnabled,
      systemSettings,
      new Date(),
    );
    if (silence.silent) {
      stopSpeaking();
      return;
    }

    void playNoticeChime(currentAlertNotice.type);
    try {
      if (localStorage.getItem(STORAGE_KEYS.TTS_ENABLED) === 'true') {
        speakNoticeText(
          currentAlertNotice.type,
          currentAlertNotice.title,
          currentAlertNotice.content,
        );
      }
    } catch {
      // 무시
    }
  }, [currentAlertNotice, soundEnabled, systemSettings]);

  const handleAcknowledge = async (noticeId: string) => {
    stopSpeaking();
    setIsAckSubmitting(true);

    // 1. 낙관적 UI & 로컬 스토리지 즉시 반영 (오프라인 시에도 교사가 화면을 닫을 수 있도록 보장)
    setAckedIds((prev) => {
      const merged = Array.from(new Set([...prev, noticeId]));
      saveLocalAckedIds(roomCode, merged);
      return merged;
    });

    const currentGasUrl = getStoredGasUrl();
    if (currentGasUrl) {
      try {
        await ackNotice(currentGasUrl, roomCode, noticeId);
      } catch {
        // 전송 실패 시 오프라인 재전송 큐에 적재
        const pending = loadPendingAcks(roomCode);
        if (!pending.some((p) => p.noticeId === noticeId)) {
          pending.push({ roomCode, noticeId, queuedAt: new Date().toISOString() });
          savePendingAcks(roomCode, pending);
        }
      }
    }

    setIsAckSubmitting(false);
  };

  const showMinimizeToast = useCallback((message: string, durationMs = 6500) => {
    if (minimizeToastTimerRef.current !== null) {
      window.clearTimeout(minimizeToastTimerRef.current);
    }
    setMinimizeToast(message);
    minimizeToastTimerRef.current = window.setTimeout(() => {
      minimizeToastTimerRef.current = null;
      setMinimizeToast(null);
    }, durationMs);
  }, []);

  // 원격 학급 변경 직후 리마운트 시 5초간 안내 토스트 표시
  useEffect(() => {
    if (!initialToastMessage) return;
    showMinimizeToast(initialToastMessage, 5000);
    onClearInitialToast?.();
  }, [initialToastMessage, onClearInitialToast, showMinimizeToast]);

  const handleRestoreFullScreen = useCallback(() => {
    setIsMiniBarMode(false);
    setMinimizeToast(null);
    if (minimizeToastTimerRef.current !== null) {
      window.clearTimeout(minimizeToastTimerRef.current);
      minimizeToastTimerRef.current = null;
    }

    const prev = prevWindowBoundsRef.current;
    try {
      const availLeft = (window.screen as Screen & { availLeft?: number }).availLeft ?? 0;
      const availTop = (window.screen as Screen & { availTop?: number }).availTop ?? 0;
      const targetW = prev?.width || window.screen.availWidth || 1280;
      const targetH = prev?.height || window.screen.availHeight || 720;
      const targetX = prev?.left ?? availLeft;
      const targetY = prev?.top ?? availTop;
      window.moveTo(targetX, targetY);
      window.resizeTo(targetW, targetH);
    } catch {
      // 브라우저 정책상 창 크기 복원 미지원 환경 무시
    }

    if (prev?.wasFullscreen && document.documentElement.requestFullscreen) {
      void document.documentElement.requestFullscreen().catch(() => {
        // 사용자 제스처 조건 미충족 시 무시
      });
    }
  }, []);

  const handleMinimizeScreen = useCallback(async () => {
    if (isAndroidDevice) {
      if (document.fullscreenElement && document.exitFullscreen) {
        try {
          await document.exitFullscreen();
        } catch {
          // 무시
        }
      }
      showMinimizeToast(
        '안드로이드 전자칠판의 사이드바(홈 버튼)를 눌러 수업 화면으로 이동하셔도, 알림음과 공지는 백그라운드에서 계속 수신됩니다.',
        7500,
      );
      return;
    }

    const wasFullscreen = Boolean(document.fullscreenElement);
    prevWindowBoundsRef.current = {
      width: window.outerWidth || window.screen.availWidth || 1280,
      height: window.outerHeight || window.screen.availHeight || 720,
      left: typeof window.screenX === 'number' ? window.screenX : 0,
      top: typeof window.screenY === 'number' ? window.screenY : 0,
      wasFullscreen,
    };

    if (wasFullscreen && document.exitFullscreen) {
      try {
        await document.exitFullscreen();
      } catch {
        // 무시
      }
    }

    try {
      const targetW = 420;
      const targetH = 140;
      const availLeft = (window.screen as Screen & { availLeft?: number }).availLeft ?? 0;
      const availTop = (window.screen as Screen & { availTop?: number }).availTop ?? 0;
      const availW = window.screen.availWidth || window.innerWidth;
      const availH = window.screen.availHeight || window.innerHeight;
      const targetX = Math.max(availLeft, availLeft + availW - targetW - 16);
      const targetY = Math.max(availTop, availTop + availH - targetH - 16);
      window.resizeTo(targetW, targetH);
      window.moveTo(targetX, targetY);
    } catch {
      // 일반 브라우저 탭에서는 창 크기 제어 대신 미니 대기 바 UI로 전환
    }

    setIsMiniBarMode(true);
    showMinimizeToast(
      "수업 중에는 창 우측 상단 '—' 최소화 버튼을 누르셔도 알림음과 공지는 백그라운드에서 계속 수신됩니다",
      7000,
    );
  }, [isAndroidDevice, showMinimizeToast]);

  // 미니 대기 바 상태에서 새 공지가 도착하면 즉시 전체화면 대기 뷰로 자동 복원
  useEffect(() => {
    if (currentAlertNotice && isMiniBarMode) {
      handleRestoreFullScreen();
    }
  }, [currentAlertNotice, isMiniBarMode, handleRestoreFullScreen]);

  const formattedRoomLabel = formatClassName(
    roomInfo.registered ? roomInfo.roomName : roomCode,
  );
  const roomDisplayTitle = roomInfo.registered
    ? `${formattedRoomLabel} 전자칠판`
    : `${formattedRoomLabel || roomCode} 교실`;

  const effectiveStandbyWidgets = useMemo(() => {
    const base = sanitizeStandbyWidgetSettings(
      systemSettings.standbyWidgets || DEFAULT_STANDBY_WIDGETS,
    );
    return {
      ...base,
      order: widgetOrder,
      theme: activeThemeId,
      weather: {
        ...base.weather,
        enabled:
          systemSettings.widgetWeatherEnabled !== undefined
            ? Boolean(systemSettings.widgetWeatherEnabled)
            : base.weather.enabled,
      },
      meal: {
        ...base.meal,
        enabled:
          systemSettings.widgetMealEnabled !== undefined
            ? Boolean(systemSettings.widgetMealEnabled)
            : base.meal.enabled,
        schoolName:
          base.meal.schoolName || (systemSettings.neisSchoolName || '').trim(),
        officeCode:
          base.meal.officeCode || (systemSettings.neisOfficeCode || '').trim().toUpperCase(),
        schoolCode: base.meal.schoolCode || (systemSettings.neisSchoolCode || '').trim(),
        neisApiKey: base.meal.neisApiKey || (systemSettings.neisApiKey || '').trim(),
      },
      timetable: {
        ...base.timetable,
        enabled:
          systemSettings.timetableEnabled !== undefined
            ? Boolean(systemSettings.timetableEnabled)
            : base.timetable.enabled,
        apiUrl:
          (systemSettings.ttimeApiUrl || '').trim() ||
          base.timetable.apiUrl ||
          DEFAULT_TTIME_API_URL,
      },
    };
  }, [activeThemeId, systemSettings, widgetOrder]);

  return (
    <div
      className={`min-h-screen flex flex-col overflow-x-hidden transition-colors duration-200 ${activeTheme.pageBg}`}
    >
      {/* 상단 상태바 (미니 대기 바 모드에서는 공간 절약을 위해 숨김) */}
      {!isMiniBarMode && (
      <header
        className={`relative z-30 w-full border-b px-4 sm:px-8 py-3.5 backdrop-blur-md transition-colors duration-200 ${activeTheme.headerSurface}`}
      >
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 sm:gap-4">
          {/* 좌측: 로고 + 현재 호실 뱃지 */}
          <div className="flex items-center gap-3 sm:gap-4 min-w-0">
            <BrandLogo sizeClass="h-10" />
            <span className={`h-5 w-px shrink-0 ${activeTheme.headerDivider}`} aria-hidden="true" />
            <div className="flex items-center gap-2 min-w-0">
              <span className="truncate text-sm sm:text-base font-bold text-white">
                {roomDisplayTitle}
              </span>
              <button
                type="button"
                onClick={() => setIsRoomChangeModalOpen(true)}
                title="고정 교실 변경 (교사 전용 잠금)"
                aria-label="고정 교실 변경"
                className={`inline-flex items-center justify-center rounded-lg border p-1.5 transition-colors shrink-0 cursor-pointer ${activeTheme.headerIconButton}`}
              >
                <Settings className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {/* 우측: GAS 연결 상태 + 무음/알림 상태 표시 + 테마 전환 + 수업 중 화면 내리기 */}
          <div className="flex flex-wrap items-center gap-2 sm:gap-3 shrink-0 select-none">
            <div className="hidden md:flex items-center gap-2 text-xs font-medium whitespace-nowrap shrink-0">
              {!isOnline || connectionState === 'error' ? (
                <span className="inline-flex items-center gap-1.5 text-rose-400">
                  <WifiOff className="h-3.5 w-3.5" />
                  {!isOnline ? '네트워크 오프라인' : '서버 연결 오류'}
                </span>
              ) : connectionState === 'unconfigured' ? (
                <span className="inline-flex items-center gap-1.5 text-amber-400">
                  <AlertCircle className="h-3.5 w-3.5" />
                  GAS 미연동
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-emerald-400">
                  <Wifi className="h-3.5 w-3.5" />
                  실시간 연결됨
                </span>
              )}
            </div>

            {systemSettings.examSilentMode ? (
              <span
                className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/15 px-3 py-1.5 text-xs font-bold text-rose-200 whitespace-nowrap shrink-0"
                title="시험 기간 전체 무음 모드가 활성화되어 긴급공지를 포함한 모든 알림음이 울리지 않습니다."
              >
                🔇 시험기간 무음
              </span>
            ) : systemSettings.scheduleAutoSilent && activeClassPeriod ? (
              <span
                className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/40 bg-amber-500/15 px-3 py-1.5 text-xs font-bold text-amber-200 whitespace-nowrap shrink-0"
                title={`${activeClassPeriod.label} (${activeClassPeriod.start}~${activeClassPeriod.end}) 수업 시간 자동 무음 적용 중`}
              >
                🔕 수업중 무음
              </span>
            ) : (
              <span
                className={`inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap shrink-0 ${
                  soundEnabled ? activeTheme.cardMutedText : activeTheme.cardSubtleText
                }`}
              >
                {soundEnabled ? '🔊 알림음 활성' : '🔇 알림음 꺼짐'}
              </span>
            )}

            {/* 교실 배경 컬러 테마 전환 팝오버 */}
            <div ref={themeMenuRef} className="relative shrink-0">
              <button
                type="button"
                onClick={() => setIsThemeMenuOpen((prev) => !prev)}
                aria-expanded={isThemeMenuOpen}
                aria-haspopup="menu"
                aria-label="배경 테마 변경"
                title={`현재 테마: ${activeTheme.name}`}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${activeTheme.headerActionButton}`}
              >
                <Palette className={`h-3.5 w-3.5 shrink-0 ${activeTheme.headerActionIcon}`} />
                <span className="hidden sm:inline">테마</span>
                <span
                  aria-hidden="true"
                  className={`h-2.5 w-2.5 rounded-full border border-white/30 shrink-0 ${activeTheme.preview.accentClass}`}
                />
              </button>

              {isThemeMenuOpen && (
                <div
                  role="menu"
                  aria-label="대기화면 배경 컬러 테마 선택"
                  className={`absolute right-0 top-full mt-2 w-72 rounded-2xl border p-2.5 shadow-2xl backdrop-blur-xl ${activeTheme.popoverSurface}`}
                >
                  <div className="flex items-center justify-between px-2 pb-2 pt-0.5">
                    <span className="text-xs font-bold text-white">대기화면 배경 테마</span>
                    <span className={`text-[11px] ${activeTheme.cardMutedText}`}>
                      {activeTheme.name}
                    </span>
                  </div>
                  <div className="space-y-1.5">
                    {STANDBY_THEME_LIST.map((option) => {
                      const isSelected = option.id === activeThemeId;
                      const isSchoolDefault = option.id === serverThemeId;
                      return (
                        <button
                          key={option.id}
                          type="button"
                          role="menuitemradio"
                          aria-checked={isSelected}
                          onClick={() => handleSelectTheme(option.id)}
                          className={`flex w-full items-center gap-3 rounded-xl border px-2.5 py-2 text-left transition-colors cursor-pointer ${
                            isSelected ? activeTheme.popoverItemActive : activeTheme.popoverItemIdle
                          }`}
                        >
                          {/* 미니 컬러 스와치 */}
                          <span
                            aria-hidden="true"
                            className={`flex h-9 w-11 shrink-0 flex-col justify-between overflow-hidden rounded-lg border p-1 ${option.preview.canvasClass} ${option.preview.borderClass}`}
                          >
                            <span className={`h-1.5 w-5 rounded-xs ${option.preview.accentClass}`} />
                            <span className="grid grid-cols-3 gap-0.5">
                              <span className={`h-2.5 rounded-[2px] ${option.preview.cardClass}`} />
                              <span className={`h-2.5 rounded-[2px] ${option.preview.cardClass}`} />
                              <span className={`h-2.5 rounded-[2px] ${option.preview.cardClass}`} />
                            </span>
                          </span>

                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <span className="truncate text-xs font-bold text-white">
                                {option.name}
                              </span>
                              {isSchoolDefault && (
                                <span className={`text-[10px] font-medium whitespace-nowrap ${activeTheme.cardMutedText}`}>
                                  · 학교 기본
                                </span>
                              )}
                            </div>
                            <p className={`mt-0.5 truncate text-[11px] ${activeTheme.cardMutedText}`}>
                              {option.tagline}
                            </p>
                          </div>

                          {isSelected && (
                            <Check className="h-4 w-4 shrink-0 text-white" aria-hidden="true" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => void handleMinimizeScreen()}
              title="수업 중 화면 내리기 (백그라운드 공지·알림음 수신 유지)"
              aria-label="화면 내리기"
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${activeTheme.headerActionButton}`}
            >
              <Minus className={`h-3.5 w-3.5 shrink-0 ${activeTheme.headerActionIcon}`} />
              <span>화면 내리기</span>
            </button>
          </div>
        </div>
      </header>
      )}

      {/* 메인 평상시 대기 화면 또는 미니 대기 바 모드 */}
      {isMiniBarMode ? (
        <main className="flex-1 flex items-center justify-center p-2 sm:p-6">
          <div
            className={`w-full max-w-[404px] rounded-xl border px-3.5 py-2.5 shadow-2xl flex flex-col gap-2 transition-colors duration-200 ${activeTheme.miniBarSurface}`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className={`h-2.5 w-2.5 rounded-full shrink-0 ${
                    !isOnline || connectionState === 'error'
                      ? 'bg-rose-400'
                      : connectionState === 'unconfigured'
                        ? 'bg-amber-400'
                        : 'bg-emerald-400'
                  }`}
                  aria-hidden="true"
                />
                <span className="truncate text-sm font-bold text-white">
                  {roomDisplayTitle}
                </span>
              </div>
              <span className={`font-clock-digital text-sm font-bold shrink-0 ${activeTheme.miniBarClock}`}>
                {formatClockHMS(now)}
              </span>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className={`truncate text-[11px] font-medium ${activeTheme.cardMutedText}`}>
                {systemSettings.examSilentMode
                  ? '🔇 시험기간 무음 · 공지 수신 중'
                  : systemSettings.scheduleAutoSilent && activeClassPeriod
                    ? '🔕 수업중 무음 · 공지 수신 중'
                    : '🔔 백그라운드 공지·알림음 수신 중'}
              </span>
              <button
                type="button"
                onClick={handleRestoreFullScreen}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${activeTheme.miniBarRestoreButton}`}
              >
                <Maximize2 className="h-3.5 w-3.5 shrink-0" />
                <span>전체화면 복원</span>
              </button>
            </div>
          </div>
        </main>
      ) : (
        <main className="flex-1 flex flex-col justify-between px-4 sm:px-8 py-8 mx-auto w-full max-w-7xl">
          {/* GAS 미설정 / 연결 오류 알림 배너 */}
          {connectionState === 'unconfigured' && (
            <div className="mx-auto mb-6 flex w-full max-w-3xl items-start gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-200">
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-amber-300" />
              <div>
                <p className="font-semibold text-amber-100">Google Apps Script 서버 주소가 아직 연결되지 않았습니다.</p>
                <p className="mt-1 text-xs text-amber-300/90">
                  교사용 브라우저의 관리자 화면(/admin) 또는 시작 화면 하단 설정에서 GAS 웹 앱 URL을 연결해 주세요.
                </p>
              </div>
            </div>
          )}

          {connectionState === 'error' && syncError && (
            <div className="mx-auto mb-6 flex w-full max-w-3xl items-center justify-between gap-4 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
              <span>동기화 오류: {syncError}</span>
              <button
                type="button"
                onClick={() => void triggerManualSync()}
                className="rounded-md border border-rose-400/40 px-2.5 py-1 font-semibold hover:bg-rose-500/20 whitespace-nowrap shrink-0 cursor-pointer"
              >
                재시도
              </button>
            </div>
          )}

          {/* 중앙 초대형 시계 & 날짜 + 위젯 영역 */}
          <section className="my-auto flex flex-col items-center justify-center text-center py-4 sm:py-6">
            {(() => {
              const [hh, mm, ss] = formatClockHMS(now).split(':');
              return (
                <div
                  aria-label={`현재 시각 ${hh}시 ${mm}분 ${ss}초`}
                  className={`font-clock-digital inline-flex items-center justify-center text-[clamp(3.25rem,8.5vw,7rem)] font-bold select-none leading-none ${activeTheme.clockText}`}
                >
                  <span>{hh}</span>
                  <span
                    aria-hidden="true"
                    className={`mx-[0.06em] -translate-y-[0.07em] font-semibold ${activeTheme.clockColon}`}
                  >
                    :
                  </span>
                  <span>{mm}</span>
                  <span
                    aria-hidden="true"
                    className={`mx-[0.06em] -translate-y-[0.07em] font-semibold ${activeTheme.clockColon}`}
                  >
                    :
                  </span>
                  <span>{ss}</span>
                </div>
              );
            })()}

            <p className={`mt-3 font-display text-lg sm:text-2xl font-semibold [text-wrap:balance] ${activeTheme.dateText}`}>
              {formatKoreanDateFull(now)}
            </p>

            {/* 중앙 초대형 시계 & 날짜 + 위젯 영역 */}
            <StandbyWidgetsSection
              settings={effectiveStandbyWidgets}
              theme={activeTheme}
              gasUrl={gasUrl}
              roomCode={roomCode}
              roomName={formattedRoomLabel}
              classPeriods={systemSettings.classPeriods}
            />

            {/* 확인 완료 공지 다시 보기 */}
            {validAckedNotices.length > 0 && (
              <div className="mt-7 flex flex-col items-center justify-center gap-3 select-none">
                <button
                  type="button"
                  onClick={() => setIsAckedListOpen(true)}
                  className="inline-flex items-center gap-2 rounded-xl border border-amber-400/45 bg-amber-500/15 px-4 py-2 text-xs sm:text-sm font-bold text-amber-200 hover:bg-amber-500/25 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <ClipboardList className="h-4 w-4 text-amber-300" />
                  확인 완료 공지 다시 보기 ({validAckedNotices.length}건)
                </button>
              </div>
            )}
          </section>

        {/* 하단 오늘의 일반 안내 티커 */}
        <section aria-label="오늘의 안내 요약" className="mt-6">
          {tickerNotices.length > 0 ? (
            <div
              className={`flex items-center gap-4 overflow-hidden rounded-xl border px-4 py-3 transition-colors duration-200 ${activeTheme.tickerSurface}`}
            >
              <div
                className={`flex items-center gap-2 border-r pr-4 text-xs font-bold text-emerald-400 whitespace-nowrap shrink-0 ${activeTheme.tickerDivider}`}
              >
                <Bell className="h-4 w-4" />
                오늘의 안내 ({tickerNotices.length})
              </div>
              <div className="relative flex-1 overflow-hidden">
                <div className={`animate-marquee flex items-center gap-12 text-sm whitespace-nowrap ${activeTheme.cardSecondaryText}`}>
                  {[...tickerNotices, ...tickerNotices].map((item, idx) => (
                    <span key={`${item.id}-${idx}`} className="inline-flex items-center gap-2.5">
                      <span className={`font-semibold ${activeTheme.tickerTypeText}`}>[{item.type}]</span>
                      <span className="font-semibold text-white">{item.title}</span>
                      <span className={activeTheme.cardMutedText}>— {item.content.replace(/\n+/g, ' ')}</span>
                      <span className={`text-xs font-mono-tabular ${activeTheme.cardSubtleText}`}>
                        ({formatShortDateTime(item.createdAt)})
                      </span>
                    </span>
                  ))}
                </div>
              </div>
              {lastSyncAt && (
                <span className={`text-xs opacity-70 font-mono-tabular whitespace-nowrap shrink-0 select-none ${activeTheme.cardSubtleText}`}>
                  {isSyncing ? '동기화 중...' : `최근 확인 ${lastSyncAt}`}
                </span>
              )}
            </div>
          ) : (
            <div
              className={`flex flex-wrap items-center justify-center sm:justify-between gap-2 rounded-xl border px-4 py-3 text-xs transition-colors duration-200 ${activeTheme.tickerEmptySurface}`}
            >
              <span className="hidden sm:inline-block sm:min-w-[8rem]" aria-hidden="true" />
              <span className="text-center break-keep">
                오늘 등록된 일반 안내사항이 없습니다. 새 공지가 발송되면 즉시 전체 화면으로 안내됩니다.
              </span>
              <span className="sm:min-w-[8rem] text-right text-xs opacity-70 font-mono-tabular whitespace-nowrap shrink-0 select-none">
                {lastSyncAt ? (isSyncing ? '동기화 중...' : `최근 확인 ${lastSyncAt}`) : ''}
              </span>
            </div>
          )}
        </section>
      </main>
      )}

      {!isMiniBarMode && <Footer variant="dark" surfaceClassName={activeTheme.footerSurface} />}

      {/* 수업 중 화면 내리기 / 백그라운드 수신 안내 토스트 */}
      {minimizeToast && (
        <div
          role="status"
          className={`fixed z-50 flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs font-semibold shadow-2xl backdrop-blur-md ${activeTheme.toastSurface} ${
            isMiniBarMode
              ? 'top-2 left-2 right-2 mx-auto max-w-md'
              : 'bottom-5 right-5 max-w-md'
          }`}
        >
          <Bell className={`mt-0.5 h-4 w-4 shrink-0 ${activeTheme.toastIcon}`} />
          <p className="flex-1 leading-relaxed break-keep">{minimizeToast}</p>
          <button
            type="button"
            onClick={() => setMinimizeToast(null)}
            aria-label="안내 닫기"
            className="rounded-md p-0.5 text-white/60 hover:bg-white/10 hover:text-white shrink-0 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* 미확인 활성 공지 전체 화면 오버레이 (1.5초 길게 눌러 닫기) */}
      {currentAlertNotice && (
        <NoticeOverlay
          notice={currentAlertNotice}
          queueIndex={0}
          queueTotal={unackedNotices.length}
          roomDisplayName={roomDisplayTitle}
          isSubmitting={isAckSubmitting}
          soundEnabled={soundEnabled && !systemSettings.examSilentMode}
          onAcknowledge={(id) => void handleAcknowledge(id)}
        />
      )}

      {/* 확인 완료 공지 다시 보기 전체 화면 오버레이 (단일 클릭으로 즉시 닫기, ackNotice 미호출) */}
      {!currentAlertNotice && replayingNotice && (
        <NoticeOverlay
          notice={replayingNotice}
          queueIndex={0}
          queueTotal={1}
          roomDisplayName={roomDisplayTitle}
          isSubmitting={false}
          soundEnabled={soundEnabled && !systemSettings.examSilentMode}
          replayMode
          onAcknowledge={() => {
            stopSpeaking();
            setReplayingNotice(null);
          }}
        />
      )}

      {/* 확인 완료된 유효 공지 목록 모달 */}
      <AckedNoticesModal
        isOpen={!currentAlertNotice && isAckedListOpen}
        notices={validAckedNotices}
        roomDisplayTitle={roomDisplayTitle}
        onClose={() => setIsAckedListOpen(false)}
        onSelectNotice={(notice) => {
          setIsAckedListOpen(false);
          setReplayingNotice(notice);
        }}
      />

      {/* 학생 장난 방지용 고정 교실 변경 잠금 모달 */}
      <RoomChangeLockModal
        isOpen={isRoomChangeModalOpen}
        roomDisplayTitle={roomDisplayTitle}
        onClose={() => setIsRoomChangeModalOpen(false)}
        onConfirmReset={() => {
          setIsRoomChangeModalOpen(false);
          onResetFixedRoom();
        }}
      />
    </div>
  );
};
