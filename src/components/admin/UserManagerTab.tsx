import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Edit3,
  KeyRound,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Shield,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { ROLE_LABELS } from '../../constants/config';
import type { AuthUser, BoardDevice, UserRole } from '../../types';
import {
  compareBoardsSmart,
  formatTargetRoomsDisplay,
  isCleanGradeClassCode,
} from '../../utils/room';

interface UserManagerTabProps {
  users: AuthUser[];
  boards: BoardDevice[];
  currentUserId: string;
  loading: boolean;
  onRefresh: () => void;
  onSaveUser: (payload: {
    isEdit: boolean;
    userId: string;
    name: string;
    department: string;
    pin?: string;
    role: UserRole;
    assignedRooms: string;
    active: boolean;
  }) => Promise<void>;
  onDeleteUser: (userId: string) => Promise<void>;
}

function getRoleBadgeStyle(role: UserRole): string {
  switch (role) {
    case 'SUPER':
      return 'border-rose-200 bg-rose-50 text-rose-700';
    case 'ADMIN':
      return 'border-indigo-200 bg-indigo-50 text-indigo-700';
    default:
      return 'border-emerald-200 bg-emerald-50 text-emerald-700';
  }
}

export const UserManagerTab: React.FC<UserManagerTabProps> = ({
  users,
  boards,
  currentUserId,
  loading,
  onRefresh,
  onSaveUser,
  onDeleteUser,
}) => {
  const [roleFilter, setRoleFilter] = useState<'ALL' | UserRole>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  // 추가/수정 폼 상태
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [isEditMode, setIsEditMode] = useState(false);
  const [userId, setUserId] = useState('');
  const [name, setName] = useState('');
  const [department, setDepartment] = useState('');
  const [pin, setPin] = useState('');
  const [role, setRole] = useState<UserRole>('TEACHER');
  const [selectedRooms, setSelectedRooms] = useState<string[]>([]);
  const [manualRooms, setManualRooms] = useState('');
  const [active, setActive] = useState(true);
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const boardMap = useMemo(() => {
    const map = new Map<string, BoardDevice>();
    boards.forEach((b) => map.set(b.roomCode, b));
    return map;
  }, [boards]);

  const sortedBoards = useMemo(() => {
    return [...boards].sort(compareBoardsSmart);
  }, [boards]);

  const roleCounts = useMemo(() => {
    return {
      total: users.length,
      superCount: users.filter((u) => u.role === 'SUPER').length,
      adminCount: users.filter((u) => u.role === 'ADMIN').length,
      teacherCount: users.filter((u) => u.role === 'TEACHER').length,
    };
  }, [users]);

  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return users.filter((u) => {
      if (roleFilter !== 'ALL' && u.role !== roleFilter) return false;
      if (q) {
        return (
          u.userId.toLowerCase().includes(q) ||
          u.name.toLowerCase().includes(q) ||
          u.department.toLowerCase().includes(q) ||
          (u.assignedRoomsRaw || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [users, roleFilter, searchQuery]);

  const openCreateForm = () => {
    setIsEditMode(false);
    setUserId('');
    setName('');
    setDepartment('');
    setPin('');
    setRole('TEACHER');
    setSelectedRooms([]);
    setManualRooms('');
    setActive(true);
    setFormError('');
    setIsFormOpen(true);
  };

  const openEditForm = (u: AuthUser) => {
    const boardCodes = new Set(boards.map((b) => b.roomCode));
    const matchedBoardCodes = u.assignedRooms.filter((r) => boardCodes.has(r));
    const extraManualCodes = u.assignedRooms.filter((r) => !boardCodes.has(r));

    setIsEditMode(true);
    setUserId(u.userId);
    setName(u.name);
    setDepartment(u.department);
    setPin('');
    setRole(u.role);
    setSelectedRooms(matchedBoardCodes);
    setManualRooms(
      u.role !== 'TEACHER' && u.assignedRoomsRaw?.toUpperCase() === 'ALL'
        ? 'ALL'
        : extraManualCodes.join(', '),
    );
    setActive(u.active);
    setFormError('');
    setIsFormOpen(true);
  };

  useEffect(() => {
    if (!isFormOpen) return;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        setIsFormOpen(false);
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isFormOpen, submitting]);

  const toggleBoardRoom = (roomCode: string) => {
    setSelectedRooms((prev) =>
      prev.includes(roomCode) ? prev.filter((r) => r !== roomCode) : [...prev, roomCode],
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    const cleanId = userId.trim();
    const cleanName = name.trim();
    const cleanDept = department.trim();
    const cleanPin = pin.trim();

    if (!cleanId || !cleanName) {
      setFormError('사용자ID와 이름을 모두 입력해 주세요.');
      return;
    }

    if (!isEditMode && role === 'SUPER' && !/^\d{4,6}$/.test(cleanPin)) {
      setFormError('최고관리자 계정 등록 시 숫자 4~6자리 PIN 번호가 필요합니다.');
      return;
    }
    if (cleanPin && !/^\d{4,6}$/.test(cleanPin)) {
      setFormError('PIN 번호를 지정하거나 변경하려면 숫자 4~6자리로 입력해 주세요.');
      return;
    }

    const manualList = manualRooms
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    let resolvedRooms = '';
    if (role !== 'TEACHER' && (manualList.length === 0 && selectedRooms.length === 0)) {
      resolvedRooms = 'ALL';
    } else if (role !== 'TEACHER' && manualRooms.trim().toUpperCase() === 'ALL') {
      resolvedRooms = 'ALL';
    } else {
      const merged = Array.from(
        new Set([
          ...selectedRooms,
          ...manualList.filter((r) => r.toUpperCase() !== 'ALL'),
        ]),
      );
      if (role === 'TEACHER' && merged.length === 0) {
        setFormError('담임/일반교사 계정은 담당호실을 1개 이상 지정해야 합니다.');
        return;
      }
      resolvedRooms = merged.join(',');
    }

    setSubmitting(true);
    try {
      await onSaveUser({
        isEdit: isEditMode,
        userId: cleanId,
        name: cleanName,
        department: cleanDept,
        pin: cleanPin || undefined,
        role,
        assignedRooms: resolvedRooms,
        active,
      });
      setIsFormOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : '교직원 계정 저장에 실패했습니다.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (targetId: string) => {
    setDeletingId(targetId);
    try {
      await onDeleteUser(targetId);
      setConfirmDeleteId(null);
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* 상단 요약 카드 */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-semibold text-slate-500">전체 등록 교직원</p>
          <p className="mt-2 font-mono-tabular text-3xl font-bold text-slate-900">
            {roleCounts.total}명
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-semibold text-slate-500">최고관리자 (SUPER)</p>
          <p className="mt-2 font-mono-tabular text-3xl font-bold text-rose-600">
            {roleCounts.superCount}명
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-semibold text-slate-500">교감·부장교사 (ADMIN)</p>
          <p className="mt-2 font-mono-tabular text-3xl font-bold text-indigo-600">
            {roleCounts.adminCount}명
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-semibold text-slate-500">담임·일반교사 (TEACHER)</p>
          <p className="mt-2 font-mono-tabular text-3xl font-bold text-emerald-600">
            {roleCounts.teacherCount}명
          </p>
        </div>
      </div>

      {/* 추가 / 수정 중앙 오버레이 모달 */}
      {isFormOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="user-form-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget && !submitting) {
              setIsFormOpen(false);
            }
          }}
        >
          <form
            onSubmit={(e) => void handleSubmit(e)}
            className="w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl space-y-5"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-600">
                  <UserPlus className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <h3
                    id="user-form-modal-title"
                    className="font-display text-base font-bold text-slate-900 truncate"
                  >
                    {isEditMode ? `교직원 계정 수정 (${userId})` : '새 교직원 계정 추가'}
                  </h3>
                  <p className="text-xs text-slate-500">
                    Google Sheets <code className="font-mono">사용자목록</code> 시트에 즉시 반영됩니다.
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={submitting}
                onClick={() => setIsFormOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-40 cursor-pointer"
                aria-label="모달 닫기"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700">사용자 ID</label>
                <input
                  type="text"
                  value={userId}
                  disabled={isEditMode}
                  onChange={(e) => setUserId(e.target.value)}
                  placeholder="예: teacher31"
                  className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 font-mono-tabular text-xs text-slate-900 focus:border-sky-600 focus:outline-none disabled:bg-slate-100 disabled:text-slate-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700">이름</label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="예: 김민수"
                  className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs text-slate-900 focus:border-sky-600 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700">소속 / 직책</label>
                <input
                  type="text"
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                  placeholder="예: 3학년 1반 담임 / 정보부장"
                  className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs text-slate-900 focus:border-sky-600 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700">
                  개인 PIN (4~6자리){' '}
                  <span className="font-normal text-slate-400">
                    {isEditMode
                      ? '(변경 시에만 입력)'
                      : role === 'SUPER'
                        ? '(필수)'
                        : '(비워두면 최초 로그인 시 본인 등록)'}
                  </span>
                </label>
                <div className="relative mt-1.5">
                  <KeyRound className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    type="password"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    maxLength={6}
                    autoComplete="new-password"
                    value={pin}
                    onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder={
                      isEditMode
                        ? '변경 안 함 (비워두면 기존 유지)'
                        : role === 'SUPER'
                          ? '숫자 4~6자리'
                          : '미입력 시 본인 등록'
                    }
                    className="w-full rounded-xl border border-slate-300 bg-white pl-8 pr-3 py-2 font-mono-tabular text-xs text-slate-900 focus:border-sky-600 focus:outline-none"
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              <div className="lg:col-span-6 space-y-2">
                <label className="block text-xs font-bold text-slate-700">권한 등급</label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {(['SUPER', 'ADMIN', 'TEACHER'] as UserRole[]).map((r) => {
                    const selected = role === r;
                    return (
                      <button
                        key={r}
                        type="button"
                        onClick={() => setRole(r)}
                        className={`rounded-xl border p-3 text-left transition-colors cursor-pointer ${
                          selected
                            ? 'border-slate-900 bg-slate-900 text-white'
                            : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold">{ROLE_LABELS[r].label}</span>
                          <span className="font-mono-tabular text-[10px] opacity-75">{r}</span>
                        </div>
                        <p
                          className={`mt-1 text-[11px] leading-snug ${
                            selected ? 'text-slate-300' : 'text-slate-500'
                          }`}
                        >
                          {ROLE_LABELS[r].shortDesc}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="lg:col-span-6 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-bold text-slate-700">
                    담당호실 지정 {role === 'TEACHER' ? '(필수)' : '(미지정 시 전체 ALL)'}
                  </label>
                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={active}
                      onChange={(e) => setActive(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 text-sky-600 focus:ring-sky-500"
                    />
                    계정 활성화
                  </label>
                </div>

                {sortedBoards.length > 0 && (
                  <div className="grid max-h-36 grid-cols-2 sm:grid-cols-3 gap-1.5 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50 p-2.5">
                    {sortedBoards.map((board) => {
                      const checked = selectedRooms.includes(board.roomCode);
                      const showBadge =
                        isCleanGradeClassCode(board.roomCode) &&
                        board.roomName.trim() !== board.roomCode.trim();
                      return (
                        <button
                          key={board.roomCode}
                          type="button"
                          onClick={() => toggleBoardRoom(board.roomCode)}
                          className={`flex items-center justify-between gap-1 rounded-lg border px-2.5 py-1.5 text-left text-[11px] font-semibold transition-colors cursor-pointer ${
                            checked
                              ? 'border-sky-500 bg-sky-50 text-sky-900'
                              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                          }`}
                        >
                          <span className="truncate">{board.roomName}</span>
                          {showBadge && (
                            <span className="font-mono-tabular text-[10px] text-slate-500 shrink-0">
                              {board.roomCode}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}

                <input
                  type="text"
                  value={manualRooms}
                  onChange={(e) => setManualRooms(e.target.value)}
                  placeholder={
                    role === 'TEACHER'
                      ? '학년반 직접 입력 (쉼표 구분, 예: 3-1, 3-2)'
                      : '전체 허용 시 ALL 또는 학년반 쉼표 입력'
                  }
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 font-mono-tabular text-xs text-slate-900 focus:border-sky-600 focus:outline-none"
                />
              </div>
            </div>

            {formError && (
              <p className="text-xs font-semibold text-rose-600" role="alert">
                {formError}
              </p>
            )}

            <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setIsFormOpen(false)}
                className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
              >
                취소
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 px-5 py-2 text-xs font-bold text-white hover:bg-sky-500 disabled:opacity-50 cursor-pointer"
              >
                {submitting ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Check className="h-3.5 w-3.5" />
                )}
                {isEditMode ? '변경 사항 저장' : '교직원 계정 등록'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* 교직원 계정 테이블 */}
      <div className="rounded-2xl border border-slate-200 bg-white">
        <div className="flex flex-col gap-4 border-b border-slate-100 p-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900">
                교직원 권한 관리 (RBAC)
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                최고관리자(SUPER), 교감/부장교사(ADMIN), 담임/일반교사(TEACHER) 계정을 발급하고 담당호실을 지정합니다.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={openCreateForm}
                className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-sky-500 transition-colors whitespace-nowrap cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                교직원 계정 추가
              </button>
              <button
                type="button"
                onClick={onRefresh}
                disabled={loading}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap cursor-pointer"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
                새로고침
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1 rounded-xl bg-slate-100 p-1">
              {(['ALL', 'SUPER', 'ADMIN', 'TEACHER'] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setRoleFilter(r)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    roleFilter === r
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {r === 'ALL' ? '전체 등급' : ROLE_LABELS[r].label}
                </button>
              ))}
            </div>

            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="이름, ID, 소속, 호실 검색..."
                className="w-56 rounded-xl border border-slate-200 bg-slate-50 pl-8 pr-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:bg-white focus:outline-none"
              />
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          {loading && users.length === 0 ? (
            <div className="space-y-3 p-6">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-12 animate-pulse rounded-xl bg-slate-100" />
              ))}
            </div>
          ) : filteredUsers.length === 0 ? (
            <div className="py-14 text-center">
              <Shield className="mx-auto h-8 w-8 text-slate-300" />
              <p className="mt-2 text-sm font-medium text-slate-600">
                등록된 교직원 계정이 없습니다.
              </p>
            </div>
          ) : (
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-500">
                <tr>
                  <th className="px-6 py-3 whitespace-nowrap">사용자 ID</th>
                  <th className="px-4 py-3 whitespace-nowrap">이름 · 소속/직책</th>
                  <th className="px-4 py-3 whitespace-nowrap">권한 등급</th>
                  <th className="px-4 py-3">담당 호실</th>
                  <th className="px-4 py-3 whitespace-nowrap">상태</th>
                  <th className="px-6 py-3 text-right whitespace-nowrap">관리</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredUsers.map((u) => {
                  const isSelf = u.userId === currentUserId;
                  return (
                    <tr key={u.userId} className="hover:bg-slate-50/70 transition-colors">
                      <td className="px-6 py-3.5 font-mono-tabular text-xs font-bold text-slate-900 whitespace-nowrap">
                        {u.userId}
                        {isSelf && (
                          <span className="ml-1.5 rounded bg-sky-100 px-1.5 py-0.5 text-[10px] font-bold text-sky-700">
                            접속 중
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <div className="text-xs font-bold text-slate-900">{u.name}</div>
                        <div className="text-[11px] text-slate-500">{u.department || '-'}</div>
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-bold ${getRoleBadgeStyle(
                            u.role,
                          )}`}
                        >
                          {ROLE_LABELS[u.role].label} ({u.role})
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-xs text-slate-700 max-w-xs break-words">
                        {u.role !== 'TEACHER' &&
                        (!u.assignedRoomsRaw || u.assignedRoomsRaw.toUpperCase() === 'ALL')
                          ? '전체 교실 (ALL)'
                          : u.assignedRooms.length > 0
                            ? formatTargetRoomsDisplay(u.assignedRooms.join(','), boardMap)
                            : u.assignedRoomsRaw || '-'}
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                            u.active ? 'text-emerald-600' : 'text-slate-400'
                          }`}
                        >
                          <span
                            className={`h-2 w-2 rounded-full ${
                              u.active ? 'bg-emerald-500' : 'bg-slate-300'
                            }`}
                          />
                          {u.active ? '활성' : '비활성'}
                        </span>
                      </td>
                      <td className="px-6 py-3.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditForm(u)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                          >
                            <Edit3 className="h-3 w-3" />
                            수정
                          </button>

                          {!isSelf &&
                            (confirmDeleteId === u.userId ? (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={deletingId === u.userId}
                                  onClick={() => void handleDelete(u.userId)}
                                  className="rounded-lg bg-rose-600 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-rose-500 cursor-pointer"
                                >
                                  삭제 확정
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="rounded-lg border border-slate-200 px-2 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
                                >
                                  취소
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(u.userId)}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-500 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                              >
                                <Trash2 className="h-3 w-3" />
                                삭제
                              </button>
                            ))}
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
