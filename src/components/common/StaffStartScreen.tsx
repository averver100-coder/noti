import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Building2,
  CheckCircle2,
  Eye,
  EyeOff,
  GraduationCap,
  KeyRound,
  Link2,
  Loader2,
  Lock,
  ShieldAlert,
  User,
  X,
} from 'lucide-react';
import {
  getStoredGasUrl,
  loadCachedPublicRooms,
  saveCachedPublicRooms,
  saveLastLoginId,
} from '../../constants/config';
import { usePinLockout } from '../../hooks/usePinLockout';
import {
  fetchPublicRooms,
  fetchPublicStaffList,
  GasApiError,
  loginUser,
  registerTeacherPin,
  requestPinReset,
  resolveUserEntry,
} from '../../services/gasApi';
import { fetchTtimeTeachers, mergeStaffDirectories } from '../../services/ttimeTeachers';
import type { AuthSession, PublicStaffEntry, UserEntryCandidate } from '../../types';
import { filterAndRankStaff } from '../../utils/koreanSearch';
import { formatRoomNameDisplay } from '../../utils/room';
import { ChangePinModal } from './ChangePinModal';
import { BrandLogo } from './BrandLogo';
import { Footer } from './Footer';
import { PWAInstallButton } from './PWAInstallButton';

interface StaffStartScreenProps {
  onResolvedSession: (session: AuthSession) => void;
  onOpenGasSettings: () => void;
  onOpenSuperLogin: () => void;
}

type StepState = 'name' | 'disambiguate' | 'pin' | 'pin_setup';

export const StaffStartScreen: React.FC<StaffStartScreenProps> = ({
  onResolvedSession,
  onOpenGasSettings,
  onOpenSuperLogin,
}) => {
  const gasUrl = getStoredGasUrl();
  const [step, setStep] = useState<StepState>('name');
  const [nameInput, setNameInput] = useState('');
  const [candidates, setCandidates] = useState<UserEntryCandidate[]>([]);
  const [selectedUser, setSelectedUser] = useState<UserEntryCandidate | null>(null);
  const [teacherPinModalOpen, setTeacherPinModalOpen] = useState(false);
  const [pin, setPin] = useState('');
  const [pinConfirm, setPinConfirm] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [keepLoggedIn, setKeepLoggedIn] = useState(true);
  const [isChangePinOpen, setIsChangePinOpen] = useState(false);
  const [pinResetBusy, setPinResetBusy] = useState(false);
  const [pinResetModal, setPinResetModal] = useState<{
    kind: 'requested' | 'pending' | 'error';
    message: string;
  } | null>(null);
  const [noticeMsg, setNoticeMsg] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [staffDirectory, setStaffDirectory] = useState<PublicStaffEntry[]>([]);
  const [cachedRooms, setCachedRooms] = useState(() => loadCachedPublicRooms());
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const autocompleteRef = useRef<HTMLDivElement>(null);
  const optionRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const pinConfirmInputRef = useRef<HTMLInputElement>(null);

  const isPinPromptActive = Boolean(selectedUser && (step === 'pin' || teacherPinModalOpen));
  const {
    isLockedOut,
    lockBannerTitle,
    lockBannerMessage,
    applyPinError,
    resetLockout,
  } = usePinLockout({
    scopeKey: selectedUser ? `user:${selectedUser.userId}` : 'staff_default',
    serverUserId: selectedUser?.userId,
    enabled: isPinPromptActive,
    onUnlock: () => setError(''),
  });

  const cachedRoomMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const room of cachedRooms) {
      map.set(room.roomCode, room.roomName || room.roomCode);
    }
    return map;
  }, [cachedRooms]);

  useEffect(() => {
    const currentGasUrl = getStoredGasUrl();
    let cancelled = false;

    const loadDirectories = async () => {
      const [sheetRes, ttimeRes] = await Promise.allSettled([
        currentGasUrl ? fetchPublicStaffList(currentGasUrl) : Promise.resolve(null),
        fetchTtimeTeachers(),
      ]);

      if (cancelled) return;

      const sheetList: PublicStaffEntry[] =
        sheetRes.status === 'fulfilled' && Array.isArray(sheetRes.value?.publicStaffList)
          ? sheetRes.value.publicStaffList
          : [];
      const ttimeList = ttimeRes.status === 'fulfilled' ? ttimeRes.value : [];

      setStaffDirectory(mergeStaffDirectories(sheetList, ttimeList));
    };

    void loadDirectories();

    if (currentGasUrl && cachedRooms.length === 0) {
      void fetchPublicRooms(currentGasUrl)
        .then((res) => {
          if (!cancelled && Array.isArray(res.rooms) && res.rooms.length > 0) {
            saveCachedPublicRooms(res.rooms);
            setCachedRooms(res.rooms);
          }
        })
        .catch(() => {
          // 무시
        });
    }

    return () => {
      cancelled = true;
    };
  }, [cachedRooms.length]);

  const suggestions = useMemo(() => {
    if (step !== 'name' || !nameInput.trim()) return [];
    return filterAndRankStaff(staffDirectory, nameInput, cachedRoomMap, 8);
  }, [step, staffDirectory, nameInput, cachedRoomMap]);

  useEffect(() => {
    if (highlightedIndex >= 0 && optionRefs.current[highlightedIndex]) {
      optionRefs.current[highlightedIndex]?.scrollIntoView({ block: 'nearest' });
    }
  }, [highlightedIndex]);

  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (
        autocompleteRef.current &&
        !autocompleteRef.current.contains(e.target as Node)
      ) {
        setDropdownOpen(false);
        setHighlightedIndex(-1);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  const formatCandidateSubtitle = (candidate: UserEntryCandidate): string => {
    if (candidate.role === 'TEACHER') {
      const primaryCode = candidate.assignedRooms?.[0] || '';
      if (primaryCode) {
        const rawRoom = cachedRoomMap.get(primaryCode) || primaryCode;
        const roomLabel = formatRoomNameDisplay(rawRoom);
        const extraCount = (candidate.assignedRooms?.length || 0) - 1;
        const roomText = extraCount > 0 ? `${roomLabel} 외 ${extraCount}실` : roomLabel;
        return `${roomText} 담임`;
      }
      if (candidate.department) {
        return `${candidate.department} · 담임`;
      }
      return '담임 선생님';
    }

    if (candidate.department) {
      return candidate.department;
    }
    return candidate.role === 'SUPER' ? '시스템 최고관리자' : '학교 관리자';
  };

  const resetToNameInput = () => {
    setStep('name');
    setCandidates([]);
    setSelectedUser(null);
    setTeacherPinModalOpen(false);
    setPin('');
    setPinConfirm('');
    setShowPin(false);
    setError('');
    setNoticeMsg('');
  };

  const closeTeacherPinModal = () => {
    if (submitting) return;
    setTeacherPinModalOpen(false);
    setSelectedUser(null);
    setPin('');
    setPinConfirm('');
    setShowPin(false);
    setError('');
    setNoticeMsg('');
  };

  useEffect(() => {
    if (!teacherPinModalOpen || isChangePinOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        closeTeacherPinModal();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [teacherPinModalOpen, isChangePinOpen, submitting]);

  const handleResolveQuery = async (params: {
    query?: string;
    userId?: string;
    source?: 'sheet' | 'ttime';
    teacherName?: string;
    fallbackStaff?: PublicStaffEntry;
  }) => {
    if (submitting) return;
    const currentGasUrl = getStoredGasUrl();
    if (!currentGasUrl) {
      setError('먼저 아래의 [GAS 연동 설정]에서 웹 앱 URL을 연결해 주세요.');
      return;
    }

    setSubmitting(true);
    setError('');
    setNoticeMsg('');
    try {
      const res = await resolveUserEntry(currentGasUrl, {
        query: params.query,
        userId: params.userId,
        source: params.source,
        teacherName: params.teacherName,
      });

      if (res.status === 'authenticated' && res.token && res.user) {
        saveLastLoginId(res.user.name || res.user.userId);
        resetLockout();
        onResolvedSession({
          token: res.token,
          user: res.user,
          portalMode: 'school',
          persist: true,
        });
        return;
      }

      if (res.status === 'multiple' && Array.isArray(res.candidates) && res.candidates.length > 0) {
        setCandidates(res.candidates);
        setStep('disambiguate');
        return;
      }

      if (res.status === 'pin_setup_required' && res.user) {
        setSelectedUser({
          ...res.user,
          hasPin: false,
          subject: res.user.subject || params.fallbackStaff?.subject,
          homeroom: res.user.homeroom || params.fallbackStaff?.homeroom,
          source: res.user.source || params.fallbackStaff?.source,
        });
        setPin('');
        setPinConfirm('');
        setShowPin(false);
        setTeacherPinModalOpen(false);
        setStep('pin_setup');
        return;
      }

      if (res.status === 'pin_required' && res.user) {
        setSelectedUser({
          ...res.user,
          hasPin: true,
          subject: res.user.subject || params.fallbackStaff?.subject,
          homeroom: res.user.homeroom || params.fallbackStaff?.homeroom,
          source: res.user.source || params.fallbackStaff?.source,
        });
        setPin('');
        setPinConfirm('');
        setShowPin(false);
        if (res.user.role === 'TEACHER') {
          setTeacherPinModalOpen(true);
        } else {
          setTeacherPinModalOpen(false);
          setStep('pin');
        }
        return;
      }

      // 쌤타임 교원이지만 구버전 Code.gs 응답으로 not_found가 돌아온 경우 친절한 안내 제공
      if (params.fallbackStaff?.source === 'ttime') {
        setSelectedUser({
          userId: params.fallbackStaff.userId,
          name: params.fallbackStaff.name,
          department: params.fallbackStaff.subject || '',
          role: 'TEACHER',
          target: params.fallbackStaff.target,
          assignedRooms: params.fallbackStaff.homeroom ? [params.fallbackStaff.homeroom] : [],
          assignedRoomsRaw: params.fallbackStaff.homeroom || '',
          active: true,
          hasPin: false,
          subject: params.fallbackStaff.subject,
          homeroom: params.fallbackStaff.homeroom,
          source: 'ttime',
        });
        setPin('');
        setPinConfirm('');
        setShowPin(false);
        setTeacherPinModalOpen(false);
        setStep('pin_setup');
        return;
      }

      setError(
        res.message ||
          res.error ||
          '등록된 교직원 명단에서 찾을 수 없습니다. 교육정보부에 문의해 주세요.',
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : '교직원 정보를 확인하는 중 오류가 발생했습니다.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleNameSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = nameInput.trim();
    if (!cleanName) {
      setError('선생님 이름을 입력해 주세요.');
      return;
    }
    setDropdownOpen(false);
    setHighlightedIndex(-1);
    const exactLocalMatch = staffDirectory.find(
      (s) => s.name.replace(/\s+/g, '') === cleanName.replace(/\s+/g, ''),
    );
    void handleResolveQuery({
      query: cleanName,
      teacherName: exactLocalMatch?.name || cleanName,
      source: exactLocalMatch?.source,
      fallbackStaff: exactLocalMatch,
    });
  };

  const handleSelectSuggestion = (staff: PublicStaffEntry) => {
    setNameInput(staff.name);
    setDropdownOpen(false);
    setHighlightedIndex(-1);
    setError('');
    if (staff.source === 'ttime') {
      void handleResolveQuery({
        query: staff.name,
        source: 'ttime',
        teacherName: staff.name,
        fallbackStaff: staff,
      });
    } else {
      void handleResolveQuery({
        userId: staff.userId,
        source: 'sheet',
        teacherName: staff.name,
        fallbackStaff: staff,
      });
    }
  };

  const handleNameInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!dropdownOpen && (e.key === 'ArrowDown' || e.key === 'ArrowUp') && suggestions.length > 0) {
      e.preventDefault();
      setDropdownOpen(true);
      setHighlightedIndex(e.key === 'ArrowDown' ? 0 : suggestions.length - 1);
      return;
    }

    if (!dropdownOpen || suggestions.length === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightedIndex((prev) => (prev < suggestions.length - 1 ? prev + 1 : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightedIndex((prev) => (prev > 0 ? prev - 1 : suggestions.length - 1));
    } else if (e.key === 'Enter') {
      if (highlightedIndex >= 0 && suggestions[highlightedIndex]) {
        e.preventDefault();
        handleSelectSuggestion(suggestions[highlightedIndex].staff);
      } else if (suggestions.length === 1) {
        e.preventDefault();
        handleSelectSuggestion(suggestions[0].staff);
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setDropdownOpen(false);
      setHighlightedIndex(-1);
    }
  };

  const renderHighlightedName = (
    name: string,
    range: { start: number; end: number } | null,
  ) => {
    if (!range) {
      return <span className="font-bold text-white">{name}</span>;
    }
    return (
      <span className="font-bold text-white">
        {name.slice(0, range.start)}
        <span className="font-extrabold text-amber-300 underline decoration-amber-400/60 underline-offset-2">
          {name.slice(range.start, range.end)}
        </span>
        {name.slice(range.end)}
      </span>
    );
  };

  const handleCandidateSelect = (candidate: UserEntryCandidate) => {
    void handleResolveQuery({ userId: candidate.userId });
  };

  const attemptPinVerify = async (pinToVerify: string) => {
    if (submitting || isLockedOut || !selectedUser) return;

    const currentGasUrl = getStoredGasUrl();
    if (!currentGasUrl) {
      setError('먼저 아래의 [GAS 연동 설정]에서 웹 앱 URL을 연결해 주세요.');
      return;
    }

    if (!/^\d{4}$/.test(pinToVerify)) {
      setError('개인 PIN 번호 4자리를 입력해 주세요.');
      return;
    }

    setSubmitting(true);
    setError('');
    setNoticeMsg('');
    try {
      const res = await loginUser(currentGasUrl, selectedUser.userId, pinToVerify);
      if (res.ok && res.token && res.user) {
        resetLockout();
        saveLastLoginId(res.user.name || res.user.userId);
        onResolvedSession({
          token: res.token,
          expiresAt: res.expiresAt,
          user: res.user,
          portalMode: 'school',
          persist: keepLoggedIn,
        });
        return;
      }

      setPin('');
      setError(res.error || 'PIN 번호가 올바르지 않습니다.');
    } catch (err) {
      setPin('');
      const result = applyPinError(err, 'PIN 번호가 올바르지 않습니다.');
      setError(result.locked ? '' : result.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handlePinChangeInput = (raw: string) => {
    const digits = raw.replace(/\D/g, '').slice(0, 4);
    setPin(digits);
    if (error) setError('');
    if (digits.length === 4 && !isLockedOut) {
      void attemptPinVerify(digits);
    }
  };

  const handlePinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void attemptPinVerify(pin);
  };

  const attemptPinSetup = async (firstPin: string, confirmPin: string) => {
    if (submitting || !selectedUser) return;
    const currentGasUrl = getStoredGasUrl();
    if (!currentGasUrl) {
      setError('먼저 아래의 [GAS 연동 설정]에서 웹 앱 URL을 연결해 주세요.');
      return;
    }

    if (!/^\d{4}$/.test(firstPin)) {
      setError('사용할 PIN 번호 숫자 4자리를 입력해 주세요.');
      return;
    }
    if (firstPin !== confirmPin) {
      setError('입력한 PIN 번호 4자리가 서로 일치하지 않습니다. 다시 확인해 주세요.');
      setPinConfirm('');
      window.setTimeout(() => pinConfirmInputRef.current?.focus(), 0);
      return;
    }

    setSubmitting(true);
    setError('');
    setNoticeMsg('');
    try {
      const res = await registerTeacherPin(currentGasUrl, {
        userId: selectedUser.userId,
        name: selectedUser.name,
        pin: firstPin,
        pinConfirm: confirmPin,
      });
      if (res.ok && res.token && res.user) {
        resetLockout();
        saveLastLoginId(res.user.name || res.user.userId);
        onResolvedSession({
          token: res.token,
          expiresAt: res.expiresAt,
          user: res.user,
          portalMode: 'school',
          persist: keepLoggedIn,
        });
        return;
      }
      setError(res.error || 'PIN 등록에 실패했습니다.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'PIN 등록 중 오류가 발생했습니다.';
      const isOutdatedBackendAuthGate =
        (err instanceof GasApiError && err.authRequired) ||
        /인증 세션이 만료|로그인이 필요합니다/.test(msg);
      if (isOutdatedBackendAuthGate || /action|지원하지 않|알 수 없는/i.test(msg)) {
        setError(
          '연결된 Google Apps Script(Code.gs)가 이전 버전이라 최초 PIN 등록 요청이 차단되었습니다. 최신 Code.gs로 새 버전을 배포한 뒤 다시 시도해 주세요.',
        );
      } else {
        setError(msg);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handlePinSetupFirstChange = (raw: string) => {
    const digits = raw.replace(/\D/g, '').slice(0, 4);
    setPin(digits);
    if (error) setError('');
    if (digits.length === 4) {
      window.setTimeout(() => pinConfirmInputRef.current?.focus(), 0);
    }
  };

  const handlePinSetupConfirmChange = (raw: string) => {
    const digits = raw.replace(/\D/g, '').slice(0, 4);
    setPinConfirm(digits);
    if (error) setError('');
    if (digits.length === 4 && pin.length === 4) {
      void attemptPinSetup(pin, digits);
    }
  };

  const handlePinSetupSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void attemptPinSetup(pin, pinConfirm);
  };

  const handleRequestPinReset = async () => {
    if (pinResetBusy || !selectedUser) return;
    const currentGasUrl = getStoredGasUrl();
    if (!currentGasUrl) {
      setError('먼저 아래의 [GAS 연동 설정]에서 웹 앱 URL을 연결해 주세요.');
      return;
    }

    setPinResetBusy(true);
    setError('');
    setNoticeMsg('');
    try {
      const res = await requestPinReset(currentGasUrl, {
        userId: selectedUser.userId,
        name: selectedUser.name,
      });
      if (res.ok) {
        setPinResetModal({
          kind: 'requested',
          message:
            'PIN 번호 초기화 요청이 완료되었습니다. 초기화 승인이 완료되면 메신저로 초기화 완료 메시지를 보내드립니다.',
        });
        return;
      }
      if (res.alreadyPending) {
        setPinResetModal({
          kind: 'pending',
          message: '이미 초기화 요청이 접수되어 승인 대기 중입니다.',
        });
        return;
      }
      setPinResetModal({
        kind: 'error',
        message: res.message || res.error || 'PIN 번호 초기화 요청에 실패했습니다.',
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'PIN 번호 초기화 요청 중 오류가 발생했습니다.';
      if (/이미 초기화 요청/.test(msg)) {
        setPinResetModal({
          kind: 'pending',
          message: '이미 초기화 요청이 접수되어 승인 대기 중입니다.',
        });
      } else if (/action|지원하지 않|알 수 없는/i.test(msg)) {
        setPinResetModal({
          kind: 'error',
          message: '최신 Code.gs 재배포 후 PIN 번호 초기화 요청 기능을 사용할 수 있습니다.',
        });
      } else {
        setPinResetModal({
          kind: 'error',
          message: msg,
        });
      }
    } finally {
      setPinResetBusy(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#0B1120] text-slate-100 overflow-x-hidden">
      <main className="flex-1 flex flex-col items-center justify-center px-4 sm:px-6 py-10">
        <div className="w-full max-w-md flex flex-col items-center">
          {/* 상단 브랜드 로고 */}
          <div className="mb-7 flex flex-col items-center text-center">
            <BrandLogo sizeClass="h-16 sm:h-20" />
            <p className="mt-2.5 text-xs sm:text-sm font-medium text-slate-400 break-keep">
              학교 전자칠판 실시간 알림 시스템
            </p>
          </div>

          {/* 쌤PC 스타일 중앙 단일 진입 카드 */}
          <section className="w-full rounded-2xl border border-slate-800 bg-slate-900/95 p-6 sm:p-8 shadow-2xl">
            {step === 'name' && (
              <form onSubmit={handleNameSubmit} className="space-y-5">
                <div className="text-center space-y-2">
                  <h1 className="font-display text-xl sm:text-2xl font-extrabold tracking-tight text-white break-keep">
                    알림On 시작하기
                  </h1>
                  <p className="mx-auto max-w-[20rem] text-xs sm:text-sm leading-relaxed text-slate-300 break-keep text-balance">
                    선생님 이름을 한번만 입력하면 앞으로 담당 학급 또는 관리 화면으로 자동 연결됩니다.
                  </p>
                </div>

                <div ref={autocompleteRef} className="relative">
                  <label
                    htmlFor="staff-start-name"
                    className="mb-1.5 block text-xs font-semibold text-amber-200/95"
                  >
                    선생님 이름
                  </label>
                  <div className="relative">
                    <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-amber-400" />
                    <input
                      id="staff-start-name"
                      type="text"
                      role="combobox"
                      aria-expanded={dropdownOpen && suggestions.length > 0}
                      aria-controls="staff-autocomplete-listbox"
                      aria-autocomplete="list"
                      aria-activedescendant={
                        highlightedIndex >= 0 ? `staff-option-${highlightedIndex}` : undefined
                      }
                      value={nameInput}
                      onFocus={() => {
                        if (nameInput.trim()) setDropdownOpen(true);
                      }}
                      onChange={(e) => {
                        const val = e.target.value;
                        setNameInput(val);
                        setDropdownOpen(Boolean(val.trim()));
                        setHighlightedIndex(-1);
                        if (error) setError('');
                      }}
                      onKeyDown={handleNameInputKeyDown}
                      placeholder="이름, 초성(ㅎㄱㄷ), 과목, 반(2-8), 부서명 입력"
                      autoFocus
                      autoComplete="off"
                      disabled={submitting}
                      className="animate-glow-pulse w-full rounded-xl border border-amber-400/70 bg-slate-950/95 py-3.5 pl-10 pr-4 text-sm sm:text-base font-semibold text-white placeholder:font-normal placeholder:text-slate-400 shadow-[0_0_20px_rgba(251,191,36,0.28)] transition-all duration-200 focus:border-amber-400 focus:outline-none focus:ring-4 focus:ring-amber-400/25 focus:shadow-[0_0_28px_rgba(251,191,36,0.45)] disabled:opacity-60"
                    />
                  </div>

                  {dropdownOpen && suggestions.length > 0 && (
                    <div
                      id="staff-autocomplete-listbox"
                      role="listbox"
                      aria-label="교직원 자동완성 추천 목록"
                      className="absolute left-0 right-0 top-full z-30 mt-2 max-h-60 overflow-y-auto rounded-xl border border-amber-400/30 bg-slate-900/95 p-1.5 shadow-2xl backdrop-blur-md"
                    >
                      {suggestions.map((item, idx) => {
                        const isHighlighted = idx === highlightedIndex;
                        const isTeacher = item.staff.role === 'TEACHER';
                        return (
                          <button
                            key={item.staff.userId}
                            id={`staff-option-${idx}`}
                            ref={(el) => {
                              optionRefs.current[idx] = el;
                            }}
                            type="button"
                            role="option"
                            aria-selected={isHighlighted}
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => handleSelectSuggestion(item.staff)}
                            onMouseEnter={() => setHighlightedIndex(idx)}
                            className={`flex w-full items-center justify-between gap-3 rounded-lg px-3.5 py-2.5 text-left transition-colors cursor-pointer ${
                              isHighlighted
                                ? 'bg-amber-400/15 ring-1 ring-amber-400/45'
                                : 'hover:bg-slate-800/85'
                            }`}
                          >
                            <span className="flex items-center gap-2 min-w-0 truncate text-sm">
                              {renderHighlightedName(item.staff.name, item.nameMatchRange)}
                              {item.staff.hasPin === false && (
                                <span className="shrink-0 rounded border border-sky-400/35 bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-bold text-sky-200">
                                  최초 등록
                                </span>
                              )}
                            </span>
                            <span
                              className={`shrink-0 whitespace-nowrap rounded-lg border px-2.5 py-0.5 text-xs font-semibold ${
                                isTeacher
                                  ? 'border-emerald-500/35 bg-emerald-500/15 text-emerald-300'
                                  : 'border-amber-400/35 bg-amber-400/15 text-amber-200'
                              }`}
                            >
                              {item.badgeLabel}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {error && (
                  <div
                    role="alert"
                    className="flex items-start gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs leading-relaxed text-rose-200 break-keep"
                  >
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                    <span>{error}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className={`inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3.5 text-sm sm:text-base font-bold transition-all duration-200 disabled:opacity-60 cursor-pointer ${
                    nameInput.trim().length > 0
                      ? 'border border-amber-300 bg-gradient-to-r from-amber-400 to-amber-500 text-[#0B1120] shadow-[0_0_22px_rgba(251,191,36,0.38)] hover:from-amber-300 hover:to-amber-400'
                      : 'border border-slate-700 bg-slate-800/90 text-slate-400 hover:bg-slate-800 hover:text-slate-200'
                  }`}
                >
                  {submitting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>확인 중...</span>
                    </>
                  ) : (
                    <>
                      <span>시작하기</span>
                      <ArrowRight className="h-4 w-4" />
                    </>
                  )}
                </button>
              </form>
            )}

            {step === 'disambiguate' && (
              <div className="space-y-5">
                <div className="text-center space-y-1.5">
                  <h1 className="font-display text-xl font-extrabold text-white break-keep">
                    선생님 계정 선택
                  </h1>
                  <p className="text-xs sm:text-sm text-slate-300 break-keep [text-wrap:balance]">
                    같은 성함의 교직원이 {candidates.length}명 등록되어 있습니다. 본인 소속을 선택해 주세요.
                  </p>
                </div>

                <div className="space-y-2.5">
                  {candidates.map((candidate) => {
                    const isTeacher = candidate.role === 'TEACHER';
                    return (
                      <button
                        key={candidate.userId}
                        type="button"
                        disabled={submitting}
                        onClick={() => handleCandidateSelect(candidate)}
                        className="group flex w-full items-center justify-between gap-3 rounded-xl border border-slate-700/90 bg-slate-950/80 px-4 py-3.5 text-left hover:border-sky-400/70 hover:bg-slate-800/90 disabled:opacity-60 transition-all cursor-pointer"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                              isTeacher
                                ? 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/30'
                                : 'bg-sky-500/15 text-sky-300 ring-1 ring-sky-500/30'
                            }`}
                          >
                            {isTeacher ? (
                              <GraduationCap className="h-5 w-5" />
                            ) : (
                              <Building2 className="h-5 w-5" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <p className="truncate text-sm font-bold text-white">
                              {candidate.name} · {formatCandidateSubtitle(candidate)}
                            </p>
                            <p className="mt-0.5 text-[11px] text-slate-400">
                              {isTeacher ? '우리 반 알림판 (PIN 확인)' : '관리자 대시보드 (PIN 확인)'}
                            </p>
                          </div>
                        </div>
                        {submitting ? (
                          <Loader2 className="h-4 w-4 shrink-0 animate-spin text-slate-400" />
                        ) : (
                          <ArrowRight className="h-4 w-4 shrink-0 text-slate-500 group-hover:text-sky-300 transition-colors" />
                        )}
                      </button>
                    );
                  })}
                </div>

                {error && (
                  <div
                    role="alert"
                    className="flex items-start gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200 break-keep"
                  >
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                    <span>{error}</span>
                  </div>
                )}

                <button
                  type="button"
                  onClick={resetToNameInput}
                  disabled={submitting}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-800 bg-slate-950/60 py-2.5 text-xs font-semibold text-slate-400 hover:bg-slate-800 hover:text-slate-200 transition-colors cursor-pointer"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  성함 다시 입력하기
                </button>
              </div>
            )}

            {step === 'pin' && selectedUser && (
              <form onSubmit={handlePinSubmit} className="space-y-5">
                <div className="text-center space-y-2">
                  <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#14325C] text-amber-300 ring-1 ring-amber-400/35">
                    <Lock className="h-5 w-5" />
                  </div>
                  <h1 className="font-display text-xl font-extrabold text-white break-keep">
                    {selectedUser.name} 선생님 관리자 확인
                  </h1>
                  <p className="text-xs sm:text-sm text-slate-300 break-keep [text-wrap:balance]">
                    {selectedUser.department
                      ? `${selectedUser.department} 관리자 화면 진입을 위해 개인 PIN 4자리를 입력해 주세요.`
                      : '관리자 화면 진입을 위해 개인 PIN 4자리를 입력해 주세요.'}
                  </p>
                </div>

                {isLockedOut && (
                  <div
                    role="alert"
                    className="flex items-start gap-2.5 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3.5 text-xs text-rose-200 break-keep"
                  >
                    <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                    <div>
                      <p className="font-bold text-rose-100">{lockBannerTitle}</p>
                      <p className="mt-0.5 font-mono-tabular text-rose-200">{lockBannerMessage}</p>
                    </div>
                  </div>
                )}

                <div>
                  <label
                    htmlFor="staff-start-pin"
                    className="mb-1.5 block text-xs font-semibold text-slate-300"
                  >
                    개인 PIN 번호 (4자리)
                  </label>
                  <div className="relative">
                    <KeyRound className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                    <input
                      id="staff-start-pin"
                      type={showPin ? 'text' : 'password'}
                      inputMode="numeric"
                      maxLength={4}
                      value={pin}
                      onChange={(e) => handlePinChangeInput(e.target.value)}
                      placeholder="••••"
                      autoFocus
                      autoComplete="off"
                      disabled={submitting || isLockedOut}
                      className="w-full rounded-xl border border-slate-700 bg-slate-950/90 py-3 pl-10 pr-11 font-mono-tabular text-center text-lg font-bold tracking-[0.45em] text-white placeholder:tracking-normal placeholder:text-slate-600 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/25 disabled:opacity-60"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPin((v) => !v)}
                      aria-label={showPin ? 'PIN 숨기기' : 'PIN 보기'}
                      className="absolute right-3 top-1/2 -translate-y-1/2 rounded-lg p-1 text-slate-400 hover:text-slate-200 cursor-pointer"
                    >
                      {showPin ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <label
                  htmlFor="staff-start-keep-signed-in"
                  className="flex items-start gap-2.5 rounded-xl border border-slate-800/80 bg-slate-950/60 px-3.5 py-2.5 text-xs text-slate-300 select-none cursor-pointer hover:border-slate-700 transition-colors"
                >
                  <input
                    id="staff-start-keep-signed-in"
                    type="checkbox"
                    checked={keepLoggedIn}
                    disabled={submitting || isLockedOut}
                    onChange={(e) => setKeepLoggedIn(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-slate-600 bg-slate-900 accent-sky-500 cursor-pointer"
                  />
                  <span className="leading-snug break-keep">
                    <span className="font-semibold text-slate-200">로그인 상태 유지 (7일)</span>
                    <span className="mt-0.5 block text-[11px] text-slate-400">
                      {keepLoggedIn
                        ? '이 기기에서 7일간 자동 로그인됩니다. (공용 PC에서는 해제)'
                        : '해제됨 · 브라우저를 닫으면 자동 로그아웃됩니다.'}
                    </span>
                  </span>
                </label>

                {noticeMsg && (
                  <div className="flex items-start gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-200 break-keep">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                    <span>{noticeMsg}</span>
                  </div>
                )}

                {error && !isLockedOut && (
                  <div
                    role="alert"
                    className="flex items-start gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200 break-keep"
                  >
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                    <span>{error}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting || isLockedOut}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-sky-600 px-4 py-3 text-sm font-bold text-white shadow-lg shadow-sky-950/50 hover:bg-sky-500 disabled:opacity-60 transition-colors cursor-pointer"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>확인 중...</span>
                    </>
                  ) : (
                    <>
                      <span>확인하고 시작하기</span>
                      <ArrowRight className="h-4 w-4" />
                    </>
                  )}
                </button>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
                  <button
                    type="button"
                    onClick={resetToNameInput}
                    disabled={submitting}
                    className="inline-flex items-center gap-1 font-medium text-slate-400 hover:text-slate-200 transition-colors cursor-pointer"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    성함 다시 입력
                  </button>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => void handleRequestPinReset()}
                      disabled={submitting || pinResetBusy}
                      className="inline-flex items-center gap-1 font-semibold text-rose-300 hover:text-rose-200 disabled:opacity-45 transition-colors cursor-pointer"
                    >
                      {pinResetBusy && <Loader2 className="h-3 w-3 animate-spin" />}
                      PIN 번호 초기화
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsChangePinOpen(true)}
                      disabled={submitting || isLockedOut}
                      className="inline-flex items-center gap-1 font-medium text-amber-300/90 hover:text-amber-200 disabled:opacity-45 transition-colors cursor-pointer"
                    >
                      <KeyRound className="h-3.5 w-3.5" />
                      PIN 변경
                    </button>
                  </div>
                </div>
              </form>
            )}

            {step === 'pin_setup' && selectedUser && (
              <form onSubmit={handlePinSetupSubmit} className="space-y-4">
                <div className="text-center space-y-2">
                  <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-400/35">
                    <KeyRound className="h-5 w-5" />
                  </div>
                  <h1 className="font-display text-xl font-extrabold text-white break-keep">
                    {selectedUser.name} 선생님 최초 PIN 번호 등록
                  </h1>
                  <p className="text-xs sm:text-sm text-slate-300 break-keep [text-wrap:balance]">
                    앞으로 사용할 <strong className="text-white">숫자 4자리 PIN</strong>을 2번 입력해 등록하면 바로 로그인됩니다.
                  </p>
                  {(selectedUser.role === 'ADMIN' || selectedUser.homeroom || selectedUser.subject || selectedUser.department) && (
                    <div className="flex flex-wrap items-center justify-center gap-1.5 pt-0.5">
                      {selectedUser.role === 'ADMIN' && (
                        <span className="rounded-full border border-amber-400/35 bg-amber-400/15 px-2.5 py-0.5 text-[11px] font-semibold text-amber-200">
                          {selectedUser.department ? `${selectedUser.department} · 교감/부장` : '교감/부장'}
                        </span>
                      )}
                      {selectedUser.homeroom && (
                        <span className="rounded-full border border-emerald-500/35 bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-200">
                          {formatRoomNameDisplay(selectedUser.homeroom)} 담임
                        </span>
                      )}
                      {selectedUser.subject && (
                        <span className="rounded-full border border-sky-500/35 bg-sky-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-sky-200">
                          {selectedUser.subject}
                        </span>
                      )}
                      {selectedUser.role === 'TEACHER' && !selectedUser.homeroom && !selectedUser.subject && selectedUser.department && (
                        <span className="rounded-full border border-sky-500/35 bg-sky-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-sky-200">
                          {selectedUser.department}
                        </span>
                      )}
                    </div>
                  )}
                </div>

                <div className="space-y-3">
                  <div>
                    <label
                      htmlFor="staff-setup-pin"
                      className="mb-1.5 block text-xs font-semibold text-slate-300"
                    >
                      새 PIN 4자리
                    </label>
                    <div className="relative">
                      <KeyRound className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                      <input
                        id="staff-setup-pin"
                        type={showPin ? 'text' : 'password'}
                        inputMode="numeric"
                        pattern="[0-9]*"
                        maxLength={4}
                        value={pin}
                        onChange={(e) => handlePinSetupFirstChange(e.target.value)}
                        placeholder="숫자 4자리"
                        autoFocus
                        autoComplete="new-password"
                        disabled={submitting}
                        className="w-full rounded-xl border border-slate-700 bg-slate-950/90 py-3 pl-10 pr-11 font-mono-tabular text-center text-lg font-bold tracking-[0.45em] text-white placeholder:font-sans placeholder:text-sm placeholder:font-normal placeholder:tracking-normal placeholder:text-slate-600 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/25 disabled:opacity-60"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPin((v) => !v)}
                        aria-label={showPin ? 'PIN 숨기기' : 'PIN 보기'}
                        className="absolute right-3 top-1/2 -translate-y-1/2 rounded-lg p-1 text-slate-400 hover:text-slate-200 cursor-pointer"
                      >
                        {showPin ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="staff-setup-pin-confirm"
                      className="mb-1.5 block text-xs font-semibold text-slate-300"
                    >
                      새 PIN 4자리 확인
                    </label>
                    <div className="relative">
                      <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                      <input
                        id="staff-setup-pin-confirm"
                        ref={pinConfirmInputRef}
                        type={showPin ? 'text' : 'password'}
                        inputMode="numeric"
                        pattern="[0-9]*"
                        maxLength={4}
                        value={pinConfirm}
                        onChange={(e) => handlePinSetupConfirmChange(e.target.value)}
                        placeholder="같은 숫자 4자리 다시 입력"
                        autoComplete="new-password"
                        disabled={submitting}
                        className="w-full rounded-xl border border-slate-700 bg-slate-950/90 py-3 pl-10 pr-4 font-mono-tabular text-center text-lg font-bold tracking-[0.45em] text-white placeholder:font-sans placeholder:text-sm placeholder:font-normal placeholder:tracking-normal placeholder:text-slate-600 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/25 disabled:opacity-60"
                      />
                    </div>
                  </div>
                </div>

                <label
                  htmlFor="staff-setup-keep-signed-in"
                  className="flex items-start gap-2.5 rounded-xl border border-slate-800/80 bg-slate-950/60 px-3.5 py-2.5 text-xs text-slate-300 select-none cursor-pointer hover:border-slate-700 transition-colors"
                >
                  <input
                    id="staff-setup-keep-signed-in"
                    type="checkbox"
                    checked={keepLoggedIn}
                    disabled={submitting}
                    onChange={(e) => setKeepLoggedIn(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-slate-600 bg-slate-900 accent-emerald-500 cursor-pointer"
                  />
                  <span className="leading-snug break-keep">
                    <span className="font-semibold text-slate-200">로그인 상태 유지 (7일)</span>
                    <span className="mt-0.5 block text-[11px] text-slate-400">
                      {keepLoggedIn
                        ? '이 기기에서 7일간 자동 로그인됩니다. (공용 PC에서는 해제)'
                        : '해제됨 · 브라우저를 닫으면 자동 로그아웃됩니다.'}
                    </span>
                  </span>
                </label>

                {error && (
                  <div
                    role="alert"
                    className="flex items-start gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200 break-keep"
                  >
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                    <span>{error}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting || pin.length !== 4 || pinConfirm.length !== 4}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-3 text-sm font-bold text-white shadow-lg shadow-emerald-950/40 hover:bg-emerald-500 disabled:opacity-55 transition-colors cursor-pointer"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>PIN 등록 및 로그인 중...</span>
                    </>
                  ) : (
                    <>
                      <span>PIN 등록하고 시작하기</span>
                      <ArrowRight className="h-4 w-4" />
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={resetToNameInput}
                  disabled={submitting}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-800 bg-slate-950/60 py-2.5 text-xs font-semibold text-slate-400 hover:bg-slate-800 hover:text-slate-200 transition-colors cursor-pointer"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  다른 선생님 이름으로 다시 검색
                </button>
              </form>
            )}
          </section>

          {/* 하단 보조 버튼: 앱 설치 (PC/모바일) + GAS 연동 설정(미연동 시) */}
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
            <PWAInstallButton variant="dark" />
            {!gasUrl && (
              <button
                type="button"
                onClick={onOpenGasSettings}
                className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3.5 py-2 text-xs font-semibold text-amber-300 hover:bg-amber-500/20 transition-colors cursor-pointer"
              >
                <Link2 className="h-3.5 w-3.5" />
                GAS 연동 설정
              </button>
            )}
          </div>
        </div>
      </main>

      <Footer variant="dark" onOpenSuperLogin={onOpenSuperLogin} />

      {/* 담임선생님(TEACHER) 최초 기기 등록 4자리 PIN 확인 모달 */}
      {teacherPinModalOpen && selectedUser && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="teacher-pin-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeTeacherPinModal();
          }}
        >
          <div className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-700/90 bg-slate-900 text-slate-100 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 bg-[#14325C] px-5 py-4">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-400/35">
                  <GraduationCap className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <h2
                    id="teacher-pin-modal-title"
                    className="truncate font-display text-base font-bold text-white"
                  >
                    {selectedUser.name} 선생님 본인 확인
                  </h2>
                  <p className="truncate text-[11px] font-medium text-emerald-200">
                    {formatCandidateSubtitle(selectedUser)}
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={submitting}
                onClick={closeTeacherPinModal}
                aria-label="닫기"
                className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10 hover:text-white disabled:opacity-40 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handlePinSubmit} className="p-5 sm:p-6 space-y-4">
              <p className="text-xs sm:text-sm leading-relaxed text-slate-300 break-keep">
                최초 기기 등록 시 사칭 방지를 위해 개인 <strong className="text-white">PIN 4자리</strong> 확인이 필요합니다. 한 번 인증하면 이 기기에서는 다음부터 바로 우리 반 알림판으로 연결됩니다.
              </p>

              {isLockedOut && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3.5 text-xs text-rose-200 break-keep"
                >
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                  <div>
                    <p className="font-bold text-rose-100">{lockBannerTitle}</p>
                    <p className="mt-0.5 font-mono-tabular text-rose-200">{lockBannerMessage}</p>
                  </div>
                </div>
              )}

              <div>
                <label
                  htmlFor="teacher-modal-pin-input"
                  className="mb-1.5 block text-xs font-semibold text-slate-300"
                >
                  개인 PIN 번호 (4자리)
                </label>
                <div className="relative">
                  <KeyRound className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                  <input
                    id="teacher-modal-pin-input"
                    type={showPin ? 'text' : 'password'}
                    inputMode="numeric"
                    pattern="[0-9]*"
                    maxLength={4}
                    value={pin}
                    onChange={(e) => handlePinChangeInput(e.target.value)}
                    placeholder="••••"
                    autoFocus
                    autoComplete="off"
                    disabled={submitting || isLockedOut}
                    className="w-full rounded-xl border border-slate-700 bg-slate-950/90 py-3 pl-10 pr-11 font-mono-tabular text-center text-lg font-bold tracking-[0.45em] text-white placeholder:tracking-normal placeholder:text-slate-600 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/25 disabled:opacity-60"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPin((v) => !v)}
                    aria-label={showPin ? 'PIN 숨기기' : 'PIN 보기'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 rounded-lg p-1 text-slate-400 hover:text-slate-200 cursor-pointer"
                  >
                    {showPin ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <label
                htmlFor="teacher-modal-keep-signed-in"
                className="flex items-start gap-2.5 rounded-xl border border-slate-800/80 bg-slate-950/60 px-3.5 py-2.5 text-xs text-slate-300 select-none cursor-pointer hover:border-slate-700 transition-colors"
              >
                <input
                  id="teacher-modal-keep-signed-in"
                  type="checkbox"
                  checked={keepLoggedIn}
                  disabled={submitting || isLockedOut}
                  onChange={(e) => setKeepLoggedIn(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-slate-600 bg-slate-900 accent-emerald-500 cursor-pointer"
                />
                <span className="leading-snug break-keep">
                  <span className="font-semibold text-slate-200">로그인 상태 유지 (7일)</span>
                  <span className="mt-0.5 block text-[11px] text-slate-400">
                    {keepLoggedIn
                      ? '이 기기에서 7일간 자동 로그인됩니다. (공용 PC에서는 해제)'
                      : '해제됨 · 브라우저를 닫으면 자동 로그아웃됩니다.'}
                  </span>
                </span>
              </label>

              {noticeMsg && (
                <div className="flex items-start gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-200 break-keep">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                  <span>{noticeMsg}</span>
                </div>
              )}

              {error && !isLockedOut && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200 break-keep"
                >
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                  <span>{error}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting || isLockedOut}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-3 text-sm font-bold text-white shadow-lg shadow-emerald-950/40 hover:bg-emerald-500 disabled:opacity-60 transition-colors cursor-pointer"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>PIN 확인 중...</span>
                  </>
                ) : (
                  <>
                    <span>확인하고 우리 반 알림판 열기</span>
                    <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </button>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
                <button
                  type="button"
                  onClick={closeTeacherPinModal}
                  disabled={submitting}
                  className="inline-flex items-center gap-1 font-medium text-slate-400 hover:text-slate-200 transition-colors cursor-pointer"
                >
                  닫기
                </button>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => void handleRequestPinReset()}
                    disabled={submitting || pinResetBusy}
                    className="inline-flex items-center gap-1 font-semibold text-rose-300 hover:text-rose-200 disabled:opacity-45 transition-colors cursor-pointer"
                  >
                    {pinResetBusy && <Loader2 className="h-3 w-3 animate-spin" />}
                    PIN 번호 초기화
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsChangePinOpen(true)}
                    disabled={submitting || isLockedOut}
                    className="inline-flex items-center gap-1 font-medium text-amber-300/90 hover:text-amber-200 disabled:opacity-45 transition-colors cursor-pointer"
                  >
                    <KeyRound className="h-3.5 w-3.5" />
                    PIN 변경
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* PIN 번호 초기화 요청 결과 안내 모달 */}
      {pinResetModal && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pin-reset-result-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPinResetModal(null);
          }}
        >
          <div className="w-full max-w-sm rounded-2xl border border-slate-700 bg-slate-900 p-6 text-center text-slate-100 shadow-2xl space-y-4">
            <div
              className={`mx-auto flex h-12 w-12 items-center justify-center rounded-2xl ${
                pinResetModal.kind === 'requested'
                  ? 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-400/35'
                  : pinResetModal.kind === 'pending'
                    ? 'bg-amber-500/15 text-amber-300 ring-1 ring-amber-400/35'
                    : 'bg-rose-500/15 text-rose-300 ring-1 ring-rose-400/35'
              }`}
            >
              {pinResetModal.kind === 'requested' ? (
                <CheckCircle2 className="h-6 w-6" />
              ) : (
                <AlertTriangle className="h-6 w-6" />
              )}
            </div>
            <div className="space-y-2">
              <h2 id="pin-reset-result-title" className="font-display text-base font-extrabold text-white">
                {pinResetModal.kind === 'requested'
                  ? 'PIN 번호 초기화 요청 완료'
                  : pinResetModal.kind === 'pending'
                    ? '승인 대기 중'
                    : '초기화 요청 안내'}
              </h2>
              <p className="text-xs sm:text-sm leading-relaxed text-slate-200 break-keep">
                {pinResetModal.message}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setPinResetModal(null)}
              className="w-full rounded-xl bg-sky-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-sky-500 transition-colors cursor-pointer"
            >
              확인
            </button>
          </div>
        </div>
      )}

      <ChangePinModal
        isOpen={isChangePinOpen}
        onClose={() => setIsChangePinOpen(false)}
        userId={selectedUser?.userId}
        userName={selectedUser?.name}
        defaultIdentifier={selectedUser?.userId || ''}
        onSuccess={() => {
          setIsChangePinOpen(false);
          setPin('');
          setError('');
          setNoticeMsg('PIN 번호가 변경되었습니다. 새 PIN 4자리를 입력해 주세요.');
        }}
      />
    </div>
  );
};
