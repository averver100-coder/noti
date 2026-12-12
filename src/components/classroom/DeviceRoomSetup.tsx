import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Link2,
  Loader2,
  Lock,
  Monitor,
  RefreshCw,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import {
  getStoredGasUrl,
  loadCachedPublicRooms,
  saveCachedPublicRooms,
} from '../../constants/config';
import { fetchPublicRooms } from '../../services/gasApi';
import type { PublicRoom } from '../../types';
import {
  type BoardGroupId,
  compareBoardsSmart,
  formatClassName,
  getBoardGroup,
  isCleanGradeClassCode,
  matchesBoardSearch,
} from '../../utils/room';
import { BrandLogo } from '../common/BrandLogo';
import { Footer } from '../common/Footer';
import { PWAInstallButton } from '../common/PWAInstallButton';

interface DeviceRoomSetupProps {
  gasUrlVersion: number;
  onSelectFixedRoom: (roomCode: string, roomName: string) => void;
  onOpenStaffLogin: () => void;
  onOpenGasSettings: () => void;
  onOpenSuperLogin: () => void;
}

type FilterGroup = 'ALL' | BoardGroupId;

const FILTER_CHIPS: { id: FilterGroup; label: string }[] = [
  { id: 'ALL', label: '전체' },
  { id: 'grade1', label: '1학년' },
  { id: 'grade2', label: '2학년' },
  { id: 'grade3', label: '3학년' },
  { id: 'special', label: '특별실' },
];

export const DeviceRoomSetup: React.FC<DeviceRoomSetupProps> = ({
  gasUrlVersion,
  onSelectFixedRoom,
  onOpenStaffLogin,
  onOpenGasSettings,
  onOpenSuperLogin,
}) => {
  const gasUrl = getStoredGasUrl();

  const [rooms, setRooms] = useState<PublicRoom[]>(() => loadCachedPublicRooms());
  const [loading, setLoading] = useState<boolean>(Boolean(gasUrl));
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [activeGroup, setActiveGroup] = useState<FilterGroup>('ALL');
  const [manualRoomInput, setManualRoomInput] = useState<string>('');
  const [pendingRoom, setPendingRoom] = useState<PublicRoom | null>(null);

  const loadRooms = useCallback(async () => {
    const currentUrl = getStoredGasUrl();
    if (!currentUrl) {
      setLoading(false);
      setErrorMsg('');
      return;
    }

    setLoading(true);
    setErrorMsg('');
    try {
      const res = await fetchPublicRooms(currentUrl);
      const nextRooms = (res.rooms || []).map((r) => ({
        roomCode: r.roomCode.trim(),
        roomName: formatClassName((r.roomName || r.roomCode).trim()),
      }));
      setRooms(nextRooms);
      if (nextRooms.length > 0) {
        saveCachedPublicRooms(nextRooms);
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : '교실 목록을 불러오지 못했습니다.';
      setErrorMsg(message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadRooms();
  }, [loadRooms, gasUrlVersion]);

  useEffect(() => {
    if (!pendingRoom) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPendingRoom(null);
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [pendingRoom]);

  const sortedRooms = useMemo(() => {
    return [...rooms].sort(compareBoardsSmart);
  }, [rooms]);

  const groupCounts = useMemo(() => {
    const counts: Record<FilterGroup, number> = {
      ALL: sortedRooms.length,
      grade1: 0,
      grade2: 0,
      grade3: 0,
      special: 0,
    };
    sortedRooms.forEach((room) => {
      counts[getBoardGroup(room)] += 1;
    });
    return counts;
  }, [sortedRooms]);

  const filteredRooms = useMemo(() => {
    return sortedRooms.filter((room) => {
      if (activeGroup !== 'ALL' && getBoardGroup(room) !== activeGroup) {
        return false;
      }
      return matchesBoardSearch(room, searchQuery);
    });
  }, [sortedRooms, activeGroup, searchQuery]);

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = manualRoomInput.trim();
    if (!trimmed) return;
    const matched = sortedRooms.find(
      (r) =>
        r.roomCode.toLowerCase() === trimmed.toLowerCase() ||
        r.roomName.toLowerCase() === trimmed.toLowerCase(),
    );
    if (matched) {
      setPendingRoom(matched);
      return;
    }
    setPendingRoom({
      roomCode: trimmed,
      roomName: formatClassName(trimmed),
    });
  };

  const handleConfirmRoom = () => {
    if (!pendingRoom) return;
    onSelectFixedRoom(pendingRoom.roomCode, pendingRoom.roomName);
    setPendingRoom(null);
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#0B1120] text-slate-100 overflow-x-hidden">
      {/* 상단 헤더 */}
      <header className="w-full border-b border-slate-800/90 bg-slate-900/95 px-4 sm:px-8 py-4 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3">
          {/* 좌측: 투명 로고 + 단말기 초기 설정 타이틀 */}
          <div className="flex items-center gap-3 sm:gap-4 min-w-0">
            <BrandLogo sizeClass="h-10 sm:h-11" />
            <span className="h-6 w-px bg-slate-700 shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <h1 className="truncate font-display text-base sm:text-lg font-bold text-white">
                알림On 단말기 초기 설정
              </h1>
              <p className="hidden sm:block text-xs text-slate-400">
                /class · 교실 전자칠판 · 태블릿 1회 고정 설정
              </p>
            </div>
          </div>

          {/* 우측: 교직원 시작 화면 이동 버튼 */}
          <button
            type="button"
            onClick={onOpenStaffLogin}
            className="inline-flex items-center gap-2 rounded-xl border border-sky-400/50 bg-sky-600 px-4 py-2.5 text-xs sm:text-sm font-bold text-white shadow-sm hover:bg-sky-500 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Lock className="h-4 w-4 shrink-0" />
            <span>선생님 시작 화면</span>
          </button>
        </div>
      </header>

      {/* 중앙 교실 선택 영역 */}
      <main className="flex-1 px-4 sm:px-8 py-6 sm:py-8 mx-auto w-full max-w-6xl flex flex-col gap-6">
        {/* 메인 교실 선택 카드 */}
        <section className="rounded-2xl border border-slate-800 bg-slate-900/95 p-5 sm:p-7 shadow-2xl space-y-5">
          {/* 상단 안내 문구 + 새로고침 */}
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b border-slate-800 pb-5">
            <div className="flex items-start gap-3.5">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#14325C] text-amber-300 ring-1 ring-amber-400/35">
                <Monitor className="h-5 w-5" />
              </div>
              <div>
                <h2 className="font-display text-lg sm:text-xl font-bold text-white">
                  이 기기가 설치된 교실을 선택해 주세요
                </h2>
                <p className="mt-1.5 text-xs sm:text-sm leading-relaxed text-slate-300">
                  이 전자칠판(또는 태블릿)이 설치된 학년반 또는 특별실을 선택해 주세요. 한 번 지정하면 다음 접속부터 자동으로 해당 교실 알림판이 열립니다.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {gasUrl && (
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => void loadRooms()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700 disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
                  교실 목록 새로고침
                </button>
              )}
              <button
                type="button"
                onClick={onOpenGasSettings}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700/80 bg-slate-950/70 px-3 py-2 text-xs font-medium text-slate-400 hover:bg-slate-800 hover:text-slate-200 transition-colors whitespace-nowrap cursor-pointer"
              >
                <Link2 className="h-3.5 w-3.5" />
                GAS 설정
              </button>
            </div>
          </div>

          {/* GAS 미연동 안내 배너 */}
          {!gasUrl && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-xs text-amber-200">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                <div>
                  <p className="font-bold text-amber-100">
                    Google Apps Script 서버 주소가 아직 연결되지 않았습니다.
                  </p>
                  <p className="mt-0.5 text-amber-300/90">
                    GAS 웹 앱 URL을 연결하면 학교의 전체 학년반·특별실 목록이 자동으로 불러와집니다. 아래에서 호실 코드를 직접 입력해 먼저 고정할 수도 있습니다.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onOpenGasSettings}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-amber-500 px-3.5 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Link2 className="h-3.5 w-3.5" />
                GAS URL 연결
              </button>
            </div>
          )}

          {/* 목록 조회 오류 안내 */}
          {gasUrl && errorMsg && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 text-xs text-rose-200">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                <div>
                  <p className="font-bold text-rose-100">
                    교실 목록을 서버에서 불러오지 못했습니다.
                  </p>
                  <p className="mt-0.5 text-rose-200/80">
                    {errorMsg} (최신 <code className="font-mono">Code.gs</code> 배포 후 다시 시도하거나 아래에서 호실을 직접 입력해 고정해 주세요.)
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void loadRooms()}
                className="rounded-lg border border-rose-400/40 bg-rose-500/20 px-3 py-1.5 text-xs font-bold text-rose-100 hover:bg-rose-500/30 whitespace-nowrap shrink-0 cursor-pointer"
              >
                다시 불러오기
              </button>
            </div>
          )}

          {/* 대형 검색창 */}
          <div className="relative">
            <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="학년반 또는 특별실 이름 검색 (예: 2학년 4반, 2-4, 컴퓨터그래픽실)"
              className="w-full rounded-xl border border-slate-700 bg-slate-950 py-3.5 pl-12 pr-11 text-sm sm:text-base text-white placeholder:text-slate-500 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/30"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="검색어 지우기"
                className="absolute right-3 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          {/* 학년별 · 특별실 필터 칩 */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {FILTER_CHIPS.map((chip) => {
                const count = groupCounts[chip.id];
                const isSelected = activeGroup === chip.id;
                return (
                  <button
                    key={chip.id}
                    type="button"
                    onClick={() => setActiveGroup(chip.id)}
                    className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs sm:text-sm font-bold transition-colors whitespace-nowrap cursor-pointer ${
                      isSelected
                        ? 'border-amber-400/70 bg-[#14325C] text-amber-100 shadow-sm'
                        : 'border-slate-700/80 bg-slate-950/70 text-slate-300 hover:border-slate-600 hover:bg-slate-800 hover:text-white'
                    }`}
                  >
                    <span>{chip.label}</span>
                    <span
                      className={`rounded-md px-1.5 py-0.5 font-mono-tabular text-[11px] ${
                        isSelected
                          ? 'bg-amber-400/20 text-amber-200'
                          : 'bg-slate-800 text-slate-400'
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>

            <span className="font-mono-tabular text-xs text-slate-400">
              표시 중 <strong className="text-slate-200">{filteredRooms.length}</strong> / 전체{' '}
              {sortedRooms.length}실
            </span>
          </div>

          {/* 교실 카드 그리드 */}
          {loading && sortedRooms.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-slate-800 bg-slate-950/60 py-16 text-slate-400">
              <Loader2 className="h-7 w-7 animate-spin text-sky-400" />
              <p className="text-sm font-medium">등록된 교실 목록을 불러오는 중입니다...</p>
            </div>
          ) : filteredRooms.length > 0 ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3 max-h-[420px] overflow-y-auto pr-1">
              {filteredRooms.map((room) => {
                const showGradeCode =
                  isCleanGradeClassCode(room.roomCode) &&
                  room.roomName.trim() !== room.roomCode.trim();
                const group = getBoardGroup(room);
                const isSpecial = group === 'special';

                return (
                  <button
                    key={room.roomCode}
                    type="button"
                    onClick={() => setPendingRoom(room)}
                    className="group flex flex-col items-start justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/85 p-4 text-left hover:border-sky-400/70 hover:bg-[#14325C]/60 active:scale-[0.98] transition-all cursor-pointer"
                  >
                    <div className="flex w-full items-center justify-between gap-2">
                      <span
                        className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${
                          isSpecial
                            ? 'bg-indigo-500/15 text-indigo-300 border border-indigo-500/30'
                            : 'bg-sky-500/15 text-sky-300 border border-sky-500/30'
                        }`}
                      >
                        {group === 'grade1'
                          ? '1학년'
                          : group === 'grade2'
                            ? '2학년'
                            : group === 'grade3'
                              ? '3학년'
                              : '특별실'}
                      </span>
                      {showGradeCode && (
                        <span className="font-mono-tabular text-[11px] font-semibold text-slate-400 group-hover:text-sky-200">
                          {room.roomCode}
                        </span>
                      )}
                    </div>

                    <div className="w-full pt-1">
                      <p className="truncate font-display text-base font-bold text-white group-hover:text-amber-100">
                        {formatClassName(room.roomName)}
                      </p>
                      <p className="mt-1 text-[11px] text-slate-400 group-hover:text-sky-200/90">
                        탭하여 이 교실로 고정
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-slate-700 bg-slate-950/60 px-6 py-12 text-center">
              <p className="text-sm font-semibold text-slate-300">
                {sortedRooms.length === 0
                  ? '불러온 교실 목록이 없습니다.'
                  : '검색 조건에 일치하는 교실이 없습니다.'}
              </p>
              <p className="mt-1.5 text-xs text-slate-400">
                {sortedRooms.length === 0
                  ? '관리자가 Google Sheets 칠판목록에 교실을 등록했는지 확인하거나 아래에서 호실 코드를 직접 입력해 고정하세요.'
                  : '다른 검색어나 필터 칩을 선택해 보세요.'}
              </p>
            </div>
          )}

          {/* 목록에 없는 호실 직접 입력 보조 바 */}
          <form
            onSubmit={handleManualSubmit}
            className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 border-t border-slate-800 pt-4"
          >
            <label
              htmlFor="manual-fixed-room-input"
              className="text-xs font-semibold text-slate-400 whitespace-nowrap shrink-0"
            >
              직접 입력으로 고정:
            </label>
            <input
              id="manual-fixed-room-input"
              type="text"
              value={manualRoomInput}
              onChange={(e) => setManualRoomInput(e.target.value)}
              placeholder="호실 코드 또는 교실명 입력 (예: 2-4)"
              className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-xs sm:text-sm text-white placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={!manualRoomInput.trim()}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-4 py-2 text-xs font-bold text-slate-100 hover:bg-slate-700 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Sparkles className="h-3.5 w-3.5 text-amber-300" />
              이 호실로 고정
            </button>
          </form>
        </section>

        {/* 하단: 홈 화면 앱 설치 안내 바 */}
        <section className="flex flex-col sm:flex-row items-center justify-between gap-4 rounded-2xl border border-slate-800 bg-slate-900/70 px-5 py-4">
          <div className="text-center sm:text-left">
            <p className="text-sm font-bold text-white">
              교실 전자칠판 · 태블릿 홈 화면에 앱으로 설치하세요
            </p>
            <p className="mt-0.5 text-xs text-slate-400">
              교실을 지정한 뒤 단독 앱(Standalone)으로 설치하면 주소창 없이 전체 화면 알림판으로 자동 실행됩니다.
            </p>
          </div>
          <PWAInstallButton variant="dark" />
        </section>
      </main>

      <Footer variant="dark" onOpenSuperLogin={onOpenSuperLogin} />

      {/* 교실 고정 최종 확인 모달 */}
      {pendingRoom && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-fixed-room-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPendingRoom(null);
          }}
        >
          <div className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 text-slate-100 shadow-2xl">
            <div className="border-b border-slate-800 bg-[#14325C] px-5 py-4 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <CheckCircle2 className="h-5 w-5 text-amber-300" />
                <h3
                  id="confirm-fixed-room-title"
                  className="font-display text-base font-bold text-white"
                >
                  전자칠판 교실 고정 확인
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setPendingRoom(null)}
                aria-label="닫기"
                className="rounded-lg p-1 text-slate-300 hover:bg-white/10 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <p className="text-base font-bold leading-relaxed text-white">
                <span className="text-amber-300">[{formatClassName(pendingRoom.roomName)}]</span> 전자칠판으로 이 기기를 고정하시겠습니까?
              </p>
              <p className="text-xs leading-relaxed text-slate-400">
                확인하면 이 브라우저에 교실 정보가 영구 저장되어 다음 접속부터 별도 주소 입력 없이 바로{' '}
                <strong className="text-slate-200">{formatClassName(pendingRoom.roomName)}</strong> 알림판이 실행됩니다.
                추후 상단 교실명 옆 설정 아이콘으로 변경할 수 있습니다.
              </p>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setPendingRoom(null)}
                  className="rounded-xl border border-slate-700 bg-slate-800 px-4 py-2.5 text-xs sm:text-sm font-semibold text-slate-300 hover:bg-slate-700 hover:text-white cursor-pointer"
                >
                  취소
                </button>
                <button
                  type="button"
                  onClick={handleConfirmRoom}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 px-5 py-2.5 text-xs sm:text-sm font-bold text-white hover:bg-sky-500 transition-colors cursor-pointer"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  이 교실로 고정하고 시작
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
