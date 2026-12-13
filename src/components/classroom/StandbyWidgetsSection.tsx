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
import {
  DEFAULT_CLASS_PERIODS,
  DEFAULT_TTIME_API_URL,
  parseWidgetOrder,
} from '../../constants/config';
import type { ClassPeriod, StandbyWidgetKey, StandbyWidgetSettings } from '../../types';
import {
  type MealCourse,
  type TimetablePeriodItem,
  type WeatherData,
  type WeatherIconKind,
  fetchMealsUnified,
  fetchTtimeTimetable,
  fetchWeatherAndAirQuality,
  getTodayKstWeekdayInfo,
  getTodayKstYmd,
  parseCustomMenuText,
} from '../../services/widgetData';
import { formatClassName } from '../../utils/room';
import { parseHHMMToMinutes } from '../../utils/schedule';

interface StandbyWidgetsSectionProps {
  settings: StandbyWidgetSettings;
  gasUrl?: string;
  roomCode?: string;
  roomName?: string;
  classPeriods?: ClassPeriod[];
}

const WEATHER_REFRESH_MS = 15 * 60 * 1000;
const MEAL_REFRESH_MS = 30 * 60 * 1000;
const TIMETABLE_REFRESH_MS = 30 * 60 * 1000;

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

interface PeriodHighlightState {
  period: number;
  kind: 'current' | 'next';
}

function resolvePeriodHighlight(
  todayPeriods: TimetablePeriodItem[],
  classPeriods: ClassPeriod[] | undefined,
  kstMinutes: number,
): PeriodHighlightState | null {
  if (todayPeriods.length === 0) return null;

  const scheduleSource =
    Array.isArray(classPeriods) && classPeriods.length > 0 ? classPeriods : DEFAULT_CLASS_PERIODS;

  const timeByPeriod = new Map<number, { startMin: number; endMin: number }>();
  scheduleSource.forEach((cp, idx) => {
    const startMin = parseHHMMToMinutes(cp.start);
    const endMin = parseHHMMToMinutes(cp.end);
    if (startMin === null || endMin === null || startMin >= endMin) return;
    const match = /(\d+)/.exec(cp.label);
    const periodNum = match ? Number(match[1]) : idx + 1;
    if (periodNum >= 1 && periodNum <= 7) {
      timeByPeriod.set(periodNum, { startMin, endMin });
    }
  });

  // 1) 현재 진행 중인 교시 탐색
  for (const item of todayPeriods) {
    const slot = timeByPeriod.get(item.period);
    if (slot && kstMinutes >= slot.startMin && kstMinutes < slot.endMin) {
      return { period: item.period, kind: 'current' };
    }
  }

  // 2) 쉬는 시간·등교 직후에는 다가오는 다음 교시 탐색
  let nextCandidate: { period: number; startMin: number } | null = null;
  for (const item of todayPeriods) {
    const slot = timeByPeriod.get(item.period);
    if (!slot) continue;
    if (slot.startMin > kstMinutes) {
      if (!nextCandidate || slot.startMin < nextCandidate.startMin) {
        nextCandidate = { period: item.period, startMin: slot.startMin };
      }
    }
  }

  if (nextCandidate) {
    return { period: nextCandidate.period, kind: 'next' };
  }

  return null;
}

const TimetableWidgetCard: React.FC<{
  config: StandbyWidgetSettings['timetable'];
  roomCode?: string;
  roomName?: string;
  classPeriods?: ClassPeriod[];
}> = ({ config, roomCode, roomName, classPeriods }) => {
  const [todayYmd, setTodayYmd] = useState(() => getTodayKstYmd().ymd);
  const [todayWeekday, setTodayWeekday] = useState(() => getTodayKstWeekdayInfo());
  const [kstMinutes, setKstMinutes] = useState(() => getKstMinutesOfDay());
  const [periods, setPeriods] = useState<TimetablePeriodItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // 자정 경과 시 요일/날짜 갱신 및 매분 현재·다음 교시 하이라이트 갱신
  useEffect(() => {
    const timer = window.setInterval(() => {
      const nextYmd = getTodayKstYmd().ymd;
      setTodayYmd((prev) => (prev === nextYmd ? prev : nextYmd));
      setTodayWeekday((prev) => {
        const next = getTodayKstWeekdayInfo();
        return prev.key === next.key ? prev : next;
      });
      setKstMinutes(getKstMinutesOfDay());
    }, 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const cleanRoomCode = (roomCode || '').trim();
  const effectiveApiUrl = (config.apiUrl || '').trim() || DEFAULT_TTIME_API_URL;
  const formattedClassTitle = useMemo(() => {
    const label = (roomName || '').trim() || formatClassName(cleanRoomCode);
    return label || cleanRoomCode;
  }, [cleanRoomCode, roomName]);

  const loadTimetable = useCallback(async () => {
    if (todayWeekday.isWeekend || !cleanRoomCode || !effectiveApiUrl) {
      setPeriods([]);
      setError('');
      setLoading(false);
      return;
    }

    setLoading(true);
    setError('');
    try {
      const result = await fetchTtimeTimetable(effectiveApiUrl, cleanRoomCode);
      setPeriods(result.periods.slice(0, 7));
    } catch (err) {
      setError(err instanceof Error ? err.message : '시간표를 불러오지 못했습니다.');
    } finally {
      setLoading(false);
    }
  }, [cleanRoomCode, effectiveApiUrl, todayWeekday.isWeekend, todayYmd]);

  useEffect(() => {
    void loadTimetable();
    if (todayWeekday.isWeekend || !cleanRoomCode) return;
    const timer = window.setInterval(() => {
      void loadTimetable();
    }, TIMETABLE_REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [cleanRoomCode, loadTimetable, todayWeekday.isWeekend]);

  const highlight = useMemo(
    () =>
      todayWeekday.isWeekend
        ? null
        : resolvePeriodHighlight(periods, classPeriods, kstMinutes),
    [classPeriods, kstMinutes, periods, todayWeekday.isWeekend],
  );

  const showEmptyRegularMessage =
    todayWeekday.isWeekend || !cleanRoomCode || (!loading && !error && periods.length === 0);

  return (
    <article className="flex flex-col justify-between rounded-2xl border border-slate-800/90 bg-slate-900/75 p-5 sm:p-6 text-left select-none">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs sm:text-sm font-medium text-slate-400 min-w-0">
          <span className="font-semibold text-amber-300 whitespace-nowrap">오늘의 시간표</span>
          {formattedClassTitle && (
            <>
              <span aria-hidden="true">·</span>
              <span className="truncate text-slate-300">{formattedClassTitle}</span>
            </>
          )}
        </div>
        <span className="text-xs font-semibold text-amber-300/90 whitespace-nowrap shrink-0">
          {todayWeekday.koFull}
        </span>
      </div>

      <div className="my-3.5 flex-1 flex flex-col justify-center">
        {showEmptyRegularMessage ? (
          <div className="py-3">
            <p className="text-xs sm:text-sm font-medium text-slate-300 break-keep">
              오늘은 등록된 정규 수업 시간표가 없습니다.
            </p>
          </div>
        ) : loading && periods.length === 0 ? (
          <div className="space-y-2 py-1" aria-busy="true">
            <div className="h-5 rounded bg-slate-800/80" />
            <div className="h-5 rounded bg-slate-800/75" />
            <div className="h-5 rounded bg-slate-800/65" />
            <div className="h-5 rounded bg-slate-800/60" />
          </div>
        ) : error && periods.length === 0 ? (
          <div className="py-2">
            <p className="text-xs text-slate-400 break-keep">{error}</p>
          </div>
        ) : (
          <ul className="space-y-1">
            {periods.map((item) => {
              const isHighlighted = highlight?.period === item.period;
              const isCurrent = isHighlighted && highlight.kind === 'current';
              return (
                <li
                  key={item.period}
                  className={`flex items-center justify-between gap-2 rounded-lg px-2.5 py-1 transition-colors ${
                    isHighlighted
                      ? 'border border-amber-400/75 bg-amber-400/12'
                      : 'border border-transparent'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0 flex-1 text-xs sm:text-sm">
                    <span
                      className={`font-mono-tabular font-bold whitespace-nowrap shrink-0 ${
                        isHighlighted ? 'text-amber-300' : 'text-slate-400'
                      }`}
                    >
                      {item.period}교시
                    </span>
                    <span className="text-slate-700 shrink-0" aria-hidden="true">
                      |
                    </span>
                    <span
                      className={`truncate font-semibold ${
                        isHighlighted ? 'text-white' : 'text-slate-100'
                      }`}
                    >
                      {item.subject}
                    </span>
                    {item.teacher && (
                      <>
                        <span className="text-slate-700 shrink-0" aria-hidden="true">
                          |
                        </span>
                        <span
                          className={`truncate text-xs whitespace-nowrap ${
                            isHighlighted ? 'text-amber-100/90 font-medium' : 'text-slate-400'
                          }`}
                        >
                          {item.teacher}
                        </span>
                      </>
                    )}
                  </div>
                  {isHighlighted && (
                    <span className="shrink-0 rounded-md border border-amber-400/80 bg-amber-400/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-200 whitespace-nowrap">
                      {isCurrent ? '진행 중' : '다음 교시'}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {!showEmptyRegularMessage && periods.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/80 pt-3 text-xs text-slate-400 font-mono-tabular">
          <span>
            {todayWeekday.koFull} · 총 {periods.length}교시
          </span>
          {highlight && (
            <span className="text-amber-300/90 font-semibold">
              {highlight.period}교시 {highlight.kind === 'current' ? '수업 중' : '예정'}
            </span>
          )}
        </div>
      )}
    </article>
  );
};

export const StandbyWidgetsSection: React.FC<StandbyWidgetsSectionProps> = ({
  settings,
  gasUrl,
  roomCode,
  roomName,
  classPeriods,
}) => {
  const orderedKeys = parseWidgetOrder(settings.order);
  const activeOrderedKeys = orderedKeys.filter((key) => {
    if (key === 'weather') return Boolean(settings.weather.enabled);
    if (key === 'meal') return Boolean(settings.meal.enabled);
    if (key === 'timetable') return Boolean(settings.timetable?.enabled);
    return false;
  });
  const activeCount = activeOrderedKeys.length;

  if (!settings.enabled || activeCount === 0) {
    return null;
  }

  const gridClass =
    activeCount === 1
      ? 'grid-cols-1 max-w-2xl mx-auto'
      : activeCount === 2
        ? 'grid-cols-1 md:grid-cols-2 max-w-5xl mx-auto'
        : 'grid-cols-1 md:grid-cols-3 max-w-7xl mx-auto';

  const renderCard = (key: StandbyWidgetKey) => {
    if (key === 'weather') {
      return <WeatherWidgetCard key="weather" config={settings.weather} />;
    }
    if (key === 'meal') {
      return <MealWidgetCard key="meal" config={settings.meal} gasUrl={gasUrl} />;
    }
    return (
      <TimetableWidgetCard
        key="timetable"
        config={settings.timetable}
        roomCode={roomCode}
        roomName={roomName}
        classPeriods={classPeriods}
      />
    );
  };

  return (
    <section aria-label="교실 대기 위젯" className="mt-8 w-full">
      <div className={`grid ${gridClass} gap-5 sm:gap-6 items-stretch`}>
        {activeOrderedKeys.map((key) => renderCard(key))}
      </div>
    </section>
  );
};

