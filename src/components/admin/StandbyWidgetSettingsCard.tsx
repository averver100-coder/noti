import React, { useEffect, useState } from 'react';
import { ChevronDown, ChevronUp, LayoutGrid, Loader2, RotateCcw, Save, Utensils } from 'lucide-react';
import {
  DEFAULT_STANDBY_WIDGETS,
  getStoredGasUrl,
  sanitizeStandbyWidgetSettings,
} from '../../constants/config';
import type { StandbyWidgetSettings, SystemSettings } from '../../types';
import { StandbyWidgetEditorForm, type WidgetEditorTab } from '../common/StandbyWidgetEditorForm';

interface StandbyWidgetSettingsCardProps {
  settings: SystemSettings;
  disabled: boolean;
  onSave: (standbyWidgets: StandbyWidgetSettings) => Promise<void>;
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
}) => {
  const [expanded, setExpanded] = useState(false);
  const [activeTab, setActiveTab] = useState<WidgetEditorTab>('weather');
  const [draft, setDraft] = useState<StandbyWidgetSettings>(() => mergeSettingsWithNeisKeys(settings));
  const [isDirty, setIsDirty] = useState(false);
  const [saving, setSaving] = useState(false);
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
      throw new Error(
        '위젯 설정 용량이 Google 시트 저장 한도(45KB)를 초과했습니다.',
      );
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

  const currentSummary = mergeSettingsWithNeisKeys(settings);
  const summaryParts: string[] = [];
  if (!currentSummary.enabled) {
    summaryParts.push('대기 위젯 숨김');
  } else {
    if (currentSummary.weather.enabled) {
      summaryParts.push(`현재 날씨(${currentSummary.weather.locationName})`);
    }
    if (currentSummary.meal.enabled) {
      const mealCodeLabel =
        currentSummary.meal.officeCode && currentSummary.meal.schoolCode
          ? `${currentSummary.meal.officeCode}/${currentSummary.meal.schoolCode}`
          : '';
      if (currentSummary.meal.schoolName) {
        summaryParts.push(
          `학교 급식(${currentSummary.meal.schoolName}${mealCodeLabel ? ` · ${mealCodeLabel}` : ''})`,
        );
      } else if (mealCodeLabel) {
        summaryParts.push(`학교 급식(${mealCodeLabel})`);
      } else {
        summaryParts.push('학교 급식(NEIS 미연동)');
      }
    }
  }

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#14325C] text-sky-300">
            <LayoutGrid className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <h2 className="font-display text-sm sm:text-base font-bold text-slate-900">
              전 교실 대기 화면 위젯 및 NEIS 급식 연동 설정
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 break-keep">
              {summaryParts.length > 0 ? summaryParts.join(' · ') : '표시 중인 위젯 없음'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              setActiveTab('meal');
              setExpanded(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-700 hover:bg-emerald-100 transition-colors whitespace-nowrap cursor-pointer"
          >
            <Utensils className="h-3.5 w-3.5" />
            NEIS 급식 연동
          </button>

          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-bold text-slate-700 hover:border-[#14325C] hover:text-[#14325C] transition-colors whitespace-nowrap cursor-pointer"
          >
            {expanded ? (
              <>
                설정 접기
                <ChevronUp className="h-4 w-4" />
              </>
            ) : (
              <>
                위젯 구성 편집
                <ChevronDown className="h-4 w-4" />
              </>
            )}
          </button>
        </div>
      </div>

      {expanded && (
        <form onSubmit={(e) => void handleSubmit(e)} className="mt-4 border-t border-slate-100 pt-4 space-y-4">
          <StandbyWidgetEditorForm
            value={draft}
            onChange={handleDraftChange}
            gasUrl={getStoredGasUrl()}
            activeTab={activeTab}
            onTabChange={setActiveTab}
            onSaveAndTestNeis={handleSaveAndTestNeis}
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
                    전 교실 위젯 저장하기
                  </>
                )}
              </button>
            </div>
          </div>
        </form>
      )}
    </section>
  );
};
