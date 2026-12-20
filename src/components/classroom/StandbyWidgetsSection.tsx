import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Cloud,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSnow,
  CloudSun,
  Flame,
  MapPin,
  Navigation,
  Sun,
  UserRound,
  Utensils,
} from 'lucide-react';
import {
  DEFAULT_CLASS_PERIODS,
  DEFAULT_TTIME_API_URL,
  parseWidgetOrder,
} from '../../constants/config';
import {
  type StandbyThemeTokens,
  getStandbyThemeTokens,
} from '../../constants/standbyThemes';
import type { ClassPeriod, StandbyWidgetKey, StandbyWidgetSettings } from '../../types';
import {
  type MealCourse,
  type MovingClassInfo,
  type TimetablePeriodItem,
  type WeatherData,
  type WeatherIconKind,
  detectMovingClassInfo,
  fetchMealsUnified,
  fetchTtimeTimetable,
  fetchWeatherAndAirQuality,
  formatTeacherHonorific,
  getTodayKstWeekdayInfo,
  getTodayKstYmd,
  parseCustomMenuText,
  sanitizeMealDishName,
} from '../../services/widgetData';
import { formatClassName } from '../../utils/room';
import { parseHHMMToMinutes } from '../../utils/schedule';

interface StandbyWidgetsSectionProps {
  settings: StandbyWidgetSettings;
  theme?: StandbyThemeTokens;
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
  theme: StandbyThemeTokens;
}> = ({ config, theme }) => {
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
    <article
      className={`flex flex-col justify-between rounded-2xl border p-5 sm:p-6 text-left select-none transition-colors duration-200 ${theme.cardSurface}`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className={`flex items-center gap-2 text-xs sm:text-sm font-medium min-w-0 ${theme.cardMutedText}`}>
          <span className={`font-semibold whitespace-nowrap ${theme.weatherTitle}`}>현재 날씨</span>
          <span aria-hidden="true">·</span>
          <span className={`truncate ${theme.cardSecondaryText}`}>{config.locationName}</span>
        </div>
      </div>

      <div className="my-4">
        {loading && !data ? (
          <div className="space-y-2.5 py-2" aria-busy="true">
            <div className={`h-9 w-28 rounded-lg ${theme.cardSkeleton}`} />
            <div className={`h-4 w-40 rounded ${theme.cardSkeletonSoft}`} />
          </div>
        ) : error && !data ? (
          <div className="py-2">
            <p className={`text-xs ${theme.cardMutedText}`}>{error}</p>
          </div>
        ) : data ? (
          <div className="flex items-center gap-4 min-w-0">
            {renderWeatherGlyph(data.icon)}
            <div className="min-w-0">
              <div className="flex items-baseline gap-2.5">
                <span className="font-mono-tabular text-3xl sm:text-4xl font-bold tracking-tight text-white">
                  {data.temperature}°
                </span>
                <span className="text-sm sm:text-base font-semibold text-white/90 whitespace-nowrap">
                  {data.conditionLabel}
                </span>
              </div>
              <p className={`mt-1 text-xs sm:text-sm font-mono-tabular ${theme.cardMutedText}`}>
                체감 {data.apparentTemperature}° · 바람 {data.windSpeed}m/s
              </p>
            </div>
          </div>
        ) : null}
      </div>

      <div
        className={`flex items-center border-t pt-3 text-xs font-mono-tabular ${theme.cardDivider} ${theme.cardMutedText}`}
      >
        {data && data.pm10 !== null && data.pm10Grade ? (
          <span>
            미세먼지{' '}
            <strong className={`font-semibold ${getDustGradeColorClass(data.pm10Grade)}`}>
              {data.pm10Grade}
            </strong>{' '}
            ({data.pm10}㎍/㎥)
          </span>
        ) : data ? (
          <span>미세먼지 정보 없음</span>
        ) : (
          <span>실시간 미세먼지 정보</span>
        )}
      </div>
    </article>
  );
};

interface MovingClassBannerState {
  kind: 'current' | 'next';
  periodItem: TimetablePeriodItem;
  movingInfo: MovingClassInfo;
  startText: string;
  endText: string;
  minutesUntilNext?: number;
}

function buildPeriodTimeMap(
  classPeriods: ClassPeriod[] | undefined,
): Map<number, { startMin: number; endMin: number; startText: string; endText: string }> {
  const scheduleSource =
    Array.isArray(classPeriods) && classPeriods.length > 0 ? classPeriods : DEFAULT_CLASS_PERIODS;

  const map = new Map<
    number,
    { startMin: number; endMin: number; startText: string; endText: string }
  >();
  scheduleSource.forEach((cp, idx) => {
    const startMin = parseHHMMToMinutes(cp.start);
    const endMin = parseHHMMToMinutes(cp.end);
    if (startMin === null || endMin === null || startMin >= endMin) return;
    const match = /(\d+)/.exec(cp.label);
    const periodNum = match ? Number(match[1]) : idx + 1;
    if (periodNum >= 1 && periodNum <= 7) {
      map.set(periodNum, {
        startMin,
        endMin,
        startText: cp.start,
        endText: cp.end,
      });
    }
  });
  return map;
}

function resolveMovingClassBanner(
  todayPeriods: TimetablePeriodItem[],
  classPeriods: ClassPeriod[] | undefined,
  kstMinutes: number,
  isWeekend: boolean,
  roomCode?: string,
  roomName?: string,
): MovingClassBannerState | null {
  if (isWeekend || todayPeriods.length === 0) {
    return null;
  }

  const timeByPeriod = buildPeriodTimeMap(classPeriods);

  // 1) 현재 진행 중인 교시 확인
  for (const item of todayPeriods) {
    const slot = timeByPeriod.get(item.period);
    if (!slot) continue;
    if (kstMinutes >= slot.startMin && kstMinutes < slot.endMin) {
      const movingInfo = detectMovingClassInfo(item, roomCode, roomName);
      if (!movingInfo) return null;
      return {
        kind: 'current',
        periodItem: item,
        movingInfo,
        startText: slot.startText,
        endText: slot.endText,
      };
    }
  }

  // 2) 다음 교시 탐색 (쉬는 시간 또는 시작 15분 전 이내만 표시 · 점심시간/방과 후는 날씨 유지)
  let nextCandidate: {
    item: TimetablePeriodItem;
    slot: { startMin: number; endMin: number; startText: string; endText: string };
  } | null = null;
  let prevEndedAt: number | null = null;

  for (const item of todayPeriods) {
    const slot = timeByPeriod.get(item.period);
    if (!slot) continue;
    if (slot.endMin <= kstMinutes) {
      if (prevEndedAt === null || slot.endMin > prevEndedAt) {
        prevEndedAt = slot.endMin;
      }
    } else if (slot.startMin > kstMinutes) {
      if (!nextCandidate || slot.startMin < nextCandidate.slot.startMin) {
        nextCandidate = { item, slot };
      }
    }
  }

  if (!nextCandidate) {
    return null;
  }

  const minutesUntilNext = nextCandidate.slot.startMin - kstMinutes;
  const gapMinutes =
    prevEndedAt !== null ? nextCandidate.slot.startMin - prevEndedAt : Number.POSITIVE_INFINITY;

  // 일반 쉬는 시간(25분 이하)이거나 수업 시작 15분 전 이내일 때만 다음 교시 이동수업 알림 표시
  const isBreakOrPreClass = gapMinutes <= 25 || minutesUntilNext <= 15;
  if (!isBreakOrPreClass) {
    return null;
  }

  const movingInfo = detectMovingClassInfo(nextCandidate.item, roomCode, roomName);
  if (!movingInfo) {
    return null;
  }

  return {
    kind: 'next',
    periodItem: nextCandidate.item,
    movingInfo,
    startText: nextCandidate.slot.startText,
    endText: nextCandidate.slot.endText,
    minutesUntilNext,
  };
}

const MovingClassWidgetCard: React.FC<{
  banner: MovingClassBannerState;
  theme: StandbyThemeTokens;
}> = ({ banner, theme }) => {
  const isCurrent = banner.kind === 'current';
  const teacherLabel = formatTeacherHonorific(banner.periodItem.teacher);

  return (
    <article
      aria-label="이동수업 알림"
      className={`flex flex-col justify-between rounded-2xl border p-5 sm:p-6 text-left select-none transition-colors duration-200 shadow-lg ${
        isCurrent
          ? 'border-emerald-400/55 bg-gradient-to-br from-emerald-500/18 via-slate-900/75 to-sky-500/12'
          : 'border-amber-400/60 bg-gradient-to-br from-amber-500/18 via-slate-900/75 to-orange-500/10'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-extrabold whitespace-nowrap ${
              isCurrent
                ? 'border-emerald-300/60 bg-emerald-400/20 text-emerald-100'
                : 'border-amber-300/65 bg-amber-400/25 text-amber-100'
            }`}
          >
            <Navigation className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            {isCurrent ? '현재 교시' : '다음 교시'}
          </span>
          <span className="font-mono-tabular text-xs sm:text-sm font-bold text-white/90 whitespace-nowrap">
            {banner.periodItem.period}교시 이동수업
          </span>
        </div>

        <span
          className={`shrink-0 rounded-full border px-2.5 py-0.5 font-mono-tabular text-[11px] font-bold whitespace-nowrap ${
            isCurrent
              ? 'border-emerald-300/35 bg-slate-950/50 text-emerald-200'
              : 'border-amber-300/40 bg-slate-950/50 text-amber-200'
          }`}
        >
          {isCurrent
            ? '수업 진행 중'
            : banner.minutesUntilNext !== undefined && banner.minutesUntilNext > 0
              ? `${banner.minutesUntilNext}분 후 시작`
              : '곧 시작'}
        </span>
      </div>

      <div className="my-4 space-y-3.5">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-white/60">
            과목명
          </p>
          <p className="mt-0.5 font-display text-2xl sm:text-3xl font-extrabold leading-tight tracking-tight text-white break-keep">
            {banner.movingInfo.cleanSubject}
          </p>
        </div>

        <div
          className={`flex items-center justify-between gap-3 rounded-xl border px-3.5 py-3 ${
            isCurrent
              ? 'border-emerald-300/40 bg-emerald-500/12'
              : 'border-amber-300/45 bg-amber-500/15'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
                isCurrent
                  ? 'bg-emerald-400/20 text-emerald-200'
                  : 'bg-amber-400/25 text-amber-200'
              }`}
            >
              <MapPin className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-semibold text-white/65">이동 장소</p>
              <p
                className={`truncate font-display text-lg sm:text-xl font-extrabold ${
                  isCurrent ? 'text-emerald-100' : 'text-amber-100'
                }`}
              >
                {banner.movingInfo.location}
              </p>
            </div>
          </div>
          {banner.movingInfo.isInferredLocation && (
            <span className="shrink-0 rounded-md border border-white/15 bg-slate-950/50 px-2 py-0.5 text-[10px] font-semibold text-white/75 whitespace-nowrap">
              장소 확인
            </span>
          )}
        </div>
      </div>

      <div
        className={`flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-xs ${theme.cardDivider}`}
      >
        <span className="inline-flex items-center gap-1.5 font-semibold text-white/90">
          <UserRound
            className={`h-3.5 w-3.5 shrink-0 ${isCurrent ? 'text-emerald-300' : 'text-amber-300'}`}
            aria-hidden="true"
          />
          <span>{teacherLabel || '담당 교사 미지정'}</span>
        </span>
        <span className="font-mono-tabular font-medium text-white/70">
          {banner.startText} ~ {banner.endText}
        </span>
      </div>
    </article>
  );
};

interface MealCategoryMeta {
  label: '주식' | '국·탕' | '메인요리' | '나물·생채' | '후식' | '부찬';
  badgeClass: string;
}

function classifyMealDish(dishName: string): MealCategoryMeta {
  const name = dishName.replace(/\s+/g, '');

  if (/(덮밥|비빔밥|볶음밥|밥|죽|국수|면)/.test(name)) {
    return {
      label: '주식',
      badgeClass: 'border-amber-400/30 bg-amber-500/15 text-amber-200',
    };
  }
  if (/(국|탕|찌개|전골|수제비)/.test(name)) {
    return {
      label: '국·탕',
      badgeClass: 'border-sky-400/30 bg-sky-500/15 text-sky-200',
    };
  }
  if (/(고기|구이|찜|볶음|튀김|돈육|닭|오리|생선|갈비|불고기|스테이크|까스)/.test(name)) {
    return {
      label: '메인요리',
      badgeClass: 'border-rose-400/30 bg-rose-500/15 text-rose-200',
    };
  }
  if (/(나물|무침|겉절이|김치|깍두기|샐러드|생채|절임)/.test(name)) {
    return {
      label: '나물·생채',
      badgeClass: 'border-emerald-400/30 bg-emerald-500/15 text-emerald-200',
    };
  }
  if (/(음료|우유|주스|과일|떡|빵|요거트|요구르트|케이크)/.test(name)) {
    return {
      label: '후식',
      badgeClass: 'border-violet-400/30 bg-violet-500/15 text-violet-200',
    };
  }
  return {
    label: '부찬',
    badgeClass: 'border-indigo-400/30 bg-indigo-500/15 text-indigo-200',
  };
}

function formatMealCaloriesLabel(rawCalories?: string): string {
  const clean = (rawCalories || '').trim();
  if (!clean) return '';
  const numMatch = /(\d+(?:\.\d+)?)/.exec(clean.replace(/,/g, ''));
  if (!numMatch) return clean;
  const kcal = Math.round(Number(numMatch[1]));
  if (!Number.isFinite(kcal) || kcal <= 0) return '';
  return `${kcal} kcal`;
}

const MealWidgetCard: React.FC<{
  config: StandbyWidgetSettings['meal'];
  theme: StandbyThemeTokens;
  gasUrl?: string;
}> = ({ config, theme, gasUrl }) => {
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

  const displayDishes = useMemo(() => {
    if (!activeCourse) return [];
    return activeCourse.dishes
      .map((item) => sanitizeMealDishName(item))
      .filter(Boolean)
      .slice(0, 10);
  }, [activeCourse]);

  const caloriesLabel = useMemo(
    () => formatMealCaloriesLabel(activeCourse?.calories),
    [activeCourse?.calories],
  );

  const isDenseList = displayDishes.length > 8;

  const isConfigured =
    hasSchoolCode ||
    Boolean(config.customLunchMenu?.trim()) ||
    Boolean(config.customDinnerMenu?.trim());

  return (
    <article
      className={`flex flex-col justify-between rounded-2xl border p-5 sm:p-6 text-left select-none transition-colors duration-200 ${theme.cardSurface}`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className={`flex items-center gap-2 text-xs sm:text-sm font-medium min-w-0 ${theme.cardMutedText}`}>
          <span className={`font-semibold whitespace-nowrap ${theme.mealTitle}`}>학교 급식</span>
          {config.schoolName && (
            <>
              <span aria-hidden="true">·</span>
              <span className={`truncate ${theme.cardSecondaryText}`}>{config.schoolName}</span>
            </>
          )}
        </div>
        {activeCourse && displayDishes.length > 0 && (
          <div className="flex items-center gap-2 shrink-0">
            <span className={`text-xs font-semibold whitespace-nowrap ${theme.mealTypeText}`}>
              {activeCourse.mealType}
            </span>
            {caloriesLabel && (
              <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/35 bg-amber-500/15 px-2.5 py-0.5 font-mono-tabular text-[11px] font-semibold text-amber-200 whitespace-nowrap">
                <Flame className="h-3 w-3 text-orange-300 shrink-0" aria-hidden="true" />
                <span>{caloriesLabel}</span>
              </span>
            )}
          </div>
        )}
      </div>

      <div className="my-3.5 flex-1 flex flex-col justify-center">
        {!isConfigured ? (
          <div className="py-1 space-y-1.5">
            <div className={`flex items-center gap-2 ${theme.cardSecondaryText}`}>
              <Utensils className="h-4 w-4 text-emerald-300 shrink-0" />
              <p className="text-xs sm:text-sm font-semibold">등록된 학교 급식 정보가 없습니다</p>
            </div>
            <p className={`text-xs leading-relaxed break-keep ${theme.cardMutedText}`}>
              관리자 화면에서 학교 식단을 설정하면 모든 교실에 오늘의 급식이 자동으로 표시됩니다.
            </p>
          </div>
        ) : loading && !activeCourse ? (
          <div className="space-y-1.5 py-1" aria-busy="true">
            <div className={`h-8 rounded-lg ${theme.cardSkeleton}`} />
            <div className={`h-8 rounded-lg ${theme.cardSkeleton}`} />
            <div className={`h-8 rounded-lg ${theme.cardSkeletonSoft}`} />
            <div className={`h-8 rounded-lg ${theme.cardSkeletonSoft}`} />
            <div className={`h-8 rounded-lg ${theme.cardSkeletonSoft}`} />
          </div>
        ) : error && !activeCourse ? (
          <div className="py-2">
            <p className={`text-xs ${theme.cardMutedText}`}>{error}</p>
          </div>
        ) : activeCourse && displayDishes.length > 0 ? (
          <ul className={isDenseList ? 'space-y-1' : 'space-y-1.5'}>
            {displayDishes.map((dish, idx) => {
              const category = classifyMealDish(dish);
              return (
                <li
                  key={`${dish}-${idx}`}
                  className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 transition-colors duration-200 ${theme.mealSlotSurface} ${
                    isDenseList ? 'py-1' : 'py-1.5'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    <span
                      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md font-mono-tabular text-[11px] font-bold ${theme.mealIndexBadge}`}
                    >
                      {idx + 1}
                    </span>
                    <span className="min-w-0 truncate text-xs sm:text-sm font-semibold text-white/95">
                      {dish}
                    </span>
                  </div>
                  <span
                    className={`shrink-0 whitespace-nowrap rounded-full border px-2 py-0.5 text-[10px] font-semibold leading-tight ${category.badgeClass}`}
                  >
                    {category.label}
                  </span>
                </li>
              );
            })}
          </ul>
        ) : (
          <div className="py-1 space-y-1">
            <p className={`text-xs sm:text-sm font-medium ${theme.cardSecondaryText}`}>
              {dateLabel} 등록된 급식 식단이 없습니다.
            </p>
            <p className={`text-xs ${theme.cardSubtleText}`}>
              주말·휴업일이거나 식단 미등록 일자입니다.
            </p>
          </div>
        )}
      </div>

      {activeCourse && displayDishes.length > 0 && (
        <div
          className={`flex flex-wrap items-center justify-between gap-2 pt-2 text-xs font-mono-tabular ${theme.cardMutedText}`}
        >
          <span>총 {displayDishes.length}가지 메뉴 · 영양균형 식단</span>
          <span className={`font-sans text-[11px] whitespace-nowrap ${theme.cardSubtleText}`}>
            알레르기 유발 식품 주의
          </span>
        </div>
      )}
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
  theme: StandbyThemeTokens;
  roomCode?: string;
  roomName?: string;
  classPeriods?: ClassPeriod[];
  todayWeekday: ReturnType<typeof getTodayKstWeekdayInfo>;
  kstMinutes: number;
  periods: TimetablePeriodItem[];
  loading: boolean;
  error: string;
}> = ({
  theme,
  roomCode,
  roomName,
  classPeriods,
  todayWeekday,
  kstMinutes,
  periods,
  loading,
  error,
}) => {
  const cleanRoomCode = (roomCode || '').trim();
  const formattedClassTitle = useMemo(() => {
    const label = (roomName || '').trim() || formatClassName(cleanRoomCode);
    return label || cleanRoomCode;
  }, [cleanRoomCode, roomName]);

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
    <article
      className={`flex flex-col justify-between rounded-2xl border p-5 sm:p-6 text-left select-none transition-colors duration-200 ${theme.cardSurface}`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className={`flex items-center gap-2 text-xs sm:text-sm font-medium min-w-0 ${theme.cardMutedText}`}>
          <span className={`font-semibold whitespace-nowrap ${theme.timetableTitle}`}>오늘의 시간표</span>
          {formattedClassTitle && (
            <>
              <span aria-hidden="true">·</span>
              <span className={`truncate ${theme.cardSecondaryText}`}>{formattedClassTitle}</span>
            </>
          )}
        </div>
        <span className={`text-xs font-semibold whitespace-nowrap shrink-0 ${theme.timetableDayText}`}>
          {todayWeekday.koFull}
        </span>
      </div>

      <div className="my-3.5 flex-1 flex flex-col justify-center">
        {showEmptyRegularMessage ? (
          <div className="py-3">
            <p className={`text-xs sm:text-sm font-medium break-keep ${theme.cardSecondaryText}`}>
              오늘은 등록된 정규 수업 시간표가 없습니다.
            </p>
          </div>
        ) : loading && periods.length === 0 ? (
          <div className="space-y-2 py-1" aria-busy="true">
            <div className={`h-5 rounded ${theme.cardSkeleton}`} />
            <div className={`h-5 rounded ${theme.cardSkeleton}`} />
            <div className={`h-5 rounded ${theme.cardSkeletonSoft}`} />
            <div className={`h-5 rounded ${theme.cardSkeletonSoft}`} />
          </div>
        ) : error && periods.length === 0 ? (
          <div className="py-2">
            <p className={`text-xs break-keep ${theme.cardMutedText}`}>{error}</p>
          </div>
        ) : (
          <ul className="space-y-1">
            {periods.map((item) => {
              const isHighlighted = highlight?.period === item.period;
              const isCurrent = isHighlighted && highlight.kind === 'current';
              const teacherLabel = formatTeacherHonorific(item.teacher);
              return (
                <li
                  key={item.period}
                  className={`flex items-center justify-between gap-2 rounded-lg px-2.5 py-1 transition-colors ${
                    isHighlighted
                      ? `border ${theme.timetableActiveRow}`
                      : 'border border-transparent'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0 flex-1 text-xs sm:text-sm">
                    <span
                      className={`font-mono-tabular font-bold whitespace-nowrap shrink-0 ${
                        isHighlighted ? 'text-amber-300' : theme.cardMutedText
                      }`}
                    >
                      {item.period}교시
                    </span>
                    <span className={`shrink-0 ${theme.timetablePipe}`} aria-hidden="true">
                      |
                    </span>
                    <span
                      className={`min-w-0 truncate font-semibold ${
                        isHighlighted ? 'text-white' : 'text-white/95'
                      }`}
                    >
                      {item.subject}
                    </span>
                    {teacherLabel && (
                      <>
                        <span className={`shrink-0 ${theme.timetablePipe}`} aria-hidden="true">
                          |
                        </span>
                        <span
                          className={`text-xs whitespace-nowrap shrink-0 ${
                            isHighlighted ? 'text-amber-100/90 font-medium' : theme.cardMutedText
                          }`}
                        >
                          {teacherLabel}
                        </span>
                      </>
                    )}
                  </div>
                  {isHighlighted && (
                    <span
                      className={`shrink-0 rounded-md border px-1.5 py-0.5 text-[10px] font-bold whitespace-nowrap ${theme.timetableActiveBadge}`}
                    >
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
        <div
          className={`flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-xs font-mono-tabular ${theme.cardDivider} ${theme.cardMutedText}`}
        >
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
  theme: themeProp,
  gasUrl,
  roomCode,
  roomName,
  classPeriods,
}) => {
  const [todayYmd, setTodayYmd] = useState(() => getTodayKstYmd().ymd);
  const [todayWeekday, setTodayWeekday] = useState(() => getTodayKstWeekdayInfo());
  const [kstMinutes, setKstMinutes] = useState(() => getKstMinutesOfDay());
  const [periods, setPeriods] = useState<TimetablePeriodItem[]>([]);
  const [timetableLoading, setTimetableLoading] = useState(false);
  const [timetableError, setTimetableError] = useState('');

  // 자정 경과 시 요일/날짜 갱신 및 20초마다 현재/다음 교시 이동수업 전환 시각 체크
  useEffect(() => {
    const timer = window.setInterval(() => {
      const nextYmd = getTodayKstYmd().ymd;
      setTodayYmd((prev) => (prev === nextYmd ? prev : nextYmd));
      setTodayWeekday((prev) => {
        const next = getTodayKstWeekdayInfo();
        return prev.key === next.key ? prev : next;
      });
      setKstMinutes(getKstMinutesOfDay());
    }, 20_000);
    return () => window.clearInterval(timer);
  }, []);

  const cleanRoomCode = (roomCode || '').trim();
  const effectiveApiUrl = (settings.timetable?.apiUrl || '').trim() || DEFAULT_TTIME_API_URL;
  const shouldLoadTimetable =
    Boolean(settings.enabled) &&
    Boolean(cleanRoomCode) &&
    (Boolean(settings.timetable?.enabled) || Boolean(settings.weather?.enabled));

  const loadTimetable = useCallback(async () => {
    if (!shouldLoadTimetable || todayWeekday.isWeekend || !effectiveApiUrl) {
      setPeriods([]);
      setTimetableError('');
      setTimetableLoading(false);
      return;
    }

    setTimetableLoading(true);
    setTimetableError('');
    try {
      const result = await fetchTtimeTimetable(effectiveApiUrl, cleanRoomCode);
      setPeriods(result.periods.slice(0, 7));
    } catch (err) {
      setTimetableError(err instanceof Error ? err.message : '시간표를 불러오지 못했습니다.');
    } finally {
      setTimetableLoading(false);
    }
  }, [cleanRoomCode, effectiveApiUrl, shouldLoadTimetable, todayWeekday.isWeekend, todayYmd]);

  useEffect(() => {
    void loadTimetable();
    if (!shouldLoadTimetable || todayWeekday.isWeekend) return;
    const timer = window.setInterval(() => {
      void loadTimetable();
    }, TIMETABLE_REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [loadTimetable, shouldLoadTimetable, todayWeekday.isWeekend]);

  const movingClassBanner = useMemo(
    () =>
      resolveMovingClassBanner(
        periods,
        classPeriods,
        kstMinutes,
        todayWeekday.isWeekend,
        cleanRoomCode,
        roomName,
      ),
    [classPeriods, cleanRoomCode, kstMinutes, periods, roomName, todayWeekday.isWeekend],
  );

  const theme = themeProp || getStandbyThemeTokens(settings.theme);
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
      if (movingClassBanner) {
        return (
          <MovingClassWidgetCard
            key="weather-moving"
            banner={movingClassBanner}
            theme={theme}
          />
        );
      }
      return <WeatherWidgetCard key="weather" config={settings.weather} theme={theme} />;
    }
    if (key === 'meal') {
      return <MealWidgetCard key="meal" config={settings.meal} theme={theme} gasUrl={gasUrl} />;
    }
    return (
      <TimetableWidgetCard
        key="timetable"
        theme={theme}
        roomCode={roomCode}
        roomName={roomName}
        classPeriods={classPeriods}
        todayWeekday={todayWeekday}
        kstMinutes={kstMinutes}
        periods={periods}
        loading={timetableLoading}
        error={timetableError}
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

