import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookmarkPlus,
  CalendarClock,
  Check,
  Clock,
  Loader2,
  Lock,
  Plus,
  Search,
  Send,
  Sparkles,
  X,
} from 'lucide-react';
import {
  BUILT_IN_NOTICE_TEMPLATES,
  NOTICE_TYPES,
  loadCustomExpirationPresets,
  loadCustomNoticeTemplates,
  saveCustomExpirationPresets,
  saveCustomNoticeTemplates,
} from '../../constants/config';
import type {
  AuthUser,
  BoardDevice,
  CustomExpirationPreset,
  ExpirationPreset,
  NoticeTemplate,
  NoticeType,
} from '../../types';
import {
  computeExpirationIso,
  formatLocalDatetimeInput,
  formatShortDateTime,
  getMorningPresetLabel,
  getSchedulePresetDate,
} from '../../utils/date';
import {
  type BoardGroupId,
  compareBoardsSmart,
  getBoardGroup,
  isCleanGradeClassCode,
  matchesBoardSearch,
} from '../../utils/room';
import type { NoticeDraftPreview } from './LiveBoardPreview';

interface NoticeComposerProps {
  currentUser: AuthUser;
  boards: BoardDevice[];
  disabled: boolean;
  onDraftChange?: (draft: NoticeDraftPreview) => void;
  onSubmit: (payload: {
    type: NoticeType;
    target: string;
    title: string;
    content: string;
    expiresAt: string;
    scheduledAt?: string;
  }) => Promise<void>;
}

const EXPIRATION_OPTIONS: { value: ExpirationPreset; label: string }[] = [
  { value: '30m', label: '30분 후' },
  { value: '1h', label: '1시간 후' },
  { value: '2h', label: '2시간 후' },
  { value: 'today1630', label: '오늘 16:30(종례)까지' },
  { value: 'today17', label: '오늘 17:00까지' },
  { value: 'tomorrow17', label: '내일 17:00까지' },
  { value: 'manual', label: '수동 종료 시까지' },
  { value: 'custom_datetime', label: '직접 날짜·시간 지정' },
];

export const NoticeComposer: React.FC<NoticeComposerProps> = ({
  currentUser,
  boards,
  disabled,
  onDraftChange,
  onSubmit,
}) => {
  const isTeacher = currentUser.role === 'TEACHER';

  const [type, setType] = useState<NoticeType>(() =>
    currentUser.role === 'TEACHER' ? '일반안내' : '긴급공지',
  );
  const [targetMode, setTargetMode] = useState<'ALL' | 'CUSTOM'>(() =>
    currentUser.role === 'TEACHER' ? 'CUSTOM' : 'ALL',
  );
  const [selectedRooms, setSelectedRooms] = useState<string[]>(() =>
    currentUser.role === 'TEACHER' ? [...currentUser.assignedRooms] : [],
  );
  const [roomSearchQuery, setRoomSearchQuery] = useState('');
  const [manualRoomsInput, setManualRoomsInput] = useState('');
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [expiration, setExpiration] = useState<ExpirationPreset>('today17');
  const [customDatetimeLocal, setCustomDatetimeLocal] = useState<string>(() =>
    formatLocalDatetimeInput(new Date(Date.now() + 60 * 60 * 1000)),
  );
  const [customPresets, setCustomPresets] = useState<CustomExpirationPreset[]>(() =>
    loadCustomExpirationPresets(),
  );
  const [showPresetForm, setShowPresetForm] = useState(false);
  const [newPresetLabel, setNewPresetLabel] = useState('');
  const [newPresetMode, setNewPresetMode] = useState<'relative' | 'timeOfDay'>('relative');
  const [newPresetAmount, setNewPresetAmount] = useState('45');
  const [newPresetUnit, setNewPresetUnit] = useState<'minutes' | 'hours'>('minutes');
  const [newPresetTime, setNewPresetTime] = useState('15:20');
  const [presetError, setPresetError] = useState('');

  const [dispatchMode, setDispatchMode] = useState<'immediate' | 'scheduled'>('immediate');
  const [scheduledDatetimeLocal, setScheduledDatetimeLocal] = useState<string>(() =>
    formatLocalDatetimeInput(getSchedulePresetDate('morning')),
  );
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  // 빠른 공지 템플릿 상태
  const [customTemplates, setCustomTemplates] = useState<NoticeTemplate[]>(() =>
    loadCustomNoticeTemplates(),
  );
  const [activeTemplateId, setActiveTemplateId] = useState<string | null>(null);
  const [pendingOverwriteTemplate, setPendingOverwriteTemplate] =
    useState<NoticeTemplate | null>(null);
  const [showSaveTemplateForm, setShowSaveTemplateForm] = useState(false);
  const [newTemplateName, setNewTemplateName] = useState('');
  const [templateSaveError, setTemplateSaveError] = useState('');
  const [templateSavedNotice, setTemplateSavedNotice] = useState('');

  const contentTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  // TEACHER 권한 변경/초기화 시 제약 조건 동기화
  useEffect(() => {
    if (isTeacher) {
      if (type === '긴급공지') {
        setType('일반안내');
      }
      if (targetMode !== 'CUSTOM') {
        setTargetMode('CUSTOM');
      }
      setManualRoomsInput('');
    }
  }, [isTeacher, type, targetMode]);

  useEffect(() => {
    if (isTeacher) {
      setSelectedRooms((prev) => prev.filter((r) => currentUser.assignedRooms.includes(r)));
    }
  }, [isTeacher, currentUser.assignedRooms]);

  useEffect(() => {
    onDraftChange?.({
      type,
      targetMode: isTeacher ? 'CUSTOM' : targetMode,
      selectedRooms,
      manualRoomsInput: isTeacher ? '' : manualRoomsInput,
      title,
      content,
      scheduledAt:
        dispatchMode === 'scheduled' && scheduledDatetimeLocal
          ? (() => {
              const d = new Date(scheduledDatetimeLocal);
              return Number.isNaN(d.getTime()) ? undefined : d.toISOString();
            })()
          : undefined,
    });
  }, [
    type,
    targetMode,
    isTeacher,
    selectedRooms,
    manualRoomsInput,
    title,
    content,
    dispatchMode,
    scheduledDatetimeLocal,
    onDraftChange,
  ]);

  const sortedBoards = useMemo(() => {
    const boardMap = new Map(boards.map((b) => [b.roomCode, b]));
    if (isTeacher) {
      return currentUser.assignedRooms
        .map(
          (roomCode) =>
            boardMap.get(roomCode) || {
              roomCode,
              roomName: roomCode,
              ip: '',
              lastSeen: '',
              status: '오프라인' as const,
            },
        )
        .sort(compareBoardsSmart);
    }
    return [...boards].sort(compareBoardsSmart);
  }, [boards, isTeacher, currentUser.assignedRooms]);

  const filteredBoards = useMemo(() => {
    return sortedBoards.filter((b) => matchesBoardSearch(b, roomSearchQuery));
  }, [sortedBoards, roomSearchQuery]);

  const selectedRoomItems = useMemo(() => {
    if (selectedRooms.length === 0) return [];
    const boardMap = new Map(sortedBoards.map((b) => [b.roomCode, b]));
    return selectedRooms
      .map((code) => boardMap.get(code) || { roomCode: code, roomName: code })
      .sort(compareBoardsSmart);
  }, [selectedRooms, sortedBoards]);

  const quickRoomGroups = useMemo(() => {
    const definitions: { id: BoardGroupId; label: string }[] = [
      { id: 'grade1', label: '1학년 전체' },
      { id: 'grade2', label: '2학년 전체' },
      { id: 'grade3', label: '3학년 전체' },
      { id: 'special', label: '특별실 전체' },
    ];
    const buckets: Record<BoardGroupId, string[]> = {
      grade1: [],
      grade2: [],
      grade3: [],
      special: [],
    };
    sortedBoards.forEach((board) => {
      buckets[getBoardGroup(board)].push(board.roomCode);
    });
    return definitions
      .map((def) => ({
        ...def,
        roomCodes: buckets[def.id],
      }))
      .filter((g) => g.roomCodes.length > 0);
  }, [sortedBoards]);

  const toggleRoomGroup = (roomCodes: string[]) => {
    const groupSet = new Set(roomCodes);
    const allSelected = roomCodes.every((c) => selectedRooms.includes(c));
    if (allSelected) {
      setSelectedRooms((prev) => prev.filter((c) => !groupSet.has(c)));
    } else {
      setSelectedRooms((prev) => Array.from(new Set([...prev, ...roomCodes])));
    }
  };

  const scheduledValidation = useMemo(() => {
    if (dispatchMode !== 'scheduled') {
      return { valid: true, iso: '', error: '' };
    }
    if (!scheduledDatetimeLocal) {
      return { valid: false, iso: '', error: '예약 발송 날짜와 시각을 선택해 주세요.' };
    }
    const parsed = new Date(scheduledDatetimeLocal);
    if (Number.isNaN(parsed.getTime())) {
      return { valid: false, iso: '', error: '올바른 예약 발송 날짜·시각을 입력해 주세요.' };
    }
    if (parsed.getTime() <= Date.now()) {
      return {
        valid: false,
        iso: parsed.toISOString(),
        error: '과거 시각으로는 예약할 수 없습니다. 현재 시각 이후로 선택해 주세요.',
      };
    }
    return { valid: true, iso: parsed.toISOString(), error: '' };
  }, [dispatchMode, scheduledDatetimeLocal]);

  const previewExpiresIso = useMemo(() => {
    const baseDate =
      dispatchMode === 'scheduled' && scheduledValidation.iso
        ? new Date(scheduledValidation.iso)
        : new Date();
    return computeExpirationIso(expiration, customPresets, customDatetimeLocal, baseDate);
  }, [dispatchMode, scheduledValidation.iso, expiration, customPresets, customDatetimeLocal]);

  const toggleRoom = (roomCode: string) => {
    if (isTeacher && !currentUser.assignedRooms.includes(roomCode)) {
      return;
    }
    setSelectedRooms((prev) =>
      prev.includes(roomCode) ? prev.filter((r) => r !== roomCode) : [...prev, roomCode],
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    if (isTeacher && type === '긴급공지') {
      setFormError('담임/일반교사 권한으로는 긴급공지를 발송할 수 없습니다.');
      return;
    }

    const trimmedTitle = title.trim();
    const trimmedContent = content.trim();
    if (!trimmedTitle) {
      setFormError('공지 제목을 입력해 주세요.');
      return;
    }
    if (!trimmedContent) {
      setFormError('공지 상세 내용을 입력해 주세요.');
      return;
    }

    let finalTarget = 'ALL';
    if (isTeacher || targetMode === 'CUSTOM') {
      const manualList = isTeacher
        ? []
        : manualRoomsInput
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean);
      const merged = Array.from(new Set([...selectedRooms, ...manualList]));
      if (merged.length === 0) {
        setFormError(
          isTeacher
            ? '지정된 담당호실 중 발송할 교실을 1개 이상 선택해 주세요.'
            : '발송할 교실을 1개 이상 선택하거나 학년반을 입력해 주세요.',
        );
        return;
      }
      if (
        isTeacher &&
        merged.some((roomCode) => !currentUser.assignedRooms.includes(roomCode))
      ) {
        setFormError('담당호실 외의 교실로는 발송할 수 없습니다.');
        return;
      }
      finalTarget = merged.join(',');
    }

    let finalScheduledAt = '';
    let baseDateForExpiration = new Date();

    if (dispatchMode === 'scheduled') {
      if (!scheduledDatetimeLocal) {
        setFormError('예약 발송 날짜와 시각을 선택해 주세요.');
        return;
      }
      const parsedSched = new Date(scheduledDatetimeLocal);
      if (Number.isNaN(parsedSched.getTime()) || parsedSched.getTime() <= Date.now()) {
        setFormError('과거 시각으로는 예약 발송할 수 없습니다. 현재 시각 이후로 지정해 주세요.');
        return;
      }
      finalScheduledAt = parsedSched.toISOString();
      baseDateForExpiration = parsedSched;
    }

    if (expiration === 'custom_datetime') {
      if (!customDatetimeLocal) {
        setFormError('직접 지정할 만료 날짜와 시각을 선택해 주세요.');
        return;
      }
      const parsedExp = new Date(customDatetimeLocal);
      if (Number.isNaN(parsedExp.getTime()) || parsedExp.getTime() <= baseDateForExpiration.getTime()) {
        setFormError(
          dispatchMode === 'scheduled'
            ? '만료 시각은 예약 발송 시각 이후로 지정해 주세요.'
            : '만료 시각은 현재 시각 이후로 지정해 주세요.',
        );
        return;
      }
    }

    const computedExpiresAt = computeExpirationIso(
      expiration,
      customPresets,
      customDatetimeLocal,
      baseDateForExpiration,
    );

    if (
      dispatchMode === 'scheduled' &&
      computedExpiresAt &&
      Date.parse(computedExpiresAt) <= Date.parse(finalScheduledAt)
    ) {
      setFormError('만료 시각은 예약 발송 시각 이후로 지정해 주세요.');
      return;
    }

    setSubmitting(true);
    try {
      await onSubmit({
        type,
        target: finalTarget,
        title: trimmedTitle,
        content: trimmedContent,
        expiresAt: computedExpiresAt,
        scheduledAt: finalScheduledAt || undefined,
      });
      setTitle('');
      setContent('');
      setActiveTemplateId(null);
      setPendingOverwriteTemplate(null);
      setDispatchMode('immediate');
      if (!isTeacher) {
        setSelectedRooms([]);
        setManualRoomsInput('');
      }
    } catch (err) {
      setFormError(err instanceof Error ? err.message : '공지 발송 중 오류가 발생했습니다.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAddCustomPreset = () => {
    setPresetError('');
    const label = newPresetLabel.trim();
    if (!label) {
      setPresetError('프리셋 버튼에 표시할 라벨을 입력해 주세요.');
      return;
    }

    if (newPresetMode === 'relative') {
      const num = Number(newPresetAmount);
      if (!Number.isFinite(num) || num < 1) {
        setPresetError('1 이상의 숫자를 입력해 주세요.');
        return;
      }
      const nextItem: CustomExpirationPreset = {
        id: `custom_${Date.now()}`,
        label,
        mode: 'relative',
        relativeAmount: Math.round(num),
        relativeUnit: newPresetUnit,
      };
      const updated = [...customPresets, nextItem];
      setCustomPresets(updated);
      saveCustomExpirationPresets(updated);
      setExpiration(nextItem.id);
    } else {
      if (!newPresetTime) {
        setPresetError('만료 시각(HH:mm)을 선택해 주세요.');
        return;
      }
      const nextItem: CustomExpirationPreset = {
        id: `custom_${Date.now()}`,
        label,
        mode: 'timeOfDay',
        timeHHmm: newPresetTime,
      };
      const updated = [...customPresets, nextItem];
      setCustomPresets(updated);
      saveCustomExpirationPresets(updated);
      setExpiration(nextItem.id);
    }

    setNewPresetLabel('');
    setShowPresetForm(false);
  };

  const handleRemoveCustomPreset = (id: string) => {
    const updated = customPresets.filter((p) => p.id !== id);
    setCustomPresets(updated);
    saveCustomExpirationPresets(updated);
    if (expiration === id) {
      setExpiration('today17');
    }
  };

  const visibleBuiltInTemplates = useMemo(() => {
    return BUILT_IN_NOTICE_TEMPLATES.filter(
      (tpl) => !(isTeacher && tpl.type === '긴급공지'),
    );
  }, [isTeacher]);

  const visibleCustomTemplates = useMemo(() => {
    return customTemplates.filter(
      (tpl) => !(isTeacher && tpl.type === '긴급공지'),
    );
  }, [customTemplates, isTeacher]);

  const applyTemplateNow = (tpl: NoticeTemplate) => {
    const safeType: NoticeType =
      isTeacher && tpl.type === '긴급공지' ? '일반안내' : tpl.type;
    setType(safeType);
    setTitle(tpl.title);
    setContent(tpl.content);

    const isBuiltInExp = EXPIRATION_OPTIONS.some((opt) => opt.value === tpl.expiration);
    const isCustomExp = customPresets.some((p) => p.id === tpl.expiration);
    if (isBuiltInExp || isCustomExp) {
      setExpiration(tpl.expiration);
    } else {
      setExpiration('1h');
    }

    setActiveTemplateId(tpl.id);
    setPendingOverwriteTemplate(null);
    setFormError('');

    window.requestAnimationFrame(() => {
      const textarea = contentTextareaRef.current;
      if (textarea) {
        textarea.focus();
        const endPos = tpl.content.length;
        textarea.setSelectionRange(endPos, endPos);
      }
    });
  };

  const handleSelectTemplate = (tpl: NoticeTemplate) => {
    const hasDraft = title.trim().length > 0 || content.trim().length > 0;
    if (hasDraft) {
      setPendingOverwriteTemplate(tpl);
    } else {
      applyTemplateNow(tpl);
    }
  };

  const handleSaveCurrentAsTemplate = () => {
    setTemplateSaveError('');
    const label = newTemplateName.trim();
    if (!label) {
      setTemplateSaveError('저장할 템플릿 이름을 입력해 주세요.');
      return;
    }
    if (!title.trim() && !content.trim()) {
      setTemplateSaveError('템플릿으로 저장할 제목 또는 내용을 먼저 입력해 주세요.');
      return;
    }

    const newTpl: NoticeTemplate = {
      id: `custom_tpl_${Date.now()}`,
      label,
      type,
      title: title.trim(),
      content,
      expiration,
      isCustom: true,
    };

    const updated = [...customTemplates, newTpl];
    setCustomTemplates(updated);
    saveCustomNoticeTemplates(updated);
    setActiveTemplateId(newTpl.id);
    setNewTemplateName('');
    setShowSaveTemplateForm(false);
    setTemplateSavedNotice(`'${label}' 템플릿이 저장되었습니다.`);
    window.setTimeout(() => {
      setTemplateSavedNotice((prev) =>
        prev === `'${label}' 템플릿이 저장되었습니다.` ? '' : prev,
      );
    }, 3000);
  };

  const handleDeleteCustomTemplate = (id: string) => {
    const updated = customTemplates.filter((t) => t.id !== id);
    setCustomTemplates(updated);
    saveCustomNoticeTemplates(updated);
    if (activeTemplateId === id) {
      setActiveTemplateId(null);
    }
    if (pendingOverwriteTemplate?.id === id) {
      setPendingOverwriteTemplate(null);
    }
  };

  return (
    <form
      onSubmit={(e) => void handleSubmit(e)}
      className="rounded-2xl border border-slate-200 bg-white p-6"
    >
      <div className="border-b border-slate-100 pb-4">
        <h2 className="font-display text-lg font-bold text-slate-900">새 알림 보내기</h2>
        <p className="mt-0.5 text-xs text-slate-500">
          {isTeacher
            ? '지정된 담당호실 전자칠판에 실시간 알림을 전송합니다.'
            : '발송 즉시 대상 교실 전자칠판에 전체 화면 알림과 효과음이 표출됩니다.'}
        </p>
      </div>

      <div className="mt-5 space-y-5">
        {/* 0. 빠른 공지 템플릿 (Quick Templates) */}
        <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-800">
              <Sparkles className="h-3.5 w-3.5 text-sky-600" />
              빠른 공지 템플릿
            </span>
            <span className="text-[11px] text-slate-500">
              클릭 시 유형·제목·내용·만료시간 자동 입력
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {visibleBuiltInTemplates.map((tpl) => {
              const isSelected = activeTemplateId === tpl.id;
              const isUrgent = tpl.type === '긴급공지';
              return (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => handleSelectTemplate(tpl)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    isSelected
                      ? isUrgent
                        ? 'border-rose-600 bg-rose-600 text-white shadow-sm'
                        : 'border-slate-900 bg-slate-900 text-white shadow-sm'
                      : isUrgent
                        ? 'border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-sky-300 hover:bg-sky-50/60'
                  }`}
                >
                  {tpl.icon && <span aria-hidden="true">{tpl.icon}</span>}
                  <span>{tpl.label}</span>
                </button>
              );
            })}

            {visibleCustomTemplates.map((tpl) => {
              const isSelected = activeTemplateId === tpl.id;
              return (
                <div
                  key={tpl.id}
                  className={`inline-flex items-center rounded-lg border transition-colors ${
                    isSelected
                      ? 'border-violet-700 bg-violet-700 text-white shadow-sm'
                      : 'border-violet-200 bg-violet-50 text-violet-900 hover:bg-violet-100'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => handleSelectTemplate(tpl)}
                    className="px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap cursor-pointer"
                  >
                    {tpl.label}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteCustomTemplate(tpl.id)}
                    aria-label={`${tpl.label} 템플릿 삭제`}
                    className={`mr-1 rounded p-0.5 transition-colors cursor-pointer ${
                      isSelected
                        ? 'text-violet-200 hover:bg-violet-600 hover:text-white'
                        : 'text-violet-500 hover:bg-violet-200 hover:text-violet-900'
                    }`}
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })}
          </div>

          {pendingOverwriteTemplate && (
            <div
              role="alertdialog"
              aria-label="템플릿 덮어쓰기 확인"
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2.5 text-xs text-amber-950"
            >
              <div className="flex items-center gap-2 font-semibold">
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
                <span>
                  현재 작성 중인 내용을 선택한 템플릿(
                  <strong>{pendingOverwriteTemplate.label}</strong>)으로 덮어쓸까요?
                </span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-auto">
                <button
                  type="button"
                  onClick={() => setPendingOverwriteTemplate(null)}
                  className="rounded-md border border-amber-300 bg-white px-2.5 py-1 text-xs font-semibold text-amber-900 hover:bg-amber-100 cursor-pointer"
                >
                  취소
                </button>
                <button
                  type="button"
                  onClick={() => applyTemplateNow(pendingOverwriteTemplate)}
                  className="rounded-md bg-amber-600 px-3 py-1 text-xs font-bold text-white hover:bg-amber-500 cursor-pointer"
                >
                  덮어쓰기
                </button>
              </div>
            </div>
          )}
        </div>
        {/* 1. 알림 유형 */}
        <div>
          <div className="flex items-center justify-between">
            <label className="block text-xs font-bold text-slate-700">알림 유형</label>
            {isTeacher && (
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500">
                <Lock className="h-3 w-3 text-slate-400" />
                교사 권한에서는 긴급공지가 제한됩니다
              </span>
            )}
          </div>
          <div className="mt-2 grid grid-cols-2 sm:grid-cols-4 gap-2">
            {NOTICE_TYPES.map((item) => {
              const isUrgentBlocked = isTeacher && item === '긴급공지';
              const active = type === item;
              const activeStyle =
                item === '긴급공지'
                  ? 'border-rose-600 bg-rose-600 text-white'
                  : item === '분실물'
                    ? 'border-amber-600 bg-amber-600 text-white'
                    : item === '대여·반납'
                      ? 'border-indigo-600 bg-indigo-600 text-white'
                      : 'border-emerald-600 bg-emerald-600 text-white';

              return (
                <button
                  key={item}
                  type="button"
                  disabled={isUrgentBlocked}
                  title={
                    isUrgentBlocked ? '긴급공지는 관리자(SUPER/ADMIN)만 발송 가능합니다.' : undefined
                  }
                  onClick={() => !isUrgentBlocked && setType(item)}
                  className={`rounded-xl border px-3 py-2.5 text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                    isUrgentBlocked
                      ? 'border-slate-200 bg-slate-100 text-slate-400 cursor-not-allowed opacity-60'
                      : active
                        ? `${activeStyle} cursor-pointer`
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 cursor-pointer'
                  }`}
                >
                  {item}
                </button>
              );
            })}
          </div>
        </div>

        {/* 2. 발송 대상 */}
        <div>
          <div className="flex items-center justify-between">
            <label className="block text-xs font-bold text-slate-700">발송 대상 교실</label>
            {isTeacher && (
              <span className="text-[11px] font-semibold text-sky-700">
                담당호실 전용 ({currentUser.assignedRooms.length}개 교실)
              </span>
            )}
          </div>

          {!isTeacher && (
            <div className="mt-2 flex items-center gap-2 rounded-xl bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setTargetMode('ALL')}
                className={`flex-1 rounded-lg py-2 text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
                  targetMode === 'ALL'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                전체 교실 일괄 발송 (ALL)
              </button>
              <button
                type="button"
                onClick={() => setTargetMode('CUSTOM')}
                className={`flex-1 rounded-lg py-2 text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
                  targetMode === 'CUSTOM'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                특정 교실 선택 ({selectedRooms.length}개 선택됨)
              </button>
            </div>
          )}

          {(isTeacher || targetMode === 'CUSTOM') && (
            <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-3.5">
              {sortedBoards.length > 0 ? (
                <>
                  {/* 상단 헤더 영역: 빠른 그룹 선택 칩 + 우측 전체 선택 / 선택 해제 */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div
                      className="flex flex-wrap items-center gap-1.5"
                      role="group"
                      aria-label="빠른 그룹 선택"
                    >
                      {quickRoomGroups.map((group) => {
                        const total = group.roomCodes.length;
                        const selectedCount = group.roomCodes.filter((c) =>
                          selectedRooms.includes(c),
                        ).length;
                        const isAll = selectedCount === total;
                        const isPartial = selectedCount > 0 && selectedCount < total;

                        return (
                          <button
                            key={group.id}
                            type="button"
                            onClick={() => toggleRoomGroup(group.roomCodes)}
                            aria-pressed={isAll}
                            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs transition-colors whitespace-nowrap cursor-pointer ${
                              isAll
                                ? 'bg-blue-600 border-blue-600 text-white font-bold shadow-sm hover:bg-blue-500'
                                : isPartial
                                  ? 'bg-blue-50 border-blue-400 text-blue-700 font-semibold hover:bg-blue-100/70'
                                  : 'bg-white border-slate-300 text-slate-700 font-medium hover:bg-slate-100'
                            }`}
                          >
                            {isAll && <Check className="h-3.5 w-3.5 shrink-0" />}
                            <span>
                              {group.label} (
                              {isAll || isPartial ? `${selectedCount}/${total}` : total})
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex items-center gap-2 text-xs shrink-0 ml-auto">
                      <button
                        type="button"
                        onClick={() => {
                          const visibleCodes = filteredBoards.map((b) => b.roomCode);
                          setSelectedRooms((prev) => Array.from(new Set([...prev, ...visibleCodes])));
                        }}
                        className="font-semibold text-sky-600 hover:underline whitespace-nowrap cursor-pointer"
                      >
                        {roomSearchQuery.trim() ? '검색 결과 선택' : '전체 선택'}
                      </button>
                      <span className="text-slate-300">|</span>
                      <button
                        type="button"
                        onClick={() => {
                          if (roomSearchQuery.trim()) {
                            const visibleSet = new Set(filteredBoards.map((b) => b.roomCode));
                            setSelectedRooms((prev) => prev.filter((c) => !visibleSet.has(c)));
                          } else {
                            setSelectedRooms([]);
                          }
                        }}
                        className="font-semibold text-slate-500 hover:underline whitespace-nowrap cursor-pointer"
                      >
                        선택 해제
                      </button>
                    </div>
                  </div>

                  {/* 고시인성 교실/특별실 검색창 */}
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-blue-600" />
                    <input
                      id="room-filter-search-input"
                      type="text"
                      value={roomSearchQuery}
                      onChange={(e) => setRoomSearchQuery(e.target.value)}
                      placeholder="학년반 또는 특별실 이름 검색 (예: 1-2, 컴퓨터그래픽, 음악실)..."
                      className="h-14 w-full rounded-xl border-2 border-blue-500/80 bg-blue-50/30 pl-12 pr-11 text-base font-medium text-slate-900 placeholder:text-sm placeholder:font-normal placeholder:text-slate-500 shadow-sm transition-all focus:border-blue-600 focus:bg-white focus:outline-none focus:ring-4 focus:ring-blue-500/20"
                    />
                    {roomSearchQuery && (
                      <button
                        type="button"
                        onClick={() => setRoomSearchQuery('')}
                        aria-label="검색어 지우기"
                        className="absolute right-3 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-slate-400 hover:bg-blue-100 hover:text-slate-700 cursor-pointer"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    )}
                  </div>

                  {/* 선택된 교실 뱃지 요약바 (1개 이상 선택 시에만 노출) */}
                  {selectedRoomItems.length > 0 && (
                    <div
                      className="animate-summary-enter rounded-xl border border-blue-200 bg-white p-3 space-y-2.5"
                      aria-live="polite"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono-tabular text-xs font-bold text-slate-800">
                          선택된 교실 (총 {selectedRoomItems.length}개)
                        </span>
                        <button
                          type="button"
                          onClick={() => setSelectedRooms([])}
                          className="rounded-md px-2 py-1 text-xs font-semibold text-slate-500 transition-colors hover:bg-red-50 hover:text-red-600 cursor-pointer whitespace-nowrap"
                        >
                          모두 지우기
                        </button>
                      </div>

                      <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto pr-0.5">
                        {selectedRoomItems.map((room) => (
                          <span
                            key={room.roomCode}
                            className="inline-flex items-center gap-1 rounded-full border border-blue-300 bg-blue-100/80 px-3 py-1 text-sm font-semibold text-blue-900"
                          >
                            <span>{room.roomName}</span>
                            <button
                              type="button"
                              onClick={() => toggleRoom(room.roomCode)}
                              aria-label={`${room.roomName} 선택 해제`}
                              title={`${room.roomName} 선택 해제`}
                              className="-mr-1 inline-flex h-5 w-5 items-center justify-center rounded-full text-blue-700 transition-colors hover:bg-red-100 hover:text-red-600 cursor-pointer"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {roomSearchQuery.trim() && (
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-600">
                        {isTeacher ? '지정된 담당 교실' : '등록된 교실 선택'}
                        <span className="ml-1.5 font-mono-tabular text-blue-600">
                          (검색 {filteredBoards.length}개 / 전체 {sortedBoards.length}개)
                        </span>
                      </span>
                    </div>
                  )}

                  {filteredBoards.length > 0 ? (
                    <div className="grid max-h-72 grid-cols-1 sm:grid-cols-2 gap-2.5 overflow-y-auto pr-1">
                      {filteredBoards.map((board) => {
                        const checked = selectedRooms.includes(board.roomCode);
                        const showGradeBadge =
                          isCleanGradeClassCode(board.roomCode) &&
                          board.roomName.trim() !== board.roomCode.trim();
                        return (
                          <label
                            key={board.roomCode}
                            className={`flex min-h-[44px] h-auto items-center gap-2.5 rounded-lg border py-2.5 px-3 text-xs cursor-pointer transition-colors ${
                              checked
                                ? 'border-sky-500 bg-sky-50 text-sky-900 font-semibold'
                                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleRoom(board.roomCode)}
                              className="h-4 w-4 shrink-0 rounded border-slate-300 text-sky-600 focus:ring-sky-500"
                            />
                            <div className="min-w-0 flex-1 flex items-center justify-between gap-2">
                              <span className="break-keep whitespace-normal font-semibold leading-snug">
                                {board.roomName}
                              </span>
                              {showGradeBadge && (
                                <span
                                  className={`shrink-0 rounded px-1.5 py-0.5 font-mono-tabular text-[11px] font-bold ${
                                    checked
                                      ? 'bg-sky-200/80 text-sky-900'
                                      : 'bg-slate-100 text-slate-600'
                                  }`}
                                >
                                  {board.roomCode}
                                </span>
                              )}
                            </div>
                          </label>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="rounded-lg border border-dashed border-slate-300 bg-white py-6 text-center text-xs text-slate-500">
                      &lsquo;{roomSearchQuery}&rsquo;에 해당하는 교실 또는 특별실이 없습니다.
                    </div>
                  )}
                </>
              ) : (
                <p className="text-xs text-amber-700 font-medium">
                  {isTeacher
                    ? '계정에 지정된 담당호실이 없습니다. 최고관리자에게 담당호실 배정을 요청하세요.'
                    : '아직 등록된 전자칠판이 없습니다. 아래 입력칸에 학년반을 직접 입력하세요.'}
                </p>
              )}

              {!isTeacher && (
                <div>
                  <label
                    htmlFor="manual-rooms-input"
                    className="block text-[11px] font-semibold text-slate-600"
                  >
                    학년반 직접 입력 (쉼표로 구분, 예: 3-1, 3-2)
                  </label>
                  <input
                    id="manual-rooms-input"
                    type="text"
                    value={manualRoomsInput}
                    onChange={(e) => setManualRoomsInput(e.target.value)}
                    placeholder="3-1, 3-2"
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono-tabular text-xs text-slate-900 focus:border-sky-600 focus:outline-none"
                  />
                </div>
              )}
            </div>
          )}
        </div>

        {/* 3. 제목 + [현재 내용을 템플릿으로 저장] */}
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label htmlFor="notice-title-input" className="block text-xs font-bold text-slate-700">
              제목
            </label>
            <button
              type="button"
              onClick={() => {
                setShowSaveTemplateForm((prev) => !prev);
                setTemplateSaveError('');
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-violet-200 bg-violet-50 px-2.5 py-1 text-[11px] font-bold text-violet-700 hover:bg-violet-100 transition-colors cursor-pointer"
            >
              <BookmarkPlus className="h-3.5 w-3.5" />
              현재 내용을 템플릿으로 저장
            </button>
          </div>

          {templateSavedNotice && (
            <p className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600">
              <Check className="h-3.5 w-3.5" />
              {templateSavedNotice}
            </p>
          )}

          {showSaveTemplateForm && (
            <div className="mt-2 rounded-xl border border-violet-200 bg-violet-50/70 p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-violet-950">
                  나만의 커스텀 템플릿 저장
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setShowSaveTemplateForm(false);
                    setTemplateSaveError('');
                  }}
                  aria-label="템플릿 저장 닫기"
                  className="text-violet-400 hover:text-violet-700 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={newTemplateName}
                  onChange={(e) => {
                    setNewTemplateName(e.target.value);
                    setTemplateSaveError('');
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleSaveCurrentAsTemplate();
                    }
                  }}
                  placeholder="템플릿 이름 입력 (예: 실습실 퇴실 점검)"
                  className="flex-1 rounded-lg border border-violet-200 bg-white px-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-violet-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleSaveCurrentAsTemplate}
                  className="rounded-lg bg-violet-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-violet-500 whitespace-nowrap cursor-pointer"
                >
                  저장하기
                </button>
              </div>
              {templateSaveError && (
                <p className="text-[11px] font-semibold text-rose-600">{templateSaveError}</p>
              )}
            </div>
          )}

          <input
            id="notice-title-input"
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="예: 5교시 종료 후 청소 지도 안내 / 3층 복도 검정색 무선이어폰 분실물"
            className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-sky-600 focus:outline-none focus:ring-2 focus:ring-sky-600/20"
          />
        </div>

        {/* 4. 상세 내용 */}
        <div>
          <label htmlFor="notice-content-input" className="block text-xs font-bold text-slate-700">
            상세 내용 (줄바꿈 지원)
          </label>
          <textarea
            ref={contentTextareaRef}
            id="notice-content-input"
            rows={4}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="전자칠판에 표시될 상세 안내 내용을 입력하세요."
            className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white p-3.5 text-sm leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-sky-600 focus:outline-none focus:ring-2 focus:ring-sky-600/20"
          />
        </div>

        {/* 5. 발송 시점 선택 (즉시 발송 vs 예약 발송) */}
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-800">
              <Clock className="h-3.5 w-3.5 text-indigo-600" />
              발송 시점
            </label>
            <div className="flex items-center gap-1 rounded-lg bg-slate-200/80 p-1">
              <button
                type="button"
                onClick={() => {
                  setDispatchMode('immediate');
                  setFormError('');
                }}
                className={`rounded-md px-3 py-1 text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
                  dispatchMode === 'immediate'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                즉시 발송
              </button>
              <button
                type="button"
                onClick={() => {
                  setDispatchMode('scheduled');
                  setFormError('');
                }}
                className={`rounded-md px-3 py-1 text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
                  dispatchMode === 'scheduled'
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                예약 발송
              </button>
            </div>
          </div>

          {dispatchMode === 'scheduled' && (
            <div className="space-y-2.5 pt-1">
              <div className="flex flex-col xl:flex-row xl:items-center gap-2">
                <div className="relative flex-1 min-w-[210px]">
                  <input
                    id="notice-schedule-datetime"
                    type="datetime-local"
                    value={scheduledDatetimeLocal}
                    min={formatLocalDatetimeInput(new Date())}
                    onChange={(e) => {
                      setScheduledDatetimeLocal(e.target.value);
                      setFormError('');
                    }}
                    aria-label="예약 발송 날짜 및 시각"
                    className={`w-full rounded-lg border bg-white px-3 py-2 font-mono-tabular text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 ${
                      scheduledValidation.valid
                        ? 'border-indigo-300 focus:border-indigo-600 focus:ring-indigo-500/20'
                        : 'border-rose-400 focus:border-rose-600 focus:ring-rose-500/20'
                    }`}
                  />
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      { id: 'morning', label: getMorningPresetLabel() },
                      { id: 'lunch', label: '오늘 점심시간 (12:40)' },
                      { id: 'dismissal', label: '오늘 종례시간 (16:20)' },
                    ] as const
                  ).map((preset) => {
                    const presetValue = formatLocalDatetimeInput(
                      getSchedulePresetDate(preset.id),
                    );
                    const isSelected = scheduledDatetimeLocal === presetValue;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => {
                          setScheduledDatetimeLocal(presetValue);
                          setFormError('');
                        }}
                        className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                          isSelected
                            ? 'border-indigo-600 bg-indigo-600 text-white shadow-sm'
                            : 'border-indigo-200 bg-white text-indigo-700 hover:bg-indigo-50'
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {scheduledValidation.valid ? (
                <p className="font-mono-tabular text-[11px] text-indigo-700 font-medium">
                  ⏰ 지정 시각(<strong>{formatShortDateTime(scheduledValidation.iso)}</strong>)이
                  되면 대상 교실 전자칠판에 자동으로 표출됩니다.
                </p>
              ) : (
                <p className="text-[11px] font-semibold text-rose-600" role="alert">
                  {scheduledValidation.error}
                </p>
              )}
            </div>
          )}
        </div>

        {/* 6. 자동 만료 시간 + 커스텀 프리셋 + 직접 지정 */}
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="block text-xs font-bold text-slate-700">자동 만료 시간</label>
            <button
              type="button"
              onClick={() => {
                setShowPresetForm((prev) => !prev);
                setPresetError('');
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1 text-[11px] font-bold text-sky-700 hover:bg-sky-100 transition-colors cursor-pointer"
            >
              <Plus className="h-3 w-3" />
              만료 옵션 추가
            </button>
          </div>

          <div className="mt-2 grid grid-cols-2 gap-2">
            {EXPIRATION_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setExpiration(opt.value)}
                className={`rounded-xl border px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  expiration === opt.value
                    ? 'border-slate-900 bg-slate-900 text-white'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                {opt.label}
              </button>
            ))}

            {customPresets.map((preset) => {
              const active = expiration === preset.id;
              return (
                <div
                  key={preset.id}
                  className={`flex items-center justify-between gap-1 rounded-xl border transition-colors ${
                    active
                      ? 'border-sky-700 bg-sky-700 text-white'
                      : 'border-sky-200 bg-sky-50/70 text-sky-900 hover:bg-sky-100/70'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setExpiration(preset.id)}
                    className="flex-1 truncate px-3 py-2 text-left text-xs font-semibold cursor-pointer"
                    title={preset.label}
                  >
                    {preset.label}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRemoveCustomPreset(preset.id)}
                    aria-label={`${preset.label} 프리셋 삭제`}
                    className={`mr-1.5 rounded-md p-1 transition-colors cursor-pointer ${
                      active
                        ? 'text-sky-200 hover:bg-sky-600 hover:text-white'
                        : 'text-sky-600 hover:bg-sky-200'
                    }`}
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })}
          </div>

          {expiration === 'custom_datetime' && (
            <div className="mt-2.5 flex flex-col sm:flex-row sm:items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 whitespace-nowrap">
                <CalendarClock className="h-4 w-4 text-sky-600" />
                만료 일시 선택:
              </div>
              <input
                type="datetime-local"
                value={customDatetimeLocal}
                onChange={(e) => setCustomDatetimeLocal(e.target.value)}
                className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono-tabular text-xs text-slate-900 focus:border-sky-600 focus:outline-none"
              />
            </div>
          )}

          {showPresetForm && (
            <div className="mt-3 rounded-xl border border-sky-200 bg-sky-50/60 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-900">새 만료 시간 프리셋 저장</span>
                <button
                  type="button"
                  onClick={() => setShowPresetForm(false)}
                  className="text-slate-400 hover:text-slate-700 cursor-pointer"
                  aria-label="프리셋 추가 닫기"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="flex gap-1.5 rounded-lg bg-white p-1 border border-slate-200">
                <button
                  type="button"
                  onClick={() => setNewPresetMode('relative')}
                  className={`flex-1 rounded-md py-1.5 text-xs font-semibold cursor-pointer ${
                    newPresetMode === 'relative'
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  유형 A: 상대 시간 (분/시간 후)
                </button>
                <button
                  type="button"
                  onClick={() => setNewPresetMode('timeOfDay')}
                  className={`flex-1 rounded-md py-1.5 text-xs font-semibold cursor-pointer ${
                    newPresetMode === 'timeOfDay'
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  유형 B: 당일 특정 시각 (HH:mm)
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600">
                    버튼 표시 이름
                  </label>
                  <input
                    type="text"
                    value={newPresetLabel}
                    onChange={(e) => setNewPresetLabel(e.target.value)}
                    placeholder={
                      newPresetMode === 'relative'
                        ? '예: 점심시간 종료(45분 후)'
                        : '예: 6교시 종료 (15:20)'
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-sky-600 focus:outline-none"
                  />
                </div>

                {newPresetMode === 'relative' ? (
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600">
                      만료 기준 시간
                    </label>
                    <div className="mt-1 flex gap-1.5">
                      <input
                        type="number"
                        min={1}
                        value={newPresetAmount}
                        onChange={(e) => setNewPresetAmount(e.target.value)}
                        className="w-20 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono-tabular text-xs text-slate-900 focus:border-sky-600 focus:outline-none"
                      />
                      <select
                        value={newPresetUnit}
                        onChange={(e) =>
                          setNewPresetUnit(e.target.value as 'minutes' | 'hours')
                        }
                        className="flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 focus:border-sky-600 focus:outline-none"
                      >
                        <option value="minutes">분 후</option>
                        <option value="hours">시간 후</option>
                      </select>
                    </div>
                  </div>
                ) : (
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600">
                      당일 만료 시각
                    </label>
                    <input
                      type="time"
                      value={newPresetTime}
                      onChange={(e) => setNewPresetTime(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono-tabular text-xs text-slate-900 focus:border-sky-600 focus:outline-none"
                    />
                  </div>
                )}
              </div>

              {presetError && (
                <p className="text-[11px] font-semibold text-rose-600">{presetError}</p>
              )}

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowPresetForm(false)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  취소
                </button>
                <button
                  type="button"
                  onClick={handleAddCustomPreset}
                  className="rounded-lg bg-sky-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-sky-500 cursor-pointer"
                >
                  프리셋 저장
                </button>
              </div>
            </div>
          )}

          <p className="mt-2 font-mono-tabular text-[11px] text-slate-500">
            {dispatchMode === 'scheduled' && scheduledValidation.iso
              ? `예약 발송(${formatShortDateTime(scheduledValidation.iso)}) 기준 예상 만료: `
              : '예상 만료 시각: '}
            <strong className="text-slate-700">
              {previewExpiresIso ? formatShortDateTime(previewExpiresIso) : '수동 종료 시까지 유지'}
            </strong>
          </p>
        </div>

        {formError && (
          <p className="text-xs font-semibold text-rose-600" role="alert">
            {formError}
          </p>
        )}

        <button
          type="submit"
          disabled={disabled || submitting || (dispatchMode === 'scheduled' && !scheduledValidation.valid)}
          className={`flex w-full items-center justify-center gap-2 rounded-xl py-3.5 text-sm font-bold text-white disabled:opacity-50 transition-colors cursor-pointer ${
            dispatchMode === 'scheduled'
              ? 'bg-indigo-600 hover:bg-indigo-500'
              : 'bg-slate-900 hover:bg-slate-800'
          }`}
        >
          {submitting ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : dispatchMode === 'scheduled' ? (
            <Clock className="h-4 w-4" />
          ) : (
            <Send className="h-4 w-4" />
          )}
          {submitting
            ? dispatchMode === 'scheduled'
              ? '예약 공지 등록 중...'
              : '공지 발송 중...'
            : dispatchMode === 'scheduled'
              ? '⏰ 예약 공지 등록하기'
              : '알림 즉시 발송'}
        </button>
      </div>
    </form>
  );
};
