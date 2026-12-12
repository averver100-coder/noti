import React, { useState } from 'react';
import {
  CheckCircle2,
  CloudSun,
  FlaskConical,
  Info,
  Loader2,
  MapPin,
  Search,
  Utensils,
} from 'lucide-react';
import { KOREA_WEATHER_CITIES } from '../../constants/config';
import {
  KOREA_EDUCATION_OFFICES,
  type MealCourse,
  type NeisSchoolSearchResult,
  type WeatherLocationResult,
  getTodayKstYmd,
  searchSchoolsUnified,
  searchWeatherLocations,
  testNeisMealsUnified,
} from '../../services/widgetData';
import type { StandbyWidgetSettings } from '../../types';

export type WidgetEditorTab = 'weather' | 'meal';

interface StandbyWidgetEditorFormProps {
  value: StandbyWidgetSettings;
  onChange: (next: StandbyWidgetSettings) => void;
  gasUrl?: string;
  initialTab?: WidgetEditorTab;
  activeTab?: WidgetEditorTab;
  onTabChange?: (tab: WidgetEditorTab) => void;
  onSaveAndTestNeis?: (settings: StandbyWidgetSettings) => Promise<void>;
  theme?: 'dark' | 'light';
  disabled?: boolean;
  section?: 'all' | 'weather' | 'meal';
  hideMasterToggle?: boolean;
  hideWeatherToggle?: boolean;
  hideMealToggle?: boolean;
}

interface MealTestResultState {
  status: 'success' | 'empty_day' | 'error';
  dateLabel: string;
  schoolLabel: string;
  message: string;
  courses: MealCourse[];
}

export const StandbyWidgetEditorForm: React.FC<StandbyWidgetEditorFormProps> = ({
  value,
  onChange,
  gasUrl,
  initialTab = 'weather',
  activeTab: controlledTab,
  onTabChange,
  onSaveAndTestNeis,
  theme = 'dark',
  disabled = false,
  section = 'all',
  hideMasterToggle = false,
  hideWeatherToggle = false,
  hideMealToggle = false,
}) => {
  const [internalTab, setInternalTab] = useState<WidgetEditorTab>(initialTab);
  const activeTab =
    section === 'weather'
      ? 'weather'
      : section === 'meal'
        ? 'meal'
        : controlledTab ?? internalTab;
  const setActiveTab = (tab: WidgetEditorTab) => {
    setInternalTab(tab);
    onTabChange?.(tab);
  };

  // 날씨 지역 검색 상태
  const [locationQuery, setLocationQuery] = useState('');
  const [locationResults, setLocationResults] = useState<WeatherLocationResult[]>([]);
  const [locationSearching, setLocationSearching] = useState(false);
  const [locationError, setLocationError] = useState('');

  // 나이스 학교 검색 상태
  const [schoolQuery, setSchoolQuery] = useState(value.meal.schoolName || '');
  const [schoolResults, setSchoolResults] = useState<NeisSchoolSearchResult[]>([]);
  const [schoolSearching, setSchoolSearching] = useState(false);
  const [schoolError, setSchoolError] = useState('');

  // NEIS 급식 저장 및 오늘 식단 테스트 상태
  const [mealTesting, setMealTesting] = useState(false);
  const [mealTestResult, setMealTestResult] = useState<MealTestResultState | null>(null);

  const isDark = theme === 'dark';

  const surfaceCls = isDark
    ? 'border-slate-800 bg-slate-950/70 text-slate-100'
    : 'border-slate-200 bg-slate-50/70 text-slate-900';

  const inputCls = isDark
    ? 'w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs sm:text-sm text-white placeholder:text-slate-500 focus:border-sky-500 focus:outline-none disabled:opacity-50'
    : 'w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#14325C] focus:outline-none disabled:opacity-50';

  const labelCls = isDark
    ? 'mb-1 block text-xs font-semibold text-slate-300'
    : 'mb-1 block text-xs font-semibold text-slate-700';

  const subTextCls = isDark ? 'text-slate-400' : 'text-slate-500';

  const handleLocationSearch = async () => {
    const clean = locationQuery.trim();
    if (!clean || locationSearching) return;
    setLocationSearching(true);
    setLocationError('');
    try {
      const results = await searchWeatherLocations(clean);
      setLocationResults(results);
      if (results.length === 0) {
        setLocationError('일치하는 지역을 찾지 못했습니다. 시/군/구 이름으로 검색해 보세요.');
      }
    } catch (err) {
      setLocationError(err instanceof Error ? err.message : '지역 검색에 실패했습니다.');
    } finally {
      setLocationSearching(false);
    }
  };

  const handleSchoolSearch = async () => {
    const clean = schoolQuery.trim();
    if (!clean || schoolSearching) return;
    setSchoolSearching(true);
    setSchoolError('');
    try {
      const results = await searchSchoolsUnified(clean, value.meal.neisApiKey, gasUrl);
      setSchoolResults(results);
      if (results.length === 0) {
        setSchoolError('검색된 학교가 없습니다. 학교명을 정확히 입력해 주세요 (예: 상일미디어고등학교).');
      }
    } catch (err) {
      setSchoolError(
        err instanceof Error
          ? err.message
          : '나이스 학교 검색에 실패했습니다. 아래 교육청·학교 코드를 직접 입력해 주세요.',
      );
    } finally {
      setSchoolSearching(false);
    }
  };

  const handleSaveAndTestMeal = async () => {
    const officeCode = value.meal.officeCode.trim().toUpperCase();
    const schoolCode = value.meal.schoolCode.trim();
    const neisApiKey = (value.meal.neisApiKey || '').trim();
    const schoolName = value.meal.schoolName.trim();
    const { ymd, dateLabel } = getTodayKstYmd();

    if (!officeCode || !schoolCode) {
      setMealTestResult({
        status: 'error',
        dateLabel,
        schoolLabel: schoolName || '학교 미지정',
        message: '시도교육청 코드(예: B10)와 표준학교코드를 먼저 입력하거나 학교 검색으로 선택해 주세요.',
        courses: [],
      });
      return;
    }

    const nextSettings: StandbyWidgetSettings = {
      ...value,
      enabled: true,
      meal: {
        ...value.meal,
        enabled: true,
        officeCode,
        schoolCode,
        neisApiKey,
        schoolName,
      },
    };
    onChange(nextSettings);

    setMealTesting(true);
    setMealTestResult(null);

    try {
      if (onSaveAndTestNeis) {
        await onSaveAndTestNeis(nextSettings);
      }

      const inspected = await testNeisMealsUnified({
        officeCode,
        schoolCode,
        ymd,
        neisApiKey,
        gasUrl,
      });

      const schoolLabel = `${schoolName || schoolCode} (${officeCode}/${schoolCode})`;

      if (inspected.courses.length > 0) {
        setMealTestResult({
          status: 'success',
          dateLabel,
          schoolLabel,
          message: `시트 저장 및 ${dateLabel} 급식 식단 ${inspected.courses.length}개 코스 수신을 확인했습니다. 전 교실 대기 화면에 자동 반영됩니다.`,
          courses: inspected.courses,
        });
      } else if (inspected.resultCode === 'INFO-200') {
        setMealTestResult({
          status: 'empty_day',
          dateLabel,
          schoolLabel,
          message: `시트 저장 및 나이스(NEIS) API 연결 확인 완료! ${dateLabel}은(는) 주말·휴업일 또는 미등록 일자로 오늘 식단이 없습니다. (INFO-200)`,
          courses: [],
        });
      } else if (inspected.resultCode) {
        setMealTestResult({
          status: 'error',
          dateLabel,
          schoolLabel,
          message: `설정은 저장되었으나 나이스 API 응답 오류가 반환되었습니다: ${inspected.resultCode} (${inspected.resultMessage || '코드/인증키를 확인해 주세요'})`,
          courses: [],
        });
      } else {
        setMealTestResult({
          status: 'empty_day',
          dateLabel,
          schoolLabel,
          message: `시트 저장 완료 · ${dateLabel} 등록된 급식 데이터가 없습니다.`,
          courses: [],
        });
      }
    } catch (err) {
      setMealTestResult({
        status: 'error',
        dateLabel,
        schoolLabel: `${schoolName || schoolCode} (${officeCode}/${schoolCode})`,
        message:
          err instanceof Error
            ? err.message
            : '급식 연동 저장 또는 오늘 식단 테스트 중 오류가 발생했습니다.',
        courses: [],
      });
    } finally {
      setMealTesting(false);
    }
  };

  const matchedOffice = KOREA_EDUCATION_OFFICES.find(
    (o) => o.code === value.meal.officeCode.trim().toUpperCase(),
  );

  return (
    <div className="space-y-4">
      {/* 전체 위젯 영역 ON/OFF */}
      {!hideMasterToggle && (
        <div
          className={`flex items-center justify-between gap-4 rounded-xl border px-4 py-3 ${surfaceCls}`}
        >
          <div className="min-w-0">
            <p className="text-xs sm:text-sm font-bold">전자칠판 대기 화면 중앙 위젯 영역 표시</p>
            <p className={`mt-0.5 text-[11px] ${subTextCls} break-keep`}>
              끄면 대기 화면 중앙에 시계와 날짜만 크게 표시됩니다.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={value.enabled}
            aria-label="대기 화면 중앙 위젯 영역 표시 전환"
            disabled={disabled}
            onClick={() => onChange({ ...value, enabled: !value.enabled })}
            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer disabled:opacity-50 ${
              value.enabled ? 'bg-emerald-600' : isDark ? 'bg-slate-700' : 'bg-slate-300'
            }`}
          >
            <span
              className={`inline-block h-4.5 w-4.5 transform rounded-full bg-white shadow transition-transform ${
                value.enabled ? 'translate-x-5.5' : 'translate-x-1'
              }`}
            />
          </button>
        </div>
      )}

      {/* 위젯별 탭 전환 */}
      {section === 'all' && (
        <div
          className={`grid grid-cols-2 gap-1 rounded-xl border p-1 ${
            isDark ? 'border-slate-800 bg-slate-950' : 'border-slate-200 bg-slate-100'
          }`}
        >
          <button
            type="button"
            onClick={() => setActiveTab('weather')}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 px-2 text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'weather'
                ? isDark
                  ? 'bg-[#14325C] text-sky-200 ring-1 ring-sky-400/40'
                  : 'bg-white text-[#14325C] shadow-xs'
                : isDark
                  ? 'text-slate-400 hover:text-white'
                  : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <CloudSun className="h-3.5 w-3.5 shrink-0" />
            현재 날씨 ({value.weather.enabled ? 'ON' : 'OFF'})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('meal')}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 px-2 text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'meal'
                ? isDark
                  ? 'bg-[#14325C] text-emerald-200 ring-1 ring-emerald-400/40'
                  : 'bg-white text-[#14325C] shadow-xs'
                : isDark
                  ? 'text-slate-400 hover:text-white'
                  : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Utensils className="h-3.5 w-3.5 shrink-0" />
            NEIS 학교 급식 ({value.meal.enabled ? 'ON' : 'OFF'})
          </button>
        </div>
      )}

      {/* 1. 날씨 위젯 설정 */}
      {activeTab === 'weather' && (
        <div className={`space-y-4 rounded-xl border p-4 ${surfaceCls}`}>
          {!hideWeatherToggle && (
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-xs sm:text-sm font-bold">현재 날씨 · 미세먼지 위젯</p>
                <p className={`text-[11px] ${subTextCls}`}>
                  실시간 기온, 체감온도, 최저·최고 기온, 습도 및 미세먼지(PM10)를 표시합니다.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={value.weather.enabled}
                aria-label="날씨 위젯 표시 전환"
                disabled={disabled}
                onClick={() =>
                  onChange({
                    ...value,
                    weather: { ...value.weather, enabled: !value.weather.enabled },
                  })
                }
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer disabled:opacity-50 ${
                  value.weather.enabled ? 'bg-sky-600' : isDark ? 'bg-slate-700' : 'bg-slate-300'
                }`}
              >
                <span
                  className={`inline-block h-4.5 w-4.5 transform rounded-full bg-white shadow transition-transform ${
                    value.weather.enabled ? 'translate-x-5.5' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>
          )}

          {/* 주요 도시 빠른 선택 */}
          <div>
            <p className={labelCls}>주요 지역 빠른 선택</p>
            <div className="flex flex-wrap gap-1.5">
              {KOREA_WEATHER_CITIES.map((city) => {
                const selected =
                  value.weather.locationName === city.name &&
                  Math.abs(value.weather.latitude - city.latitude) < 0.01;
                return (
                  <button
                    key={city.name}
                    type="button"
                    disabled={disabled}
                    onClick={() =>
                      onChange({
                        ...value,
                        weather: {
                          ...value.weather,
                          locationName: city.name,
                          latitude: city.latitude,
                          longitude: city.longitude,
                        },
                      })
                    }
                    className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                      selected
                        ? 'border-sky-500 bg-sky-500/20 text-sky-400 font-bold'
                        : isDark
                          ? 'border-slate-800 bg-slate-900 text-slate-300 hover:border-slate-700'
                          : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                    }`}
                  >
                    {city.name}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 지역명 직접 검색 */}
          <div>
            <label htmlFor="weather-location-search" className={labelCls}>
              시/군/구 지역명 검색
            </label>
            <div className="flex gap-2">
              <input
                id="weather-location-search"
                type="text"
                value={locationQuery}
                disabled={disabled}
                onChange={(e) => setLocationQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void handleLocationSearch();
                  }
                }}
                placeholder="예: 파주, 안양, 강남, 해운대"
                className={inputCls}
              />
              <button
                type="button"
                disabled={disabled || locationSearching || !locationQuery.trim()}
                onClick={() => void handleLocationSearch()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-sky-500 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {locationSearching ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Search className="h-3.5 w-3.5" />
                )}
                검색
              </button>
            </div>
            {locationError && <p className="mt-1.5 text-xs text-rose-400">{locationError}</p>}
            {locationResults.length > 0 && (
              <div className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {locationResults.map((loc, idx) => (
                  <button
                    key={`${loc.name}-${idx}`}
                    type="button"
                    onClick={() => {
                      onChange({
                        ...value,
                        weather: {
                          ...value.weather,
                          locationName: loc.name,
                          latitude: Number(loc.latitude.toFixed(4)),
                          longitude: Number(loc.longitude.toFixed(4)),
                        },
                      });
                      setLocationResults([]);
                    }}
                    className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-xs transition-colors cursor-pointer ${
                      isDark
                        ? 'border-slate-800 bg-slate-900 hover:border-sky-500/60'
                        : 'border-slate-200 bg-white hover:border-sky-500'
                    }`}
                  >
                    <span className="flex items-center gap-1.5 font-semibold truncate">
                      <MapPin className="h-3.5 w-3.5 text-sky-400 shrink-0" />
                      {loc.name}
                    </span>
                    <span className={`text-[11px] truncate ${subTextCls}`}>{loc.region}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="weather-display-name" className={labelCls}>
                표시 지역명
              </label>
              <input
                id="weather-display-name"
                type="text"
                value={value.weather.locationName}
                disabled={disabled}
                onChange={(e) =>
                  onChange({
                    ...value,
                    weather: { ...value.weather, locationName: e.target.value },
                  })
                }
                className={inputCls}
              />
            </div>
            <div>
              <label htmlFor="weather-lat" className={labelCls}>
                위도 (Latitude)
              </label>
              <input
                id="weather-lat"
                type="number"
                step="0.0001"
                value={value.weather.latitude}
                disabled={disabled}
                onChange={(e) =>
                  onChange({
                    ...value,
                    weather: {
                      ...value.weather,
                      latitude: Number(e.target.value) || 37.5665,
                    },
                  })
                }
                className={`${inputCls} font-mono-tabular`}
              />
            </div>
            <div>
              <label htmlFor="weather-lon" className={labelCls}>
                경도 (Longitude)
              </label>
              <input
                id="weather-lon"
                type="number"
                step="0.0001"
                value={value.weather.longitude}
                disabled={disabled}
                onChange={(e) =>
                  onChange({
                    ...value,
                    weather: {
                      ...value.weather,
                      longitude: Number(e.target.value) || 126.978,
                    },
                  })
                }
                className={`${inputCls} font-mono-tabular`}
              />
            </div>
          </div>
        </div>
      )}

      {/* 2. NEIS 학교 급식 식단표 위젯 설정 */}
      {activeTab === 'meal' && (
        <div className={`space-y-4 rounded-xl border p-4 ${surfaceCls}`}>
          {!hideMealToggle && (
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-xs sm:text-sm font-bold">NEIS 학교 급식 연동 설정 (최고관리자 전용)</p>
                <p className={`text-[11px] ${subTextCls} break-keep`}>
                  시도교육청 코드·표준학교코드·API 키를 시트에 저장하면 모든 교실 대기 화면에 오늘 급식이 자동 표시됩니다.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={value.meal.enabled}
                aria-label="급식 식단표 위젯 표시 전환"
                disabled={disabled}
                onClick={() =>
                  onChange({
                    ...value,
                    meal: { ...value.meal, enabled: !value.meal.enabled },
                  })
                }
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer disabled:opacity-50 ${
                  value.meal.enabled ? 'bg-emerald-600' : isDark ? 'bg-slate-700' : 'bg-slate-300'
                }`}
              >
                <span
                  className={`inline-block h-4.5 w-4.5 transform rounded-full bg-white shadow transition-transform ${
                    value.meal.enabled ? 'translate-x-5.5' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>
          )}

          {/* 나이스 학교 검색 */}
          <div>
            <label htmlFor="neis-school-search" className={labelCls}>
              학교명 빠른 검색 (교육청·표준학교코드 자동 입력)
            </label>
            <div className="flex gap-2">
              <input
                id="neis-school-search"
                type="text"
                value={schoolQuery}
                disabled={disabled || mealTesting}
                onChange={(e) => setSchoolQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void handleSchoolSearch();
                  }
                }}
                placeholder="예: 상일미디어고등학교, 경기고등학교"
                className={inputCls}
              />
              <button
                type="button"
                disabled={disabled || mealTesting || schoolSearching || !schoolQuery.trim()}
                onClick={() => void handleSchoolSearch()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-500 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {schoolSearching ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Search className="h-3.5 w-3.5" />
                )}
                학교 검색
              </button>
            </div>
            {schoolError && <p className="mt-1.5 text-xs text-rose-500 break-keep">{schoolError}</p>}
            {schoolResults.length > 0 && (
              <div className="mt-2 max-h-40 overflow-y-auto space-y-1.5">
                {schoolResults.map((sch) => (
                  <button
                    key={`${sch.officeCode}-${sch.schoolCode}`}
                    type="button"
                    onClick={() => {
                      onChange({
                        ...value,
                        meal: {
                          ...value.meal,
                          schoolName: sch.schoolName,
                          officeCode: sch.officeCode,
                          schoolCode: sch.schoolCode,
                        },
                      });
                      setSchoolQuery(sch.schoolName);
                      setSchoolResults([]);
                      setMealTestResult(null);
                    }}
                    className={`flex w-full items-center justify-between gap-3 rounded-lg border px-3 py-2 text-left text-xs transition-colors cursor-pointer ${
                      isDark
                        ? 'border-slate-800 bg-slate-900 hover:border-emerald-500/60'
                        : 'border-slate-200 bg-white hover:border-emerald-500'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="font-bold truncate">{sch.schoolName}</p>
                      <p className={`text-[11px] truncate ${subTextCls}`}>
                        {sch.officeName} · {sch.address}
                      </p>
                    </div>
                    <span className="font-mono-tabular text-[11px] font-semibold text-emerald-600 shrink-0">
                      {sch.officeCode} / {sch.schoolCode}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="meal-office-select" className={labelCls}>
                시도교육청 선택 (ATPT_OFCDC_SC_CODE)
              </label>
              <select
                id="meal-office-select"
                value={matchedOffice ? matchedOffice.code : ''}
                disabled={disabled || mealTesting}
                onChange={(e) => {
                  const code = e.target.value;
                  if (!code) return;
                  onChange({
                    ...value,
                    meal: { ...value.meal, officeCode: code },
                  });
                }}
                className={inputCls}
              >
                <option value="">교육청 직접 입력 또는 선택</option>
                {KOREA_EDUCATION_OFFICES.map((office) => (
                  <option key={office.code} value={office.code}>
                    {office.code} · {office.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="meal-office-code" className={labelCls}>
                교육청 코드 (neisOfficeCode)
              </label>
              <input
                id="meal-office-code"
                type="text"
                value={value.meal.officeCode}
                disabled={disabled || mealTesting}
                onChange={(e) =>
                  onChange({
                    ...value,
                    meal: { ...value.meal, officeCode: e.target.value.toUpperCase() },
                  })
                }
                placeholder="예: B10 (서울특별시교육청)"
                className={`${inputCls} font-mono-tabular`}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="meal-school-code" className={labelCls}>
                표준학교코드 (SD_SCHUL_CODE / neisSchoolCode)
              </label>
              <input
                id="meal-school-code"
                type="text"
                value={value.meal.schoolCode}
                disabled={disabled || mealTesting}
                onChange={(e) =>
                  onChange({
                    ...value,
                    meal: { ...value.meal, schoolCode: e.target.value },
                  })
                }
                placeholder="예: 7010817 (7자리 숫자)"
                className={`${inputCls} font-mono-tabular`}
              />
            </div>

            <div>
              <label htmlFor="meal-school-name" className={labelCls}>
                전자칠판 표시 학교명
              </label>
              <input
                id="meal-school-name"
                type="text"
                value={value.meal.schoolName}
                disabled={disabled || mealTesting}
                onChange={(e) =>
                  onChange({
                    ...value,
                    meal: { ...value.meal, schoolName: e.target.value },
                  })
                }
                placeholder="예: 상일미디어고등학교"
                className={inputCls}
              />
            </div>
          </div>

          <div>
            <label htmlFor="meal-neis-key" className={labelCls}>
              NEIS Open API 인증키 (neisApiKey · 선택 사항)
            </label>
            <input
              id="meal-neis-key"
              type="text"
              value={value.meal.neisApiKey || ''}
              disabled={disabled || mealTesting}
              onChange={(e) =>
                onChange({
                  ...value,
                  meal: { ...value.meal, neisApiKey: e.target.value },
                })
              }
              placeholder="나이스 Open API 키 입력 (미입력 시 기본 공개 호출 사용)"
              className={`${inputCls} font-mono-tabular`}
            />
          </div>

          {/* 급식 연동 저장 및 오늘 식단 테스트 버튼 + 실시간 결과 미리보기 */}
          <div
            className={`rounded-xl border p-3.5 space-y-3 ${
              isDark ? 'border-emerald-500/30 bg-emerald-950/20' : 'border-emerald-200 bg-emerald-50/70'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <p className={`text-xs font-bold ${isDark ? 'text-emerald-200' : 'text-emerald-900'}`}>
                  시트 반영 및 오늘 급식 실시간 검증
                </p>
                <p className={`text-[11px] ${isDark ? 'text-emerald-300/80' : 'text-emerald-800/80'} break-keep`}>
                  교육청·학교 코드와 API 키를 <code className="font-mono">시스템설정</code>에 저장하고 오늘 식단 수신을 즉시 확인합니다.
                </p>
              </div>
              <button
                type="button"
                disabled={disabled || mealTesting}
                onClick={() => void handleSaveAndTestMeal()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-500 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                {mealTesting ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    저장 및 식단 조회 중...
                  </>
                ) : (
                  <>
                    <FlaskConical className="h-3.5 w-3.5" />
                    급식 연동 저장 및 오늘 식단 테스트
                  </>
                )}
              </button>
            </div>

            {mealTestResult && (
              <div
                className={`rounded-lg border px-3 py-2.5 text-xs space-y-2 ${
                  mealTestResult.status === 'success'
                    ? isDark
                      ? 'border-emerald-500/40 bg-slate-900/90 text-emerald-100'
                      : 'border-emerald-300 bg-white text-emerald-950'
                    : mealTestResult.status === 'empty_day'
                      ? isDark
                        ? 'border-sky-500/40 bg-slate-900/90 text-sky-100'
                        : 'border-sky-200 bg-white text-sky-950'
                      : isDark
                        ? 'border-rose-500/40 bg-rose-950/40 text-rose-200'
                        : 'border-rose-200 bg-rose-50 text-rose-800'
                }`}
              >
                <div className="flex items-start gap-2">
                  {mealTestResult.status === 'success' ? (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 text-emerald-500 shrink-0" />
                  ) : (
                    <Info
                      className={`mt-0.5 h-4 w-4 shrink-0 ${
                        mealTestResult.status === 'empty_day' ? 'text-sky-500' : 'text-rose-500'
                      }`}
                    />
                  )}
                  <div className="min-w-0">
                    <p className="font-bold">{mealTestResult.schoolLabel}</p>
                    <p className="mt-0.5 leading-relaxed break-keep">{mealTestResult.message}</p>
                  </div>
                </div>

                {mealTestResult.courses.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1 border-t border-slate-200/70">
                    {mealTestResult.courses.map((course) => (
                      <div
                        key={course.mealType}
                        className={`rounded-lg border p-2.5 ${
                          isDark ? 'border-slate-800 bg-slate-950/70' : 'border-slate-200 bg-slate-50'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 mb-1.5">
                          <span className="font-bold text-emerald-600">{course.mealType}</span>
                          {course.calories && (
                            <span className="font-mono-tabular text-[11px] text-slate-500">
                              {course.calories}
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] leading-relaxed break-keep">
                          {course.dishes.join(' · ')}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <div>
              <label htmlFor="meal-custom-lunch" className={labelCls}>
                중식 직접 입력 (선택 · 줄바꿈 구분)
              </label>
              <textarea
                id="meal-custom-lunch"
                rows={4}
                value={value.meal.customLunchMenu || ''}
                disabled={disabled}
                onChange={(e) =>
                  onChange({
                    ...value,
                    meal: { ...value.meal, customLunchMenu: e.target.value },
                  })
                }
                placeholder={'현미밥\n쇠고기미역국\n제육볶음\n배추김치\n사과'}
                className={inputCls}
              />
              <p className={`mt-1 text-[11px] ${subTextCls}`}>
                입력하면 나이스 식단 대신 우선 표시됩니다.
              </p>
            </div>
            <div>
              <label htmlFor="meal-custom-dinner" className={labelCls}>
                석식 직접 입력 (선택 · 줄바꿈 구분)
              </label>
              <textarea
                id="meal-custom-dinner"
                rows={4}
                value={value.meal.customDinnerMenu || ''}
                disabled={disabled}
                onChange={(e) =>
                  onChange({
                    ...value,
                    meal: { ...value.meal, customDinnerMenu: e.target.value },
                  })
                }
                placeholder={'비빔밥\n유부장국\n닭강정\n깍두기'}
                className={inputCls}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
