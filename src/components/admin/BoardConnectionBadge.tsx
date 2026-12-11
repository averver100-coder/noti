import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Radio,
  RefreshCw,
  X,
} from 'lucide-react';
import { buildClassroomUrl } from '../../constants/config';
import type { BoardDevice, UserRole } from '../../types';
import { compareBoardsSmart, isCleanGradeClassCode } from '../../utils/room';

export type BoardConnectionCategory = 'online' | 'standby' | 'offline';

export interface ClassifiedBoard {
  board: BoardDevice;
  category: BoardConnectionCategory;
  statusLabel: '화면 켜짐' | '화면 꺼짐(대기)' | '전원 꺼짐';
  elapsedLabel: string;
}

interface BoardConnectionBadgeProps {
  boards: BoardDevice[];
  userRole: UserRole;
  loading: boolean;
  disabled?: boolean;
  onRefresh: () => void;
}

const NINETY_SECONDS_MS = 90 * 1000;
const THIRTY_MINUTES_MS = 30 * 60 * 1000;

/**
 * 전자칠판 3단계 전원·화면 상태 판별:
 * 1. 화면 켜짐 (online): 마지막접속 90초 이내 && 화면상태 !== 'hidden'
 * 2. 화면 꺼짐(대기) (standby): 마지막접속 30분 이내 && (화면상태 === 'hidden' || 90초 초과)
 * 3. 전원 꺼짐 (offline): 마지막접속 30분 초과 또는 접속 기록 없음
 */
export function classifyBoardConnection(
  board: BoardDevice,
  nowMs: number,
): ClassifiedBoard {
  const raw = (board.lastSeen || '').trim();
  if (!raw) {
    return {
      board,
      category: 'offline',
      statusLabel: '전원 꺼짐',
      elapsedLabel: '미접속',
    };
  }

  const parsedMs = Date.parse(raw);
  if (Number.isNaN(parsedMs)) {
    return {
      board,
      category: 'offline',
      statusLabel: '전원 꺼짐',
      elapsedLabel: '미접속',
    };
  }

  const diffMs = Math.max(0, nowMs - parsedMs);
  const diffSec = Math.floor(diffMs / 1000);
  const totalMinutes = Math.floor(diffMs / 60000);
  const screenState = (board.screenState || '').toLowerCase();

  if (diffMs <= NINETY_SECONDS_MS && screenState !== 'hidden') {
    return {
      board,
      category: 'online',
      statusLabel: '화면 켜짐',
      elapsedLabel: diffSec < 10 ? '방금 전' : `${diffSec}초 전`,
    };
  }

  if (diffMs <= THIRTY_MINUTES_MS) {
    const shortElapsed =
      diffMs < 60 * 1000
        ? diffSec < 10
          ? '방금 전'
          : `${diffSec}초 전`
        : `${totalMinutes}분 전`;
    return {
      board,
      category: 'standby',
      statusLabel: '화면 꺼짐(대기)',
      elapsedLabel: shortElapsed,
    };
  }

  if (totalMinutes < 60) {
    return {
      board,
      category: 'offline',
      statusLabel: '전원 꺼짐',
      elapsedLabel: `${totalMinutes}분 전 끊김`,
    };
  }

  const totalHours = Math.floor(totalMinutes / 60);
  const remMinutes = totalMinutes % 60;
  if (totalHours < 24) {
    return {
      board,
      category: 'offline',
      statusLabel: '전원 꺼짐',
      elapsedLabel:
        remMinutes > 0
          ? `${totalHours}시간 ${remMinutes}분 전 끊김`
          : `${totalHours}시간 전 끊김`,
    };
  }

  const days = Math.floor(totalHours / 24);
  const remHours = totalHours % 24;
  return {
    board,
    category: 'offline',
    statusLabel: '전원 꺼짐',
    elapsedLabel:
      remHours > 0 ? `${days}일 ${remHours}시간 전 끊김` : `${days}일 전 끊김`,
  };
}

export const BoardConnectionBadge: React.FC<BoardConnectionBadgeProps> = ({
  boards,
  userRole,
  loading,
  disabled = false,
  onRefresh,
}) => {
  const isSuper = userRole === 'SUPER';
  const containerRef = useRef<HTMLDivElement | null>(null);

  const [isOpen, setIsOpen] = useState(false);
  const [activeFilter, setActiveFilter] = useState<BoardConnectionCategory>('offline');
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [copiedRoomCode, setCopiedRoomCode] = useState<string | null>(null);

  // 10초마다 현재 시각을 갱신해 90초 / 30분 경과 임계치를 실시간 반영
  useEffect(() => {
    setNowMs(Date.now());
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 10000);
    return () => window.clearInterval(timer);
  }, [boards]);

  // 팝오버 외부 클릭 및 ESC 키 닫기 처리
  useEffect(() => {
    if (!isOpen) return;

    const handlePointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsOpen(false);
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const grouped = useMemo(() => {
    const sorted = [...boards].sort(compareBoardsSmart);
    const online: ClassifiedBoard[] = [];
    const standby: ClassifiedBoard[] = [];
    const offline: ClassifiedBoard[] = [];

    sorted.forEach((board) => {
      const item = classifyBoardConnection(board, nowMs);
      if (item.category === 'online') online.push(item);
      else if (item.category === 'standby') standby.push(item);
      else offline.push(item);
    });

    return { online, standby, offline };
  }, [boards, nowMs]);

  const hasOffline = grouped.offline.length > 0;
  const currentList = grouped[activeFilter];

  const handleTogglePopover = () => {
    setIsOpen((prev) => {
      const next = !prev;
      if (next) {
        setActiveFilter('offline');
      }
      return next;
    });
  };

  const handleCopyBoardUrl = async (roomCode: string) => {
    const url = buildClassroomUrl(roomCode, true);
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(url);
      } else {
        const input = document.createElement('input');
        input.value = url;
        document.body.appendChild(input);
        input.select();
        document.execCommand('copy');
        document.body.removeChild(input);
      }
      setCopiedRoomCode(roomCode);
      window.setTimeout(() => {
        setCopiedRoomCode((prev) => (prev === roomCode ? null : prev));
      }, 2000);
    } catch {
      // 클립보드 접근 불가 시 무시
    }
  };

  return (
    <div ref={containerRef} className="relative">
      {/* 상단 헤더 실시간 전자칠판 현황 알약 뱃지 버튼 */}
      <button
        type="button"
        onClick={handleTogglePopover}
        aria-expanded={isOpen}
        aria-haspopup="dialog"
        className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
          hasOffline
            ? 'border-red-300 bg-red-50/80 text-slate-900 hover:bg-red-100/70'
            : 'border-slate-200 bg-slate-50 text-slate-800 hover:bg-slate-100'
        }`}
        title="클릭하여 화면 켜짐 · 화면 꺼짐(대기) · 전원 꺼짐 교실 현황 조회"
      >
        <Radio
          className={`h-3.5 w-3.5 shrink-0 ${
            hasOffline ? 'text-red-500' : 'text-emerald-600'
          }`}
        />
        <span className="hidden sm:inline text-slate-700">전자칠판 현황 :</span>
        <span className="inline-flex items-center gap-2 font-mono-tabular">
          <span className="inline-flex items-center gap-1 text-emerald-700">
            <span className="h-2 w-2 rounded-full bg-emerald-500" aria-hidden="true" />
            화면 켜짐 {grouped.online.length}
          </span>
          <span className="text-slate-300" aria-hidden="true">
            /
          </span>
          <span className="inline-flex items-center gap-1 text-amber-700">
            <span className="h-2 w-2 rounded-full bg-amber-400" aria-hidden="true" />
            화면 꺼짐(대기) {grouped.standby.length}
          </span>
          <span className="text-slate-300" aria-hidden="true">
            /
          </span>
          <span
            className={`inline-flex items-center gap-1 ${
              hasOffline ? 'font-bold text-red-600' : 'text-slate-600'
            }`}
          >
            <span className="relative flex h-2.5 w-2.5 items-center justify-center" aria-hidden="true">
              {hasOffline && (
                <span className="absolute inline-flex h-full w-full animate-ping motion-reduce:animate-none rounded-full bg-red-400 opacity-75" />
              )}
              <span className="relative inline-flex h-2 w-2 rounded-full bg-red-500" />
            </span>
            전원 꺼짐 {grouped.offline.length}
          </span>
        </span>
      </button>

      {/* 빠른 조회 팝오버 */}
      {isOpen && (
        <div
          role="dialog"
          aria-label="전자칠판 전원 및 화면 상태 빠른 조회"
          className="fixed inset-x-4 top-20 z-50 sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:w-[470px] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
        >
          {/* 팝오버 상단 헤더 + [지금 상태 다시 확인] */}
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/80 px-4 py-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                전자칠판 실시간 화면·전원 조회
              </h3>
              <p className="font-mono-tabular text-[11px] text-slate-500">
                전체 {boards.length}대 · 90초 이내 화면 켜짐 / 30분 이내 화면 꺼짐(대기)
              </p>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={disabled || loading}
                onClick={onRefresh}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-40 whitespace-nowrap cursor-pointer"
              >
                <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} />
                지금 상태 다시 확인
              </button>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                aria-label="현황 닫기"
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* 상단 요약 탭 필터 */}
          <div className="border-b border-slate-100 px-4 py-2.5">
            <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setActiveFilter('offline')}
                className={`inline-flex items-center justify-center gap-1 rounded-lg py-1.5 px-1 text-[11px] font-bold transition-colors whitespace-nowrap cursor-pointer ${
                  activeFilter === 'offline'
                    ? 'bg-white text-red-600 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <span className="h-2 w-2 rounded-full bg-red-500 shrink-0" aria-hidden="true" />
                <span>전원 꺼짐 ({grouped.offline.length})</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveFilter('standby')}
                className={`inline-flex items-center justify-center gap-1 rounded-lg py-1.5 px-1 text-[11px] font-bold transition-colors whitespace-nowrap cursor-pointer ${
                  activeFilter === 'standby'
                    ? 'bg-white text-amber-700 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <span className="h-2 w-2 rounded-full bg-amber-400 shrink-0" aria-hidden="true" />
                <span>화면 꺼짐(대기) ({grouped.standby.length})</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveFilter('online')}
                className={`inline-flex items-center justify-center gap-1 rounded-lg py-1.5 px-1 text-[11px] font-bold transition-colors whitespace-nowrap cursor-pointer ${
                  activeFilter === 'online'
                    ? 'bg-white text-emerald-700 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <span className="h-2 w-2 rounded-full bg-emerald-500 shrink-0" aria-hidden="true" />
                <span>화면 켜짐 ({grouped.online.length})</span>
              </button>
            </div>
          </div>

          {/* 교실 리스트 영역 */}
          <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
            {boards.length === 0 ? (
              <div className="px-4 py-10 text-center text-xs text-slate-500">
                등록된 전자칠판 단말기 정보가 없습니다.
              </div>
            ) : currentList.length === 0 ? (
              activeFilter === 'offline' ? (
                <div className="flex flex-col items-center justify-center gap-2 px-5 py-9 text-center">
                  <div className="flex h-10 w-10 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
                    <CheckCircle2 className="h-6 w-6" />
                  </div>
                  <p className="text-sm font-bold text-emerald-700">
                    현재 모든 교실의 전자칠판 전원이 정상 연결되어 있습니다.
                  </p>
                  <p className="text-xs text-slate-500">
                    점검이 필요한 전원 꺼짐(오프라인) 교실이 0개입니다.
                  </p>
                </div>
              ) : activeFilter === 'standby' ? (
                <div className="px-4 py-9 text-center text-xs text-slate-500">
                  현재 화면 꺼짐(절전/다른 앱 대기) 상태인 전자칠판이 없습니다.
                </div>
              ) : (
                <div className="px-4 py-9 text-center text-xs text-slate-500">
                  90초 이내 화면 켜짐 상태가 확인된 전자칠판이 없습니다.
                </div>
              )
            ) : (
              currentList.map(({ board, category, statusLabel, elapsedLabel }) => {
                const showGradeBadge =
                  isCleanGradeClassCode(board.roomCode) &&
                  board.roomName.trim() !== board.roomCode.trim();
                const dotColor =
                  category === 'online'
                    ? 'bg-emerald-500'
                    : category === 'standby'
                      ? 'bg-amber-400'
                      : 'bg-red-500';
                const statusBadgeStyle =
                  category === 'online'
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                    : category === 'standby'
                      ? 'border-amber-200 bg-amber-50 text-amber-800'
                      : 'border-red-200 bg-red-50 text-red-700';

                return (
                  <div
                    key={board.roomCode}
                    className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-slate-50/80 transition-colors"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span
                          className={`h-2 w-2 shrink-0 rounded-full ${dotColor}`}
                          aria-hidden="true"
                        />
                        <span className="truncate text-sm font-bold text-slate-900">
                          {board.roomName}
                        </span>
                        {showGradeBadge && (
                          <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 font-mono-tabular text-[10px] font-bold text-slate-600">
                            {board.roomCode}
                          </span>
                        )}
                      </div>

                      {isSuper && (
                        <div className="mt-0.5 pl-4 font-mono-tabular text-[11px] text-slate-500">
                          IP: {board.ip || '미지정'}
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <div className="flex flex-col items-end gap-0.5">
                        <span
                          className={`inline-flex items-center rounded-md border px-1.5 py-0.5 text-[10px] font-bold whitespace-nowrap ${statusBadgeStyle}`}
                        >
                          {statusLabel}
                        </span>
                        <span className="font-mono-tabular text-[11px] text-slate-500 whitespace-nowrap">
                          {elapsedLabel}
                        </span>
                      </div>

                      {isSuper && (
                        <button
                          type="button"
                          onClick={() => void handleCopyBoardUrl(board.roomCode)}
                          className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                            copiedRoomCode === board.roomCode
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                          }`}
                          title="교실 전용 URL(GAS 설정 포함) 복사"
                        >
                          {copiedRoomCode === board.roomCode ? (
                            <>
                              <Check className="h-3 w-3" />
                              복사됨
                            </>
                          ) : (
                            <>
                              <Copy className="h-3 w-3" />
                              접속 URL 복사
                            </>
                          )}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};
