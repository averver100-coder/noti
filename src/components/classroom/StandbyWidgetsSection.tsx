import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Cloud,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSnow,
  CloudSun,
  Sun,
  Utensils,
} from 'lucide-react';
import type { StandbyWidgetSettings } from '../../types';
import {
  type MealCourse,
  type WeatherData,
  type WeatherIconKind,
  fetchMealsUnified,
  fetchWeatherAndAirQuality,
  getTodayKstYmd,
  parseCustomMenuText,
} from '../../services/widgetData';

interface StandbyWidgetsSectionProps {
  settings: StandbyWidgetSettings;
  gasUrl?: string;
}

const WEATHER_REFRESH_MS = 15 * 60 * 1000;
const MEAL_REFRESH_MS = 30 * 60 * 1000;

function renderWeatherGlyph(kind: WeatherIconKind) {
  switch (kind) {
    case 'sun':
      return <Sun className="h-11 w-11 text-amber-300 shrink-0" aria-hidden="true" />;
    case 'partly-cloudy':
      return <CloudSun className="h-11 w-11 text-amber-200 shrink-0" aria-hidden="true" />;
    case 'cloudy':
      return <Cloud className="h-11 w-11 text-slate-300 shrink-0" aria-hidden="true" />;
    case 'fog':
      return <CloudFog className="h-11 w-11 text-slate-300 shrink-0" aria-hidden="true" />;
    case 'rain':
      return <CloudRain className="h-11 w-11 text-sky-300 shrink-0" aria-hidden="true" />;
    case 'snow':
      return <CloudSnow className="h-11 w-11 text-cyan-200 shrink-0" aria-hidden="true" />;
    case 'storm':
      return <CloudLightning className="h-11 w-11 text-amber-300 shrink-0" aria-hidden="true" />;
  }
}

function getDustGradeColorClass(grade: string | null): string {
  if (grade === '좋음') return 'text-emerald-300';
  if (grade === '보통') return 'text-sky-300';
  if (grade === '나쁨') return 'text-amber-300';
  if (grade === '매우나쁨') return 'text-rose-300';
  return 'text-slate-300';
}

function getKstMinutesOfDay(): number {
  try {
    const parts = new Intl.DateTimeFormat('ko-KR', {
      timeZone: 'Asia/Seoul',
      hour12: false,
      hour: '2-digit',
      minute: '2-digit',
    }).formatToParts(new Date());
    const h = Number(parts.find((p) => p.type === 'hour')?.value || '12');
    const m = Number(parts.find((p) => p.type === 'minute')?.value || '0');
    return h * 60 + m;
  } catch {
    return 12 * 60;
  }
}

const WeatherWidgetCard: React.FC<{
  config: StandbyWidgetSettings['weather'];
}> = ({ config }) => {
  const [data, setData] = useState<WeatherData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadWeather = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const next = await fetchWeatherAndAirQuality(config.latitude, config.longitude);
      setData(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : '날씨를 불러오지 못했습니다.');
    } finally {
      setLoading(false);
    }
  }, [config.latitude, config.longitude]);

  useEffect(() => {
    void loadWeather();
    const timer = window.setInterval(() => {
      void loadWeather();
    }, WEATHER_REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [loadWeather]);

  return (
    <article className="flex flex-col justify-between rounded-2xl border border-slate-800/90 bg-slate-900/75 p-5 sm:p-6 text-left select-none">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs sm:text-sm font-medium text-slate-400 min-w-0">
          <span className="font-semibold text-sky-300 whitespace-nowrap">현재 날씨</span>
          <span aria-hidden="true">·</span>
          <span className="truncate text-slate-300">{config.locationName}</span>
        </div>
      </div>

      <div className="my-4">
        {loading && !data ? (
          <div className="space-y-2.5 py-2" aria-busy="true">
            <div className="h-9 w-28 rounded-lg bg-slate-800/80" />
            <div className="h-4 w-40 rounded bg-slate-800/60" />
          </div>
        ) : error && !data ? (
          <div className="py-2">
            <p className="text-xs text-slate-400">{error}</p>
          </div>
        ) : data ? (
          <div className="flex items-center gap-4 min-w-0">
            {renderWeatherGlyph(data.icon)}
            <div className="min-w-0">
              <div className="flex items-baseline gap-2.5">
                <span className="font-mono-tabular text-3xl sm:text-4xl font-bold tracking-tight text-white">
                  {data.temperature}°
                </span>
                <span className="text-sm sm:text-base font-semibold text-slate-200 whitespace-nowrap">
                  {data.conditionLabel}
                </span>
              </div>
              <p className="mt-1 text-xs sm:text-sm text-slate-400 font-mono-tabular">
                체감 {data.apparentTemperature}° · 바람 {data.windSpeed}m/s
              </p>
            </div>
          </div>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 border-t border-slate-800/80 pt-3 text-xs text-slate-400 font-mono-tabular">
        {data ? (
          <>
            {data.minTemp !== null && data.maxTemp !== null && (
              <>
                <span>
                  최저 <strong className="text-sky-300 font-semibold">{data.minTemp}°</strong> / 최고{' '}
                  <strong className="text-amber-300 font-semibold">{data.maxTemp}°</strong>
                </span>
                <span aria-hidden="true">·</span>
              </>
            )}
            <span>습도 {data.humidity}%</span>
            {data.pm10 !== null && data.pm10Grade && (
              <>
                <span aria-hidden="true">·</span>
                <span>
                  미세먼지{' '}
                  <strong className={`font-semibold ${getDustGradeColorClass(data.pm10Grade)}`}>
                    {data.pm10Grade}
                  </strong>{' '}
                  ({data.pm10}㎍/㎥)
                </span>
              </>
            )}
          </>
        ) : (
          <span>실시간 기온 및 대기질 정보</span>
        )}
      </div>
    </article>
  );
};

const MealWidgetCard: React.FC<{
  config: StandbyWidgetSettings['meal'];
  gasUrl?: string;
}> = ({ config, gasUrl }) => {
  const [{ ymd, dateLabel }, setTodayInfo] = useState(() => getTodayKstYmd());
  const [neisCourses, setNeisCourses] = useState<MealCourse[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [kstMinutes, setKstMinutes] = useState(() => getKstMinutesOfDay());

  // 자정 경과 시 한국 날짜 자동 갱신 및 시간대별 중식/석식 자동 전환
  useEffect(() => {
    const timer = window.setInterval(() => {
      const next = getTodayKstYmd();
      setTodayInfo((prev) => (prev.ymd === next.ymd ? prev : next));
      setKstMinutes(getKstMinutesOfDay());
    }, 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const hasSchoolCode = Boolean(config.officeCode.trim() && config.schoolCode.trim());

  const loadMeals = useCallback(async () => {
    if (!hasSchoolCode) {
      setNeisCourses([]);
      setError('');
      setLoading(false);
      return;
    }

    setLoading(true);
    setError('');
    try {
      const courses = await fetchMealsUnified({
        officeCode: config.officeCode,
        schoolCode: config.schoolCode,
        ymd,
        neisApiKey: config.neisApiKey,
        gasUrl,
      });
      setNeisCourses(courses);
    } catch (err) {
      setError(err instanceof Error ? err.message : '급식 식단표를 불러오지 못했습니다.');
    } finally {
      setLoading(false);
    }
  }, [config.officeCode, config.schoolCode, config.neisApiKey, gasUrl, hasSchoolCode, ymd]);

  useEffect(() => {
    void loadMeals();
    if (!hasSchoolCode) return;
    const timer = window.setInterval(() => {
      void loadMeals();
    }, MEAL_REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [hasSchoolCode, loadMeals]);

  const combinedCourses = useMemo<MealCourse[]>(() => {
    const customLunch = parseCustomMenuText(config.customLunchMenu);
    const customDinner = parseCustomMenuText(config.customDinnerMenu);

    const byType = new Map<'조식' | '중식' | '석식', MealCourse>();
    for (const c of neisCourses) {
      byType.set(c.mealType, c);
    }
    if (customLunch.length > 0) {
      byType.set('중식', {
        mealType: '중식',
        dishes: customLunch,
        calories: '',
        source: 'custom',
      });
    }
    if (customDinner.length > 0) {
      byType.set('석식', {
        mealType: '석식',
        dishes: customDinner,
        calories: '',
        source: 'custom',
      });
    }

    const order: Array<'조식' | '중식' | '석식'> = ['중식', '석식', '조식'];
    return order
      .map((t) => byType.get(t))
      .filter((item): item is MealCourse => Boolean(item));
  }, [config.customDinnerMenu, config.customLunchMenu, neisCourses]);

  // 학생 터치 없이 시간대에 맞춰 중식/석식 자동 선택 (14:20 이후 석식 존재 시 석식 우선)
  const activeCourse = useMemo(() => {
    if (combinedCourses.length === 0) return null;
    if (kstMinutes >= 14 * 60 + 20) {
      const dinner = combinedCourses.find((c) => c.mealType === '석식');
      if (dinner) return dinner;
    }
    return combinedCourses.find((c) => c.mealType === '중식') || combinedCourses[0];
  }, [combinedCourses, kstMinutes]);

  const isConfigured =
    hasSchoolCode ||
    Boolean(config.customLunchMenu?.trim()) ||
    Boolean(config.customDinnerMenu?.trim());

  return (
    <article className="flex flex-col justify-between rounded-2xl border border-slate-800/90 bg-slate-900/75 p-5 sm:p-6 text-left select-none">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs sm:text-sm font-medium text-slate-400 min-w-0">
          <span className="font-semibold text-emerald-300 whitespace-nowrap">학교 급식</span>
          {config.schoolName && (
            <>
              <span aria-hidden="true">·</span>
              <span className="truncate text-slate-300">{config.schoolName}</span>
            </>
          )}
        </div>
        {activeCourse && (
          <span className="text-xs font-semibold text-emerald-300/90 whitespace-nowrap shrink-0">
            {activeCourse.mealType}
          </span>
        )}
      </div>

      <div className="my-4 flex-1 flex flex-col justify-center">
        {!isConfigured ? (
          <div className="py-1 space-y-1.5">
            <div className="flex items-center gap-2 text-slate-300">
              <Utensils className="h-4 w-4 text-emerald-300 shrink-0" />
              <p className="text-xs sm:text-sm font-semibold">등록된 학교 급식 정보가 없습니다</p>
            </div>
            <p className="text-xs text-slate-400 leading-relaxed break-keep">
              관리자 화면에서 학교 식단을 설정하면 모든 교실에 오늘의 급식이 자동으로 표시됩니다.
            </p>
          </div>
        ) : loading && !activeCourse ? (
          <div className="grid grid-cols-2 gap-2 py-2" aria-busy="true">
            <div className="h-4 rounded bg-slate-800/80" />
            <div className="h-4 rounded bg-slate-800/80" />
            <div className="h-4 rounded bg-slate-800/60" />
            <div className="h-4 rounded bg-slate-800/60" />
          </div>
        ) : error && !activeCourse ? (
          <div className="py-2">
            <p className="text-xs text-slate-400">{error}</p>
          </div>
        ) : activeCourse ? (
          <ul className="grid grid-cols-2 gap-x-5 gap-y-1.5 text-xs sm:text-sm font-medium text-slate-100">
            {activeCourse.dishes.slice(0, 10).map((dish, idx) => (
              <li key={`${dish}-${idx}`} className="truncate">
                {dish}
              </li>
            ))}
          </ul>
        ) : (
          <div className="py-1 space-y-1">
            <p className="text-xs sm:text-sm font-medium text-slate-300">
              {dateLabel} 등록된 급식 식단이 없습니다.
            </p>
            <p className="text-xs text-slate-500">
              주말·휴업일이거나 식단 미등록 일자입니다.
            </p>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/80 pt-3 text-xs text-slate-400 font-mono-tabular">
        <span>
          {dateLabel}
          {activeCourse ? ` · ${activeCourse.mealType}` : ''}
        </span>
        {activeCourse?.calories ? (
          <span>{activeCourse.calories}</span>
        ) : activeCourse?.source === 'custom' ? (
          <span>학교 입력 식단</span>
        ) : null}
      </div>
    </article>
  );
};

export const StandbyWidgetsSection: React.FC<StandbyWidgetsSectionProps> = ({
  settings,
  gasUrl,
}) => {
  const showWeather = Boolean(settings.weather.enabled);
  const showMeal = Boolean(settings.meal.enabled);
  const activeCount = (showWeather ? 1 : 0) + (showMeal ? 1 : 0);

  if (!settings.enabled || activeCount === 0) {
    return null;
  }

  const gridClass =
    activeCount === 1
      ? 'grid-cols-1 max-w-2xl mx-auto'
      : 'grid-cols-1 md:grid-cols-2 max-w-5xl mx-auto';

  return (
    <section aria-label="교실 대기 위젯" className="mt-8 w-full">
      <div className={`grid ${gridClass} gap-5 sm:gap-6 items-stretch`}>
        {showWeather && <WeatherWidgetCard config={settings.weather} />}
        {showMeal && <MealWidgetCard config={settings.meal} gasUrl={gasUrl} />}
      </div>
    </section>
  );
};
