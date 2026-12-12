import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  BellOff,
  Clock,
  Eraser,
  Loader2,
  Plus,
  RefreshCw,
  RotateCcw,
  School,
  Trash2,
  VolumeX,
  X,
} from 'lucide-react';
import { DEFAULT_CLASS_PERIODS } from '../../constants/config';
import type { ClassPeriod, SystemSettings } from '../../types';
import { findActiveClassPeriod, isValidHHMM } from '../../utils/schedule';

interface RemoteControlPanelProps {
  settings: SystemSettings;
  isSuperAdmin: boolean;
  disabled: boolean;
  onTriggerGlobalReload: () => Promise<void>;
  onExpireDayNotices: () => Promise<void>;
  onUpdateSilentSettings: (patch: {
    examSilentMode?: boolean;
    scheduleAutoSilent?: boolean;
    keepScreenAwake?: boolean;
    classPeriods?: ClassPeriod[];
  }) => Promise<void>;
}

type ConfirmActionType = 'reload' | 'expire' | null;

export const RemoteControlPanel: React.FC<RemoteControlPanelProps> = ({
  settings,
  isSuperAdmin,
  disabled,
  onTriggerGlobalReload,
  onExpireDayNotices,
  onUpdateSilentSettings,
}) => {
  const [confirmAction, setConfirmAction] = useState<ConfirmActionType>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [toggleBusyKey, setToggleBusyKey] = useState<'exam' | 'schedule' | null>(null);

  // 시정표 편집 모달 상태
  const [isScheduleModalOpen, setIsScheduleModalOpen] = useState(false);
  const [draftPeriods, setDraftPeriods] = useState<ClassPeriod[]>(() => settings.classPeriods);
  const [scheduleError, setScheduleError] = useState('');
  const [scheduleSaving, setScheduleSaving] = useState(false);

  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!isScheduleModalOpen && !confirmAction) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (scheduleSaving || actionBusy) return;
        setIsScheduleModalOpen(false);
        setConfirmAction(null);
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isScheduleModalOpen, confirmAction, scheduleSaving, actionBusy]);

  const activePeriod = findActiveClassPeriod(settings.classPeriods, now);

  const openScheduleModal = () => {
    const source =
      settings.classPeriods && settings.classPeriods.length > 0
        ? settings.classPeriods
        : DEFAULT_CLASS_PERIODS;
    setDraftPeriods(source.map((p) => ({ ...p })));
    setScheduleError('');
    setIsScheduleModalOpen(true);
  };

  const handleConfirmExecute = async () => {
    if (!confirmAction || actionBusy) return;
    setActionBusy(true);
    try {
      if (confirmAction === 'reload') {
        await onTriggerGlobalReload();
      } else if (confirmAction === 'expire' && isSuperAdmin) {
        await onExpireDayNotices();
      }
      setConfirmAction(null);
    } finally {
      setActionBusy(false);
    }
  };

  const handleToggleExamSilent = async () => {
    if (disabled || toggleBusyKey) return;
    setToggleBusyKey('exam');
    try {
      await onUpdateSilentSettings({ examSilentMode: !settings.examSilentMode });
    } finally {
      setToggleBusyKey(null);
    }
  };

  const handleToggleScheduleSilent = async () => {
    if (disabled || toggleBusyKey) return;
    setToggleBusyKey('schedule');
    try {
      await onUpdateSilentSettings({ scheduleAutoSilent: !settings.scheduleAutoSilent });
    } finally {
      setToggleBusyKey(null);
    }
  };

  const handleUpdatePeriodField = (
    idx: number,
    field: keyof ClassPeriod,
    value: string,
  ) => {
    setDraftPeriods((prev) =>
      prev.map((item, i) => (i === idx ? { ...item, [field]: value } : item)),
    );
    setScheduleError('');
  };

  const handleAddPeriod = () => {
    if (draftPeriods.length >= 15) return;
    const nextNum = draftPeriods.length + 1;
    const last = draftPeriods[draftPeriods.length - 1];
    const defaultStart = last?.end || '16:40';
    // 간단히 50분 뒤 기본 종료 시각 계산
    const [hStr, mStr] = defaultStart.split(':');
    const baseMin = (Number(hStr) || 16) * 60 + (Number(mStr) || 40) + 10;
    const endMin = Math.min(23 * 60 + 50, baseMin + 50);
    const fmt = (mins: number) =>
      `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;

    setDraftPeriods((prev) => [
      ...prev,
      { label: `${nextNum}교시`, start: fmt(Math.min(baseMin, 23 * 60)), end: fmt(endMin) },
    ]);
    setScheduleError('');
  };

  const handleRemovePeriod = (idx: number) => {
    if (draftPeriods.length <= 1) {
      setScheduleError('최소 1개 이상의 교시가 필요합니다.');
      return;
    }
    setDraftPeriods((prev) => prev.filter((_, i) => i !== idx));
    setScheduleError('');
  };

  const handleSaveSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (scheduleSaving) return;

    if (draftPeriods.length === 0) {
      setScheduleError('최소 1개 이상의 교시를 등록해 주세요.');
      return;
    }

    const cleaned: ClassPeriod[] = [];
    for (let i = 0; i < draftPeriods.length; i++) {
      const p = draftPeriods[i];
      const label = p.label.trim() || `${i + 1}교시`;
      const start = p.start.trim();
      const end = p.end.trim();
      if (!isValidHHMM(start) || !isValidHHMM(end)) {
        setScheduleError(`${label}의 시작·종료 시각을 올바르게 입력해 주세요 (HH:MM).`);
        return;
      }
      if (start >= end) {
        setScheduleError(`${label}의 종료 시각(${end})은 시작 시각(${start})보다 늦어야 합니다.`);
        return;
      }
      cleaned.push({ label, start, end });
    }

    setScheduleSaving(true);
    setScheduleError('');
    try {
      await onUpdateSilentSettings({ classPeriods: cleaned });
      setIsScheduleModalOpen(false);
    } catch (err) {
      setScheduleError(err instanceof Error ? err.message : '시정표 저장에 실패했습니다.');
    } finally {
      setScheduleSaving(false);
    }
  };

  const firstPeriod = settings.classPeriods[0];
  const lastPeriod = settings.classPeriods[settings.classPeriods.length - 1];
  const scheduleSummaryText =
    firstPeriod && lastPeriod
      ? `${firstPeriod.label}~${lastPeriod.label} (${firstPeriod.start}~${lastPeriod.end})`
      : '시정표 미설정';

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-xs">
      {/* 카드 헤더 */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#14325C] text-amber-300 shadow-xs">
            <School className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <h2 className="font-display text-sm sm:text-base font-bold text-slate-900">
              전 교실 칠판 원격 제어 · 알림음 설정
            </h2>
            <p className="text-xs text-slate-500 break-keep">
              모든 교실 전자칠판의 화면 새로고침, 공지 일괄 정리 및 수업·시험 기간 무음 정책을 실시간 제어합니다.
            </p>
          </div>
        </div>

        {/* 현재 적용 중인 무음 정책 요약 배지 */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {settings.examSilentMode ? (
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-bold text-rose-700 whitespace-nowrap">
              <VolumeX className="h-3.5 w-3.5" />
              시험기간 전체 무음 적용 중
            </span>
          ) : settings.scheduleAutoSilent && activePeriod ? (
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-bold text-amber-800 whitespace-nowrap">
              <BellOff className="h-3.5 w-3.5" />
              현재 {activePeriod.label} 수업중 무음 ({activePeriod.start}~{activePeriod.end})
            </span>
          ) : settings.scheduleAutoSilent ? (
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 whitespace-nowrap">
              <Clock className="h-3.5 w-3.5" />
              수업시간 자동 무음 대기 (쉬는시간)
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-600 whitespace-nowrap">
              전체 알림음 정상 동작
            </span>
          )}
        </div>
      </div>

      {/* 본문 2단 그리드 */}
      <div className="mt-4 grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* 좌측: 원격 일괄 제어 액션 2종 */}
        <div className="lg:col-span-5 flex flex-col justify-between gap-2.5 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5">
          <div>
            <p className="text-xs font-bold text-slate-700">전 교실 원격 일괄 제어</p>
            <p className="mt-0.5 text-[11px] text-slate-500 break-keep">
              업데이트 반영이나 하교 후 잔여 공지 정리를 클릭 한 번으로 전 교실에 일괄 적용합니다.
            </p>
          </div>
          <div className="flex flex-col sm:flex-row lg:flex-col gap-2 pt-1">
            <button
              type="button"
              disabled={disabled || actionBusy}
              onClick={() => setConfirmAction('reload')}
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl border border-sky-200 bg-white px-3.5 py-2.5 text-xs sm:text-sm font-bold text-sky-800 shadow-2xs hover:border-sky-300 hover:bg-sky-50 disabled:opacity-45 transition-colors cursor-pointer"
            >
              <RefreshCw className="h-4 w-4 text-sky-600 shrink-0" />
              전 교실 화면 새로고침 신호 보내기
            </button>
            {isSuperAdmin && (
              <button
                type="button"
                disabled={disabled || actionBusy}
                onClick={() => setConfirmAction('expire')}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl border border-amber-200 bg-white px-3.5 py-2.5 text-xs sm:text-sm font-bold text-amber-800 shadow-2xs hover:border-amber-300 hover:bg-amber-50 disabled:opacity-45 transition-colors cursor-pointer"
              >
                <Eraser className="h-4 w-4 text-amber-600 shrink-0" />
                활성 일반 공지 일괄 회수
              </button>
            )}
          </div>
        </div>

        {/* 우측: 시험 기간 무음 · 수업 시간 자동 무음 스위치 + 시정표 편집 */}
        <div className="lg:col-span-7 flex flex-col justify-between gap-3 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5">
          <div className="space-y-2.5">
            {/* 1. 시험 기간 전체 무음 모드 */}
            <div
              className={`flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 transition-colors ${
                settings.examSilentMode
                  ? 'border-rose-200 bg-rose-50/80'
                  : 'border-slate-200 bg-white'
              }`}
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <VolumeX
                    className={`h-4 w-4 shrink-0 ${
                      settings.examSilentMode ? 'text-rose-600' : 'text-slate-500'
                    }`}
                  />
                  <span className="text-xs sm:text-sm font-bold text-slate-900">
                    시험 기간 전체 무음 모드
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] text-slate-500 break-keep">
                  긴급공지를 포함한 모든 알림 차임벨을 끄고 시각 팝업만 조용히 표시합니다.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={settings.examSilentMode}
                aria-label="시험 기간 전체 무음 모드 전환"
                disabled={disabled || toggleBusyKey !== null}
                onClick={() => void handleToggleExamSilent()}
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer disabled:opacity-50 ${
                  settings.examSilentMode ? 'bg-rose-600' : 'bg-slate-300'
                }`}
              >
                <span
                  className={`inline-block h-4.5 w-4.5 transform rounded-full bg-white shadow transition-transform ${
                    settings.examSilentMode ? 'translate-x-5.5' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>

            {/* 2. 정규 수업 시간 일반 공지 자동 무음 */}
            <div
              className={`flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 transition-colors ${
                settings.scheduleAutoSilent
                  ? 'border-indigo-200 bg-indigo-50/60'
                  : 'border-slate-200 bg-white'
              }`}
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <BellOff
                    className={`h-4 w-4 shrink-0 ${
                      settings.scheduleAutoSilent ? 'text-indigo-600' : 'text-slate-500'
                    }`}
                  />
                  <span className="text-xs sm:text-sm font-bold text-slate-900">
                    정규 수업 시간 일반 공지 자동 무음
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] text-slate-500 break-keep">
                  등록된 교시 시간 중 일반·분실물·반납 공지는 무음 처리하고, 긴급공지만 차임벨을 재생합니다.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={settings.scheduleAutoSilent}
                aria-label="정규 수업 시간 자동 무음 전환"
                disabled={disabled || toggleBusyKey !== null}
                onClick={() => void handleToggleScheduleSilent()}
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer disabled:opacity-50 ${
                  settings.scheduleAutoSilent ? 'bg-indigo-600' : 'bg-slate-300'
                }`}
              >
                <span
                  className={`inline-block h-4.5 w-4.5 transform rounded-full bg-white shadow transition-transform ${
                    settings.scheduleAutoSilent ? 'translate-x-5.5' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>
          </div>

          {/* 시정표 요약 및 편집 버튼 */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/80 pt-2.5">
            <span className="inline-flex items-center gap-1.5 text-xs text-slate-600 font-medium">
              <Clock className="h-3.5 w-3.5 text-slate-400 shrink-0" />
              적용 시정표:{' '}
              <strong className="font-mono-tabular text-slate-800">{scheduleSummaryText}</strong>
              <span className="text-slate-400">({settings.classPeriods.length}개 교시)</span>
            </span>
            <button
              type="button"
              disabled={disabled}
              onClick={openScheduleModal}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:border-[#14325C] hover:text-[#14325C] disabled:opacity-45 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Clock className="h-3.5 w-3.5" />
              시정표 편집
            </button>
          </div>
        </div>
      </div>

      {/* 원격 제어 실행 확인 모달 */}
      {confirmAction && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="remote-confirm-title"
          onClick={(e) => {
            if (e.target === e.currentTarget && !actionBusy) setConfirmAction(null);
          }}
        >
          <div className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white text-slate-900 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 bg-[#14325C] px-5 py-4 text-white">
              <div className="flex items-center gap-2.5">
                <AlertTriangle className="h-5 w-5 text-amber-300 shrink-0" />
                <h3 id="remote-confirm-title" className="font-display text-base font-bold">
                  {confirmAction === 'reload'
                    ? '전 교실 화면 새로고침 신호 발송'
                    : '활성 일반 공지 일괄 회수'}
                </h3>
              </div>
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => setConfirmAction(null)}
                aria-label="닫기"
                className="rounded-lg p-1 text-slate-300 hover:bg-white/10 hover:text-white disabled:opacity-40 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <p className="text-sm leading-relaxed text-slate-700 break-keep">
                {confirmAction === 'reload' ? (
                  <>
                    전 교실에 연결된 모든 전자칠판에 <strong>원격 새로고침 신호</strong>를 전송합니다. 각 교실 전자칠판은 다음 동기화(최대 20초 이내) 시 자동으로 최신 버전으로 새로고침됩니다.
                  </>
                ) : (
                  <>
                    오늘 등록·발송된 활성 공지 중 <strong>긴급공지를 제외한 모든 일반·분실물·대여반납 공지</strong>를 일괄 비활성화(회수)합니다. 방과 후 잔여 공지를 한 번에 정리할 때 사용하세요.
                  </>
                )}
              </p>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={() => setConfirmAction(null)}
                  className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs sm:text-sm font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                >
                  취소
                </button>
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={() => void handleConfirmExecute()}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs sm:text-sm font-bold text-white disabled:opacity-50 cursor-pointer ${
                    confirmAction === 'reload'
                      ? 'bg-sky-600 hover:bg-sky-500'
                      : 'bg-amber-600 hover:bg-amber-500'
                  }`}
                >
                  {actionBusy ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      처리 중...
                    </>
                  ) : confirmAction === 'reload' ? (
                    '새로고침 신호 보내기'
                  ) : (
                    '일괄 회수 실행'
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 학교 시정표 편집 모달 */}
      {isScheduleModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-xs overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="schedule-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget && !scheduleSaving) setIsScheduleModalOpen(false);
          }}
        >
          <div className="my-auto flex w-full max-w-xl max-h-[88vh] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white text-slate-900 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 bg-[#14325C] px-5 py-4 text-white shrink-0">
              <div className="flex items-center gap-2.5">
                <Clock className="h-5 w-5 text-amber-300 shrink-0" />
                <div>
                  <h3 id="schedule-modal-title" className="font-display text-base font-bold">
                    학교 정규 수업 시정표 편집
                  </h3>
                  <p className="text-[11px] text-slate-300">
                    각 교시의 시작~종료 시간 동안 일반 공지 알림음이 자동으로 무음 처리됩니다.
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={scheduleSaving}
                onClick={() => setIsScheduleModalOpen(false)}
                aria-label="닫기"
                className="rounded-lg p-1 text-slate-300 hover:bg-white/10 hover:text-white disabled:opacity-40 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form
              onSubmit={(e) => void handleSaveSchedule(e)}
              className="flex flex-1 flex-col overflow-hidden"
            >
              <div className="flex-1 overflow-y-auto p-5 space-y-2.5">
                <div className="flex items-center justify-between pb-1">
                  <span className="text-xs font-semibold text-slate-600">
                    총 {draftPeriods.length}개 교시 (최대 15개)
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={scheduleSaving}
                      onClick={() => {
                        setDraftPeriods(DEFAULT_CLASS_PERIODS.map((p) => ({ ...p })));
                        setScheduleError('');
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
                    >
                      <RotateCcw className="h-3 w-3" />
                      기본 1~7교시 복원
                    </button>
                    <button
                      type="button"
                      disabled={scheduleSaving || draftPeriods.length >= 15}
                      onClick={handleAddPeriod}
                      className="inline-flex items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1 text-xs font-bold text-sky-700 hover:bg-sky-100 disabled:opacity-45 cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      교시 추가
                    </button>
                  </div>
                </div>

                {draftPeriods.map((period, idx) => (
                  <div
                    key={idx}
                    className="grid grid-cols-12 items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-2.5"
                  >
                    <div className="col-span-4 sm:col-span-3">
                      <input
                        type="text"
                        value={period.label}
                        disabled={scheduleSaving}
                        onChange={(e) => handleUpdatePeriodField(idx, 'label', e.target.value)}
                        placeholder={`${idx + 1}교시`}
                        aria-label={`${idx + 1}번째 교시명`}
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs sm:text-sm font-bold text-slate-900 focus:border-sky-500 focus:outline-none"
                      />
                    </div>
                    <div className="col-span-7 sm:col-span-8 flex items-center gap-2">
                      <input
                        type="time"
                        value={period.start}
                        disabled={scheduleSaving}
                        onChange={(e) => handleUpdatePeriodField(idx, 'start', e.target.value)}
                        aria-label={`${period.label} 시작 시각`}
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono-tabular text-xs sm:text-sm font-semibold text-slate-900 focus:border-sky-500 focus:outline-none"
                      />
                      <span className="text-xs font-bold text-slate-400">~</span>
                      <input
                        type="time"
                        value={period.end}
                        disabled={scheduleSaving}
                        onChange={(e) => handleUpdatePeriodField(idx, 'end', e.target.value)}
                        aria-label={`${period.label} 종료 시각`}
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono-tabular text-xs sm:text-sm font-semibold text-slate-900 focus:border-sky-500 focus:outline-none"
                      />
                    </div>
                    <div className="col-span-1 flex justify-end">
                      <button
                        type="button"
                        disabled={scheduleSaving || draftPeriods.length <= 1}
                        onClick={() => handleRemovePeriod(idx)}
                        aria-label={`${period.label} 삭제`}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-30 cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ))}

                {scheduleError && (
                  <p
                    role="alert"
                    className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 break-keep"
                  >
                    {scheduleError}
                  </p>
                )}
              </div>

              <div className="flex items-center justify-end gap-2.5 border-t border-slate-200 bg-slate-50 px-5 py-3.5 shrink-0">
                <button
                  type="button"
                  disabled={scheduleSaving}
                  onClick={() => setIsScheduleModalOpen(false)}
                  className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs sm:text-sm font-semibold text-slate-600 hover:bg-slate-100 disabled:opacity-50 cursor-pointer"
                >
                  취소
                </button>
                <button
                  type="submit"
                  disabled={scheduleSaving}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#14325C] px-5 py-2 text-xs sm:text-sm font-bold text-white hover:bg-[#1B4278] disabled:opacity-50 cursor-pointer"
                >
                  {scheduleSaving ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      시정표 저장 중...
                    </>
                  ) : (
                    '시정표 저장하기'
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
};
