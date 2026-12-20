import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Building2,
  CalendarClock,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  FileEdit,
  KeyRound,
  Loader2,
  Lock,
  LogOut,
  MapPin,
  RefreshCw,
  Send,
  Sparkles,
  WifiOff,
  XCircle,
} from 'lucide-react';
import {
  ADMIN_POLL_INTERVAL_MS,
  getStoredGasUrl,
  saveCachedPublicRooms,
} from '../../constants/config';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';
import { useSmartPolling } from '../../hooks/useSmartPolling';
import {
  GasApiError,
  createNotice,
  fetchAdminSync,
  toggleNotice,
} from '../../services/gasApi';
import type {
  AckLog,
  AuthSession,
  AuthUser,
  BoardDevice,
  ClassPeriod,
  ExpirationPreset,
  Notice,
  NoticeType,
} from '../../types';
import {
  computeExpirationIso,
  formatClockHMS,
  formatLocalDatetimeInput,
  formatShortDateTime,
  getMorningPresetLabel,
  getSchedulePresetDate,
  isNoticeExpired,
  isNoticeScheduledPending,
} from '../../utils/date';
import { canUserManageNotice, canUserViewNotice } from '../../utils/noticePermission';
import { compareBoardsSmart, formatRoomNameDisplay } from '../../utils/room';
import { clearSession } from '../../utils/session';
import { classifyBoardConnection } from '../admin/BoardConnectionBadge';
import { BrandLogo } from '../common/BrandLogo';
import { ChangePinModal } from '../common/ChangePinModal';
import { Footer } from '../common/Footer';
import { PWAInstallButton } from '../common/PWAInstallButton';
import { HomeroomPreviewModal } from './HomeroomPreviewModal';
import { SubjectTeacherView } from './SubjectTeacherView';

interface HomeroomDashboardProps {
  session: AuthSession;
  onUserUpdated: (user: AuthUser) => void;
  onLogout: () => void;
  onSwitchToAdmin?: () => void;
  gasUrlVersion: number;
}

interface HomeroomTemplate {
  id: string;
  icon: string;
  label: string;
  type: NoticeType;
  titleSuffix: string;
  content: string;
  expiration: ExpirationPreset;
}

const HOMEROOM_TEMPLATES: HomeroomTemplate[] = [
  {
    id: 'hr_morning',
    icon: '🌅',
    label: '아침 조회 공지',
    type: '일반안내',
    titleSuffix: '아침 조회 공지사항',
    content:
      '1. 등교 후 스마트폰 제출을 완료해 주세요.\n2. 오늘 청소 당번은 하교 전 구역 정리를 철저히 해주세요.\n3. 전달사항: ',
    expiration: '1h',
  },
  {
    id: 'hr_evening',
    icon: '🌇',
    label: '오후 종례 공지',
    type: '일반안내',
    titleSuffix: '오후 종례 공지사항',
    content:
      '1. 개인 사물함과 책상 서랍을 깨끗이 정리해 주세요.\n2. 창문 시건 및 냉난방기·조명 소등을 확인해 주세요.\n3. 하교 시 교통안전에 유의하세요.',
    expiration: '1h',
  },
  {
    id: 'hr_device',
    icon: '💻',
    label: '대여 기기 반납',
    type: '대여·반납',
    titleSuffix: '대여 기기 반납 안내',
    content:
      '오늘 수업 시간에 대여한 노트북·태블릿을 아직 반납하지 않은 학생은 수업 종료 즉시 충전함에 꽂아 반납해 주세요.',
    expiration: '1h',
  },
  {
    id: 'hr_lost',
    icon: '🎒',
    label: '우리 반 분실물',
    type: '분실물',
    titleSuffix: '우리 반 분실물 안내',
    content:
      '• 습득 물품: \n• 보관 위치: 교탁 위 / 담임선생님\n해당 물품을 잃어버린 학생은 쉬는 시간에 찾아가세요.',
    expiration: 'today17',
  },
];

const EXPIRATION_OPTIONS: { id: ExpirationPreset; label: string }[] = [
  { id: '30m', label: '30분' },
  { id: '1h', label: '1시간' },
  { id: 'today17', label: '오늘 17시' },
  { id: 'manual', label: '직접 내릴 때까지' },
];

function formatKoreanMonthDay(date: Date = new Date()): string {
  return `${date.getMonth() + 1}월 ${date.getDate()}일`;
}

function getDefaultHomeroomTitle(suffix = '아침 조회 공지사항'): string {
  return `${formatKoreanMonthDay()} ${suffix}`;
}

export const HomeroomDashboard: React.FC<HomeroomDashboardProps> = ({
  session,
  onUserUpdated,
  onLogout,
  onSwitchToAdmin,
  gasUrlVersion,
}) => {
  const { token: authToken, user: currentUser } = session;
  const gasUrl = getStoredGasUrl();
  const isOnline = useOnlineStatus();
  const canSwitchToAdmin =
    (currentUser.role === 'SUPER' || currentUser.role === 'ADMIN') && Boolean(onSwitchToAdmin);

  const [boards, setBoards] = useState<BoardDevice[]>([]);
  const [notices, setNotices] = useState<Notice[]>([]);
  const [ackLogs, setAckLogs] = useState<AckLog[]>([]);
  const [classPeriods, setClassPeriods] = useState<ClassPeriod[] | undefined>(undefined);
  const [ttimeApiUrl, setTtimeApiUrl] = useState<string | undefined>(undefined);
  const [loading, setLoading] = useState(false);
  const [lastSyncAt, setLastSyncAt] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  // 일반 교과 선생님 판별: TEACHER 역할이면서 지정된 담당호실(담임반)이 없는 경우
  const isSubjectTeacher =
    currentUser.role === 'TEACHER' && currentUser.assignedRooms.length === 0;

  // 담당호실 선택 상태 (담당호실이 1개인 일반 담임은 자동 고정, 복수 담당 시 전환 가능)
  const [selectedRoomCode, setSelectedRoomCode] = useState<string>(
    () => currentUser.assignedRooms[0] || '',
  );

  // 초간편 공지 작성 폼 상태
  const [activeTemplateId, setActiveTemplateId] = useState<string>('hr_morning');
  const [noticeType, setNoticeType] = useState<NoticeType>('일반안내');
  const [title, setTitle] = useState<string>(() => getDefaultHomeroomTitle('아침 조회 공지사항'));
  const [content, setContent] = useState<string>('');
  const [expiration, setExpiration] = useState<ExpirationPreset>('1h');
  const [isScheduled, setIsScheduled] = useState<boolean>(false);
  const [scheduledLocal, setScheduledLocal] = useState<string>(() =>
    formatLocalDatetimeInput(getSchedulePresetDate('morning')),
  );
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [busyNoticeId, setBusyNoticeId] = useState<string | null>(null);
  const [isPreviewOpen, setIsPreviewOpen] = useState<boolean>(false);
  const [isChangePinOpen, setIsChangePinOpen] = useState<boolean>(false);

  const composerRef = useRef<HTMLDivElement | null>(null);
  const contentInputRef = useRef<HTMLTextAreaElement | null>(null);

  // 10초마다 현재 시각 갱신 (1분/30분 연결 상태 판별 반영)
  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 10000);
    return () => window.clearInterval(timer);
  }, []);

  const showToast = useCallback((type: 'success' | 'error', text: string) => {
    setToast({ type, text });
    window.setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 3500);
  }, []);

  const handleAuthError = useCallback(
    (err: unknown): boolean => {
      if (err instanceof GasApiError && err.authRequired) {
        clearSession();
        showToast('error', err.message || '로그인 세션이 만료되었습니다. 다시 로그인해 주세요.');
        onLogout();
        return true;
      }
      return false;
    },
    [onLogout, showToast],
  );

  const loadData = useCallback(async () => {
    const currentUrl = getStoredGasUrl();
    if (!currentUrl) {
      setErrorMsg('');
      return;
    }

    setLoading(true);
    try {
      const res = await fetchAdminSync(currentUrl, authToken);
      if (res.currentUser) {
        onUserUpdated(res.currentUser);
      }
      const nextBoards = res.boards || [];
      setBoards(nextBoards);
      if (nextBoards.length > 0) {
        saveCachedPublicRooms(nextBoards);
      }
      const effectiveUser = res.currentUser || {
        userId: currentUser.userId,
        name: currentUser.name,
        department: currentUser.department,
        role: currentUser.role,
      };
      const scopedNotices = (res.notices || []).filter((n) =>
        canUserViewNotice(n, effectiveUser),
      );
      setNotices(scopedNotices);
      setAckLogs(res.ackLogs || []);
      if (res.systemSettings) {
        if (Array.isArray(res.systemSettings.classPeriods)) {
          setClassPeriods(res.systemSettings.classPeriods);
        }
        const apiUrl =
          res.systemSettings.standbyWidgets?.timetable?.apiUrl ||
          res.systemSettings.ttimeApiUrl;
        if (apiUrl) {
          setTtimeApiUrl(apiUrl);
        }
      }
      setLastSyncAt(formatClockHMS(new Date()));
      setErrorMsg('');
    } catch (err) {
      if (handleAuthError(err)) return;
      setErrorMsg(err instanceof Error ? err.message : '데이터를 불러오지 못했습니다.');
    } finally {
      setLoading(false);
    }
  }, [
    authToken,
    currentUser.department,
    currentUser.name,
    currentUser.role,
    currentUser.userId,
    gasUrlVersion,
    handleAuthError,
    onUserUpdated,
  ]);

  const { triggerManualSync } = useSmartPolling({
    enabled: Boolean(gasUrl),
    intervalMs: ADMIN_POLL_INTERVAL_MS,
    onPoll: loadData,
  });

  const boardMap = useMemo(() => {
    const map = new Map<string, BoardDevice>();
    boards.forEach((b) => map.set(b.roomCode, b));
    return map;
  }, [boards]);

  // 사용 가능한 우리 반 목록 (담당호실 우선, SUPER/ADMIN이 담당호실 없이 들어온 경우 전체 정렬 목록에서 선택)
  const availableRoomCodes = useMemo(() => {
    if (currentUser.assignedRooms.length > 0) {
      return currentUser.assignedRooms;
    }
    if (currentUser.role === 'SUPER' || currentUser.role === 'ADMIN') {
      return [...boards].sort(compareBoardsSmart).map((b) => b.roomCode);
    }
    return [];
  }, [currentUser.assignedRooms, currentUser.role, boards]);

  useEffect(() => {
    if (availableRoomCodes.length === 0) return;
    if (!selectedRoomCode || !availableRoomCodes.includes(selectedRoomCode)) {
      setSelectedRoomCode(availableRoomCodes[0]);
    }
  }, [availableRoomCodes, selectedRoomCode]);

  const activeBoard = selectedRoomCode ? boardMap.get(selectedRoomCode) || null : null;
  const activeRoomName =
    formatRoomNameDisplay(activeBoard?.roomName || selectedRoomCode) || '담당 교실 미지정';

  // 우리 반 1:1 전자칠판 연결 상태
  const connectionInfo = useMemo(() => {
    if (!activeBoard) {
      return {
        category: 'offline' as const,
        label: '전원 꺼짐',
        subLabel: selectedRoomCode ? '미접속' : '담당 교실 미지정',
      };
    }
    const classified = classifyBoardConnection(activeBoard, nowMs);
    return {
      category: classified.category,
      label: classified.statusLabel,
      subLabel: classified.elapsedLabel,
    };
  }, [activeBoard, nowMs, selectedRoomCode]);

  // 우리 반에 발송된 최근 공지 목록 (비-SUPER 사용자는 본인이 작성한 공지만 표시)
  const homeroomNotices = useMemo(() => {
    if (!selectedRoomCode) return [];
    return notices
      .filter((n) => {
        if (!canUserViewNotice(n, currentUser)) return false;
        if (!n.target || n.target.toUpperCase() === 'ALL') return false;
        const targets = n.target
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean);
        return targets.includes(selectedRoomCode);
      })
      .slice(0, 20);
  }, [notices, selectedRoomCode, currentUser]);

  // 우리 반 확인 완료된 공지 ID 집합
  const ackedNoticeIdsForRoom = useMemo(() => {
    const set = new Set<string>();
    if (!selectedRoomCode) return set;
    ackLogs.forEach((log) => {
      if (log.roomCode === selectedRoomCode && log.status === '확인완료') {
        set.add(log.noticeId);
      }
    });
    return set;
  }, [ackLogs, selectedRoomCode]);

  const activeTemplate =
    HOMEROOM_TEMPLATES.find((t) => t.id === activeTemplateId) || HOMEROOM_TEMPLATES[0];
  const fallbackTitle = getDefaultHomeroomTitle(activeTemplate.titleSuffix);

  const handleApplyTemplate = (tpl: HomeroomTemplate) => {
    setActiveTemplateId(tpl.id);
    setNoticeType(tpl.type);
    setTitle(getDefaultHomeroomTitle(tpl.titleSuffix));
    setContent(tpl.content);
    setExpiration(tpl.expiration);
    window.setTimeout(() => {
      contentInputRef.current?.focus();
    }, 30);
  };

  const handleLoadIntoForm = (notice: Notice) => {
    setNoticeType(notice.type === '긴급공지' ? '일반안내' : notice.type);
    setTitle(notice.title);
    setContent(notice.content);
    setIsScheduled(false);
    composerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    window.setTimeout(() => {
      contentInputRef.current?.focus();
    }, 250);
    showToast('success', '이전 공지 내용을 입력창에 불러왔습니다. 수정 후 발송해 주세요.');
  };

  const executeSendNotice = async () => {
    if (!selectedRoomCode) {
      showToast('error', '발송할 담당 교실이 지정되지 않았습니다. 관리자에게 담당호실 등록을 요청해 주세요.');
      return;
    }

    const cleanContent = content.trim();
    if (!cleanContent) {
      showToast('error', '전달할 내용을 입력해 주세요.');
      window.setTimeout(() => {
        contentInputRef.current?.focus();
      }, 60);
      return;
    }

    const finalTitle = title.trim() || fallbackTitle;
    let scheduledIso = '';
    let baseDate = new Date();

    if (isScheduled) {
      const parsed = new Date(scheduledLocal);
      if (Number.isNaN(parsed.getTime())) {
        showToast('error', '올바른 예약 발송 시각을 선택해 주세요.');
        return;
      }
      if (parsed.getTime() <= Date.now()) {
        showToast('error', '예약 발송 시각은 현재 시각 이후로 지정해 주세요.');
        return;
      }
      scheduledIso = parsed.toISOString();
      baseDate = parsed;
    }

    const expiresAt = computeExpirationIso(expiration, [], '', baseDate);

    setSubmitting(true);
    try {
      const res = await createNotice(gasUrl, authToken, {
        type: noticeType,
        target: selectedRoomCode,
        title: finalTitle,
        content: cleanContent,
        expiresAt,
        scheduledAt: scheduledIso || undefined,
      });

      if (res.notice) {
        setNotices((prev) => [res.notice, ...prev]);
      }
      setContent('');
      setTitle(getDefaultHomeroomTitle(activeTemplate.titleSuffix));
      setIsScheduled(false);
      showToast(
        'success',
        scheduledIso
          ? `${activeRoomName} 예약 알림이 등록되었습니다.`
          : `${activeRoomName} 전자칠판으로 알림을 보냈습니다.`,
      );
      void loadData();
    } catch (err) {
      if (handleAuthError(err)) return;
      showToast('error', err instanceof Error ? err.message : '알림 발송에 실패했습니다.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSendNotice = (e: React.FormEvent) => {
    e.preventDefault();
    void executeSendNotice();
  };

  const canControlNotice = (notice: Notice): boolean =>
    canUserManageNotice(notice, currentUser);

  const handleTakeDownNotice = async (notice: Notice) => {
    if (!canControlNotice(notice)) {
      showToast('error', '본인이 작성한 공지사항만 삭제하거나 종료할 수 있습니다.');
      return;
    }
    const isPending = isNoticeScheduledPending(
      notice.scheduledAt,
      notice.active,
      notice.expiresAt,
      nowMs,
    );
    setBusyNoticeId(notice.id);
    try {
      await toggleNotice(gasUrl, authToken, {
        noticeId: notice.id,
        mode: isPending ? 'cancelSchedule' : 'toggle',
        active: false,
      });
      setNotices((prev) =>
        prev.map((item) => (item.id === notice.id ? { ...item, active: false } : item)),
      );
      showToast(
        'success',
        isPending
          ? '예약된 알림을 취소했습니다.'
          : '칠판에서 알림을 내렸습니다.',
      );
      void loadData();
    } catch (err) {
      if (handleAuthError(err)) return;
      showToast('error', err instanceof Error ? err.message : '알림 종료 처리에 실패했습니다.');
    } finally {
      setBusyNoticeId(null);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900 overflow-x-hidden">
      {/* 심플 상단 바 (관리자 사이드바 완전 제거) */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-2xl items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <BrandLogo sizeClass="h-8" darkText />
            <span className="h-4 w-px bg-slate-200 shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <p className="truncate text-xs font-bold text-slate-900">
                {isSubjectTeacher ? '교과 선생님 알림판' : '우리 반 알림판'}
              </p>
              <p className="truncate text-[11px] text-slate-500">
                {isSubjectTeacher
                  ? `${currentUser.department || '일반 교과'} · 단기 알림 전용`
                  : currentUser.department || '담임 선생님 전용'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <span className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-bold text-slate-800 whitespace-nowrap">
              {currentUser.name} 선생님
            </span>
            {canSwitchToAdmin && onSwitchToAdmin && (
              <button
                type="button"
                onClick={onSwitchToAdmin}
                className="inline-flex items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1.5 text-xs font-bold text-sky-700 hover:bg-sky-100 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Building2 className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">관제 모드</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setIsChangePinOpen(true)}
              aria-label="PIN 변경"
              title="PIN 변경"
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 hover:text-[#14325C] transition-colors cursor-pointer whitespace-nowrap"
            >
              <KeyRound className="h-3.5 w-3.5 text-amber-500" />
              <span>PIN 변경</span>
            </button>
            <button
              type="button"
              onClick={onLogout}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors cursor-pointer whitespace-nowrap"
            >
              <LogOut className="h-3.5 w-3.5" />
              사용자 변경
            </button>
          </div>
        </div>
      </header>

      {/* 1단 모바일·PC 반응형 메인 본문 */}
      <main className="flex-1 mx-auto w-full max-w-2xl px-4 py-5 space-y-5">
        {/* 토스트 알림 */}
        {toast && (
          <div
            role="status"
            className={`flex items-center gap-2.5 rounded-xl border px-4 py-3 text-xs sm:text-sm font-semibold shadow-sm ${
              toast.type === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-rose-200 bg-rose-50 text-rose-800'
            }`}
          >
            {toast.type === 'success' ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            ) : (
              <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
            )}
            <span>{toast.text}</span>
          </div>
        )}

        {/* 네트워크 / 동기화 오류 안내 */}
        {(!isOnline || errorMsg) && (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800">
            <span className="inline-flex items-center gap-2 font-medium">
              <WifiOff className="h-4 w-4 shrink-0 text-rose-500" />
              {!isOnline ? '인터넷 연결이 끊어졌습니다.' : errorMsg}
            </span>
            <button
              type="button"
              onClick={() => void triggerManualSync()}
              className="rounded-lg border border-rose-300 bg-white px-2.5 py-1 font-bold text-rose-700 hover:bg-rose-100 cursor-pointer shrink-0"
            >
              재시도
            </button>
          </div>
        )}

        {isSubjectTeacher ? (
          <SubjectTeacherView
            gasUrl={gasUrl}
            authToken={authToken}
            currentUser={currentUser}
            boards={boards}
            notices={notices}
            classPeriods={classPeriods}
            ttimeApiUrl={ttimeApiUrl}
            nowMs={nowMs}
            onNoticesChanged={setNotices}
            onReload={loadData}
            onAuthError={handleAuthError}
            showToast={showToast}
          />
        ) : (
        <>
        {/* 1. 최상단 우리 반 대형 뱃지 + 우리 반 전자칠판 1:1 연결 상태 카드 */}
        <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-xs space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex items-center gap-2.5 rounded-xl bg-[#14325C] px-4 py-2 text-white shadow-xs">
              <MapPin className="h-4 w-4 text-amber-300 shrink-0" />
              <span className="font-display text-base sm:text-lg font-extrabold tracking-[0.02em]">
                {activeRoomName} 전용 알림판
              </span>
            </div>

            {/* 우리 반 전자칠판 1:1 연결 상태 */}
            <div className="flex items-center gap-2">
              <div
                className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-bold ${
                  connectionInfo.category === 'online'
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                    : connectionInfo.category === 'standby'
                      ? 'border-amber-200 bg-amber-50 text-amber-800'
                      : 'border-red-200 bg-red-50 text-red-700'
                }`}
              >
                <span className="relative flex h-2.5 w-2.5 items-center justify-center">
                  {connectionInfo.category === 'offline' && (
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-400 opacity-75" />
                  )}
                  <span
                    className={`relative inline-flex h-2 w-2 rounded-full ${
                      connectionInfo.category === 'online'
                        ? 'bg-emerald-500'
                        : connectionInfo.category === 'standby'
                          ? 'bg-amber-400'
                          : 'bg-red-500'
                    }`}
                  />
                </span>
                <span>칠판 {connectionInfo.label}</span>
                <span className="font-mono-tabular text-[11px] font-medium opacity-80">
                  ({connectionInfo.subLabel})
                </span>
              </div>

              <button
                type="button"
                disabled={loading || !gasUrl}
                onClick={() => void triggerManualSync()}
                aria-label="우리 반 상태 새로고침"
                title={lastSyncAt ? `최근 확인 ${lastSyncAt}` : '상태 새로고침'}
                className="rounded-lg border border-slate-200 bg-slate-50 p-1.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-40 cursor-pointer"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>

          {/* 복수 담당 교실이 지정된 경우에만 교실 전환 탭 표시 */}
          {availableRoomCodes.length > 1 && (
            <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-3">
              <span className="text-[11px] font-semibold text-slate-500 mr-1">
                담당 교실 전환:
              </span>
              {currentUser.assignedRooms.length > 0 ? (
                availableRoomCodes.map((code) => {
                  const name = formatRoomNameDisplay(boardMap.get(code)?.roomName || code);
                  const active = code === selectedRoomCode;
                  return (
                    <button
                      key={code}
                      type="button"
                      onClick={() => setSelectedRoomCode(code)}
                      className={`rounded-lg border px-3 py-1 text-xs font-bold tracking-[0.02em] transition-colors cursor-pointer ${
                        active
                          ? 'border-[#14325C] bg-[#14325C] text-white'
                          : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      {name}
                    </button>
                  );
                })
              ) : (
                <select
                  value={selectedRoomCode}
                  onChange={(e) => setSelectedRoomCode(e.target.value)}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-800 focus:border-sky-500 focus:outline-none"
                >
                  {availableRoomCodes.map((code) => (
                    <option key={code} value={code}>
                      {formatRoomNameDisplay(boardMap.get(code)?.roomName || code)}
                    </option>
                  ))}
                </select>
              )}
            </div>
          )}

          {availableRoomCodes.length === 0 && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
              현재 계정에 지정된 담당호실이 없습니다. 관리자(정보부)에게{' '}
              <strong>사용자목록</strong>의 담당호실 지정을 요청해 주세요.
            </div>
          )}
        </section>

        {/* 2. 초간편 우리 반 알림 작성 카드 */}
        <section
          ref={composerRef}
          className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-xs space-y-4"
        >
          {/* 담임 맞춤형 4종 대형 템플릿 버튼 */}
          <div>
            <p className="mb-2 flex items-center gap-1.5 text-xs font-bold text-slate-600">
              <Sparkles className="h-3.5 w-3.5 text-amber-500" />
              자주 쓰는 조회·안내 바로 채우기
            </p>
            <div className="grid grid-cols-2 gap-2.5">
              {HOMEROOM_TEMPLATES.map((tpl) => {
                const isSelected = activeTemplateId === tpl.id;
                return (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => handleApplyTemplate(tpl)}
                    className={`flex items-center gap-2.5 rounded-xl border px-3.5 py-3 text-left text-xs sm:text-sm font-bold transition-all cursor-pointer ${
                      isSelected
                        ? 'border-[#14325C] bg-[#14325C]/5 text-[#14325C] ring-1 ring-[#14325C]/25'
                        : 'border-slate-200 bg-slate-50/80 text-slate-800 hover:border-slate-300 hover:bg-slate-100'
                    }`}
                  >
                    <span className="text-lg leading-none" aria-hidden="true">
                      {tpl.icon}
                    </span>
                    <span className="truncate">{tpl.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <form onSubmit={(e) => void handleSendNotice(e)} className="space-y-3.5">
            {/* 선택 입력 제목 (비워두면 오늘 날짜 기본 제목 자동 적용) */}
            <div>
              <div className="mb-1 flex items-center justify-between">
                <label
                  htmlFor="homeroom-notice-title"
                  className="text-xs font-semibold text-slate-600"
                >
                  제목 <span className="font-normal text-slate-400">(수정하지 않아도 자동 입력됨)</span>
                </label>
                <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-600">
                  {noticeType}
                </span>
              </div>
              <input
                id="homeroom-notice-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={fallbackTitle}
                className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-sm font-semibold text-slate-900 placeholder:font-normal placeholder:text-slate-400 focus:border-sky-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-500/20"
              />
            </div>

            {/* 핵심 전달사항 입력창 */}
            <div>
              <label
                htmlFor="homeroom-notice-content"
                className="mb-1 block text-xs font-semibold text-slate-600"
              >
                우리 반 전자칠판에 띄울 내용
              </label>
              <textarea
                ref={contentInputRef}
                id="homeroom-notice-content"
                rows={5}
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder="핵심 전달사항 3~4줄만 편하게 적고 아래 버튼을 누르세요."
                className="w-full resize-y rounded-xl border border-slate-300 bg-white px-3.5 py-3 text-sm sm:text-base leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
              />
            </div>

            {/* 표시 유지 시간 + 예약 발송 토글 */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 mr-0.5">
                  <Clock className="h-3.5 w-3.5" />
                  표시 시간:
                </span>
                {EXPIRATION_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setExpiration(opt.id)}
                    className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                      expiration === opt.id
                        ? 'border-sky-500 bg-sky-50 text-sky-700'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => {
                  setIsScheduled((prev) => {
                    const next = !prev;
                    if (next) {
                      setScheduledLocal(formatLocalDatetimeInput(getSchedulePresetDate('morning')));
                    }
                    return next;
                  });
                }}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-bold transition-colors cursor-pointer ${
                  isScheduled
                    ? 'border-indigo-400 bg-indigo-50 text-indigo-700'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                <CalendarClock className="h-3.5 w-3.5" />
                {isScheduled ? '예약 발송 ON' : '예약 발송'}
              </button>
            </div>

            {/* 예약 발송 시각 선택 패널 (토글 시에만 표시) */}
            {isScheduled && (
              <div className="rounded-xl border border-indigo-200 bg-indigo-50/60 p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-indigo-900">예약 발송 시각 설정</span>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        setScheduledLocal(formatLocalDatetimeInput(getSchedulePresetDate('morning')))
                      }
                      className="rounded-md border border-indigo-200 bg-white px-2 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100 cursor-pointer"
                    >
                      {getMorningPresetLabel()}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setScheduledLocal(
                          formatLocalDatetimeInput(getSchedulePresetDate('dismissal')),
                        )
                      }
                      className="rounded-md border border-indigo-200 bg-white px-2 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100 cursor-pointer"
                    >
                      오늘 종례 (16:20)
                    </button>
                  </div>
                </div>
                <input
                  type="datetime-local"
                  value={scheduledLocal}
                  onChange={(e) => setScheduledLocal(e.target.value)}
                  className="w-full rounded-lg border border-indigo-200 bg-white px-3 py-2 font-mono-tabular text-xs sm:text-sm font-semibold text-slate-900 focus:border-indigo-500 focus:outline-none"
                />
              </div>
            )}

            {/* 전자칠판 미리보기 텍스트 버튼 */}
            <div className="flex justify-end pt-0.5">
              <button
                type="button"
                onClick={() => setIsPreviewOpen(true)}
                className="text-xs font-semibold text-slate-600 hover:text-[#14325C] flex items-center gap-1.5 py-1.5 px-2.5 rounded-lg hover:bg-slate-100 transition cursor-pointer"
              >
                <Eye className="h-3.5 w-3.5" />
                <span>전자칠판 미리보기</span>
              </button>
            </div>

            {/* 메인 발송 버튼 */}
            <button
              type="submit"
              disabled={submitting || !selectedRoomCode}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#14325C] px-4 py-3.5 text-sm sm:text-base font-bold tracking-[0.02em] text-white shadow-sm hover:bg-[#1B4278] disabled:opacity-45 transition-colors cursor-pointer"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-5 w-5 animate-spin" />
                  전송하는 중...
                </>
              ) : isScheduled ? (
                <>
                  <CalendarClock className="h-5 w-5 text-amber-300" />
                  {activeRoomName} 예약 알림 등록하기
                </>
              ) : (
                <>
                  <Send className="h-5 w-5 text-amber-300" />
                  {activeRoomName} 전자칠판으로 바로 보내기
                </>
              )}
            </button>
          </form>
        </section>

        {/* 3. 우리 반 최근 발송 내역 & 재사용 */}
        <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-xs space-y-3.5">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display text-base font-bold tracking-normal text-slate-900">
                {currentUser.role === 'SUPER' ? '최근 우리 반 발송 내역' : '내가 발송한 공지 내역'}
              </h2>
              <p className="text-xs text-slate-500">
                이전에 보낸 공지를 불러와 수정하거나 칠판에서 바로 내릴 수 있습니다.
              </p>
            </div>
            <span className="rounded-lg bg-slate-100 px-2.5 py-1 font-mono-tabular text-xs font-bold text-slate-600">
              {homeroomNotices.length}건
            </span>
          </div>

          {homeroomNotices.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-4 py-10 text-center text-xs sm:text-sm text-slate-500">
              {currentUser.role === 'SUPER'
                ? `아직 ${activeRoomName}에 발송한 알림 내역이 없습니다.`
                : '아직 발송한 공지사항이 없습니다. 상단에서 새 공지를 작성해 발송해 보세요.'}
            </div>
          ) : (
            <div className="space-y-3">
              {homeroomNotices.map((notice) => {
                const expired = isNoticeExpired(notice.expiresAt, nowMs);
                const pendingSchedule = isNoticeScheduledPending(
                  notice.scheduledAt,
                  notice.active,
                  notice.expiresAt,
                  nowMs,
                );
                const isLive = notice.active && !expired && !pendingSchedule;
                const isAcked = ackedNoticeIdsForRoom.has(notice.id);
                const isBusy = busyNoticeId === notice.id;
                const canStop = (isLive || pendingSchedule) && canControlNotice(notice);

                return (
                  <article
                    key={notice.id}
                    className={`rounded-xl border p-4 space-y-3 transition-colors ${
                      isLive
                        ? 'border-sky-200 bg-sky-50/30'
                        : pendingSchedule
                          ? 'border-indigo-200 bg-indigo-50/30'
                          : 'border-slate-200 bg-slate-50/60'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {isLive ? (
                          <span className="inline-flex items-center gap-1 rounded-md bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-800">
                            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                            칠판 표시 중
                          </span>
                        ) : pendingSchedule ? (
                          <span className="inline-flex items-center gap-1 rounded-md bg-indigo-100 px-2 py-0.5 text-[11px] font-bold text-indigo-800">
                            <CalendarClock className="h-3 w-3" />
                            예약 ({formatShortDateTime(notice.scheduledAt || '')})
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-md bg-slate-200 px-2 py-0.5 text-[11px] font-bold text-slate-600">
                            <XCircle className="h-3 w-3" />
                            {expired ? '기간 만료' : '종료됨'}
                          </span>
                        )}

                        <span className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-600">
                          {notice.type}
                        </span>

                        {isAcked && (
                          <span className="inline-flex items-center gap-1 rounded-md bg-sky-100 px-2 py-0.5 text-[11px] font-bold text-sky-800">
                            <CheckCircle2 className="h-3 w-3" />
                            교실 확인 완료
                          </span>
                        )}
                      </div>

                      <span className="font-mono-tabular text-[11px] text-slate-500">
                        {formatShortDateTime(notice.createdAt)}
                      </span>
                    </div>

                    <div>
                      <h3 className="text-sm font-bold text-slate-900">{notice.title}</h3>
                      <p className="mt-1 whitespace-pre-wrap text-xs sm:text-sm leading-relaxed text-slate-700">
                        {notice.content}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-200/70">
                      <button
                        type="button"
                        onClick={() => handleLoadIntoForm(notice)}
                        className="inline-flex flex-1 sm:flex-none items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
                      >
                        <FileEdit className="h-3.5 w-3.5 text-sky-600" />
                        내용 불러와 수정하기
                      </button>

                      {canStop ? (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleTakeDownNotice(notice)}
                          className="inline-flex flex-1 sm:flex-none items-center justify-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100 disabled:opacity-50 transition-colors cursor-pointer"
                        >
                          {isBusy ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <EyeOff className="h-3.5 w-3.5" />
                          )}
                          {pendingSchedule ? '예약 취소' : '칠판에서 내리기(종료)'}
                        </button>
                      ) : (isLive || pendingSchedule) ? (
                        <span className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-[11px] font-medium text-slate-500 whitespace-nowrap">
                          <Lock className="h-3 w-3 text-slate-400" />
                          타 작성자 공지 (열람 전용)
                        </span>
                      ) : null}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
        </>
        )}

        {/* 하단 앱 설치 버튼 (스마트폰 홈 화면 추가용) */}
        <div className="pt-1">
          <PWAInstallButton variant="light" fullWidth />
        </div>
      </main>

      <Footer variant="light" />

      <HomeroomPreviewModal
        isOpen={isPreviewOpen}
        roomDisplayName={activeRoomName}
        noticeType={noticeType}
        title={title.trim() || fallbackTitle}
        content={content}
        scheduledAtIso={
          isScheduled && !Number.isNaN(new Date(scheduledLocal).getTime())
            ? new Date(scheduledLocal).toISOString()
            : undefined
        }
        submitting={submitting}
        canSubmit={Boolean(selectedRoomCode)}
        onClose={() => setIsPreviewOpen(false)}
        onConfirmSend={() => {
          setIsPreviewOpen(false);
          void executeSendNotice();
        }}
      />

      <ChangePinModal
        isOpen={isChangePinOpen}
        authToken={authToken}
        userId={currentUser.userId}
        userName={`${currentUser.name} 선생님`}
        onClose={() => setIsChangePinOpen(false)}
        onAuthError={handleAuthError}
        onSuccess={() => {
          setIsChangePinOpen(false);
          showToast('success', '개인 PIN 번호가 성공적으로 변경되었습니다.');
        }}
      />
    </div>
  );
};
