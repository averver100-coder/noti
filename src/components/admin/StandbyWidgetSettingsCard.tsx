import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  CalendarDays,
  Check,
  CheckCircle2,
  CloudSun,
  FlaskConical,
  GripVertical,
  Info,
  LayoutGrid,
  Link2,
  Loader2,
  Monitor,
  Palette,
  RotateCcw,
  Save,
  Utensils,
} from 'lucide-react';
import {
  DEFAULT_STANDBY_WIDGETS,
  DEFAULT_TTIME_API_URL,
  getStoredGasUrl,
  parseWidgetOrder,
  sanitizeStandbyWidgetSettings,
  serializeWidgetOrder,
} from '../../constants/config';
import {
  STANDBY_THEMES,
  STANDBY_THEME_LIST,
  getDailyAutoStandbyTheme,
  parseStandbyTheme,
} from '../../constants/standbyThemes';
import {
  type TimetablePeriodItem,
  fetchTtimeTimetable,
  formatTeacherHonorific,
} from '../../services/widgetData';
import type {
  StandbyThemeId,
  StandbyWidgetKey,
  StandbyWidgetSettings,
  SystemSettings,
} from '../../types';
import { StandbyWidgetEditorForm } from '../common/StandbyWidgetEditorForm';

interface StandbyWidgetSettingsCardProps {
  settings: SystemSettings;
  disabled: boolean;
  onSave: (standbyWidgets: StandbyWidgetSettings) => Promise<void>;
  onToggleWakeLock: (nextAwake: boolean) => Promise<void>;
}

interface TtimeTestResultState {
  status: 'success' | 'empty_day' | 'error';
  requestUrl: string;
  dayLabel: string;
  message: string;
  periods: TimetablePeriodItem[];
}

function mergeSettingsWithSystemKeys(settings: SystemSettings): StandbyWidgetSettings {
  const sanitized = sanitizeStandbyWidgetSettings(settings.standbyWidgets);
  const resolvedOrder = parseWidgetOrder(settings.widgetOrder ?? sanitized.order);
  const resolvedSelectedTheme = parseStandbyTheme(
    settings.selectedTheme ?? sanitized.selectedTheme ?? sanitized.theme ?? settings.standbyTheme,
  );
  const resolvedAutoTheme =
    settings.autoThemeEnabled !== undefined
      ? Boolean(settings.autoThemeEnabled)
      : settings.themeMode === 'auto'
        ? true
        : Boolean(sanitized.autoThemeEnabled);
  return {
    ...sanitized,
    order: resolvedOrder,
    theme: resolvedSelectedTheme,
    selectedTheme: resolvedSelectedTheme,
    autoThemeEnabled: resolvedAutoTheme,
    weather: {
      ...sanitized.weather,
      enabled:
        settings.widgetWeatherEnabled !== undefined
          ? Boolean(settings.widgetWeatherEnabled)
          : sanitized.weather.enabled,
    },
    meal: {
      ...sanitized.meal,
      enabled:
        settings.widgetMealEnabled !== undefined
          ? Boolean(settings.widgetMealEnabled)
          : sanitized.meal.enabled,
      schoolName: sanitized.meal.schoolName || (settings.neisSchoolName || '').trim(),
      officeCode: sanitized.meal.officeCode || (settings.neisOfficeCode || '').trim().toUpperCase(),
      schoolCode: sanitized.meal.schoolCode || (settings.neisSchoolCode || '').trim(),
      neisApiKey: sanitized.meal.neisApiKey || (settings.neisApiKey || '').trim(),
    },
    timetable: {
      enabled:
        settings.timetableEnabled !== undefined
          ? Boolean(settings.timetableEnabled)
          : sanitized.timetable.enabled,
      apiUrl:
        (settings.ttimeApiUrl || '').trim() ||
        sanitized.timetable.apiUrl ||
        DEFAULT_TTIME_API_URL,
    },
  };
}

const ORDER_RANK_BADGES = ['1순위 · 왼쪽', '2순위 · 가운데', '3순위 · 오른쪽'] as const;

const WIDGET_PREVIEW_NAMES: Record<StandbyWidgetKey, string> = {
  weather: '현재 날씨',
  meal: '학교 급식',
  timetable: '오늘의 시간표',
};

export const StandbyWidgetSettingsCard: React.FC<StandbyWidgetSettingsCardProps> = ({
  settings,
  disabled,
  onSave,
  onToggleWakeLock,
}) => {
  const [draft, setDraft] = useState<StandbyWidgetSettings>(() =>
    mergeSettingsWithSystemKeys(settings),
  );
  const [isDirty, setIsDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [wakeLockBusy, setWakeLockBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [draggingKey, setDraggingKey] = useState<StandbyWidgetKey | null>(null);
  const [dragOverKey, setDragOverKey] = useState<StandbyWidgetKey | null>(null);

  // 쌤타임(ttime.srider.kr) 1-1 시간표 테스트 상태
  const [ttimeTesting, setTtimeTesting] = useState(false);
  const [ttimeTestResult, setTtimeTestResult] = useState<TtimeTestResultState | null>(null);

  useEffect(() => {
    if (isDirty || saving) return;
    setDraft(mergeSettingsWithSystemKeys(settings));
  }, [settings, isDirty, saving]);

  const handleDraftChange = (next: StandbyWidgetSettings) => {
    setDraft(next);
    setIsDirty(true);
    setErrorMsg('');
  };

  const handleReset = () => {
    if (disabled || saving) return;
    setDraft(sanitizeStandbyWidgetSettings(DEFAULT_STANDBY_WIDGETS));
    setIsDirty(true);
    setErrorMsg('');
    setTtimeTestResult(null);
  };

  const persistSettings = async (target: StandbyWidgetSettings) => {
    const cleaned = sanitizeStandbyWidgetSettings(target);
    const serializedLen = JSON.stringify(cleaned).length;
    if (serializedLen > 45000) {
      throw new Error('위젯 설정 용량이 Google 시트 저장 한도(45KB)를 초과했습니다.');
    }
    await onSave(cleaned);
    setDraft(cleaned);
    setIsDirty(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (disabled || saving) return;

    setSaving(true);
    setErrorMsg('');
    try {
      await persistSettings(draft);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '위젯 설정 저장에 실패했습니다.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveAndTestNeis = async (nextSettings: StandbyWidgetSettings) => {
    if (disabled) {
      throw new Error('먼저 Google Apps Script 서버 URL을 연결해 주세요.');
    }
    setSaving(true);
    setErrorMsg('');
    try {
      await persistSettings(nextSettings);
    } finally {
      setSaving(false);
    }
  };

  const handleSaveAndTestTtime = async () => {
    if (disabled || saving || ttimeTesting) return;

    const cleanApiUrl = draft.timetable.apiUrl.trim() || DEFAULT_TTIME_API_URL;
    if (!/^https?:\/\//i.test(cleanApiUrl)) {
      setTtimeTestResult({
        status: 'error',
        requestUrl: cleanApiUrl,
        dayLabel: '',
        message: '올바른 HTTP/HTTPS 형식의 쌤타임 API URL을 입력해 주세요.',
        periods: [],
      });
      return;
    }

    const nextSettings: StandbyWidgetSettings = {
      ...draft,
      enabled: true,
      timetable: {
        ...draft.timetable,
        enabled: true,
        apiUrl: cleanApiUrl,
      },
    };
    setDraft(nextSettings);
    setTtimeTesting(true);
    setTtimeTestResult(null);
    setErrorMsg('');

    try {
      setSaving(true);
      await persistSettings(nextSettings);
      setSaving(false);

      const res = await fetchTtimeTimetable(cleanApiUrl, '1-1');

      if (res.periods.length > 0) {
        setTtimeTestResult({
          status: 'success',
          requestUrl: res.requestUrl,
          dayLabel: res.dayLabel,
          message: `시트 저장 및 1학년 1반 ${res.dayLabel} 시간표(${res.periods.length}교시) 정상 수신을 확인했습니다.`,
          periods: res.periods,
        });
      } else if (res.isWeekend && res.previewPeriods && res.previewPeriods.length > 0) {
        setTtimeTestResult({
          status: 'success',
          requestUrl: res.requestUrl,
          dayLabel: res.previewDayLabel || '정규 시간표',
          message: `시트 저장 및 쌤타임 API 연결 정상 확인! 오늘(${res.dayLabel})은 주말이므로 아래에 ${res.previewDayLabel || '평일'} 1-1 시간표(${res.previewPeriods.length}교시)를 미리보기로 표시합니다.`,
          periods: res.previewPeriods,
        });
      } else if (res.isWeekend) {
        setTtimeTestResult({
          status: 'empty_day',
          requestUrl: res.requestUrl,
          dayLabel: res.dayLabel,
          message: `시트 저장 및 쌤타임 API 정상 응답 확인! 오늘(${res.dayLabel})은 주말로 등록된 정규 수업이 없습니다.`,
          periods: [],
        });
      } else {
        setTtimeTestResult({
          status: 'empty_day',
          requestUrl: res.requestUrl,
          dayLabel: res.dayLabel,
          message: `시트 저장 및 쌤타임 API 응답 확인 완료! 오늘(${res.dayLabel}) 1-1 학급에 등록된 정규 수업 시간표가 비어 있습니다.`,
          periods: [],
        });
      }
    } catch (err) {
      setTtimeTestResult({
        status: 'error',
        requestUrl: `${cleanApiUrl}?classId=1-1`,
        dayLabel: '',
        message:
          err instanceof Error
            ? err.message
            : '쌤타임 API 저장 또는 1-1 시간표 조회 중 오류가 발생했습니다.',
        periods: [],
      });
    } finally {
      setSaving(false);
      setTtimeTesting(false);
    }
  };

  const keepScreenAwake = settings.keepScreenAwake !== false;

  const handleToggleWakeLockSwitch = async () => {
    if (disabled || wakeLockBusy) return;
    setWakeLockBusy(true);
    setErrorMsg('');
    try {
      await onToggleWakeLock(!keepScreenAwake);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : '화면 꺼짐 방지 설정 저장에 실패했습니다.',
      );
    } finally {
      setWakeLockBusy(false);
    }
  };

  const currentSummary = mergeSettingsWithSystemKeys(settings);
  const neisStatusLabel =
    currentSummary.meal.officeCode && currentSummary.meal.schoolCode
      ? `${currentSummary.meal.schoolName || currentSummary.meal.schoolCode} (${currentSummary.meal.officeCode}/${currentSummary.meal.schoolCode})`
      : 'NEIS 학교 미연동';

  const ttimeStatusLabel =
    currentSummary.timetable.enabled && currentSummary.timetable.apiUrl
      ? '연동 활성 (ttime)'
      : '위젯 비활성';

  return (
    <div className="space-y-6">
      {/* 카드 1: 대기화면 위젯 설정 (현재 날씨 · NEIS 급식 · 학급 시간표 · 전 교실 Wake Lock) */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs">
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#14325C] text-sky-300 shadow-xs">
                <LayoutGrid className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <h2 className="font-display text-base font-bold text-slate-900">
                  대기화면 위젯 설정
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 break-keep">
                  교실 전자칠판 대기화면에 표시되는 날씨·급식·학급 시간표 위젯과 전 교실 화면 꺼짐 방지(Wake Lock)를 제어합니다.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 text-xs font-semibold shrink-0">
              <span
                className={`rounded-lg border px-2.5 py-1 ${
                  draft.weather.enabled && draft.enabled
                    ? 'border-sky-200 bg-sky-50 text-sky-700'
                    : 'border-slate-200 bg-slate-50 text-slate-500'
                }`}
              >
                날씨 {draft.weather.enabled && draft.enabled ? 'ON' : 'OFF'}
              </span>
              <span
                className={`rounded-lg border px-2.5 py-1 ${
                  draft.meal.enabled && draft.enabled
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                    : 'border-slate-200 bg-slate-50 text-slate-500'
                }`}
              >
                급식 {draft.meal.enabled && draft.enabled ? 'ON' : 'OFF'}
              </span>
              <span
                className={`rounded-lg border px-2.5 py-1 ${
                  draft.timetable.enabled && draft.enabled
                    ? 'border-indigo-200 bg-indigo-50 text-indigo-700'
                    : 'border-slate-200 bg-slate-50 text-slate-500'
                }`}
              >
                시간표 {draft.timetable.enabled && draft.enabled ? 'ON' : 'OFF'}
              </span>
              <span
                className={`rounded-lg border px-2.5 py-1 ${
                  keepScreenAwake
                    ? 'border-amber-200 bg-amber-50 text-amber-800'
                    : 'border-slate-200 bg-slate-50 text-slate-500'
                }`}
              >
                Wake Lock {keepScreenAwake ? 'ON' : 'OFF'}
              </span>
            </div>
          </div>

          {/* 상단 공통 제어 2종 */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {/* 1. 중앙 위젯 영역 전체 표시 */}
            <div
              className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 transition-colors ${
                draft.enabled
                  ? 'border-slate-200 bg-slate-50/70'
                  : 'border-slate-200 bg-white'
              }`}
            >
              <div className="min-w-0">
                <p className="text-xs sm:text-sm font-bold text-slate-900">
                  중앙 위젯 영역 전체 표시
                </p>
                <p className="mt-0.5 text-[11px] text-slate-500 break-keep">
                  끄면 대기 화면 중앙에 시계와 날짜만 크게 표시됩니다.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={draft.enabled}
                aria-label="대기 화면 중앙 위젯 영역 표시 전환"
                disabled={disabled || saving}
                onClick={() => handleDraftChange({ ...draft, enabled: !draft.enabled })}
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer disabled:opacity-50 ${
                  draft.enabled ? 'bg-[#14325C]' : 'bg-slate-300'
                }`}
              >
                <span
                  className={`inline-block h-4.5 w-4.5 transform rounded-full bg-white shadow transition-transform ${
                    draft.enabled ? 'translate-x-5.5' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>

            {/* 2. 전 교실 화면 꺼짐 방지 (Wake Lock) */}
            <div
              className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 transition-colors ${
                keepScreenAwake
                  ? 'border-amber-200 bg-amber-50/60'
                  : 'border-slate-200 bg-white'
              }`}
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <Monitor
                    className={`h-4 w-4 shrink-0 ${
                      keepScreenAwake ? 'text-amber-600' : 'text-slate-400'
                    }`}
                  />
                  <span className="text-xs sm:text-sm font-bold text-slate-900">
                    전 교실 화면 꺼짐 방지 (Wake Lock)
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] text-slate-500 break-keep">
                  켜면 교실 전자칠판 및 교탁 PC 화면이 절전 모드로 꺼지지 않도록 유지합니다. (즉시 저장)
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={keepScreenAwake}
                aria-label="전 교실 화면 꺼짐 방지 일괄 제어 전환"
                disabled={disabled || wakeLockBusy}
                onClick={() => void handleToggleWakeLockSwitch()}
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer disabled:opacity-50 ${
                  keepScreenAwake ? 'bg-amber-500' : 'bg-slate-300'
                }`}
              >
                <span
                  className={`inline-block h-4.5 w-4.5 transform rounded-full bg-white shadow transition-transform ${
                    keepScreenAwake ? 'translate-x-5.5' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>
          </div>

          {/* 대기화면 위젯 순서 및 ON/OFF 관리 리스트 */}
          {(() => {
            const currentOrder = parseWidgetOrder(draft.order);
            const moveWidgetOrder = (fromIdx: number, toIdx: number) => {
              if (disabled || saving) return;
              if (fromIdx === toIdx || toIdx < 0 || toIdx >= currentOrder.length) return;
              const nextOrder = [...currentOrder];
              const [moved] = nextOrder.splice(fromIdx, 1);
              nextOrder.splice(toIdx, 0, moved);
              handleDraftChange({
                ...draft,
                order: nextOrder,
              });
            };

            const getWidgetMeta = (key: StandbyWidgetKey) => {
              if (key === 'weather') {
                return {
                  title: `현재 날씨 (${draft.weather.enabled ? 'ON' : 'OFF'})`,
                  desc: `지역(${draft.weather.locationName}) 실시간 기온·미세먼지`,
                  enabled: draft.weather.enabled,
                  activeBoxClass: 'border-sky-200 bg-sky-50/55',
                  badgeClass: 'border-sky-200 bg-sky-100/80 text-sky-800',
                  switchActiveClass: 'bg-sky-600',
                  icon: (
                    <CloudSun
                      className={`h-4 w-4 shrink-0 ${
                        draft.weather.enabled ? 'text-sky-600' : 'text-slate-400'
                      }`}
                    />
                  ),
                  ariaLabel: '현재 날씨 위젯 표시 전환',
                  onToggle: () =>
                    handleDraftChange({
                      ...draft,
                      weather: { ...draft.weather, enabled: !draft.weather.enabled },
                    }),
                };
              }
              if (key === 'meal') {
                return {
                  title: `NEIS 학교 급식 (${draft.meal.enabled ? 'ON' : 'OFF'})`,
                  desc: '오늘의 중식·석식 식단표 자동 표시',
                  enabled: draft.meal.enabled,
                  activeBoxClass: 'border-emerald-200 bg-emerald-50/55',
                  badgeClass: 'border-emerald-200 bg-emerald-100/80 text-emerald-800',
                  switchActiveClass: 'bg-emerald-600',
                  icon: (
                    <Utensils
                      className={`h-4 w-4 shrink-0 ${
                        draft.meal.enabled ? 'text-emerald-600' : 'text-slate-400'
                      }`}
                    />
                  ),
                  ariaLabel: 'NEIS 학교 급식 위젯 표시 전환',
                  onToggle: () =>
                    handleDraftChange({
                      ...draft,
                      meal: { ...draft.meal, enabled: !draft.meal.enabled },
                    }),
                };
              }
              return {
                title: `학급 시간표 (${draft.timetable.enabled ? 'ON' : 'OFF'})`,
                desc: '쌤타임 연동 · 학급별 오늘의 1~7교시',
                enabled: draft.timetable.enabled,
                activeBoxClass: 'border-indigo-200 bg-indigo-50/55',
                badgeClass: 'border-indigo-200 bg-indigo-100/80 text-indigo-800',
                switchActiveClass: 'bg-indigo-600',
                icon: (
                  <CalendarDays
                    className={`h-4 w-4 shrink-0 ${
                      draft.timetable.enabled ? 'text-indigo-600' : 'text-slate-400'
                    }`}
                  />
                ),
                ariaLabel: '학급 시간표 위젯 표시 전환',
                onToggle: () =>
                  handleDraftChange({
                    ...draft,
                    timetable: { ...draft.timetable, enabled: !draft.timetable.enabled },
                  }),
              };
            };

            return (
              <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs sm:text-sm font-bold text-slate-900">
                      정보 카드 표시 순서 (좌 → 중 → 우) 및 활성화 설정
                    </h3>
                    <p className="mt-0.5 text-[11px] text-slate-500 break-keep">
                      항목을 드래그하거나 <span className="font-semibold">위로/아래로</span> 버튼으로 대기화면 좌측부터 배치될 카드 순서를 정할 수 있습니다.
                    </p>
                  </div>
                </div>

                <ul className="space-y-2.5">
                  {currentOrder.map((key, idx) => {
                    const meta = getWidgetMeta(key);
                    const isDragging = draggingKey === key;
                    const isDragTarget = dragOverKey === key && draggingKey !== key;

                    return (
                      <li
                        key={key}
                        draggable={!disabled && !saving}
                        onDragStart={(e) => {
                          if (disabled || saving) return;
                          setDraggingKey(key);
                          e.dataTransfer.effectAllowed = 'move';
                          e.dataTransfer.setData('text/plain', key);
                        }}
                        onDragOver={(e) => {
                          if (disabled || saving) return;
                          e.preventDefault();
                          e.dataTransfer.dropEffect = 'move';
                          if (dragOverKey !== key) setDragOverKey(key);
                        }}
                        onDragLeave={() => {
                          if (dragOverKey === key) setDragOverKey(null);
                        }}
                        onDrop={(e) => {
                          if (disabled || saving) return;
                          e.preventDefault();
                          const rawSrc = (draggingKey || e.dataTransfer.getData('text/plain')) as StandbyWidgetKey;
                          const fromIdx = currentOrder.indexOf(rawSrc);
                          if (fromIdx !== -1 && fromIdx !== idx) {
                            moveWidgetOrder(fromIdx, idx);
                          }
                          setDraggingKey(null);
                          setDragOverKey(null);
                        }}
                        onDragEnd={() => {
                          setDraggingKey(null);
                          setDragOverKey(null);
                        }}
                        className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border px-3.5 py-3 transition-all ${
                          isDragTarget
                            ? 'border-dashed border-[#14325C] bg-sky-50/70 ring-2 ring-[#14325C]/20'
                            : meta.enabled
                              ? meta.activeBoxClass
                              : 'border-slate-200 bg-white'
                        } ${isDragging ? 'opacity-50' : 'opacity-100'}`}
                      >
                        {/* 좌측: 드래그 핸들 + 순번 배지 + 위젯 이름/설명 */}
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            title="드래그하여 순서 변경"
                            aria-hidden="true"
                            className={`text-slate-400 shrink-0 ${
                              disabled || saving ? 'cursor-not-allowed opacity-50' : 'cursor-grab active:cursor-grabbing hover:text-slate-600'
                            }`}
                          >
                            <GripVertical className="h-4 w-4" />
                          </span>

                          <span
                            className={`inline-flex items-center rounded-lg border px-2.5 py-1 text-[11px] font-bold whitespace-nowrap shrink-0 ${
                              meta.enabled
                                ? meta.badgeClass
                                : 'border-slate-200 bg-slate-100 text-slate-600'
                            }`}
                          >
                            {ORDER_RANK_BADGES[idx]}
                          </span>

                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 min-w-0">
                              {meta.icon}
                              <span className="truncate text-xs sm:text-sm font-bold text-slate-900">
                                {meta.title}
                              </span>
                            </div>
                            <p className="mt-0.5 truncate text-[11px] text-slate-500">
                              {meta.desc}
                            </p>
                          </div>
                        </div>

                        {/* 우측: 위로/아래로 이동 버튼 + ON/OFF 스위치 */}
                        <div className="flex items-center justify-end gap-2 shrink-0">
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              disabled={disabled || saving || idx === 0}
                              onClick={() => moveWidgetOrder(idx, idx - 1)}
                              title="위로(앞으로) 이동"
                              className="inline-flex items-center rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:border-slate-300 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap transition-colors"
                            >
                              ▲ 위로(앞으로)
                            </button>
                            <button
                              type="button"
                              disabled={disabled || saving || idx === currentOrder.length - 1}
                              onClick={() => moveWidgetOrder(idx, idx + 1)}
                              title="아래로(뒤로) 이동"
                              className="inline-flex items-center rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:border-slate-300 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap transition-colors"
                            >
                              ▼ 아래로(뒤로)
                            </button>
                          </div>

                          <span className="h-5 w-px bg-slate-200 shrink-0" aria-hidden="true" />

                          <button
                            type="button"
                            role="switch"
                            aria-checked={meta.enabled}
                            aria-label={meta.ariaLabel}
                            disabled={disabled || saving}
                            onClick={meta.onToggle}
                            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer disabled:opacity-50 ${
                              meta.enabled ? meta.switchActiveClass : 'bg-slate-300'
                            }`}
                          >
                            <span
                              className={`inline-block h-4.5 w-4.5 transform rounded-full bg-white shadow transition-transform ${
                                meta.enabled ? 'translate-x-5.5' : 'translate-x-1'
                              }`}
                            />
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>

                {/* 하단: 설정된 순서 미리보기 */}
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs">
                  <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                    <span className="font-bold text-slate-600 whitespace-nowrap mr-1">
                      설정 순서 미리보기:
                    </span>
                    {currentOrder.map((key, idx) => {
                      const isOn =
                        key === 'weather'
                          ? draft.weather.enabled
                          : key === 'meal'
                            ? draft.meal.enabled
                            : draft.timetable.enabled;
                      return (
                        <React.Fragment key={key}>
                          <span
                            className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-semibold whitespace-nowrap ${
                              isOn
                                ? 'bg-slate-100 text-slate-900'
                                : 'bg-slate-50 text-slate-400 line-through'
                            }`}
                          >
                            {idx + 1}. {WIDGET_PREVIEW_NAMES[key]}
                            {!isOn && <span className="no-underline text-[10px] text-slate-400">(OFF)</span>}
                          </span>
                          {idx < currentOrder.length - 1 && (
                            <ArrowRight className="h-3.5 w-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                          )}
                        </React.Fragment>
                      );
                    })}
                  </div>
                  <code className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-600 shrink-0">
                    widgetOrder: "{serializeWidgetOrder(currentOrder)}"
                  </code>
                </div>
              </div>
            );
          })()}

          {/* 대기화면 배경 테마 설정 */}
          {(() => {
            const selectedThemeId: StandbyThemeId = parseStandbyTheme(
              draft.selectedTheme ?? draft.theme,
            );
            const isAutoThemeEnabled = Boolean(draft.autoThemeEnabled);
            const todayAutoThemeId = getDailyAutoStandbyTheme();
            const todayAutoTheme = STANDBY_THEMES[todayAutoThemeId];
            const selectedThemeMeta = STANDBY_THEMES[selectedThemeId];

            return (
              <div className="rounded-2xl border border-slate-200 bg-slate-50/75 p-4 space-y-3.5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#14325C] text-white">
                      <Palette className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <h4 className="text-xs sm:text-sm font-bold text-slate-900">
                        대기화면 배경 테마 설정
                      </h4>
                      <p className="mt-0.5 text-[11px] text-slate-500 leading-relaxed break-keep">
                        학교 전체 전자칠판의 배경 테마를 일괄 지정하거나, 매일 자정 기준으로 5가지 테마를 자동 순환할 수 있습니다.
                      </p>
                    </div>
                  </div>
                  <span className="text-[11px] font-semibold text-slate-700 whitespace-nowrap shrink-0">
                    {isAutoThemeEnabled
                      ? `자동 순환 중 · 오늘: ${todayAutoTheme.name}`
                      : `고정 테마: ${selectedThemeMeta.name}`}
                  </span>
                </div>

                {/* 일일 테마 자동 변경 체크박스 옵션 */}
                <label
                  className={`flex items-start gap-3 rounded-xl border px-3.5 py-3 transition-colors ${
                    disabled || saving
                      ? 'cursor-not-allowed opacity-60 border-slate-200 bg-white'
                      : isAutoThemeEnabled
                        ? 'cursor-pointer border-[#14325C]/40 bg-[#14325C]/5'
                        : 'cursor-pointer border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={isAutoThemeEnabled}
                    disabled={disabled || saving}
                    onChange={(e) =>
                      handleDraftChange({
                        ...draft,
                        autoThemeEnabled: e.target.checked,
                      })
                    }
                    className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 accent-[#14325C] cursor-pointer disabled:cursor-not-allowed"
                  />
                  <div className="min-w-0 flex-1">
                    <span className="block text-xs sm:text-sm font-bold text-slate-900 break-keep">
                      일일 테마 자동 변경 (매일 자정 기준으로 5가지 테마가 하루씩 자동 순환됩니다)
                    </span>
                    <p className="mt-0.5 text-[11px] text-slate-500 leading-relaxed break-keep">
                      {isAutoThemeEnabled
                        ? `현재 자동 순환이 활성화되어 수동 테마 선택이 잠겨 있습니다. 오늘의 자동 적용 테마는 '${todayAutoTheme.name}'이며, 매일 00:00(한국시간)에 전 교실이 다음 테마로 자동 전환됩니다.`
                        : '체크 해제 상태에서는 아래에서 직접 선택한 1가지 테마가 전 교실 전자칠판에 고정 유지됩니다.'}
                    </p>
                  </div>
                </label>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
                  {STANDBY_THEME_LIST.map((option) => {
                    const isManuallySelected = !isAutoThemeEnabled && option.id === selectedThemeId;
                    const isTodayAutoTheme = isAutoThemeEnabled && option.id === todayAutoThemeId;
                    const isHighlighted = isManuallySelected || isTodayAutoTheme;
                    return (
                      <button
                        key={option.id}
                        type="button"
                        disabled={disabled || saving || isAutoThemeEnabled}
                        aria-pressed={isManuallySelected}
                        onClick={() =>
                          handleDraftChange({
                            ...draft,
                            theme: option.id,
                            selectedTheme: option.id,
                          })
                        }
                        className={`group flex flex-col justify-between rounded-xl border p-2.5 text-left transition-all ${
                          isAutoThemeEnabled
                            ? isTodayAutoTheme
                              ? 'border-emerald-500/70 bg-emerald-50/40 ring-1 ring-emerald-500/30 cursor-not-allowed'
                              : 'border-slate-200 bg-slate-100/70 opacity-55 cursor-not-allowed'
                            : isManuallySelected
                              ? 'border-[#14325C] bg-white ring-2 ring-[#14325C]/20 shadow-xs cursor-pointer'
                              : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/70 cursor-pointer disabled:opacity-50'
                        }`}
                      >
                        {/* 미니 전자칠판 스크린 미리보기 */}
                        <div
                          className={`relative mb-2.5 flex h-16 w-full flex-col justify-between overflow-hidden rounded-lg border p-2 ${option.preview.canvasClass} ${option.preview.borderClass}`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className={`h-1.5 w-8 rounded-xs ${option.preview.accentClass}`} />
                            {isHighlighted && (
                              <span
                                className={`flex h-4 w-4 items-center justify-center rounded-full ${
                                  isTodayAutoTheme
                                    ? 'bg-emerald-400 text-slate-950'
                                    : 'bg-white text-slate-900'
                                }`}
                              >
                                <Check className="h-2.5 w-2.5 stroke-[3]" />
                              </span>
                            )}
                          </div>
                          <div className="mx-auto h-2 w-10 rounded-xs bg-white/85" />
                          <div className="grid grid-cols-3 gap-1">
                            <span
                              className={`h-4 rounded-[3px] border ${option.preview.cardClass} ${option.preview.borderClass}`}
                            />
                            <span
                              className={`h-4 rounded-[3px] border ${option.preview.cardClass} ${option.preview.borderClass}`}
                            />
                            <span
                              className={`h-4 rounded-[3px] border ${option.preview.cardClass} ${option.preview.borderClass}`}
                            />
                          </div>
                        </div>

                        <div>
                          <div className="flex items-center justify-between gap-1">
                            <p className="text-xs font-bold text-slate-900">{option.name}</p>
                            {isTodayAutoTheme && (
                              <span className="text-[10px] font-bold text-emerald-700 whitespace-nowrap">
                                오늘 적용
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 text-[11px] text-slate-500 leading-snug break-keep">
                            {option.tagline}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })()}

          {/* 날씨 지역 설정 세부 폼 */}
          <StandbyWidgetEditorForm
            value={draft}
            onChange={handleDraftChange}
            gasUrl={getStoredGasUrl()}
            section="weather"
            hideMasterToggle
            hideWeatherToggle
            theme="light"
            disabled={disabled || saving}
          />

          {errorMsg && (
            <p
              role="alert"
              className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-medium text-rose-700 break-keep"
            >
              {errorMsg}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3.5">
            <p className="text-[11px] text-slate-500 break-keep">
              저장하면 전 교실 전자칠판 대기 화면에 다음 동기화(최대 20초 이내)부터 일괄 반영됩니다.
            </p>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={disabled || saving}
                onClick={handleReset}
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
                    대기화면 위젯 저장하기
                  </>
                )}
              </button>
            </div>
          </div>
        </form>
      </section>

      {/* 카드 2: 쌤타임(ttime.srider.kr) 시간표 API 연동 설정 */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs">
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-xs">
                <CalendarDays className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <h2 className="font-display text-base font-bold text-slate-900">
                  쌤타임(ttime.srider.kr) 시간표 API 연동
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 break-keep">
                  쌤타임 웹 API 기본 URL을 설정하면 각 교실 전자칠판이 본인 학급(<code className="font-mono">classId</code>)의 오늘 시간표를 자동 조회합니다.
                </p>
              </div>
            </div>

            <span
              className={`rounded-lg border px-3 py-1 text-xs font-bold whitespace-nowrap shrink-0 ${
                currentSummary.timetable.enabled
                  ? 'border-indigo-200 bg-indigo-50 text-indigo-700'
                  : 'border-slate-200 bg-slate-50 text-slate-500'
              }`}
            >
              {ttimeStatusLabel}
            </span>
          </div>

          <div className="space-y-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
            <div>
              <label
                htmlFor="ttime-api-url-input"
                className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-slate-700"
              >
                <Link2 className="h-3.5 w-3.5 text-indigo-600" />
                쌤타임 시간표 API 기본 URL (<code className="font-mono">ttimeApiUrl</code>)
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  id="ttime-api-url-input"
                  type="url"
                  value={draft.timetable.apiUrl}
                  disabled={disabled || saving || ttimeTesting}
                  onChange={(e) => {
                    handleDraftChange({
                      ...draft,
                      timetable: { ...draft.timetable, apiUrl: e.target.value },
                    });
                    setTtimeTestResult(null);
                  }}
                  placeholder={DEFAULT_TTIME_API_URL}
                  className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs sm:text-sm font-mono-tabular text-slate-900 placeholder:text-slate-400 focus:border-[#14325C] focus:outline-none disabled:opacity-50"
                />
                <button
                  type="button"
                  disabled={disabled || saving || ttimeTesting}
                  onClick={() => {
                    handleDraftChange({
                      ...draft,
                      timetable: { ...draft.timetable, apiUrl: DEFAULT_TTIME_API_URL },
                    });
                    setTtimeTestResult(null);
                  }}
                  className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  기본 URL 복원
                </button>
              </div>
              <p className="mt-1.5 text-[11px] text-slate-500 break-keep">
                교실 단말기는 고정된 호실 코드(예: <code className="font-mono">1-1</code>)를 붙여{' '}
                <code className="font-mono text-indigo-700">
                  {(draft.timetable.apiUrl.trim() || DEFAULT_TTIME_API_URL)}?classId=1-1
                </code>{' '}
                형식으로 직접 호출합니다.
              </p>
            </div>

            {/* 저장 및 1-1 시간표 테스트 박스 */}
            <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-bold text-indigo-950">
                    시트 반영 및 1학년 1반 시간표 실시간 검증
                  </p>
                  <p className="text-[11px] text-indigo-900/80 break-keep">
                    <code className="font-mono">timetableEnabled</code>와{' '}
                    <code className="font-mono">ttimeApiUrl</code>을 <code className="font-mono">시스템설정</code>에 저장하고 <code className="font-mono">classId=1-1</code> 응답을 즉시 테스트합니다.
                  </p>
                </div>

                <button
                  type="button"
                  disabled={disabled || saving || ttimeTesting}
                  onClick={() => void handleSaveAndTestTtime()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-indigo-500 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  {ttimeTesting ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      저장 및 1-1 조회 중...
                    </>
                  ) : (
                    <>
                      <FlaskConical className="h-3.5 w-3.5" />
                      연동 저장 및 1-1 시간표 테스트
                    </>
                  )}
                </button>
              </div>

              {ttimeTestResult && (
                <div
                  className={`rounded-lg border px-3 py-2.5 text-xs space-y-2 ${
                    ttimeTestResult.status === 'success'
                      ? 'border-indigo-300 bg-white text-indigo-950'
                      : ttimeTestResult.status === 'empty_day'
                        ? 'border-sky-200 bg-white text-sky-950'
                        : 'border-rose-200 bg-rose-50 text-rose-800'
                  }`}
                >
                  <div className="flex items-start gap-2">
                    {ttimeTestResult.status === 'success' ? (
                      <CheckCircle2 className="mt-0.5 h-4 w-4 text-emerald-500 shrink-0" />
                    ) : (
                      <Info
                        className={`mt-0.5 h-4 w-4 shrink-0 ${
                          ttimeTestResult.status === 'empty_day' ? 'text-sky-500' : 'text-rose-500'
                        }`}
                      />
                    )}
                    <div className="min-w-0">
                      <p className="font-mono-tabular text-[11px] text-slate-500 break-all">
                        {ttimeTestResult.requestUrl}
                      </p>
                      <p className="mt-0.5 font-semibold leading-relaxed break-keep">
                        {ttimeTestResult.message}
                      </p>
                    </div>
                  </div>

                  {ttimeTestResult.periods.length > 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-2 border-t border-slate-200/70">
                      {ttimeTestResult.periods.map((item) => {
                        const teacherLabel = formatTeacherHonorific(item.teacher);
                        return (
                          <div
                            key={item.period}
                            className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px]"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="font-mono-tabular font-bold text-indigo-700 shrink-0">
                                {item.period}교시
                              </span>
                              <span className="text-slate-300">|</span>
                              <span className="font-semibold text-slate-900 truncate">
                                {item.subject}
                              </span>
                            </div>
                            {teacherLabel && (
                              <span className="text-slate-500 shrink-0 whitespace-nowrap">
                                {teacherLabel}
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3.5">
            <p className="text-[11px] text-slate-500 break-keep">
              시간표 연동 정보는 Google Sheets <code className="font-mono">시스템설정</code>(<code className="font-mono">timetableEnabled</code>, <code className="font-mono">ttimeApiUrl</code>)에 저장됩니다.
            </p>

            <button
              type="submit"
              disabled={disabled || saving || ttimeTesting}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs sm:text-sm font-bold text-white hover:bg-indigo-500 disabled:opacity-45 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              {saving ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  저장 중...
                </>
              ) : (
                <>
                  <Save className="h-4 w-4" />
                  시간표 설정 저장하기
                </>
              )}
            </button>
          </div>
        </form>
      </section>

      {/* 카드 3: NEIS 학교 급식 연동 설정 */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs">
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-xs">
                <Utensils className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <h2 className="font-display text-base font-bold text-slate-900">
                  NEIS 학교 급식 연동 설정
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 break-keep">
                  학교명 검색, 교육청·표준학교코드, NEIS Open API 인증키를 설정하고 오늘 식단을 테스트합니다.
                </p>
              </div>
            </div>

            <span className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-700 whitespace-nowrap shrink-0">
              {neisStatusLabel}
            </span>
          </div>

          <StandbyWidgetEditorForm
            value={draft}
            onChange={handleDraftChange}
            gasUrl={getStoredGasUrl()}
            section="meal"
            hideMasterToggle
            hideMealToggle
            onSaveAndTestNeis={handleSaveAndTestNeis}
            theme="light"
            disabled={disabled || saving}
          />

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3.5">
            <p className="text-[11px] text-slate-500 break-keep">
              급식 정보는 Google Sheets <code className="font-mono">시스템설정</code>에 저장되어 모든 교실에 자동 배포됩니다.
            </p>

            <button
              type="submit"
              disabled={disabled || saving}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs sm:text-sm font-bold text-white hover:bg-emerald-500 disabled:opacity-45 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              {saving ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  저장 중...
                </>
              ) : (
                <>
                  <Save className="h-4 w-4" />
                  NEIS 급식 설정 저장하기
                </>
              )}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
};
