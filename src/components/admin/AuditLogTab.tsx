import React, { useMemo, useState } from 'react';
import { RefreshCw, Search, ShieldAlert, UserCheck } from 'lucide-react';
import type { AuditLog, BoardDevice } from '../../types';
import { formatShortDateTime } from '../../utils/date';
import { formatTargetRoomsDisplay } from '../../utils/room';

interface AuditLogTabProps {
  auditLogs: AuditLog[];
  boards: BoardDevice[];
  loading: boolean;
  onRefresh: () => void;
}

const ACTION_FILTERS = [
  '전체',
  '공지발송',
  '예약등록',
  '즉시발송전환',
  '예약취소',
  '공지재발송',
  '조기종료',
  '일괄조기종료',
  '자동일괄회수',
  '공지삭제',
  '원격새로고침',
  '원격학급변경',
  '무음설정변경',
  '자동회수설정변경',
  '칠판동기화',
] as const;

function getActionBadgeClass(actionType: string): string {
  switch (actionType) {
    case '공지발송':
      return 'border-sky-200 bg-sky-50 text-sky-700';
    case '예약등록':
      return 'border-indigo-200 bg-indigo-50 text-indigo-700';
    case '즉시발송전환':
      return 'border-emerald-200 bg-emerald-50 text-emerald-700';
    case '예약취소':
      return 'border-amber-200 bg-amber-50 text-amber-800';
    case '공지재발송':
      return 'border-indigo-200 bg-indigo-50 text-indigo-700';
    case '조기종료':
    case '일괄조기종료':
    case '자동일괄회수':
      return 'border-amber-200 bg-amber-50 text-amber-800';
    case '공지재활성화':
      return 'border-emerald-200 bg-emerald-50 text-emerald-700';
    case '공지삭제':
    case '단말기삭제':
    case '기기삭제':
      return 'border-rose-200 bg-rose-50 text-rose-700';
    case '칠판동기화':
    case '원격새로고침':
    case '원격학급변경':
    case '기기등록':
      return 'border-teal-200 bg-teal-50 text-teal-700';
    case '무음설정변경':
    case '자동회수설정변경':
    case 'PIN변경':
      return 'border-violet-200 bg-violet-50 text-violet-700';
    case '교직원등록':
      return 'border-emerald-200 bg-emerald-50 text-emerald-700';
    case '교직원수정':
      return 'border-sky-200 bg-sky-50 text-sky-700';
    case '교직원삭제':
      return 'border-rose-200 bg-rose-50 text-rose-700';
    default:
      return 'border-slate-200 bg-slate-100 text-slate-700';
  }
}

export const AuditLogTab: React.FC<AuditLogTabProps> = ({
  auditLogs,
  boards,
  loading,
  onRefresh,
}) => {
  const [actionFilter, setActionFilter] = useState<string>('전체');
  const [actorFilter, setActorFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  const boardMap = useMemo(() => {
    const map = new Map<string, BoardDevice>();
    boards.forEach((b) => map.set(b.roomCode, b));
    return map;
  }, [boards]);

  const uniqueActors = useMemo(() => {
    const set = new Set<string>();
    auditLogs.forEach((log) => {
      if (log.actor) set.add(log.actor);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'ko'));
  }, [auditLogs]);

  const filteredLogs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return auditLogs.filter((log) => {
      if (actionFilter !== '전체' && log.actionType !== actionFilter) {
        return false;
      }
      if (actorFilter !== 'ALL' && log.actor !== actorFilter) {
        return false;
      }
      if (q) {
        const resolvedRooms = formatTargetRoomsDisplay(log.targetRooms, boardMap).toLowerCase();
        return (
          log.actor.toLowerCase().includes(q) ||
          log.actionType.toLowerCase().includes(q) ||
          log.noticeTitle.toLowerCase().includes(q) ||
          log.noticeId.toLowerCase().includes(q) ||
          log.targetRooms.toLowerCase().includes(q) ||
          resolvedRooms.includes(q) ||
          log.details.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [auditLogs, actionFilter, actorFilter, searchQuery, boardMap]);

  return (
    <div className="space-y-6">
      {/* 상단 요약 카드 */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-semibold text-slate-500">조회된 감사로그 (최근 100건)</p>
          <p className="mt-2 font-mono-tabular text-3xl font-bold text-slate-900">
            {auditLogs.length}건
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-semibold text-slate-500">활동 작업자 수</p>
          <p className="mt-2 font-mono-tabular text-3xl font-bold text-sky-600">
            {uniqueActors.length}명
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-semibold text-slate-500">현재 필터 결과</p>
          <p className="mt-2 font-mono-tabular text-3xl font-bold text-slate-700">
            {filteredLogs.length}건
          </p>
        </div>
      </div>

      {/* 감사로그 테이블 카드 */}
      <div className="rounded-2xl border border-slate-200 bg-white">
        <div className="flex flex-col gap-4 border-b border-slate-100 p-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900">
                관리자 활동 감사로그 (Audit Log)
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                공지 발송, 재발송, 조기 종료, 삭제 및 단말기 동기화 이력이 Google Sheets에 영구 기록됩니다.
              </p>
            </div>

            <button
              type="button"
              onClick={onRefresh}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              로그 새로고침
            </button>
          </div>

          {/* 필터 바 */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1 rounded-xl bg-slate-100 p-1">
              {ACTION_FILTERS.map((action) => (
                <button
                  key={action}
                  type="button"
                  onClick={() => setActionFilter(action)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    actionFilter === action
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {action}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <select
                value={actorFilter}
                onChange={(e) => setActorFilter(e.target.value)}
                aria-label="작업자 필터"
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 focus:border-sky-500 focus:bg-white focus:outline-none"
              >
                <option value="ALL">전체 작업자</option>
                {uniqueActors.map((actor) => (
                  <option key={actor} value={actor}>
                    {actor}
                  </option>
                ))}
              </select>

              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="제목, 작업자, 호실, ID 검색..."
                  className="w-56 rounded-xl border border-slate-200 bg-slate-50 pl-8 pr-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:bg-white focus:outline-none"
                />
              </div>
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          {loading && auditLogs.length === 0 ? (
            <div className="space-y-3 p-6">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="h-12 animate-pulse rounded-xl bg-slate-100" />
              ))}
            </div>
          ) : filteredLogs.length === 0 ? (
            <div className="py-14 text-center">
              <ShieldAlert className="mx-auto h-8 w-8 text-slate-300" />
              <p className="mt-2 text-sm font-medium text-slate-600">
                조회된 감사로그 이력이 없습니다.
              </p>
              <p className="mt-1 text-xs text-slate-400">
                관리자가 공지를 발송·재발송·종료·삭제하거나 단말기를 동기화하면 이곳에 자동 기록됩니다.
              </p>
            </div>
          ) : (
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-500">
                <tr>
                  <th className="px-6 py-3 whitespace-nowrap">로그일시</th>
                  <th className="px-4 py-3 whitespace-nowrap">작업자</th>
                  <th className="px-4 py-3 whitespace-nowrap">액션유형</th>
                  <th className="px-4 py-3">공지 제목 / 대상 ID</th>
                  <th className="px-4 py-3 whitespace-nowrap">대상 호실</th>
                  <th className="px-6 py-3">상세 내용</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredLogs.map((log, idx) => (
                  <tr
                    key={`${log.loggedAt}-${log.noticeId}-${idx}`}
                    className="hover:bg-slate-50/70 transition-colors"
                  >
                    <td
                      className="px-6 py-3.5 font-mono-tabular text-xs text-slate-600 whitespace-nowrap"
                      title={log.loggedAt}
                    >
                      {formatShortDateTime(log.loggedAt)}
                    </td>
                    <td className="px-4 py-3.5 whitespace-nowrap">
                      <span className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-bold text-slate-800">
                        <UserCheck className="h-3 w-3 text-slate-500" />
                        {log.actor}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center rounded-lg border px-2.5 py-1 text-xs font-bold ${getActionBadgeClass(
                          log.actionType,
                        )}`}
                      >
                        {log.actionType}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 max-w-xs">
                      <div className="font-semibold text-slate-900 break-words">
                        {log.noticeTitle}
                      </div>
                      {log.noticeId && log.noticeId !== '-' && (
                        <div className="mt-0.5 font-mono-tabular text-[11px] text-slate-400">
                          {log.noticeId}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-xs font-medium text-slate-700 max-w-[180px] break-words">
                      {log.targetRooms === 'ALL'
                        ? '전체 교실'
                        : formatTargetRoomsDisplay(log.targetRooms, boardMap)}
                    </td>
                    <td className="px-6 py-3.5 text-xs text-slate-600 max-w-sm break-words">
                      {log.details || '-'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
};
