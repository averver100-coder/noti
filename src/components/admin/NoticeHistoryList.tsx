import React, { useEffect, useMemo, useState } from 'react';
import {
  Ban,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Lock,
  Power,
  RotateCcw,
  Search,
  Send,
  Trash2,
} from 'lucide-react';
import type { AckLog, AuthUser, BoardDevice, Notice } from '../../types';
import {
  formatShortDateTime,
  isNoticeExpired,
  isNoticeScheduledPending,
} from '../../utils/date';
import {
  canUserManageNotice,
  canUserViewNotice,
  isNoticeAuthor,
} from '../../utils/noticePermission';
import { compareBoardsSmart, formatTargetRoomsDisplay } from '../../utils/room';

interface NoticeHistoryListProps {
  currentUser: AuthUser;
  notices: Notice[];
  boards: BoardDevice[];
  ackLogs: AckLog[];
  loading: boolean;
  onToggleNotice: (
    noticeId: string,
    mode: 'toggle' | 'delete' | 'resend' | 'sendNow' | 'cancelSchedule',
    active?: boolean,
  ) => Promise<void>;
}

const INITIAL_VISIBLE_COUNT = 4;
const LOAD_MORE_STEP = 5;

export const NoticeHistoryList: React.FC<NoticeHistoryListProps> = ({
  currentUser,
  notices,
  boards,
  ackLogs,
  loading,
  onToggleNotice,
}) => {
  const [scopeFilter, setScopeFilter] = useState<'all' | 'mine'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'scheduled' | 'ended'>(
    'all',
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [visibleCount, setVisibleCount] = useState<number>(INITIAL_VISIBLE_COUNT);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  // 필터·검색어 변경 시 표시 개수를 초기값(4개)으로 리셋
  useEffect(() => {
    setVisibleCount(INITIAL_VISIBLE_COUNT);
  }, [scopeFilter, statusFilter, searchQuery]);

  // 예약 발송 시각이 도래하면 자동으로 [⏰ 예약 대기] -> [🟢 게시 중]으로 전환되도록 10초마다 현재 시각 갱신
  useEffect(() => {
    setNowMs(Date.now());
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 10000);
    return () => window.clearInterval(timer);
  }, [notices]);

  const isSuperAdmin = currentUser.role === 'SUPER';
  const isTeacher = currentUser.role === 'TEACHER';

  const boardMap = useMemo(() => {
    const map = new Map<string, BoardDevice>();
    boards.forEach((b) => map.set(b.roomCode, b));
    return map;
  }, [boards]);

  // 공지ID별 확인 완료 호실 집합
  const ackMapByNotice = useMemo(() => {
    const map = new Map<string, Set<string>>();
    ackLogs.forEach((log) => {
      if (log.status !== '확인완료') return;
      if (!map.has(log.noticeId)) {
        map.set(log.noticeId, new Set());
      }
      map.get(log.noticeId)!.add(log.roomCode);
    });
    return map;
  }, [ackLogs]);

  // 권한 기준 조회 가능 공지 (SUPER: 전체 공지, 부장교사/일반교직원: 본인 작성 공지만)
  const visibleNotices = useMemo(() => {
    return notices.filter((n) => canUserViewNotice(n, currentUser));
  }, [notices, currentUser]);

  // 최고관리자(SUPER)의 [전체 공지 / 내 공지] 전환 필터 적용
  const scopedNotices = useMemo(() => {
    if (!isSuperAdmin) return visibleNotices;
    if (scopeFilter === 'mine') {
      return visibleNotices.filter((n) => isNoticeAuthor(n, currentUser));
    }
    return visibleNotices;
  }, [visibleNotices, isSuperAdmin, scopeFilter, currentUser]);

  const scheduledPendingCount = useMemo(() => {
    return scopedNotices.filter((n) =>
      isNoticeScheduledPending(n.scheduledAt, n.active, n.expiresAt, nowMs),
    ).length;
  }, [scopedNotices, nowMs]);

  const filteredNotices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return scopedNotices.filter((n) => {
      const expired = isNoticeExpired(n.expiresAt, nowMs);
      const isScheduledPending = isNoticeScheduledPending(
        n.scheduledAt,
        n.active,
        n.expiresAt,
        nowMs,
      );
      const isLive = n.active && !expired && !isScheduledPending;
      const isEnded = !isLive && !isScheduledPending;

      if (statusFilter === 'active' && !isLive) return false;
      if (statusFilter === 'scheduled' && !isScheduledPending) return false;
      if (statusFilter === 'ended' && !isEnded) return false;

      if (q) {
        const targetDisplay = formatTargetRoomsDisplay(n.target, boardMap).toLowerCase();
        return (
          n.title.toLowerCase().includes(q) ||
          n.content.toLowerCase().includes(q) ||
          n.type.toLowerCase().includes(q) ||
          n.target.toLowerCase().includes(q) ||
          targetDisplay.includes(q) ||
          (n.authorName || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [scopedNotices, statusFilter, searchQuery, boardMap, nowMs]);

  const displayedNotices = useMemo(() => {
    return filteredNotices.slice(0, visibleCount);
  }, [filteredNotices, visibleCount]);

  const remainingCount = Math.max(0, filteredNotices.length - displayedNotices.length);
  const canCollapse =
    filteredNotices.length > INITIAL_VISIBLE_COUNT && remainingCount === 0;

  const runAction = async (
    noticeId: string,
    mode: 'toggle' | 'delete' | 'resend' | 'sendNow' | 'cancelSchedule',
    active?: boolean,
  ) => {
    setBusyId(noticeId);
    try {
      await onToggleNotice(noticeId, mode, active);
      setConfirmDeleteId(null);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-6">
      {/* 헤더 및 필터 */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-4">
        <div>
          <h2 className="font-display text-lg font-bold text-slate-900">
            {isSuperAdmin ? '발송 내역 및 실시간 확인 현황' : '내가 발송한 공지 내역'}
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            {isSuperAdmin
              ? '각 교실 전자칠판에서 확인 완료를 누른 비율과 미확인 교실을 실시간으로 파악합니다.'
              : isTeacher
                ? '본인이 담당호실로 발송한 공지의 확인 현황을 파악하고 종료·재발송·삭제를 관리합니다.'
                : '본인이 직접 작성해 발송한 공지의 실시간 확인 현황을 파악하고 종료·재발송·삭제를 관리합니다.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isSuperAdmin && (
            <div className="flex items-center gap-1 rounded-xl bg-slate-100 p-1">
              {[
                { id: 'all', label: '전체 공지' },
                { id: 'mine', label: '내 공지' },
              ].map((scope) => (
                <button
                  key={scope.id}
                  type="button"
                  onClick={() => setScopeFilter(scope.id as 'all' | 'mine')}
                  className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    scopeFilter === scope.id
                      ? 'bg-[#14325C] text-white shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {scope.label}
                </button>
              ))}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-1 rounded-xl bg-slate-100 p-1">
            {[
              { id: 'all', label: '전체' },
              { id: 'active', label: '게시 중' },
              {
                id: 'scheduled',
                label:
                  scheduledPendingCount > 0
                    ? `예약 대기 (${scheduledPendingCount})`
                    : '예약 대기',
              },
              { id: 'ended', label: '종료/만료' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() =>
                  setStatusFilter(tab.id as 'all' | 'active' | 'scheduled' | 'ended')
                }
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  statusFilter === tab.id
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={isSuperAdmin ? '공지·작성자 검색...' : '내 공지 검색...'}
              className="w-44 rounded-xl border border-slate-200 bg-slate-50 pl-8 pr-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:bg-white focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* 리스트 */}
      <div className="mt-4 divide-y divide-slate-100">
        {loading && visibleNotices.length === 0 ? (
          <div className="space-y-3 py-6">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-24 animate-pulse rounded-xl bg-slate-100" />
            ))}
          </div>
        ) : filteredNotices.length === 0 ? (
          <div className="py-12 text-center text-sm text-slate-500">
            {scopedNotices.length === 0 && (!isSuperAdmin || scopeFilter === 'mine')
              ? '아직 발송한 공지사항이 없습니다. 상단에서 새 공지를 작성해 발송해 보세요.'
              : searchQuery.trim() || statusFilter !== 'all'
                ? '검색 또는 필터 조건에 일치하는 공지 내역이 없습니다.'
                : '표시할 발송 공지 내역이 없습니다.'}
          </div>
        ) : (
          displayedNotices.map((notice) => {
            const expired = isNoticeExpired(notice.expiresAt, nowMs);
            const isScheduledPending = isNoticeScheduledPending(
              notice.scheduledAt,
              notice.active,
              notice.expiresAt,
              nowMs,
            );
            const isLive = notice.active && !expired && !isScheduledPending;
            const wasCancelledSchedule =
              !notice.active &&
              Boolean(notice.scheduledAt) &&
              !Number.isNaN(Date.parse(notice.scheduledAt!)) &&
              Date.parse(notice.scheduledAt!) > nowMs;
            const targetRoomCodes =
              notice.target === 'ALL'
                ? boards.map((b) => b.roomCode)
                : notice.target
                    .split(',')
                    .map((s) => s.trim())
                    .filter(Boolean);

            const ackedSet = ackMapByNotice.get(notice.id) || new Set<string>();
            const sortRoomCodes = (codes: string[]) =>
              [...codes].sort((codeA, codeB) => {
                const boardA = boardMap.get(codeA) || { roomCode: codeA, roomName: codeA };
                const boardB = boardMap.get(codeB) || { roomCode: codeB, roomName: codeB };
                return compareBoardsSmart(boardA, boardB);
              });
            const ackedRooms = sortRoomCodes(
              targetRoomCodes.filter((code) => ackedSet.has(code)),
            );
            const unackedRooms = sortRoomCodes(
              targetRoomCodes.filter((code) => !ackedSet.has(code)),
            );
            const allAckedSorted = sortRoomCodes(Array.from(ackedSet));

            const totalTargetCount = Math.max(targetRoomCodes.length, ackedSet.size);
            const ackedCount =
              targetRoomCodes.length > 0 ? ackedRooms.length : ackedSet.size;
            const rate =
              totalTargetCount > 0
                ? Math.round((ackedCount / totalTargetCount) * 100)
                : 0;

            const isExpanded = expandedId === notice.id;
            const isBusy = busyId === notice.id;
            const canManageNotice = canUserManageNotice(notice, currentUser);
            const targetDisplayText =
              notice.target === 'ALL'
                ? `전체 (${totalTargetCount}개 교실)`
                : formatTargetRoomsDisplay(notice.target, boardMap);

            const typeColorClass =
              notice.type === '긴급공지'
                ? 'text-rose-600'
                : notice.type === '분실물'
                  ? 'text-amber-600'
                  : notice.type === '대여·반납'
                    ? 'text-indigo-600'
                    : notice.type === '단기알림'
                      ? 'text-sky-600'
                      : 'text-emerald-600';

            return (
              <article key={notice.id} className="py-5 first:pt-2 last:pb-2">
                <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    {/* 상태 뱃지 및 메타데이터 */}
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span className={`font-bold ${typeColorClass}`}>{notice.type}</span>
                      <span aria-hidden="true">·</span>
                      {isScheduledPending ? (
                        <span className="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2 py-0.5 font-mono-tabular text-[11px] font-bold text-indigo-700">
                          ⏰ 예약 대기 · {formatShortDateTime(notice.scheduledAt || '')} 예정
                        </span>
                      ) : isLive ? (
                        <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-700">
                          🟢 게시 중
                        </span>
                      ) : (
                        <span className="font-semibold text-slate-600">
                          {expired ? '기간 만료' : wasCancelledSchedule ? '예약 취소됨' : '수동 종료'}
                        </span>
                      )}
                      <span aria-hidden="true">·</span>
                      <span>대상: {targetDisplayText}</span>
                      {notice.authorName && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-medium text-slate-700">
                            작성: {notice.authorName}
                          </span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-tabular">
                        등록 {formatShortDateTime(notice.createdAt)}
                      </span>
                      {notice.scheduledAt && !isScheduledPending && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono-tabular text-indigo-600">
                            발송 {formatShortDateTime(notice.scheduledAt)}
                          </span>
                        </>
                      )}
                      {notice.expiresAt && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono-tabular">
                            만료 {formatShortDateTime(notice.expiresAt)}
                          </span>
                        </>
                      )}
                    </div>

                    <h3 className="mt-1.5 text-base font-bold text-slate-900 break-words">
                      {notice.title}
                    </h3>
                    <p className="mt-1 whitespace-pre-wrap break-words text-sm text-slate-600 line-clamp-2">
                      {notice.content}
                    </p>

                    {/* 실시간 확인률 바 */}
                    <div className="mt-3 flex flex-wrap items-center gap-3">
                      <div className="flex items-center gap-2.5 min-w-[200px] flex-1 max-w-sm">
                        <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100">
                          <div
                            className={`h-full transition-all duration-300 ${
                              rate === 100 ? 'bg-emerald-500' : 'bg-sky-600'
                            }`}
                            style={{ width: `${rate}%` }}
                          />
                        </div>
                        <span className="font-mono-tabular text-xs font-bold text-slate-700 whitespace-nowrap">
                          {ackedCount}/{totalTargetCount} 교실 확인 ({rate}%)
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => setExpandedId(isExpanded ? null : notice.id)}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-sky-600 hover:text-sky-700 cursor-pointer whitespace-nowrap"
                      >
                        {isExpanded ? (
                          <>
                            확인 상세 접기 <ChevronUp className="h-3.5 w-3.5" />
                          </>
                        ) : (
                          <>
                            미확인 교실 보기 ({unackedRooms.length}){' '}
                            <ChevronDown className="h-3.5 w-3.5" />
                          </>
                        )}
                      </button>
                    </div>
                  </div>

                  {/* 우측 액션 버튼 */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {canManageNotice ? (
                      <>
                        {isScheduledPending ? (
                          <>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void runAction(notice.id, 'sendNow')}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-600 bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-indigo-500 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                            >
                              <Send className="h-3.5 w-3.5" />
                              지금 즉시 발송
                            </button>

                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void runAction(notice.id, 'cancelSchedule')}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                            >
                              <Ban className="h-3.5 w-3.5" />
                              예약 취소
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void runAction(notice.id, 'toggle', !notice.active)}
                              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                                notice.active
                                  ? 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                                  : 'border-emerald-300 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                              }`}
                            >
                              <Power className="h-3.5 w-3.5" />
                              {notice.active ? '조기 종료' : '다시 활성화'}
                            </button>

                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void runAction(notice.id, 'resend')}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-3 py-1.5 text-xs font-semibold text-sky-700 hover:bg-sky-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                              재발송
                            </button>
                          </>
                        )}

                        {confirmDeleteId === notice.id ? (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void runAction(notice.id, 'delete')}
                              className="rounded-lg bg-rose-600 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-rose-500 cursor-pointer"
                            >
                              삭제 확정
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
                            >
                              취소
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => setConfirmDeleteId(notice.id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-500 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                            title="공지 삭제"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            삭제
                          </button>
                        )}
                      </>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] font-medium text-slate-500 whitespace-nowrap">
                        <Lock className="h-3 w-3 text-slate-400" />
                        타 작성자 공지 (열람 전용)
                      </span>
                    )}
                  </div>
                </div>

                {/* 확장: 확인 완료 vs 미확인 교실 목록 */}
                {isExpanded && (
                  <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs">
                    <div>
                      <p className="font-bold text-slate-800">
                        미확인 교실 ({unackedRooms.length})
                      </p>
                      {unackedRooms.length > 0 ? (
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {unackedRooms.map((code) => {
                            const b = boardMap.get(code);
                            return (
                              <span
                                key={code}
                                className="rounded-md border border-rose-200 bg-white px-2 py-1 font-medium text-rose-700"
                              >
                                {b ? b.roomName : code}
                              </span>
                            );
                          })}
                        </div>
                      ) : (
                        <p className="mt-2 text-emerald-700 font-medium">
                          모든 대상 교실이 확인 완료했습니다.
                        </p>
                      )}
                    </div>

                    <div>
                      <p className="font-bold text-slate-800">
                        확인 완료 교실 ({ackedCount})
                      </p>
                      {ackedCount > 0 ? (
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {allAckedSorted.map((code) => {
                            const b = boardMap.get(code);
                            return (
                              <span
                                key={code}
                                className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-white px-2 py-1 font-medium text-emerald-700"
                              >
                                <CheckCircle2 className="h-3 w-3" />
                                {b ? b.roomName : code}
                              </span>
                            );
                          })}
                        </div>
                      ) : (
                        <p className="mt-2 text-slate-400">아직 확인 완료한 교실이 없습니다.</p>
                      )}
                    </div>
                  </div>
                )}
              </article>
            );
          })
        )}
      </div>

      {/* 단계적 더 보기(+5개) / 접기 버튼 */}
      {filteredNotices.length > INITIAL_VISIBLE_COUNT && (
        <div className="mt-4 flex items-center justify-center border-t border-slate-100 pt-4">
          {remainingCount > 0 ? (
            <button
              type="button"
              onClick={() => setVisibleCount((prev) => prev + LOAD_MORE_STEP)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-5 py-2.5 text-xs font-bold text-slate-700 hover:border-sky-300 hover:bg-sky-50 hover:text-sky-700 transition-colors cursor-pointer"
            >
              <span>더 보기 (남은 공지 {remainingCount}건)</span>
              <ChevronDown className="h-4 w-4" />
            </button>
          ) : canCollapse ? (
            <button
              type="button"
              onClick={() => setVisibleCount(INITIAL_VISIBLE_COUNT)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-xs font-semibold text-slate-600 hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 transition-colors cursor-pointer"
            >
              <span>접기 (최근 {INITIAL_VISIBLE_COUNT}개만 보기)</span>
              <ChevronUp className="h-4 w-4" />
            </button>
          ) : null}
        </div>
      )}
    </div>
  );
};
