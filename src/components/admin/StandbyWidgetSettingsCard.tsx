import React, { useEffect, useState } from 'react';
import {
  CloudSun,
  LayoutGrid,
  Loader2,
  Monitor,
  RotateCcw,
  Save,
  Utensils,
} from 'lucide-react';
import {
  DEFAULT_STANDBY_WIDGETS,
  getStoredGasUrl,
  sanitizeStandbyWidgetSettings,
} from '../../constants/config';
import type { StandbyWidgetSettings, SystemSettings } from '../../types';
import { StandbyWidgetEditorForm } from '../common/StandbyWidgetEditorForm';

interface StandbyWidgetSettingsCardProps {
  settings: SystemSettings;
  disabled: boolean;
  onSave: (standbyWidgets: StandbyWidgetSettings) => Promise<void>;
  onToggleWakeLock: (nextAwake: boolean) => Promise<void>;
}

function mergeSettingsWithNeisKeys(settings: SystemSettings): StandbyWidgetSettings {
  const sanitized = sanitizeStandbyWidgetSettings(settings.standbyWidgets);
  return {
    ...sanitized,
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
  };
}

export const StandbyWidgetSettingsCard: React.FC<StandbyWidgetSettingsCardProps> = ({
  settings,
  disabled,
  onSave,
  onToggleWakeLock,
}) => {
  const [draft, setDraft] = useState<StandbyWidgetSettings>(() =>
    mergeSettingsWithNeisKeys(settings),
  );
  const [isDirty, setIsDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [wakeLockBusy, setWakeLockBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (isDirty || saving) return;
    setDraft(mergeSettingsWithNeisKeys(settings));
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

  const currentSummary = mergeSettingsWithNeisKeys(settings);
  const neisStatusLabel =
    currentSummary.meal.officeCode && currentSummary.meal.schoolCode
      ? `${currentSummary.meal.schoolName || currentSummary.meal.schoolCode} (${currentSummary.meal.officeCode}/${currentSummary.meal.schoolCode})`
      : 'NEIS 학교 미연동';

  return (
    <div className="space-y-6">
      {/* 카드 1: 대기화면 위젯 설정 (현재 날씨 ON/OFF · NEIS 급식 ON/OFF · 전 교실 Wake Lock ON/OFF) */}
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
                  교실 전자칠판 대기화면에 표시되는 날씨·급식 위젯과 전 교실 화면 꺼짐 방지(Wake Lock)를 제어합니다.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold shrink-0">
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
                  keepScreenAwake
                    ? 'border-amber-200 bg-amber-50 text-amber-800'
                    : 'border-slate-200 bg-slate-50 text-slate-500'
                }`}
              >
                Wake Lock {keepScreenAwake ? 'ON' : 'OFF'}
              </span>
            </div>
          </div>

          {/* 핵심 토글 4종 */}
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

            {/* 3. 현재 날씨 ON/OFF */}
            <div
              className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 transition-colors ${
                draft.weather.enabled
                  ? 'border-sky-200 bg-sky-50/60'
                  : 'border-slate-200 bg-white'
              }`}
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <CloudSun
                    className={`h-4 w-4 shrink-0 ${
                      draft.weather.enabled ? 'text-sky-600' : 'text-slate-400'
                    }`}
                  />
                  <span className="text-xs sm:text-sm font-bold text-slate-900">
                    현재 날씨 · 미세먼지 위젯
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] text-slate-500 break-keep">
                  현재 지역({draft.weather.locationName})의 실시간 기온과 미세먼지를 표시합니다.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={draft.weather.enabled}
                aria-label="현재 날씨 위젯 표시 전환"
                disabled={disabled || saving}
                onClick={() =>
                  handleDraftChange({
                    ...draft,
                    weather: { ...draft.weather, enabled: !draft.weather.enabled },
                  })
                }
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer disabled:opacity-50 ${
                  draft.weather.enabled ? 'bg-sky-600' : 'bg-slate-300'
                }`}
              >
                <span
                  className={`inline-block h-4.5 w-4.5 transform rounded-full bg-white shadow transition-transform ${
                    draft.weather.enabled ? 'translate-x-5.5' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>

            {/* 4. NEIS 학교 급식 ON/OFF */}
            <div
              className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 transition-colors ${
                draft.meal.enabled
                  ? 'border-emerald-200 bg-emerald-50/60'
                  : 'border-slate-200 bg-white'
              }`}
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <Utensils
                    className={`h-4 w-4 shrink-0 ${
                      draft.meal.enabled ? 'text-emerald-600' : 'text-slate-400'
                    }`}
                  />
                  <span className="text-xs sm:text-sm font-bold text-slate-900">
                    NEIS 학교 급식 위젯
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] text-slate-500 break-keep">
                  교실 대기화면 우측에 오늘의 중식·석식 식단표를 자동 표시합니다.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={draft.meal.enabled}
                aria-label="NEIS 학교 급식 위젯 표시 전환"
                disabled={disabled || saving}
                onClick={() =>
                  handleDraftChange({
                    ...draft,
                    meal: { ...draft.meal, enabled: !draft.meal.enabled },
                  })
                }
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer disabled:opacity-50 ${
                  draft.meal.enabled ? 'bg-emerald-600' : 'bg-slate-300'
                }`}
              >
                <span
                  className={`inline-block h-4.5 w-4.5 transform rounded-full bg-white shadow transition-transform ${
                    draft.meal.enabled ? 'translate-x-5.5' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>
          </div>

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

      {/* 카드 2: NEIS 학교 급식 연동 설정 */}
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
