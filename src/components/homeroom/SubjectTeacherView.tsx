import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Check,
  Clock,
  EyeOff,
  FileEdit,
  Loader2,
  MapPin,
  Plus,
  RefreshCw,
  Send,
  Sparkles,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { DEFAULT_CLASS_PERIODS, DEFAULT_TTIME_API_URL } from '../../constants/config';
import { createNotice, toggleNotice, updateNotice } from '../../services/gasApi';
import {
  fetchTeacherTodaySchedule,
  type TeacherTodayScheduleResult,
} from '../../services/ttimeTeachers';
import type { AuthUser, BoardDevice, ClassPeriod, Notice } from '../../types';
import { formatShortDateTime, isNoticeExpired } from '../../utils/date';
import { canUserManageNotice } from '../../utils/noticePermission';
import { compareBoardsSmart, formatRoomNameDisplay } from '../../utils/room';
import { parseHHMMToMinutes } from '../../utils/schedule';

interface SubjectTeacherViewProps {
  gasUrl: string;
  authToken: string;
  currentUser: AuthUser;
  boards: BoardDevice[];
  notices: Notice[];
  classPeriods?: ClassPeriod[];
  ttimeApiUrl?: string;
  nowMs: number;
  onNoticesChanged: (updater: (prev: Notice[]) => Notice[]) => void;
  onReload: () => Promise<void>;
  onAuthError: (err: unknown) => boolean;
  showToast: (type: 'success' | 'error', text: string) => void;
}

type ShortDurationMode = 'period' | 'today';

interface SubjectTemplate {
  id: string;
  label: string;
  title: string;
  content: string;
  defaultDuration: ShortDurationMode;
}

const SUBJECT_TEMPLATES: SubjectTemplate[] = [
  {
    id: 'tpl_supplies',
    label: '준비물 지참',
    title: '수업 준비물 지참 안내',
    content: '이번 수업에 필요한 준비물을 미리 꺼내 책상 위에 놓아 주세요.\n• 준비물: ',
    defaultDuration: 'period',
  },
  {
    id: 'tpl_move',
    label: '이동수업 장소 변경',
    title: '이동수업 장소 변경 안내',
    content: '오늘 수업 장소가 변경되었습니다. 쉬는 시간에 늦지 않게 이동해 주세요.\n• 변경 장소: ',
    defaultDuration: 'period',
  },
  {
    id: 'tpl_self_study',
    label: '자습 안내',
    title: '수업 자습 안내',
    content: '이번 교시는 아래 과제를 중심으로 조용히 자습해 주세요.\n• 자습 내용: ',
    defaultDuration: 'period',
  },
];

function getKstClockParts(date: Date = new Date()): { ymd: string; minutes: number } {
  try {
    const formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Seoul',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
    const parts = formatter.formatToParts(date);
    const get = (t: string) => parts.find((p) => p.type === t)?.value || '00';
    const hour = Number(get('hour')) % 24;
    const minute = Number(get('minute'));
    return {
      ymd: `${get('year')}-${get('month')}-${get('day')}`,
      minutes: hour * 60 + minute,
    };
  } catch {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return {
      ymd: `${y}-${m}-${d}`,
      minutes: date.getHours() * 60 + date.getMinutes(),
    };
  }
}

function getKstEndOfDayIso(now: Date = new Date()): string {
  const { ymd } = getKstClockParts(now);
  const parsed = Date.parse(`${ymd}T23:59:59.999+09:00`);
  if (!Number.isNaN(parsed)) {
    return new Date(parsed).toISOString();
  }
  const fallback = new Date(now);
  fallback.setHours(23, 59, 59, 999);
  return fallback.toISOString();
}

function computeShortExpiry(
  mode: ShortDurationMode,
  classPeriods: ClassPeriod[],
  now: Date = new Date(),
): { iso: string; displayLabel: string } {
  const endOfDayIso = getKstEndOfDayIso(now);
  const endOfDayMs = Date.parse(endOfDayIso);

  if (mode === 'today') {
    return { iso: endOfDayIso, displayLabel: '오늘 23:59' };
  }

  const periods = classPeriods.length > 0 ? classPeriods : DEFAULT_CLASS_PERIODS;
  const { ymd, minutes } = getKstClockParts(now);

  // 현재 진행 중이거나 곧 시작할 다음 교시 종료 시각을 우선 사용
  for (const period of periods) {
    const endMin = parseHHMMToMinutes(period.end);
    if (endMin === null) continue;
    if (minutes < endMin) {
      const targetMs = Date.parse(`${ymd}T${period.end}:00+09:00`);
      if (!Number.isNaN(targetMs) && targetMs > now.getTime() + 60 * 1000) {
        const clampedMs = Math.min(targetMs, endOfDayMs);
        return { iso: new Date(clampedMs).toISOString(), displayLabel: `${period.label} 종료 (${period.end})` };
      }
    }
  }

  // 방과 후 등 정규 교시가 없으면 현재 + 50분 (당일 자정 상한)
  const fallbackMs = Math.min(now.getTime() + 50 * 60 * 1000, endOfDayMs);
  const fallbackDate = new Date(fallbackMs);
  const hhmm = new Intl.DateTimeFormat('ko-KR', {
    timeZone: 'Asia/Seoul',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(fallbackDate);
  return { iso: fallbackDate.toISOString(), displayLabel: `${hhmm}까지 (50분)` };
}

function formatKstTimeOnly(iso: string): string {
  if (!iso) return '';
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return '';
  try {
    return new Intl.DateTimeFormat('ko-KR', {
      timeZone: 'Asia/Seoul',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date(ms));
  } catch {
    return formatShortDateTime(iso);
  }
}

function extractPeriodNumberFromLabel(label: string): number | null {
  const m = /(\d+)/.exec(label || '');
  return m ? Number(m[1]) : null;
}

export const SubjectTeacherView: React.FC<SubjectTeacherViewProps> = ({
  gasUrl,
  authToken,
  currentUser,
  boards,
  notices,
  classPeriods = DEFAULT_CLASS_PERIODS,
  ttimeApiUrl = DEFAULT_TTIME_API_URL,
  nowMs,
  onNoticesChanged,
  onReload,
  onAuthError,
  showToast,
}) => {
  const [schedule, setSchedule] = useState<TeacherTodayScheduleResult | null>(null);
  const [scheduleLoading, setScheduleLoading] = useState(false);

  const [selectedRooms, setSelectedRooms] = useState<string[]>([]);
  const [roomDropdownValue, setRoomDropdownValue] = useState<string>('');
  const [activeTemplateId, setActiveTemplateId] = useState<string>('');
  const [title, setTitle] = useState<string>('');
  const [content, setContent] = useState<string>('');
  const [durationMode, setDurationMode] = useState<ShortDurationMode>('period');
  const [editingNoticeId, setEditingNoticeId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [busyNoticeId, setBusyNoticeId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const composerRef = useRef<HTMLElement | null>(null);
  const contentRef = useRef<HTMLTextAreaElement | null>(null);

  const sortedBoards = useMemo(() => [...boards].sort(compareBoardsSmart), [boards]);
  const boardMap = useMemo(() => {
    const map = new Map<string, BoardDevice>();
    boards.forEach((b) => map.set(b.roomCode, b));
    return map;
  }, [boards]);

  const boardRoomCodesKey = useMemo(
    () =>
      sortedBoards
        .map((b) => b.roomCode)
        .filter((c) => /^\d+-\d+$/.test(c))
        .join(','),
    [sortedBoards],
  );

  const loadSchedule = useCallback(
    async (forceRefresh = false) => {
      const codes = boardRoomCodesKey ? boardRoomCodesKey.split(',') : [];
      if (codes.length === 0) return;

      setScheduleLoading(true);
      try {
        const result = await fetchTeacherTodaySchedule(
          currentUser.name,
          codes,
          ttimeApiUrl || DEFAULT_TTIME_API_URL,
          { forceRefresh },
        );
        setSchedule(result);
      } catch {
        setSchedule(null);
      } finally {
        setScheduleLoading(false);
      }
    },
    [boardRoomCodesKey, currentUser.name, ttimeApiUrl],
  );

  useEffect(() => {
    void loadSchedule(false);
  }, [loadSchedule]);

  // 현재/다음 교시 상태 계산
  const currentKstMinutes = useMemo(() => getKstClockParts(new Date(nowMs)).minutes, [nowMs]);
  const periodTimeMap = useMemo(() => {
    const map = new Map<number, { start: string; end: string; startMin: number | null; endMin: number | null }>();
    for (const p of classPeriods) {
      const num = extractPeriodNumberFromLabel(p.label);
      if (num !== null) {
        map.set(num, {
          start: p.start,
          end: p.end,
          startMin: parseHHMMToMinutes(p.start),
          endMin: parseHHMMToMinutes(p.end),
        });
      }
    }
    return map;
  }, [classPeriods]);

  const nextUpcomingPeriodNum = useMemo(() => {
    if (!schedule?.items.length) return null;
    for (const item of schedule.items) {
      const time = periodTimeMap.get(item.period);
      if (time?.startMin !== null && time?.startMin !== undefined && currentKstMinutes < time.startMin) {
        return item.period;
      }
    }
    return null;
  }, [schedule, periodTimeMap, currentKstMinutes]);

  const periodExpiryPreview = useMemo(
    () => computeShortExpiry('period', classPeriods, new Date(nowMs)),
    [classPeriods, nowMs],
  );

  const toggleTargetRoom = useCallback(
    (roomCode: string) => {
      const clean = roomCode.trim();
      if (!clean) return;
      setSelectedRooms((prev) => {
        if (prev.includes(clean)) {
          return prev.filter((r) => r !== clean);
        }
        if (prev.length >= 2) {
          showToast('error', '일반 교과 선생님은 한 번에 최대 2개 학급까지만 선택할 수 있습니다.');
          return prev;
        }
        return [...prev, clean];
      });
    },
    [showToast],
  );

  const handleAddRoomFromDropdown = () => {
    if (!roomDropdownValue) return;
    if (selectedRooms.includes(roomDropdownValue)) {
      setRoomDropdownValue('');
      return;
    }
    if (selectedRooms.length >= 2) {
      showToast('error', '한 번에 최대 2개 학급까지만 선택할 수 있습니다.');
      return;
    }
    setSelectedRooms((prev) => [...prev, roomDropdownValue]);
    setRoomDropdownValue('');
  };

  const handleApplyTemplate = (tpl: SubjectTemplate) => {
    setActiveTemplateId(tpl.id);
    setTitle(tpl.title);
    setContent(tpl.content);
    setDurationMode(tpl.defaultDuration);
    window.setTimeout(() => {
      contentRef.current?.focus();
    }, 30);
  };

  const handleCancelEdit = () => {
    setEditingNoticeId(null);
    setActiveTemplateId('');
    setTitle('');
    setContent('');
    setDurationMode('period');
  };

  const handleStartEdit = (notice: Notice) => {
    const rooms = notice.target
      .split(',')
      .map((r) => r.trim())
      .filter(Boolean)
      .slice(0, 2);
    setEditingNoticeId(notice.id);
    setSelectedRooms(rooms);
    setTitle(notice.title);
    setContent(notice.content);
    setActiveTemplateId('');
    const expMs = Date.parse(notice.expiresAt);
    const eodMs = Date.parse(getKstEndOfDayIso(new Date()));
    if (!Number.isNaN(expMs) && Math.abs(eodMs - expMs) < 10 * 60 * 1000) {
      setDurationMode('today');
    } else {
      setDurationMode('period');
    }
    composerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    window.setTimeout(() => {
      contentRef.current?.focus();
    }, 250);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedRooms.length === 0) {
      showToast('error', '알림을 보낼 학급을 1~2개 선택해 주세요.');
      return;
    }
    if (selectedRooms.length > 2) {
      showToast('error', '최대 2개 학급까지만 선택할 수 있습니다.');
      return;
    }
    const cleanContent = content.trim();
    if (!cleanContent) {
      showToast('error', '전달할 내용을 입력해 주세요.');
      contentRef.current?.focus();
      return;
    }

    const finalTitle =
      title.trim() || `${currentUser.department || '교과'} 수업 안내`;
    const expiry = computeShortExpiry(durationMode, classPeriods, new Date());

    setSubmitting(true);
    try {
      if (editingNoticeId) {
        const res = await updateNotice(gasUrl, authToken, {
          noticeId: editingNoticeId,
          type: '단기알림',
          target: selectedRooms.join(','),
          title: finalTitle,
          content: cleanContent,
          expiresAt: expiry.iso,
        });
        if (res.notice) {
          onNoticesChanged((prev) =>
            prev.map((item) => (item.id === editingNoticeId ? res.notice : item)),
          );
        }
        handleCancelEdit();
        showToast('success', '단기 알림 내용을 수정했습니다.');
      } else {
        const res = await createNotice(gasUrl, authToken, {
          type: '단기알림',
          target: selectedRooms.join(','),
          title: finalTitle,
          content: cleanContent,
          expiresAt: expiry.iso,
        });
        if (res.notice) {
          onNoticesChanged((prev) => [res.notice, ...prev]);
        }
        setTitle('');
        setContent('');
        setActiveTemplateId('');
        const targetLabel = selectedRooms
          .map((c) => formatRoomNameDisplay(boardMap.get(c)?.roomName || c))
          .join(', ');
        showToast(
          'success',
          `${targetLabel} 보조 알림 영역으로 단기 알림을 보냈습니다.`,
        );
      }
      void onReload();
    } catch (err) {
      if (onAuthError(err)) return;
      showToast('error', err instanceof Error ? err.message : '알림 처리에 실패했습니다.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleTakeDown = async (notice: Notice) => {
    if (!canUserManageNotice(notice, currentUser)) {
      showToast('error', '본인이 작성한 알림만 종료할 수 있습니다.');
      return;
    }
    setBusyNoticeId(notice.id);
    try {
      await toggleNotice(gasUrl, authToken, {
        noticeId: notice.id,
        mode: 'toggle',
        active: false,
      });
      onNoticesChanged((prev) =>
        prev.map((item) => (item.id === notice.id ? { ...item, active: false } : item)),
      );
      showToast('success', '전자칠판 보조 영역에서 알림을 내렸습니다.');
      void onReload();
    } catch (err) {
      if (onAuthError(err)) return;
      showToast('error', err instanceof Error ? err.message : '알림 내리기에 실패했습니다.');
    } finally {
      setBusyNoticeId(null);
    }
  };

  const handleDelete = async (notice: Notice) => {
    if (!canUserManageNotice(notice, currentUser)) {
      showToast('error', '본인이 작성한 알림만 삭제할 수 있습니다.');
      return;
    }
    setBusyNoticeId(notice.id);
    try {
      await toggleNotice(gasUrl, authToken, {
        noticeId: notice.id,
        mode: 'delete',
      });
      onNoticesChanged((prev) => prev.filter((item) => item.id !== notice.id));
      if (editingNoticeId === notice.id) {
        handleCancelEdit();
      }
      setConfirmDeleteId(null);
      showToast('success', '단기 알림을 삭제했습니다.');
      void onReload();
    } catch (err) {
      if (onAuthError(err)) return;
      showToast('error', err instanceof Error ? err.message : '알림 삭제에 실패했습니다.');
    } finally {
      setBusyNoticeId(null);
    }
  };

  const myNotices = useMemo(() => {
    return [...notices]
      .filter((n) => canUserManageNotice(n, currentUser))
      .sort((a, b) => (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0))
      .slice(0, 20);
  }, [notices, currentUser]);

  const taughtClassIds = schedule?.taughtClassIds || [];

  return (
    <div className="space-y-5">
      {/* 1. 오늘 내 수업 시간표 카드 */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-xs space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-[#14325C] text-amber-300 shrink-0">
              <BookOpen className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <h2 className="font-display text-base font-bold text-slate-900">
                오늘 내 수업 시간표
              </h2>
              <p className="truncate text-xs text-slate-500">
                {schedule?.dayLabel ? `${schedule.dayLabel} · ` : ''}
                수업 반을 눌러 단기 알림 대상으로 바로 선택하세요
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={scheduleLoading || !boardRoomCodesKey}
            onClick={() => void loadSchedule(true)}
            aria-label="오늘 시간표 새로고침"
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 disabled:opacity-40 cursor-pointer shrink-0"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${scheduleLoading ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">새로고침</span>
          </button>
        </div>

        {scheduleLoading && !schedule ? (
          <div className="flex items-center justify-center gap-2 rounded-xl border border-dashed border-slate-200 bg-slate-50/70 py-8 text-xs font-medium text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin text-sky-600" />
            쌤타임에서 오늘 수업 시간표를 불러오는 중...
          </div>
        ) : schedule?.isWeekend ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-4 py-6 text-center text-xs sm:text-sm text-slate-500 break-keep">
            주말에는 정규 수업 시간표가 없습니다. 아래에서 학급을 직접 1~2개 선택해 알림을 보낼 수 있습니다.
          </div>
        ) : schedule && schedule.items.length > 0 ? (
          <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 overflow-hidden">
            {schedule.items.map((item) => {
              const t = periodTimeMap.get(item.period);
              const isCurrent =
                t?.startMin !== null &&
                t?.startMin !== undefined &&
                t?.endMin !== null &&
                t?.endMin !== undefined &&
                currentKstMinutes >= t.startMin &&
                currentKstMinutes < t.endMin;
              const isNext = !isCurrent && nextUpcomingPeriodNum === item.period;
              const isSelected = selectedRooms.includes(item.classId);
              const roomLabel = formatRoomNameDisplay(boardMap.get(item.classId)?.roomName || item.classId);

              return (
                <div
                  key={`${item.period}-${item.classId}`}
                  className={`flex items-center justify-between gap-3 px-3.5 py-2.5 transition-colors ${
                    isCurrent
                      ? 'bg-sky-50/80'
                      : isNext
                        ? 'bg-amber-50/50'
                        : 'bg-white'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-14 shrink-0 text-center">
                      <p className="font-mono-tabular text-xs font-extrabold text-slate-900">
                        {item.period}교시
                      </p>
                      {t && (
                        <p className="font-mono-tabular text-[10px] text-slate-500">
                          {t.start}~{t.end}
                        </p>
                      )}
                    </div>

                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-sm font-bold text-slate-900">{roomLabel}</span>
                        <span className="text-xs font-semibold text-slate-600">{item.subject}</span>
                        {isCurrent && (
                          <span className="rounded bg-sky-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                            수업 중
                          </span>
                        )}
                        {isNext && (
                          <span className="rounded bg-amber-500 px-1.5 py-0.5 text-[10px] font-bold text-white">
                            다음 수업
                          </span>
                        )}
                      </div>
                      {item.movingInfo && (
                        <p className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-medium text-indigo-700">
                          <MapPin className="h-3 w-3" />
                          이동수업: {item.movingInfo.location}
                        </p>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => toggleTargetRoom(item.classId)}
                    className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-bold transition-colors shrink-0 cursor-pointer ${
                      isSelected
                        ? 'border-[#14325C] bg-[#14325C] text-white'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {isSelected ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-amber-300" />
                        선택됨
                      </>
                    ) : (
                      '이 반 선택'
                    )}
                  </button>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-4 py-6 text-center text-xs sm:text-sm text-slate-500 break-keep">
            오늘 등록된 정규 수업이 없거나 시간표를 불러오지 못했습니다.
            <br />
            아래에서 학급을 직접 1~2개 선택해 단기 알림을 보낼 수 있습니다.
          </div>
        )}
      </section>

      {/* 2. 단기 알림 · 이동수업 안내 발송 카드 */}
      <section
        ref={composerRef}
        className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-xs space-y-4"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900">
              {editingNoticeId ? '단기 알림 수정' : '단기 알림 · 이동수업 안내 발송'}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 break-keep">
              긴급·교감·부장 공지를 덮어쓰지 않고 전자칠판 하단 보조 알림 영역에 표시되며, 시간이 지나면 자동으로 사라집니다.
            </p>
          </div>
          {editingNoticeId && (
            <button
              type="button"
              onClick={handleCancelEdit}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-bold text-slate-600 hover:bg-slate-100 shrink-0 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
              수정 취소
            </button>
          )}
        </div>

        {/* 대상 학급 선택 (1~2개 제한) */}
        <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/60 p-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-slate-700">
              보낼 학급 선택 <span className="text-sky-700 font-mono-tabular">({selectedRooms.length}/2)</span>
            </span>
            <span className="text-[11px] text-slate-500">1~2개 학급만 선택 가능</span>
          </div>

          {/* 선택된 학급 칩 */}
          {selectedRooms.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              {selectedRooms.map((code) => (
                <span
                  key={code}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#14325C] px-2.5 py-1 text-xs font-bold text-white"
                >
                  {formatRoomNameDisplay(boardMap.get(code)?.roomName || code)}
                  <button
                    type="button"
                    aria-label={`${code} 선택 해제`}
                    onClick={() => toggleTargetRoom(code)}
                    className="rounded p-0.5 text-white/75 hover:bg-white/15 hover:text-white cursor-pointer"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
            </div>
          )}

          {/* 오늘 수업 반 빠른 선택 */}
          {taughtClassIds.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-semibold text-slate-500 mr-0.5">오늘 수업 반:</span>
              {taughtClassIds.map((code) => {
                const isSelected = selectedRooms.includes(code);
                return (
                  <button
                    key={code}
                    type="button"
                    onClick={() => toggleTargetRoom(code)}
                    className={`rounded-lg border px-2.5 py-1 text-xs font-bold transition-colors cursor-pointer ${
                      isSelected
                        ? 'border-sky-500 bg-sky-50 text-sky-700'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {formatRoomNameDisplay(boardMap.get(code)?.roomName || code)}
                  </button>
                );
              })}
            </div>
          )}

          {/* 전체 학급 목록에서 직접 선택 */}
          <div className="flex items-center gap-2">
            <select
              value={roomDropdownValue}
              onChange={(e) => setRoomDropdownValue(e.target.value)}
              disabled={selectedRooms.length >= 2}
              className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800 focus:border-sky-500 focus:outline-none disabled:opacity-50"
            >
              <option value="">
                {selectedRooms.length >= 2
                  ? '최대 2개 학급이 선택되었습니다'
                  : '다른 학급 직접 선택...'}
              </option>
              {sortedBoards
                .filter((b) => !selectedRooms.includes(b.roomCode))
                .map((b) => (
                  <option key={b.roomCode} value={b.roomCode}>
                    {formatRoomNameDisplay(b.roomName || b.roomCode)}
                  </option>
                ))}
            </select>
            <button
              type="button"
              disabled={!roomDropdownValue || selectedRooms.length >= 2}
              onClick={handleAddRoomFromDropdown}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-40 cursor-pointer shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              추가
            </button>
          </div>
        </div>

        {/* 자주 쓰는 단기 알림 템플릿 3종 */}
        <div>
          <p className="mb-2 flex items-center gap-1.5 text-xs font-bold text-slate-600">
            <Sparkles className="h-3.5 w-3.5 text-amber-500" />
            빠른 문구 선택
          </p>
          <div className="flex flex-wrap gap-2">
            {SUBJECT_TEMPLATES.map((tpl) => {
              const isSelected = activeTemplateId === tpl.id;
              return (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => handleApplyTemplate(tpl)}
                  className={`rounded-xl border px-3 py-2 text-xs font-bold transition-colors cursor-pointer ${
                    isSelected
                      ? 'border-[#14325C] bg-[#14325C]/5 text-[#14325C] ring-1 ring-[#14325C]/25'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300 hover:bg-slate-100'
                  }`}
                >
                  {tpl.label}
                </button>
              );
            })}
          </div>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5">
          <div>
            <label
              htmlFor="subject-notice-title"
              className="mb-1 block text-xs font-semibold text-slate-600"
            >
              제목 <span className="font-normal text-slate-400">(비워두면 기본 제목 사용)</span>
            </label>
            <input
              id="subject-notice-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={`${currentUser.department || '교과'} 수업 안내`}
              className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-sm font-semibold text-slate-900 placeholder:font-normal placeholder:text-slate-400 focus:border-sky-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-500/20"
            />
          </div>

          <div>
            <label
              htmlFor="subject-notice-content"
              className="mb-1 block text-xs font-semibold text-slate-600"
            >
              전달 내용
            </label>
            <textarea
              ref={contentRef}
              id="subject-notice-content"
              rows={3}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="예: 3교시 수학 시간 자와 컴퍼스 지참하세요. / 이동수업 장소: 과학실 2"
              className="w-full resize-y rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
            />
          </div>

          {/* 단기 유지 시간 선택 (이번 교시만 / 오늘 하루만) */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500">
              <Clock className="h-3.5 w-3.5" />
              표시 시간:
            </span>
            <button
              type="button"
              onClick={() => setDurationMode('period')}
              className={`rounded-lg border px-3 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
                durationMode === 'period'
                  ? 'border-sky-500 bg-sky-50 text-sky-700'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              이번 교시만 ({periodExpiryPreview.displayLabel})
            </button>
            <button
              type="button"
              onClick={() => setDurationMode('today')}
              className={`rounded-lg border px-3 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
                durationMode === 'today'
                  ? 'border-sky-500 bg-sky-50 text-sky-700'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              오늘 하루만 (23:59 자동 종료)
            </button>
          </div>

          <button
            type="submit"
            disabled={submitting || selectedRooms.length === 0}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#14325C] px-4 py-3.5 text-sm font-bold text-white shadow-sm hover:bg-[#1B4278] disabled:opacity-45 transition-colors cursor-pointer"
          >
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                {editingNoticeId ? '수정 저장 중...' : '전송 중...'}
              </>
            ) : (
              <>
                <Send className="h-4 w-4 text-amber-300" />
                {editingNoticeId ? '단기 알림 수정 저장' : '선택한 학급에 단기 알림 보내기'}
              </>
            )}
          </button>
        </form>
      </section>

      {/* 3. 내가 발송한 단기 알림 목록 */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-xs space-y-3.5">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900">
              내가 발송한 단기 알림
            </h2>
            <p className="text-xs text-slate-500">
              본인이 보낸 알림만 수정·내리기·삭제할 수 있습니다.
            </p>
          </div>
          <span className="rounded-lg bg-slate-100 px-2.5 py-1 font-mono-tabular text-xs font-bold text-slate-600">
            {myNotices.length}건
          </span>
        </div>

        {myNotices.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-4 py-8 text-center text-xs sm:text-sm text-slate-500">
            아직 발송한 단기 알림이 없습니다.
          </div>
        ) : (
          <div className="space-y-3">
            {myNotices.map((notice) => {
              const expired = isNoticeExpired(notice.expiresAt, nowMs);
              const isLive = notice.active && !expired;
              const isBusy = busyNoticeId === notice.id;
              const isConfirmingDelete = confirmDeleteId === notice.id;
              const targetLabel = notice.target
                .split(',')
                .map((c) => formatRoomNameDisplay(boardMap.get(c.trim())?.roomName || c.trim()))
                .filter(Boolean)
                .join(', ');

              return (
                <article
                  key={notice.id}
                  className={`rounded-xl border p-4 space-y-2.5 transition-colors ${
                    isLive ? 'border-sky-200 bg-sky-50/30' : 'border-slate-200 bg-slate-50/60'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {isLive ? (
                        <span className="inline-flex items-center gap-1 rounded-md bg-sky-100 px-2 py-0.5 text-[11px] font-bold text-sky-800">
                          <span className="h-1.5 w-1.5 rounded-full bg-sky-500" />
                          보조 영역 표시 중
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-md bg-slate-200 px-2 py-0.5 text-[11px] font-bold text-slate-600">
                          <XCircle className="h-3 w-3" />
                          {expired ? '자동 만료' : '종료됨'}
                        </span>
                      )}
                      <span className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-bold text-slate-700">
                        {targetLabel}
                      </span>
                      {notice.expiresAt && (
                        <span className="font-mono-tabular text-[11px] text-slate-500">
                          ~ {formatKstTimeOnly(notice.expiresAt)} 자동 종료
                        </span>
                      )}
                    </div>
                    <span className="font-mono-tabular text-[11px] text-slate-400">
                      {formatShortDateTime(notice.createdAt)}
                    </span>
                  </div>

                  <div>
                    <h3 className="text-sm font-bold text-slate-900">{notice.title}</h3>
                    <p className="mt-1 whitespace-pre-wrap text-xs sm:text-sm leading-relaxed text-slate-700">
                      {notice.content}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-200/70">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleStartEdit(notice)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-50 cursor-pointer"
                    >
                      <FileEdit className="h-3.5 w-3.5 text-sky-600" />
                      수정
                    </button>

                    {isLive && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleTakeDown(notice)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-800 hover:bg-amber-100 disabled:opacity-50 cursor-pointer"
                      >
                        {isBusy ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <EyeOff className="h-3.5 w-3.5" />
                        )}
                        내리기
                      </button>
                    )}

                    {isConfirmingDelete ? (
                      <div className="inline-flex items-center gap-1.5 ml-auto">
                        <span className="text-[11px] font-semibold text-rose-700">정말 삭제할까요?</span>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleDelete(notice)}
                          className="rounded-lg bg-rose-600 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-50 cursor-pointer"
                        >
                          삭제 확인
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => setConfirmDeleteId(null)}
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
                        >
                          취소
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => setConfirmDeleteId(notice.id)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-100 disabled:opacity-50 cursor-pointer ml-auto"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        삭제
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
