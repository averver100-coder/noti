import React, { useEffect, useState } from 'react';
import { Clock, Loader2, RotateCcw, Save } from 'lucide-react';
import { DEFAULT_AUTO_EXPIRE_SCHEDULE } from '../../constants/config';
import type { AutoExpireSchedule, SystemSettings, WeekdayKey } from '../../types';
import { isValidHHMM } from '../../utils/schedule';

interface AutoExpireScheduleCardProps {
  settings: SystemSettings;
  disabled: boolean;
  onSave: (params: {
    autoExpireEnabled: boolean;
    autoExpireSchedule: AutoExpireSchedule;
  }) => Promise<void>;
}

const WEEKDAY_ITEMS: ReadonlyArray<{
  key: WeekdayKey;
  label: string;
  shortLabel: string;
  hint: string;
}> = [
  { key: 'mon', label: '월요일', shortLabel: '월', hint: '기본 16:30' },
  { key: 'tue', label: '화요일', shortLabel: '화', hint: '기본 16:30' },
  { key: 'wed', label: '수요일', shortLabel: '수', hint: '기본 15:30' },
  { key: 'thu', label: '목요일', shortLabel: '목', hint: '기본 15:30' },
  { key: 'fri', label: '금요일', shortLabel: '금', hint: '기본 15:30' },
];

export const AutoExpireScheduleCard: React.FC<AutoExpireScheduleCardProps> = ({
  settings,
  disabled,
  onSave,
}) => {
  const [enabled, setEnabled] = useState<boolean>(settings.autoExpireEnabled ?? true);
  const [schedule, setSchedule] = useState<AutoExpireSchedule>(() => ({
    ...DEFAULT_AUTO_EXPIRE_SCHEDULE,
    ...(settings.autoExpireSchedule || {}),
  }));
  const [isDirty, setIsDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // 배경 폴링으로 서버 설정이 갱신될 때, 편집 중이지 않다면 최신 값으로 동기화
  useEffect(() => {
    if (isDirty || saving) return;
    setEnabled(settings.autoExpireEnabled ?? true);
    setSchedule({
      ...DEFAULT_AUTO_EXPIRE_SCHEDULE,
      ...(settings.autoExpireSchedule || {}),
    });
  }, [settings.autoExpireEnabled, settings.autoExpireSchedule, isDirty, saving]);

  const handleToggleEnabled = () => {
    if (disabled || saving) return;
    setEnabled((prev) => !prev);
    setIsDirty(true);
    setErrorMsg('');
  };

  const handleTimeChange = (day: WeekdayKey, value: string) => {
    setSchedule((prev) => ({ ...prev, [day]: value }));
    setIsDirty(true);
    setErrorMsg('');
  };

  const handleResetDefaults = () => {
    if (disabled || saving) return;
    setEnabled(true);
    setSchedule({ ...DEFAULT_AUTO_EXPIRE_SCHEDULE });
    setIsDirty(true);
    setErrorMsg('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (disabled || saving) return;

    for (const item of WEEKDAY_ITEMS) {
      const val = (schedule[item.key] || '').trim();
      if (!isValidHHMM(val)) {
        setErrorMsg(`${item.label} 자동 회수 시각을 올바른 HH:MM 형식으로 입력해 주세요.`);
        return;
      }
    }

    const sanitized: AutoExpireSchedule = {
      mon: schedule.mon.trim(),
      tue: schedule.tue.trim(),
      wed: schedule.wed.trim(),
      thu: schedule.thu.trim(),
      fri: schedule.fri.trim(),
    };

    setSaving(true);
    setErrorMsg('');
    try {
      await onSave({
        autoExpireEnabled: enabled,
        autoExpireSchedule: sanitized,
      });
      setIsDirty(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '자동 회수 스케줄 저장에 실패했습니다.');
    } finally {
      setSaving(false);
    }
  };

  const lastRunText = settings.lastAutoExpireDate
    ? `최근 자동 실행: ${settings.lastAutoExpireDate}`
    : '자동 실행 대기 중';

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-xs">
      <form onSubmit={(e) => void handleSubmit(e)}>
        {/* 상단 제목 및 상태 메타데이터 */}
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="flex items-start gap-3 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#14325C] text-amber-300">
              <Clock className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-sm sm:text-base font-bold text-slate-900">
                하교 후 자동 공지 회수 스케줄
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 break-keep">
                요일별 지정 시각이 지나면 활성 상태인 일반·조회·종례·분실물 공지를 자동으로 비활성화합니다.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs font-medium text-slate-500 shrink-0">
            <span className={enabled ? 'text-emerald-700 font-semibold' : 'text-slate-500 font-semibold'}>
              {enabled ? '자동 회수 ON' : '자동 회수 OFF'}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-tabular">{lastRunText}</span>
          </div>
        </div>

        {/* 활성화 스위치 줄 */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 py-3.5">
          <div className="min-w-0">
            <p className="text-xs sm:text-sm font-bold text-slate-900">
              요일별 자동 공지 회수 활성화
            </p>
            <p className="mt-0.5 text-xs text-slate-500 break-keep">
              토·일요일은 자동 실행에서 제외되며, <strong className="font-semibold text-slate-700">긴급공지</strong>는 자동 회수되지 않고 유지됩니다.
            </p>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={enabled}
            aria-label="요일별 자동 공지 회수 활성화 전환"
            disabled={disabled || saving}
            onClick={handleToggleEnabled}
            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#14325C] ${
              enabled ? 'bg-emerald-600' : 'bg-slate-300'
            }`}
          >
            <span
              className={`inline-block h-4.5 w-4.5 transform rounded-full bg-white shadow transition-transform ${
                enabled ? 'translate-x-5.5' : 'translate-x-1'
              }`}
            />
          </button>
        </div>

        {/* 요일별 시각 입력 그리드 */}
        <div className={`pt-4 transition-opacity ${enabled ? 'opacity-100' : 'opacity-60'}`}>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            {WEEKDAY_ITEMS.map((item) => (
              <div key={item.key} className="space-y-1.5">
                <label
                  htmlFor={`auto-expire-${item.key}`}
                  className="flex items-center justify-between text-xs font-bold text-slate-700"
                >
                  <span>{item.label}</span>
                  <span className="font-mono-tabular text-[11px] font-normal text-slate-400">
                    {item.hint}
                  </span>
                </label>
                <input
                  id={`auto-expire-${item.key}`}
                  type="time"
                  value={schedule[item.key]}
                  disabled={disabled || saving}
                  onChange={(e) => handleTimeChange(item.key, e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono-tabular text-sm font-bold text-slate-900 focus:border-[#14325C] focus:bg-white focus:outline-none disabled:opacity-50"
                />
              </div>
            ))}
          </div>

          {errorMsg && (
            <p
              role="alert"
              className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-medium text-rose-700 break-keep"
            >
              {errorMsg}
            </p>
          )}

          {/* 하단 액션 바 */}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3.5">
            <p className="text-[11px] text-slate-500 break-keep">
              설정된 시각 이후 전자칠판 폴링 시 하루 1회 자동 실행되며, 감사로그에 이력이 기록됩니다.
            </p>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={disabled || saving}
                onClick={handleResetDefaults}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-45 transition-colors cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                기본값 복원
              </button>
              <button
                type="submit"
                disabled={disabled || saving}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#14325C] px-4 py-2 text-xs sm:text-sm font-bold text-white hover:bg-[#1B4278] disabled:opacity-45 transition-colors cursor-pointer whitespace-nowrap"
              >
                {saving ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    저장 중...
                  </>
                ) : (
                  <>
                    <Save className="h-4 w-4" />
                    스케줄 저장하기
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </form>
    </section>
  );
};
