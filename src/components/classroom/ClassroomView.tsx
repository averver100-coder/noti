import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Bell,
  ClipboardList,
  Lock,
  RefreshCw,
  Settings,
  ShieldCheck,
  Volume2,
  Wifi,
  WifiOff,
} from 'lucide-react';
import {
  DEFAULT_SYSTEM_SETTINGS,
  POLL_INTERVAL_MS,
  STORAGE_KEYS,
  getFixedRoom,
  getStoredGasUrl,
  saveFixedRoom,
} from '../../constants/config';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';
import { useSmartPolling } from '../../hooks/useSmartPolling';
import { useWakeLock } from '../../hooks/useWakeLock';
import { ackNotice, fetchBoardSync, sendBoardStateHeartbeat } from '../../services/gasApi';
import type { Notice, PendingAckItem, RoomInfo, SystemSettings } from '../../types';
import {
  formatClockHMS,
  formatKoreanDateFull,
  formatShortDateTime,
  isNoticeExpired,
  isSameLocalDay,
} from '../../utils/date';
import { isCleanGradeClassCode } from '../../utils/room';
import { evaluateNoticeSilence, findActiveClassPeriod } from '../../utils/schedule';
import {
  isAudioReady,
  playNoticeChime,
  speakNoticeText,
  stopSpeaking,
  unlockAudioContext,
} from '../../utils/sound';
import { BrandLogo } from '../common/BrandLogo';
import { Footer } from '../common/Footer';
import { PWAInstallButton } from '../common/PWAInstallButton';
import { AckedNoticesModal } from './AckedNoticesModal';
import { NoticeOverlay } from './NoticeOverlay';
import { RoomChangeLockModal } from './RoomChangeLockModal';

interface ClassroomViewProps {
  roomCode: string;
  initialRoomName?: string;
  onOpenAdmin: () => void;
  onOpenGasSettings: () => void;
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
  onOpenAdmin,
  onOpenGasSettings,
  onResetFixedRoom,
}) => {
  const gasUrl = getStoredGasUrl();
  const isOnline = useOnlineStatus();
  const wakeLock = useWakeLock();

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
  const [systemSettings, setSystemSettings] = useState<SystemSettings>(DEFAULT_SYSTEM_SETTINGS);

  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.SOUND_ENABLED);
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });
  const [ttsEnabled, setTtsEnabled] = useState<boolean>(() => {
    try {
      return localStorage.getItem(STORAGE_KEYS.TTS_ENABLED) === 'true';
    } catch {
      return false;
    }
  });
  const [audioUnlocked, setAudioUnlocked] = useState<boolean>(() => isAudioReady());

  const lastVersionRef = useRef<string>('');
  const playedNoticeIdsRef = useRef<Set<string>>(new Set());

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
      const ok = await unlockAudioContext();
      if (ok) {
        setAudioUnlocked(true);
      }
    };
    window.addEventListener('pointerdown', handleUnlock, { passive: true });
    window.addEventListener('keydown', handleUnlock, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', handleUnlock);
      window.removeEventListener('keydown', handleUnlock);
    };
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
        const res = await fetchBoardSync(currentGasUrl, roomCode, currentScreenState);
        setConnectionState('connected');
        setSyncError('');
        setLastSyncAt(formatClockHMS(new Date()));

        if (res.roomInfo) {
          setRoomInfo(res.roomInfo);
          if (res.roomInfo.registered && getFixedRoom() === roomCode) {
            saveFixedRoom(roomCode, res.roomInfo.roomName);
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
          setSystemSettings(res.systemSettings);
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
    [flushPendingAcks, roomCode],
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
          void sendBoardStateHeartbeat(currentGasUrl, roomCode, 'hidden');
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
  }, [roomCode, syncWithServer]);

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

    void playNoticeChime(currentAlertNotice.type).then((played) => {
      if (played) setAudioUnlocked(true);
    });
    if (ttsEnabled) {
      speakNoticeText(
        currentAlertNotice.type,
        currentAlertNotice.title,
        currentAlertNotice.content,
      );
    }
  }, [currentAlertNotice, soundEnabled, ttsEnabled, systemSettings]);

  const handleToggleSound = async () => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    try {
      localStorage.setItem(STORAGE_KEYS.SOUND_ENABLED, String(next));
    } catch {
      // 무시
    }
    if (next) {
      const ok = await unlockAudioContext();
      setAudioUnlocked(ok);
      if (!systemSettings.examSilentMode) {
        void playNoticeChime('일반안내');
      }
    } else {
      stopSpeaking();
    }
  };

  const handleToggleTts = () => {
    const next = !ttsEnabled;
    setTtsEnabled(next);
    try {
      localStorage.setItem(STORAGE_KEYS.TTS_ENABLED, String(next));
    } catch {
      // 무시
    }
    if (!next) {
      stopSpeaking();
    }
  };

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

  const roomDisplayTitle = roomInfo.registered
    ? `${roomInfo.roomName} 전자칠판`
    : `${roomCode} 교실`;

  return (
    <div className="min-h-screen flex flex-col bg-[#0B1120] text-slate-100 overflow-x-hidden">
      {/* 상단 상태바 */}
      <header className="w-full border-b border-slate-800/90 bg-slate-900/90 px-4 sm:px-8 py-3.5 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 sm:gap-4">
          {/* 좌측: 로고 + 현재 호실 뱃지 */}
          <div className="flex items-center gap-3 sm:gap-4 min-w-0">
            <BrandLogo sizeClass="h-10" />
            <span className="h-5 w-px bg-slate-700 shrink-0" aria-hidden="true" />
            <div className="flex items-center gap-2 min-w-0">
              <span className="truncate text-sm sm:text-base font-bold text-white">
                {roomDisplayTitle}
              </span>
              {isCleanGradeClassCode(roomInfo.roomCode) &&
                roomInfo.roomName !== roomInfo.roomCode && (
                  <span className="hidden sm:inline text-xs font-mono-tabular text-slate-400 whitespace-nowrap shrink-0">
                    · {roomInfo.roomCode}
                  </span>
                )}
              <button
                type="button"
                onClick={() => setIsRoomChangeModalOpen(true)}
                title="고정 교실 변경 (교사 전용 잠금)"
                aria-label="고정 교실 변경"
                className="inline-flex items-center justify-center rounded-lg border border-slate-700/70 bg-slate-800/70 p-1.5 text-slate-400 hover:border-amber-400/50 hover:bg-slate-800 hover:text-amber-300 transition-colors shrink-0 cursor-pointer"
              >
                <Settings className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {/* 우측: 실시간 시계 + GAS 연결 상태 + 효과음 토글 + 앱 설치 */}
          <div className="flex flex-wrap items-center gap-2 sm:gap-3 shrink-0">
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
                className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/50 bg-rose-500/20 px-3 py-1.5 text-xs font-bold text-rose-200 whitespace-nowrap shrink-0"
                title="시험 기간 전체 무음 모드가 활성화되어 긴급공지를 포함한 모든 알림음이 울리지 않습니다."
              >
                🔇 시험기간 무음
              </span>
            ) : systemSettings.scheduleAutoSilent && activeClassPeriod ? (
              <button
                type="button"
                onClick={() => void handleToggleSound()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/50 bg-amber-500/20 px-3 py-1.5 text-xs font-bold text-amber-200 hover:bg-amber-500/30 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                title={`${activeClassPeriod.label} (${activeClassPeriod.start}~${activeClassPeriod.end}) 수업 시간 자동 무음 적용 중 · 일반 공지는 무음으로 표시되고 긴급공지만 알림음이 울립니다.`}
              >
                <span>🔕 수업중 무음</span>
                {!soundEnabled && <span className="text-[11px] opacity-80">(OFF)</span>}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void handleToggleSound()}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  soundEnabled
                    ? 'border-sky-500/40 bg-sky-500/15 text-sky-300 hover:bg-sky-500/25'
                    : 'border-slate-700 bg-slate-800 text-slate-400 hover:text-slate-200'
                }`}
                title="알림 효과음 켜기/끄기"
              >
                <span>{soundEnabled ? '🔊 알림음 ON' : '🔇 알림음 OFF'}</span>
              </button>
            )}

            <PWAInstallButton variant="dark" label="앱 설치" />

            <button
              type="button"
              onClick={handleToggleTts}
              className={`hidden sm:inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                ttsEnabled
                  ? 'border-indigo-500/40 bg-indigo-500/15 text-indigo-300 hover:bg-indigo-500/25'
                  : 'border-slate-700 bg-slate-800 text-slate-400 hover:text-slate-200'
              }`}
              title="음성 읽기(TTS) 켜기/끄기"
            >
              TTS {ttsEnabled ? 'ON' : 'OFF'}
            </button>

            <div className="rounded-lg border border-slate-800 bg-slate-950/90 px-3 py-1.5 font-mono-tabular text-sm sm:text-base font-bold text-sky-300 whitespace-nowrap shrink-0">
              {formatClockHMS(now)}
            </div>
          </div>
        </div>
      </header>

      {/* 메인 평상시 대기 화면 */}
      <main className="flex-1 flex flex-col justify-between px-4 sm:px-8 py-8 mx-auto w-full max-w-7xl">
        {/* GAS 미설정 / 연결 오류 알림 배너 */}
        {connectionState === 'unconfigured' && (
          <div className="mx-auto mb-6 flex w-full max-w-3xl flex-col sm:flex-row items-start sm:items-center justify-between gap-4 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-200">
            <div>
              <p className="font-semibold text-amber-100">Google Apps Script 서버 주소가 아직 연결되지 않았습니다.</p>
              <p className="mt-1 text-xs text-amber-300/90">
                연동 설정에서 배포한 웹 앱 URL을 입력하면 즉시 실시간 알림 수신이 시작됩니다.
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenGasSettings}
              className="inline-flex items-center gap-2 rounded-lg bg-amber-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Settings className="h-4 w-4" />
              GAS URL 설정
            </button>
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

        {/* 중앙 초대형 시계 & 날짜 */}
        <section className="my-auto flex flex-col items-center justify-center text-center py-8 sm:py-12">
          <p className="text-sm sm:text-base font-medium text-slate-400">
            {roomInfo.registered ? roomInfo.roomName : `교실 ${roomCode}`}
          </p>

          <div
            className="mt-4 font-mono-tabular font-bold tracking-tight text-white select-none leading-none"
            style={{ fontSize: 'clamp(4rem, 11vw, 8.75rem)' }}
          >
            {formatClockHMS(now)}
          </div>

          <p className="mt-4 font-display text-xl sm:text-3xl font-semibold text-slate-300 [text-wrap:balance]">
            {formatKoreanDateFull(now)}
          </p>

          <p className="mt-4 text-sm text-slate-400">
            현재 확인하지 않은 긴급 또는 신규 공지가 없습니다. 평상시 수업 대기 화면이 유지됩니다.
          </p>

          {/* 제어 컨트롤 스트립 */}
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            {validAckedNotices.length > 0 && (
              <button
                type="button"
                onClick={() => setIsAckedListOpen(true)}
                className="inline-flex items-center gap-2 rounded-xl border border-amber-400/45 bg-amber-500/15 px-4 py-2.5 text-xs sm:text-sm font-bold text-amber-200 hover:bg-amber-500/25 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <ClipboardList className="h-4 w-4 text-amber-300" />
                확인 완료 공지 다시 보기 ({validAckedNotices.length}건)
              </button>
            )}

            {wakeLock.supported && (
              <button
                type="button"
                onClick={wakeLock.toggle}
                className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2.5 text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  wakeLock.enabled
                    ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
                    : 'border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
                }`}
              >
                <ShieldCheck className="h-4 w-4" />
                화면 꺼짐 방지 {wakeLock.enabled ? (wakeLock.active ? '작동 중' : '대기') : '꺼짐'}
              </button>
            )}

            <button
              type="button"
              disabled={isSyncing || !gasUrl}
              onClick={() => void triggerManualSync()}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-4 py-2.5 text-xs sm:text-sm font-semibold text-slate-200 hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw className={`h-4 w-4 ${isSyncing ? 'animate-spin' : ''}`} />
              {lastSyncAt ? `최근 확인 ${lastSyncAt}` : '즉시 동기화'}
            </button>

            {soundEnabled && !audioUnlocked && !systemSettings.examSilentMode && (
              <button
                type="button"
                onClick={async () => {
                  const ok = await unlockAudioContext();
                  setAudioUnlocked(ok);
                  if (ok && !systemSettings.examSilentMode) void playNoticeChime('일반안내');
                }}
                className="inline-flex items-center gap-2 rounded-xl border border-sky-500/40 bg-sky-500/15 px-4 py-2.5 text-xs sm:text-sm font-semibold text-sky-300 hover:bg-sky-500/25 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Volume2 className="h-4 w-4" />
                스피커 사운드 테스트/활성화
              </button>
            )}

            <button
              type="button"
              onClick={onOpenGasSettings}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-900/70 px-3.5 py-2.5 text-xs sm:text-sm font-medium text-slate-400 hover:bg-slate-800 hover:text-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Settings className="h-4 w-4" />
              연동 설정
            </button>

            <button
              type="button"
              onClick={onOpenAdmin}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-900/70 px-3.5 py-2.5 text-xs sm:text-sm font-medium text-slate-400 hover:bg-slate-800 hover:text-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Lock className="h-4 w-4" />
              관리자 화면
            </button>
          </div>
        </section>

        {/* 하단 오늘의 일반 안내 티커 */}
        <section aria-label="오늘의 안내 요약" className="mt-6">
          {tickerNotices.length > 0 ? (
            <div className="flex items-center overflow-hidden rounded-xl border border-slate-800 bg-slate-900/80 px-4 py-3">
              <div className="mr-4 flex items-center gap-2 border-r border-slate-700 pr-4 text-xs font-bold text-emerald-400 whitespace-nowrap shrink-0">
                <Bell className="h-4 w-4" />
                오늘의 안내 ({tickerNotices.length})
              </div>
              <div className="relative flex-1 overflow-hidden">
                <div className="animate-marquee flex items-center gap-12 text-sm text-slate-300 whitespace-nowrap">
                  {[...tickerNotices, ...tickerNotices].map((item, idx) => (
                    <span key={`${item.id}-${idx}`} className="inline-flex items-center gap-2.5">
                      <span className="font-semibold text-sky-300">[{item.type}]</span>
                      <span className="font-semibold text-white">{item.title}</span>
                      <span className="text-slate-400">— {item.content.replace(/\n+/g, ' ')}</span>
                      <span className="text-xs font-mono-tabular text-slate-500">
                        ({formatShortDateTime(item.createdAt)})
                      </span>
                    </span>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-slate-800/60 bg-slate-900/40 px-4 py-3 text-center text-xs text-slate-500">
              오늘 등록된 일반 안내사항이 없습니다. 새 공지가 발송되면 즉시 전체 화면으로 안내됩니다.
            </div>
          )}
        </section>
      </main>

      <Footer variant="dark" />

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
