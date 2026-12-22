import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  Check,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  FileSpreadsheet,
  KeyRound,
  Loader2,
  Lock,
  Monitor,
  RefreshCw,
  Search,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import { buildClassroomUrl } from '../../constants/config';
import type { BoardDevice, RegisteredDevice } from '../../types';
import { formatShortDateTime } from '../../utils/date';
import {
  type BoardGroupId,
  compareBoardsSmart,
  formatClassName,
  getBoardGroup,
  matchesBoardSearch,
} from '../../utils/room';
import { classifyBoardConnection } from './BoardConnectionBadge';

interface BoardManagerTabProps {
  boards: BoardDevice[];
  devices?: RegisteredDevice[];
  lockedPinCount?: number;
  loading: boolean;
  isSuperAdmin?: boolean;
  onRefresh: () => void;
  onOpenIPassModal: () => void;
  onDeleteBoard: (roomCode: string) => Promise<void>;
  onUpdateDeviceRoom?: (
    deviceId: string,
    roomId: string,
    deviceName?: string,
  ) => Promise<void>;
  onDeleteDevice?: (deviceId: string) => Promise<void>;
  onUnlockRoomPin?: (params: {
    deviceId?: string;
    roomId?: string;
    label: string;
  }) => Promise<void>;
  onUnlockAllPins?: () => Promise<void>;
  classMasterPin?: string;
  classMasterPinLoading?: boolean;
  onRefreshClassMasterPin?: () => Promise<void>;
  onUpdateClassMasterPin?: (newPin: string) => Promise<void>;
  onPreviewRoom: (roomCode: string) => void;
}

type RoomFilterGroup = 'ALL' | BoardGroupId;

const MODAL_FILTER_CHIPS: { id: RoomFilterGroup; label: string }[] = [
  { id: 'ALL', label: '전체' },
  { id: 'grade1', label: '1학년' },
  { id: 'grade2', label: '2학년' },
  { id: 'grade3', label: '3학년' },
  { id: 'special', label: '특별실' },
];

function formatLockMinSec(totalSec: number): string {
  const safe = Math.max(1, Math.ceil(totalSec));
  const min = Math.floor(safe / 60);
  const sec = safe % 60;
  return `${min}분 ${sec}초`;
}

export const BoardManagerTab: React.FC<BoardManagerTabProps> = ({
  boards,
  devices = [],
  lockedPinCount = 0,
  loading,
  isSuperAdmin = true,
  onRefresh,
  onOpenIPassModal,
  onDeleteBoard,
  onUpdateDeviceRoom,
  onDeleteDevice,
  onUnlockRoomPin,
  onUnlockAllPins,
  classMasterPin = '',
  classMasterPinLoading = false,
  onRefreshClassMasterPin,
  onUpdateClassMasterPin,
  onPreviewRoom,
}) => {
  const [search, setSearch] = useState('');
  const [deviceSearch, setDeviceSearch] = useState('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [deletingCode, setDeletingCode] = useState<string | null>(null);
  const [deletingDeviceId, setDeletingDeviceId] = useState<string | null>(null);
  const [unlockingKey, setUnlockingKey] = useState<string | null>(null);
  const [unlockingAll, setUnlockingAll] = useState(false);
  const [showMasterPin, setShowMasterPin] = useState(false);
  const [masterPinDraft, setMasterPinDraft] = useState('');
  const [masterPinSaving, setMasterPinSaving] = useState(false);
  const [masterPinError, setMasterPinError] = useState('');
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [lockSnapshotMs, setLockSnapshotMs] = useState<number>(() => Date.now());

  // 원격 학급 변경 모달 상태
  const [editingDevice, setEditingDevice] = useState<RegisteredDevice | null>(null);
  const [selectedRoomId, setSelectedRoomId] = useState<string>('');
  const [manualRoomCode, setManualRoomCode] = useState<string>('');
  const [editingDeviceName, setEditingDeviceName] = useState<string>('');
  const [modalSearch, setModalSearch] = useState<string>('');
  const [modalGroup, setModalGroup] = useState<RoomFilterGroup>('ALL');
  const [submittingRoomChange, setSubmittingRoomChange] = useState<boolean>(false);
  const [modalError, setModalError] = useState<string>('');

  const hasAnyLockedRow = useMemo(() => {
    return (
      devices.some((d) => d.isLocked && (d.lockRemainingSec || 0) > 0) ||
      boards.some((b) => b.isLocked && (b.lockRemainingSec || 0) > 0)
    );
  }, [boards, devices]);

  useEffect(() => {
    const now = Date.now();
    setNowMs(now);
    setLockSnapshotMs(now);
    const intervalMs = hasAnyLockedRow ? 1000 : 10000;
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [boards, devices, hasAnyLockedRow]);

  const getLiveLockRemainingSec = (isLocked?: boolean, lockRemainingSec?: number): number => {
    if (!isLocked || !lockRemainingSec || lockRemainingSec <= 0) return 0;
    const elapsedSec = Math.max(0, (nowMs - lockSnapshotMs) / 1000);
    return Math.max(0, Math.ceil(lockRemainingSec - elapsedSec));
  };

  const totalLockedCount = useMemo(() => {
    const lockedDevCount = devices.filter(
      (d) => getLiveLockRemainingSec(d.isLocked, d.lockRemainingSec) > 0,
    ).length;
    const lockedBoardCount = boards.filter(
      (b) => getLiveLockRemainingSec(b.isLocked, b.lockRemainingSec) > 0,
    ).length;
    return Math.max(lockedPinCount, lockedDevCount, lockedBoardCount);
  }, [boards, devices, lockedPinCount, nowMs, lockSnapshotMs]);

  useEffect(() => {
    if (!editingDevice) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submittingRoomChange) {
        setEditingDevice(null);
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [editingDevice, submittingRoomChange]);

  const sortedBoards = useMemo(() => {
    return [...boards].sort(compareBoardsSmart);
  }, [boards]);

  const boardNameMap = useMemo(() => {
    const map = new Map<string, string>();
    boards.forEach((b) => {
      map.set(b.roomCode, formatClassName(b.roomName || b.roomCode));
    });
    return map;
  }, [boards]);

  const classifiedList = useMemo(() => {
    return sortedBoards.map((board) => classifyBoardConnection(board, nowMs));
  }, [sortedBoards, nowMs]);

  const classifiedDevices = useMemo(() => {
    return [...devices]
      .sort((a, b) => {
        const roomCmp = compareBoardsSmart(
          { roomCode: a.roomId, roomName: boardNameMap.get(a.roomId) || a.roomId },
          { roomCode: b.roomId, roomName: boardNameMap.get(b.roomId) || b.roomId },
        );
        if (roomCmp !== 0) return roomCmp;
        return (Date.parse(b.lastSeen) || 0) - (Date.parse(a.lastSeen) || 0);
      })
      .map((device) => {
        const displayRoomName = boardNameMap.get(device.roomId) || formatClassName(device.roomId);
        const pseudoBoard: BoardDevice = {
          roomCode: device.roomId,
          roomName: displayRoomName,
          ip: '',
          lastSeen: device.lastSeen,
          status: device.status,
          screenState: device.screenState,
        };
        const conn = classifyBoardConnection(pseudoBoard, nowMs);
        return {
          device,
          displayRoomName,
          category: conn.category,
          statusLabel: conn.statusLabel,
          elapsedLabel: conn.elapsedLabel,
        };
      });
  }, [boardNameMap, devices, nowMs]);

  // 호실 코드별 연결된 기기 목록 매핑 (기존 칠판 목록 테이블에서 빠른 원격 학급 변경 지원)
  const devicesByRoom = useMemo(() => {
    const map = new Map<string, RegisteredDevice[]>();
    devices.forEach((d) => {
      const list = map.get(d.roomId) || [];
      list.push(d);
      map.set(d.roomId, list);
    });
    return map;
  }, [devices]);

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
        statusLabel.toLowerCase().includes(q) ||
        (devicesByRoom.get(board.roomCode) || []).some(
          (d) =>
            d.deviceId.toLowerCase().includes(q) ||
            d.deviceName.toLowerCase().includes(q),
        ),
    );
  }, [classifiedList, devicesByRoom, search]);

  const filteredDevices = useMemo(() => {
    const q = deviceSearch.trim().toLowerCase();
    if (!q) return classifiedDevices;
    return classifiedDevices.filter(
      ({ device, displayRoomName, statusLabel }) =>
        device.deviceId.toLowerCase().includes(q) ||
        device.roomId.toLowerCase().includes(q) ||
        displayRoomName.toLowerCase().includes(q) ||
        device.deviceName.toLowerCase().includes(q) ||
        statusLabel.toLowerCase().includes(q),
    );
  }, [classifiedDevices, deviceSearch]);

  const modalGroupCounts = useMemo(() => {
    const next: Record<RoomFilterGroup, number> = {
      ALL: sortedBoards.length,
      grade1: 0,
      grade2: 0,
      grade3: 0,
      special: 0,
    };
    sortedBoards.forEach((b) => {
      next[getBoardGroup(b)] += 1;
    });
    return next;
  }, [sortedBoards]);

  const modalFilteredBoards = useMemo(() => {
    return sortedBoards.filter((room) => {
      if (modalGroup !== 'ALL' && getBoardGroup(room) !== modalGroup) {
        return false;
      }
      return matchesBoardSearch(room, modalSearch);
    });
  }, [modalGroup, modalSearch, sortedBoards]);

  const openRemoteChangeModal = (device: RegisteredDevice) => {
    setEditingDevice(device);
    setSelectedRoomId(device.roomId);
    setManualRoomCode('');
    setEditingDeviceName(device.deviceName || '');
    setModalSearch('');
    setModalGroup('ALL');
    setModalError('');
  };

  const handleConfirmRoomChange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingDevice || !onUpdateDeviceRoom || submittingRoomChange) return;

    const targetRoomId = (manualRoomCode.trim() || selectedRoomId.trim()).trim();
    if (!targetRoomId) {
      setModalError('새로 할당할 학급을 선택하거나 호실 코드를 입력해 주세요.');
      return;
    }

    setSubmittingRoomChange(true);
    setModalError('');
    try {
      await onUpdateDeviceRoom(
        editingDevice.deviceId,
        targetRoomId,
        editingDeviceName.trim(),
      );
      setEditingDevice(null);
    } catch (err) {
      setModalError(
        err instanceof Error ? err.message : '원격 학급 변경 처리에 실패했습니다.',
      );
    } finally {
      setSubmittingRoomChange(false);
    }
  };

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

  const handleDeleteDeviceRow = async (deviceId: string) => {
    if (!onDeleteDevice) return;
    setDeletingDeviceId(deviceId);
    try {
      await onDeleteDevice(deviceId);
    } finally {
      setDeletingDeviceId(null);
    }
  };

  const handleUnlockRow = async (params: {
    deviceId?: string;
    roomId?: string;
    label: string;
  }) => {
    if (!onUnlockRoomPin) return;
    const key = params.deviceId ? `dev:${params.deviceId}` : `room:${params.roomId || ''}`;
    setUnlockingKey(key);
    try {
      await onUnlockRoomPin(params);
    } finally {
      setUnlockingKey(null);
    }
  };

  const handleUnlockAllClick = async () => {
    if (!onUnlockAllPins || unlockingAll) return;
    setUnlockingAll(true);
    try {
      await onUnlockAllPins();
    } finally {
      setUnlockingAll(false);
    }
  };

  const handleMasterPinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onUpdateClassMasterPin || masterPinSaving) return;
    const cleanPin = masterPinDraft.trim();
    if (!/^\d{4,6}$/.test(cleanPin)) {
      setMasterPinError('마스터키는 4~6자리 숫자로 입력해 주세요.');
      return;
    }
    setMasterPinSaving(true);
    setMasterPinError('');
    try {
      await onUpdateClassMasterPin(cleanPin);
      setMasterPinDraft('');
    } catch (err) {
      setMasterPinError(
        err instanceof Error ? err.message : '마스터키 변경에 실패했습니다.',
      );
    } finally {
      setMasterPinSaving(false);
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

      {/* SUPER 전용: 교실 세팅 마스터키 (/class 전용) 관리 카드 */}
      {isSuperAdmin && onUpdateClassMasterPin && (
        <div className="rounded-2xl border border-slate-200 bg-white p-6">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
            <div className="flex items-start gap-3.5 min-w-0">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-700 border border-amber-200/80">
                <KeyRound className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-display text-base font-bold text-slate-900">
                    교실 세팅 마스터키 (/class 전용)
                  </h2>
                  <span className="rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-800">
                    최고관리자 전용
                  </span>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-slate-500 break-keep">
                  교실 전자칠판(/class) 초기 세팅 시 개별 교직원 PIN 대신 사용할 수 있는 4~6자리 마스터키입니다. 구글 시트 &apos;설정&apos; 탭의 CLASS_MASTER_PIN 값과 실시간 연동됩니다.
                </p>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center gap-3 shrink-0">
              {/* 현재 마스터키 확인 (마스킹 + 눈 아이콘 토글) */}
              <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 min-w-[168px]">
                <div className="min-w-0">
                  <span className="block text-[10px] font-semibold text-slate-400">
                    현재 마스터키
                  </span>
                  {classMasterPinLoading && !classMasterPin ? (
                    <span className="mt-0.5 inline-flex items-center gap-1 text-xs text-slate-400">
                      <Loader2 className="h-3 w-3 animate-spin" />
                      조회 중
                    </span>
                  ) : (
                    <span className="block font-mono-tabular text-sm font-bold tracking-[0.28em] text-slate-900">
                      {showMasterPin
                        ? classMasterPin || '2026'
                        : '•'.repeat(Math.max(4, (classMasterPin || '2026').length))}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => setShowMasterPin((prev) => !prev)}
                    aria-label={showMasterPin ? '마스터키 숨기기' : '마스터키 보기'}
                    title={showMasterPin ? '숨기기' : '현재 마스터키 보기'}
                    className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200/70 hover:text-slate-800 transition-colors cursor-pointer"
                  >
                    {showMasterPin ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                  {onRefreshClassMasterPin && (
                    <button
                      type="button"
                      disabled={classMasterPinLoading}
                      onClick={() => void onRefreshClassMasterPin()}
                      aria-label="시트에서 마스터키 다시 불러오기"
                      title="시트 최신 값 불러오기"
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 disabled:opacity-40 transition-colors cursor-pointer"
                    >
                      <RefreshCw
                        className={`h-3.5 w-3.5 ${classMasterPinLoading ? 'animate-spin' : ''}`}
                      />
                    </button>
                  )}
                </div>
              </div>

              {/* 새 마스터키 입력 및 저장 */}
              <form
                onSubmit={(e) => void handleMasterPinSubmit(e)}
                className="flex items-center gap-2"
              >
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  maxLength={6}
                  autoComplete="off"
                  value={masterPinDraft}
                  onChange={(e) => {
                    const digits = e.target.value.replace(/\D/g, '').slice(0, 6);
                    setMasterPinDraft(digits);
                    if (masterPinError) setMasterPinError('');
                  }}
                  placeholder="새 키 (4~6자리)"
                  aria-label="새 교실 세팅 마스터키 (4~6자리 숫자)"
                  className="w-36 rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-center font-mono-tabular text-sm font-bold tracking-[0.2em] text-slate-900 placeholder:tracking-normal placeholder:font-sans placeholder:font-normal placeholder:text-xs placeholder:text-slate-400 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
                />
                <button
                  type="submit"
                  disabled={masterPinSaving || !/^\d{4,6}$/.test(masterPinDraft)}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#14325C] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#1d4680] disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {masterPinSaving ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Check className="h-3.5 w-3.5 text-amber-300" />
                  )}
                  저장
                </button>
              </form>
            </div>
          </div>

          {masterPinError && (
            <p className="mt-2.5 text-xs font-medium text-rose-600">
              {masterPinError}
            </p>
          )}
        </div>
      )}

      {/* SUPER 전용: 등록 기기(단말기) 목록 및 원격 학급 변경 섹션 */}
      {isSuperAdmin && onUpdateDeviceRoom && (
        <div className="rounded-2xl border border-slate-200 bg-white">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 p-6">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#14325C] text-amber-300">
                <ArrowLeftRight className="h-5 w-5" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-display text-lg font-bold text-slate-900">
                    연결된 전자칠판 기기 · 원격 학급 변경
                  </h2>
                  <span className="rounded-md border border-sky-200 bg-sky-50 px-2 py-0.5 font-mono-tabular text-xs font-bold text-sky-700">
                    등록 기기 {devices.length}대
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-slate-500">
                  교실 전자칠판별 고유 기기 ID의 할당 학급을 원격으로 변경하면, 단말기 다음 통신 시(최대 20초) 새 학급 시간표와 공지로 자동 전환됩니다.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={deviceSearch}
                  onChange={(e) => setDeviceSearch(e.target.value)}
                  placeholder="기기 ID, 별칭, 학급 검색"
                  className="w-52 rounded-xl border border-slate-200 bg-slate-50 pl-8 pr-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:bg-white focus:outline-none"
                />
              </div>

              {totalLockedCount > 0 && onUnlockAllPins && (
                <button
                  type="button"
                  disabled={unlockingAll}
                  onClick={() => void handleUnlockAllClick()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {unlockingAll ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Unlock className="h-3.5 w-3.5" />
                  )}
                  전체 잠금 해제
                </button>
              )}

              <button
                type="button"
                onClick={onRefresh}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
                새로고침
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            {filteredDevices.length === 0 ? (
              <div className="py-12 px-6 text-center">
                <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
                  <Monitor className="h-5 w-5" />
                </div>
                <p className="text-sm font-semibold text-slate-700">
                  {devices.length === 0
                    ? '아직 통신 이력이 있는 등록 기기가 없습니다.'
                    : '검색 조건에 일치하는 기기가 없습니다.'}
                </p>
                <p className="mt-1 text-xs text-slate-400 break-keep">
                  {devices.length === 0
                    ? '교실 전자칠판에서 /class로 교실을 지정하거나 대기화면이 서버와 통신하면 고유 기기 ID가 자동 등록됩니다.'
                    : '다른 기기 ID나 학급명으로 검색해 보세요.'}
                </p>
              </div>
            ) : (
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-500">
                  <tr>
                    <th className="px-6 py-3">기기 ID / 별칭</th>
                    <th className="px-4 py-3">현재 할당 학급</th>
                    <th className="px-4 py-3">최근 통신</th>
                    <th className="px-4 py-3">단말기 상태</th>
                    <th className="px-6 py-3 text-right">원격 학급 제어</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredDevices.map(
                    ({ device, displayRoomName, category, statusLabel, elapsedLabel }) => {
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

                      const liveLockSec = getLiveLockRemainingSec(
                        device.isLocked,
                        device.lockRemainingSec,
                      );
                      const isRowLocked = liveLockSec > 0;
                      const unlockKey = `dev:${device.deviceId}`;

                      return (
                        <tr
                          key={device.deviceId}
                          className={`transition-colors ${
                            isRowLocked ? 'bg-rose-50/40 hover:bg-rose-50/70' : 'hover:bg-slate-50/70'
                          }`}
                        >
                          <td className="px-6 py-3.5 whitespace-nowrap">
                            <div className="flex flex-col gap-0.5">
                              <span className="font-mono-tabular text-xs font-bold text-slate-900">
                                {device.deviceId}
                              </span>
                              {device.deviceName && (
                                <span className="text-xs text-slate-500">
                                  {device.deviceName}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-3.5 whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5 rounded-lg border border-sky-200/80 bg-sky-50 px-2.5 py-1">
                              <span className="text-xs font-bold text-sky-900">
                                {displayRoomName}
                              </span>
                              {displayRoomName !== device.roomId && (
                                <span className="font-mono-tabular text-[11px] font-semibold text-sky-600">
                                  ({device.roomId})
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-3.5 font-mono-tabular text-xs text-slate-500 whitespace-nowrap">
                            {device.lastSeen
                              ? `${elapsedLabel} (${formatShortDateTime(device.lastSeen)})`
                              : '통신 이력 없음'}
                          </td>
                          <td className="px-4 py-3.5 whitespace-nowrap">
                            <div className="flex flex-col items-start gap-1.5">
                              <span
                                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-bold ${badgeStyle}`}
                              >
                                <span
                                  className={`h-2 w-2 rounded-full ${dotStyle}`}
                                  aria-hidden="true"
                                />
                                {statusLabel}
                              </span>
                              {isRowLocked && (
                                <span className="inline-flex items-center gap-1 rounded-md border border-rose-300 bg-rose-50 px-2 py-0.5 font-mono-tabular text-[11px] font-bold text-rose-700">
                                  <Lock className="h-3 w-3 shrink-0" />
                                  잠김 (남은 시간 {formatLockMinSec(liveLockSec)})
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-6 py-3.5 text-right whitespace-nowrap">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              {isRowLocked && onUnlockRoomPin && (
                                <button
                                  type="button"
                                  disabled={unlockingKey === unlockKey}
                                  onClick={() =>
                                    void handleUnlockRow({
                                      deviceId: device.deviceId,
                                      roomId: device.roomId,
                                      label: displayRoomName,
                                    })
                                  }
                                  className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-rose-500 disabled:opacity-50 transition-colors cursor-pointer"
                                >
                                  {unlockingKey === unlockKey ? (
                                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                  ) : (
                                    <Unlock className="h-3.5 w-3.5" />
                                  )}
                                  잠금 해제
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => openRemoteChangeModal(device)}
                                className="inline-flex items-center gap-1.5 rounded-lg bg-[#14325C] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#1d4680] transition-colors cursor-pointer"
                              >
                                <ArrowLeftRight className="h-3.5 w-3.5 text-amber-300" />
                                학급 변경
                              </button>
                              {onDeleteDevice && (
                                <button
                                  type="button"
                                  disabled={deletingDeviceId === device.deviceId}
                                  onClick={() => void handleDeleteDeviceRow(device.deviceId)}
                                  className="rounded-lg border border-slate-200 p-1.5 text-slate-400 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-40 cursor-pointer"
                                  title="등록 기기 삭제"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    },
                  )}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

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

            {isSuperAdmin && totalLockedCount > 0 && onUnlockAllPins && (
              <button
                type="button"
                disabled={unlockingAll}
                onClick={() => void handleUnlockAllClick()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {unlockingAll ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Unlock className="h-3.5 w-3.5" />
                )}
                전체 잠금 해제
              </button>
            )}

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
                  const linkedDevices = devicesByRoom.get(board.roomCode) || [];
                  const primaryDevice = linkedDevices[0] || null;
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

                  const liveLockSec = isSuperAdmin
                    ? getLiveLockRemainingSec(board.isLocked, board.lockRemainingSec)
                    : 0;
                  const isRowLocked = liveLockSec > 0;
                  const unlockKey = `room:${board.roomCode}`;

                  return (
                    <tr
                      key={board.roomCode}
                      className={`transition-colors ${
                        isRowLocked ? 'bg-rose-50/40 hover:bg-rose-50/70' : 'hover:bg-slate-50/70'
                      }`}
                    >
                      <td className="px-6 py-3.5 font-mono-tabular text-xs font-bold text-slate-900 whitespace-nowrap">
                        {board.roomCode}
                      </td>
                      <td className="px-4 py-3.5 text-sm font-semibold text-slate-800 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <span>{board.roomName}</span>
                          {isSuperAdmin && primaryDevice && (
                            <span
                              className="rounded border border-slate-200 bg-slate-100 px-1.5 py-0.5 font-mono-tabular text-[10px] font-semibold text-slate-600"
                              title={`연결 기기 ID: ${primaryDevice.deviceId}`}
                            >
                              {primaryDevice.deviceId}
                              {linkedDevices.length > 1 ? ` 외 ${linkedDevices.length - 1}` : ''}
                            </span>
                          )}
                        </div>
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
                        <div className="flex flex-col items-start gap-1.5">
                          <span
                            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-bold ${badgeStyle}`}
                          >
                            <span className={`h-2 w-2 rounded-full ${dotStyle}`} aria-hidden="true" />
                            {statusLabel}
                          </span>
                          {isRowLocked && (
                            <span className="inline-flex items-center gap-1 rounded-md border border-rose-300 bg-rose-50 px-2 py-0.5 font-mono-tabular text-[11px] font-bold text-rose-700">
                              <Lock className="h-3 w-3 shrink-0" />
                              잠김 (남은 시간 {formatLockMinSec(liveLockSec)})
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-6 py-3.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          {isSuperAdmin && isRowLocked && onUnlockRoomPin && (
                            <button
                              type="button"
                              disabled={unlockingKey === unlockKey}
                              onClick={() =>
                                void handleUnlockRow({
                                  roomId: board.roomCode,
                                  label: board.roomName || board.roomCode,
                                })
                              }
                              className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-rose-500 disabled:opacity-50 cursor-pointer"
                            >
                              {unlockingKey === unlockKey ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <Unlock className="h-3.5 w-3.5" />
                              )}
                              잠금 해제
                            </button>
                          )}
                          {isSuperAdmin && primaryDevice && onUpdateDeviceRoom && (
                            <button
                              type="button"
                              onClick={() => openRemoteChangeModal(primaryDevice)}
                              className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-bold text-indigo-700 hover:bg-indigo-100 cursor-pointer"
                              title={`연결 기기(${primaryDevice.deviceId})의 할당 학급 원격 변경`}
                            >
                              <ArrowLeftRight className="h-3.5 w-3.5" />
                              학급 변경
                            </button>
                          )}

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

      {/* 원격 학급 변경 모달 (SUPER 전용) */}
      {editingDevice && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="remote-room-change-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget && !submittingRoomChange) {
              setEditingDevice(null);
            }
          }}
        >
          <div className="w-full max-w-2xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 bg-[#0F172A] px-6 py-4 text-white">
              <div className="flex items-center gap-2.5 min-w-0">
                <ArrowLeftRight className="h-5 w-5 text-amber-300 shrink-0" />
                <div className="min-w-0">
                  <h3
                    id="remote-room-change-modal-title"
                    className="font-display text-base font-bold truncate"
                  >
                    단말기 할당 학급 원격 변경
                  </h3>
                  <p className="text-xs text-slate-300 font-mono-tabular truncate">
                    기기 ID: {editingDevice.deviceId} · 현재{' '}
                    {boardNameMap.get(editingDevice.roomId) || formatClassName(editingDevice.roomId)}{' '}
                    ({editingDevice.roomId})
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={submittingRoomChange}
                onClick={() => setEditingDevice(null)}
                aria-label="닫기"
                className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10 hover:text-white disabled:opacity-40 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleConfirmRoomChange(e)} className="p-6 space-y-5">
              {/* 선택된 새 학급 요약 & 별칭 입력 */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5">
                  <span className="text-[11px] font-semibold text-slate-500">
                    변경 예정 학급 (호실)
                  </span>
                  <div className="mt-1 flex items-center gap-2">
                    <span className="text-sm font-bold text-[#14325C]">
                      {boardNameMap.get(manualRoomCode.trim() || selectedRoomId) ||
                        formatClassName(manualRoomCode.trim() || selectedRoomId || '-')}
                    </span>
                    <span className="font-mono-tabular text-xs font-semibold text-slate-500">
                      ({manualRoomCode.trim() || selectedRoomId || '-'})
                    </span>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="remote-device-name-input"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    기기 별칭 메모 (선택)
                  </label>
                  <input
                    id="remote-device-name-input"
                    type="text"
                    maxLength={60}
                    value={editingDeviceName}
                    onChange={(e) => setEditingDeviceName(e.target.value)}
                    placeholder="예: 본관 3층 2-9 전자칠판"
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
                  />
                </div>
              </div>

              {/* 검색 + 학년 필터 칩 */}
              <div className="space-y-2.5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {MODAL_FILTER_CHIPS.map((chip) => {
                      const isActive = modalGroup === chip.id;
                      return (
                        <button
                          key={chip.id}
                          type="button"
                          onClick={() => setModalGroup(chip.id)}
                          className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
                            isActive
                              ? 'border-[#14325C] bg-[#14325C] text-white'
                              : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                          }`}
                        >
                          <span>{chip.label}</span>
                          <span
                            className={`font-mono-tabular text-[10px] ${
                              isActive ? 'text-amber-300' : 'text-slate-400'
                            }`}
                          >
                            {modalGroupCounts[chip.id]}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="relative">
                    <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      value={modalSearch}
                      onChange={(e) => setModalSearch(e.target.value)}
                      placeholder="학급/특별실 검색 (예: 2-9)"
                      className="w-full sm:w-48 rounded-lg border border-slate-200 bg-slate-50 pl-8 pr-2.5 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:bg-white focus:outline-none"
                    />
                  </div>
                </div>

                {/* 학급 선택 그리드 */}
                {modalFilteredBoards.length > 0 ? (
                  <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-2 max-h-56 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50/60 p-3">
                    {modalFilteredBoards.map((room) => {
                      const isCurrent = room.roomCode === editingDevice.roomId;
                      const isSelected =
                        !manualRoomCode.trim() && selectedRoomId === room.roomCode;
                      return (
                        <button
                          key={room.roomCode}
                          type="button"
                          onClick={() => {
                            setSelectedRoomId(room.roomCode);
                            setManualRoomCode('');
                            setModalError('');
                          }}
                          className={`flex flex-col items-start rounded-xl border px-2.5 py-2 text-left transition-all cursor-pointer ${
                            isSelected
                              ? 'border-sky-600 bg-sky-600 text-white shadow-sm'
                              : isCurrent
                                ? 'border-amber-300 bg-amber-50 text-amber-900 hover:border-amber-400'
                                : 'border-slate-200 bg-white text-slate-800 hover:border-sky-300 hover:bg-sky-50/50'
                          }`}
                        >
                          <div className="flex w-full items-center justify-between gap-1">
                            <span
                              className={`font-mono-tabular text-[10px] font-bold ${
                                isSelected
                                  ? 'text-sky-100'
                                  : isCurrent
                                    ? 'text-amber-700'
                                    : 'text-slate-400'
                              }`}
                            >
                              {room.roomCode}
                            </span>
                            {isCurrent && (
                              <span
                                className={`rounded px-1 py-0.2 text-[9px] font-bold ${
                                  isSelected
                                    ? 'bg-white/20 text-white'
                                    : 'bg-amber-200/80 text-amber-900'
                                }`}
                              >
                                현재
                              </span>
                            )}
                          </div>
                          <span className="mt-0.5 w-full truncate text-xs font-bold">
                            {formatClassName(room.roomName)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 py-8 text-center text-xs text-slate-500">
                    표시할 학급 목록이 없습니다. 아래에서 호실 코드를 직접 입력해 지정할 수 있습니다.
                  </div>
                )}

                {/* 목록에 없는 호실 직접 입력 보조 필드 */}
                <div className="flex items-center gap-2 pt-1">
                  <label
                    htmlFor="remote-manual-room-input"
                    className="text-xs font-semibold text-slate-500 whitespace-nowrap shrink-0"
                  >
                    호실 코드 직접 입력:
                  </label>
                  <input
                    id="remote-manual-room-input"
                    type="text"
                    maxLength={40}
                    value={manualRoomCode}
                    onChange={(e) => {
                      setManualRoomCode(e.target.value);
                      setModalError('');
                    }}
                    placeholder="목록 외 학급 직접 지정 (예: 2-9, 음악실)"
                    className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none"
                  />
                </div>
              </div>

              {modalError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700"
                >
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-500" />
                  <span>{modalError}</span>
                </div>
              )}

              <div className="rounded-xl border border-sky-100 bg-sky-50/70 px-3.5 py-2.5 text-xs text-sky-900 break-keep">
                변경이 저장되면 해당 전자칠판 단말기가 다음 폴링 주기에 자동으로 새 학급의 시간표와 공지로 전환되며, 교실 화면에서 PIN을 다시 입력할 필요가 없습니다.
              </div>

              <div className="flex items-center justify-end gap-2.5 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  disabled={submittingRoomChange}
                  onClick={() => setEditingDevice(null)}
                  className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                >
                  취소
                </button>
                <button
                  type="submit"
                  disabled={submittingRoomChange}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 px-5 py-2 text-xs font-bold text-white hover:bg-sky-500 disabled:opacity-50 transition-colors cursor-pointer"
                >
                  {submittingRoomChange ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      변경 적용 중...
                    </>
                  ) : (
                    <>
                      <Check className="h-3.5 w-3.5" />
                      원격 학급 변경 적용
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
