import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  FileSpreadsheet,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import { buildClassroomUrl } from '../../constants/config';
import type { BoardDevice } from '../../types';
import { formatShortDateTime } from '../../utils/date';
import { compareBoardsSmart } from '../../utils/room';
import { classifyBoardConnection } from './BoardConnectionBadge';

interface BoardManagerTabProps {
  boards: BoardDevice[];
  loading: boolean;
  isSuperAdmin?: boolean;
  onRefresh: () => void;
  onOpenIPassModal: () => void;
  onDeleteBoard: (roomCode: string) => Promise<void>;
  onPreviewRoom: (roomCode: string) => void;
}

export const BoardManagerTab: React.FC<BoardManagerTabProps> = ({
  boards,
  loading,
  isSuperAdmin = true,
  onRefresh,
  onOpenIPassModal,
  onDeleteBoard,
  onPreviewRoom,
}) => {
  const [search, setSearch] = useState('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [deletingCode, setDeletingCode] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    setNowMs(Date.now());
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 10000);
    return () => window.clearInterval(timer);
  }, [boards]);

  const classifiedList = useMemo(() => {
    return [...boards]
      .sort(compareBoardsSmart)
      .map((board) => classifyBoardConnection(board, nowMs));
  }, [boards, nowMs]);

  const counts = useMemo(() => {
    let online = 0;
    let standby = 0;
    let offline = 0;
    classifiedList.forEach((item) => {
      if (item.category === 'online') online += 1;
      else if (item.category === 'standby') standby += 1;
      else offline += 1;
    });
    return { online, standby, offline };
  }, [classifiedList]);

  const filteredBoards = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return classifiedList;
    return classifiedList.filter(
      ({ board, statusLabel }) =>
        board.roomCode.toLowerCase().includes(q) ||
        board.roomName.toLowerCase().includes(q) ||
        board.ip.toLowerCase().includes(q) ||
        statusLabel.toLowerCase().includes(q),
    );
  }, [classifiedList, search]);

  const handleCopyUrl = async (roomCode: string, includeGas: boolean) => {
    const url = buildClassroomUrl(roomCode, includeGas);
    try {
      await navigator.clipboard.writeText(url);
      const key = `${roomCode}_${includeGas ? 'gas' : 'base'}`;
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      // 클립보드 예외 무시
    }
  };

  const handleDelete = async (roomCode: string) => {
    setDeletingCode(roomCode);
    try {
      await onDeleteBoard(roomCode);
    } finally {
      setDeletingCode(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* 3단계 전원·화면 상태 요약 지표 스트립 */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-semibold text-slate-500">전체 등록 전자칠판</p>
          <p className="mt-2 font-mono-tabular text-3xl font-bold text-slate-900">
            {boards.length}대
          </p>
        </div>

        <div className="rounded-2xl border border-emerald-200/80 bg-white p-5">
          <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
            <span className="h-2 w-2 rounded-full bg-emerald-500" aria-hidden="true" />
            화면 켜짐 (정상 사용 중)
          </p>
          <p className="mt-2 font-mono-tabular text-3xl font-bold text-emerald-600">
            {counts.online}대
          </p>
        </div>

        <div className="rounded-2xl border border-amber-200/80 bg-white p-5">
          <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700">
            <span className="h-2 w-2 rounded-full bg-amber-400" aria-hidden="true" />
            화면 꺼짐 (대기/절전)
          </p>
          <p className="mt-2 font-mono-tabular text-3xl font-bold text-amber-600">
            {counts.standby}대
          </p>
        </div>

        <div className="rounded-2xl border border-red-200/80 bg-white p-5">
          <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-700">
            <span className="h-2 w-2 rounded-full bg-red-500" aria-hidden="true" />
            전원 꺼짐 (오프라인)
          </p>
          <p className="mt-2 font-mono-tabular text-3xl font-bold text-red-600">
            {counts.offline}대
          </p>
        </div>
      </div>

      {/* 단말기 목록 테이블 */}
      <div className="rounded-2xl border border-slate-200 bg-white">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 p-6">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900">
              전자칠판 단말기 및 고정 IP 목록
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              각 교실 전자칠판의 화면 켜짐·절전 대기·전원 꺼짐 상태와 전용 URL을 관리합니다.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="호실, 교실명, IP, 상태 검색"
                className="w-52 rounded-xl border border-slate-200 bg-slate-50 pl-8 pr-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:bg-white focus:outline-none"
              />
            </div>

            <button
              type="button"
              onClick={onRefresh}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              새로고침
            </button>

            {isSuperAdmin && (
              <button
                type="button"
                onClick={onOpenIPassModal}
                className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 px-4 py-2 text-xs font-bold text-white hover:bg-sky-500 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                IPass 데이터 일괄 등록
              </button>
            )}
          </div>
        </div>

        <div className="overflow-x-auto">
          {filteredBoards.length === 0 ? (
            <div className="py-14 text-center">
              <p className="text-sm font-medium text-slate-600">
                등록된 전자칠판 단말기가 없습니다.
              </p>
              <p className="mt-1 text-xs text-slate-400">
                상단의 &ldquo;IPass 데이터 일괄 등록&rdquo; 버튼으로 교실 목록을 한 번에 등록할 수 있습니다.
              </p>
            </div>
          ) : (
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-500">
                <tr>
                  <th className="px-6 py-3">호실코드</th>
                  <th className="px-4 py-3">교실명</th>
                  <th className="px-4 py-3">무선 고정 IP</th>
                  <th className="px-4 py-3">마지막 접속</th>
                  <th className="px-4 py-3">화면·전원 상태</th>
                  <th className="px-6 py-3 text-right">전용 URL 및 관리</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredBoards.map(({ board, category, statusLabel, elapsedLabel }) => {
                  const baseCopied = copiedKey === `${board.roomCode}_base`;
                  const gasCopied = copiedKey === `${board.roomCode}_gas`;
                  const badgeStyle =
                    category === 'online'
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                      : category === 'standby'
                        ? 'border-amber-200 bg-amber-50 text-amber-800'
                        : 'border-red-200 bg-red-50 text-red-700';
                  const dotStyle =
                    category === 'online'
                      ? 'bg-emerald-500'
                      : category === 'standby'
                        ? 'bg-amber-400'
                        : 'bg-red-500';

                  return (
                    <tr key={board.roomCode} className="hover:bg-slate-50/70 transition-colors">
                      <td className="px-6 py-3.5 font-mono-tabular text-xs font-bold text-slate-900 whitespace-nowrap">
                        {board.roomCode}
                      </td>
                      <td className="px-4 py-3.5 text-sm font-semibold text-slate-800 whitespace-nowrap">
                        {board.roomName}
                      </td>
                      <td className="px-4 py-3.5 font-mono-tabular text-xs text-slate-600 whitespace-nowrap">
                        {board.ip || '-'}
                      </td>
                      <td className="px-4 py-3.5 font-mono-tabular text-xs text-slate-500 whitespace-nowrap">
                        {board.lastSeen
                          ? `${elapsedLabel} (${formatShortDateTime(board.lastSeen)})`
                          : '미접속'}
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-bold ${badgeStyle}`}
                        >
                          <span className={`h-2 w-2 rounded-full ${dotStyle}`} aria-hidden="true" />
                          {statusLabel}
                        </span>
                      </td>
                      <td className="px-6 py-3.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => void handleCopyUrl(board.roomCode, false)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                            title="https://noti.srider.kr/?room=... 복사"
                          >
                            {baseCopied ? (
                              <>
                                <Check className="h-3.5 w-3.5 text-emerald-600" />
                                복사됨
                              </>
                            ) : (
                              <>
                                <Copy className="h-3.5 w-3.5" />
                                URL 복사
                              </>
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() => void handleCopyUrl(board.roomCode, true)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
                            title="GAS 설정 주소가 포함된 자동연동 URL 복사"
                          >
                            {gasCopied ? (
                              <Check className="h-3.5 w-3.5 text-emerald-600" />
                            ) : (
                              <span>GAS포함</span>
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() => onPreviewRoom(board.roomCode)}
                            className="inline-flex items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1.5 text-xs font-semibold text-sky-700 hover:bg-sky-100 cursor-pointer"
                            title="이 교실 전자칠판 화면 열기"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                            열기
                          </button>

                          {isSuperAdmin && (
                            <button
                              type="button"
                              disabled={deletingCode === board.roomCode}
                              onClick={() => void handleDelete(board.roomCode)}
                              className="rounded-lg border border-slate-200 p-1.5 text-slate-400 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                              title="단말기 삭제"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
};
