export type WeatherIconKind =
  | 'sun'
  | 'partly-cloudy'
  | 'cloudy'
  | 'fog'
  | 'rain'
  | 'snow'
  | 'storm';

export interface WeatherData {
  temperature: number;
  apparentTemperature: number;
  humidity: number;
  windSpeed: number;
  minTemp: number | null;
  maxTemp: number | null;
  weatherCode: number;
  conditionLabel: string;
  icon: WeatherIconKind;
  pm10: number | null;
  pm25: number | null;
  pm10Grade: string | null;
  fetchedAt: string;
}

export interface WeatherLocationResult {
  name: string;
  region: string;
  latitude: number;
  longitude: number;
}

export interface NeisSchoolSearchResult {
  officeCode: string;
  officeName: string;
  schoolCode: string;
  schoolName: string;
  address: string;
}

export interface MealCourse {
  mealType: '조식' | '중식' | '석식';
  dishes: string[];
  calories: string;
  source: 'neis' | 'custom';
}

export interface DailyMealResult {
  dateLabel: string;
  ymd: string;
  courses: MealCourse[];
}

export function mapWmoWeatherCode(code: number): {
  label: string;
  icon: WeatherIconKind;
} {
  if (code === 0) return { label: '맑음', icon: 'sun' };
  if (code === 1 || code === 2) return { label: '구름 조금', icon: 'partly-cloudy' };
  if (code === 3) return { label: '흐림', icon: 'cloudy' };
  if (code === 45 || code === 48) return { label: '안개', icon: 'fog' };
  if (code >= 51 && code <= 57) return { label: '이슬비', icon: 'rain' };
  if (code >= 61 && code <= 67) return { label: '비', icon: 'rain' };
  if (code >= 71 && code <= 77) return { label: '눈', icon: 'snow' };
  if (code >= 80 && code <= 82) return { label: '소나기', icon: 'rain' };
  if (code >= 85 && code <= 86) return { label: '눈보라', icon: 'snow' };
  if (code >= 95) return { label: '천둥번개', icon: 'storm' };
  return { label: '흐림', icon: 'cloudy' };
}

export function evaluatePm10Grade(pm10: number | null): string | null {
  if (pm10 === null || !Number.isFinite(pm10)) return null;
  if (pm10 <= 30) return '좋음';
  if (pm10 <= 80) return '보통';
  if (pm10 <= 150) return '나쁨';
  return '매우나쁨';
}

export async function fetchWeatherAndAirQuality(
  latitude: number,
  longitude: number,
): Promise<WeatherData> {
  const forecastUrl =
    `https://api.open-meteo.com/v1/forecast` +
    `?latitude=${encodeURIComponent(String(latitude))}` +
    `&longitude=${encodeURIComponent(String(longitude))}` +
    `&current=temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m` +
    `&daily=temperature_2m_max,temperature_2m_min` +
    `&timezone=Asia%2FSeoul` +
    `&forecast_days=1`;

  const airUrl =
    `https://air-quality-api.open-meteo.com/v1/air-quality` +
    `?latitude=${encodeURIComponent(String(latitude))}` +
    `&longitude=${encodeURIComponent(String(longitude))}` +
    `&current=pm10,pm2_5` +
    `&timezone=Asia%2FSeoul`;

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 10000);

  try {
    const [forecastRes, airRes] = await Promise.allSettled([
      fetch(forecastUrl, { signal: controller.signal, cache: 'no-store' }),
      fetch(airUrl, { signal: controller.signal, cache: 'no-store' }),
    ]);

    if (forecastRes.status !== 'fulfilled' || !forecastRes.value.ok) {
      throw new Error('날씨 정보를 불러오지 못했습니다.');
    }

    const forecastJson = (await forecastRes.value.json()) as {
      current?: {
        temperature_2m?: number;
        relative_humidity_2m?: number;
        apparent_temperature?: number;
        weather_code?: number;
        wind_speed_10m?: number;
      };
      daily?: {
        temperature_2m_max?: number[];
        temperature_2m_min?: number[];
      };
    };

    const current = forecastJson.current;
    if (!current || typeof current.temperature_2m !== 'number') {
      throw new Error('유효한 날씨 데이터가 없습니다.');
    }

    let pm10: number | null = null;
    let pm25: number | null = null;
    if (airRes.status === 'fulfilled' && airRes.value.ok) {
      try {
        const airJson = (await airRes.value.json()) as {
          current?: { pm10?: number; pm2_5?: number };
        };
        if (typeof airJson.current?.pm10 === 'number') {
          pm10 = Math.round(airJson.current.pm10);
        }
        if (typeof airJson.current?.pm2_5 === 'number') {
          pm25 = Math.round(airJson.current.pm2_5);
        }
      } catch {
        // 대기질 정보 실패 시 날씨만 표시
      }
    }

    const code = typeof current.weather_code === 'number' ? current.weather_code : 0;
    const mapped = mapWmoWeatherCode(code);

    const minArr = forecastJson.daily?.temperature_2m_min;
    const maxArr = forecastJson.daily?.temperature_2m_max;

    return {
      temperature: Math.round(current.temperature_2m * 10) / 10,
      apparentTemperature:
        typeof current.apparent_temperature === 'number'
          ? Math.round(current.apparent_temperature * 10) / 10
          : Math.round(current.temperature_2m * 10) / 10,
      humidity:
        typeof current.relative_humidity_2m === 'number'
          ? Math.round(current.relative_humidity_2m)
          : 0,
      windSpeed:
        typeof current.wind_speed_10m === 'number'
          ? Math.round(current.wind_speed_10m * 10) / 10
          : 0,
      minTemp:
        Array.isArray(minArr) && typeof minArr[0] === 'number'
          ? Math.round(minArr[0])
          : null,
      maxTemp:
        Array.isArray(maxArr) && typeof maxArr[0] === 'number'
          ? Math.round(maxArr[0])
          : null,
      weatherCode: code,
      conditionLabel: mapped.label,
      icon: mapped.icon,
      pm10,
      pm25,
      pm10Grade: evaluatePm10Grade(pm10),
      fetchedAt: new Date().toISOString(),
    };
  } finally {
    window.clearTimeout(timer);
  }
}

export async function searchWeatherLocations(query: string): Promise<WeatherLocationResult[]> {
  const clean = query.trim();
  if (!clean) return [];

  const url =
    `https://geocoding-api.open-meteo.com/v1/search` +
    `?name=${encodeURIComponent(clean)}&count=6&language=ko&format=json`;

  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) {
    throw new Error('지역 검색에 실패했습니다.');
  }
  const data = (await res.json()) as {
    results?: Array<{
      name?: string;
      admin1?: string;
      country?: string;
      latitude?: number;
      longitude?: number;
    }>;
  };

  if (!Array.isArray(data.results)) return [];
  return data.results
    .filter(
      (item): item is { name: string; admin1?: string; country?: string; latitude: number; longitude: number } =>
        Boolean(item.name) &&
        typeof item.latitude === 'number' &&
        typeof item.longitude === 'number',
    )
    .map((item) => ({
      name: item.name,
      region: [item.admin1, item.country].filter(Boolean).join(' · '),
      latitude: item.latitude,
      longitude: item.longitude,
    }));
}

export function getTodayKstYmd(date: Date = new Date()): {
  ymd: string;
  dateLabel: string;
} {
  const formatter = new Intl.DateTimeFormat('ko-KR', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    weekday: 'short',
  });
  const parts = formatter.formatToParts(date);
  const year = parts.find((p) => p.type === 'year')?.value || String(date.getFullYear());
  const month = parts.find((p) => p.type === 'month')?.value || '01';
  const day = parts.find((p) => p.type === 'day')?.value || '01';
  const weekday = parts.find((p) => p.type === 'weekday')?.value || '';

  return {
    ymd: `${year}${month}${day}`,
    dateLabel: `${Number(month)}월 ${Number(day)}일 (${weekday})`,
  };
}

export function sanitizeMealDishName(rawItem: string): string {
  return String(rawItem || '')
    .replace(/<[^>]+>/g, '')
    // 나이스 알레르기 번호 괄호 표기 제거 (예: (1.2.5.6.), (2)) — (콩나물), (대패) 등 식재료 괄호는 유지
    .replace(/\s*\(\s*\d+(?:\s*[.,]\s*\d+)*\.?\s*\)/g, '')
    // 괄호 없이 끝부분에 붙은 알레르기 번호 표기 제거 (예: "김치찌개 5.6.9.", "우유 2.")
    .replace(/\s+\d+(?:\.\d+)*\.\s*$/g, '')
    .replace(/\s+\d+(?:\.\d+)+\s*$/g, '')
    // 메뉴명 앞이나 중간에 포함된 불필요 특수문자($, @, *, #) 제거
    .replace(/^[\s$@*#]+/, '')
    .replace(/[$@*#]+/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export function parseNeisDishText(rawDishHtml: string): string[] {
  if (!rawDishHtml) return [];
  return rawDishHtml
    .split(/<br\s*\/?>|\n/gi)
    .map((line) => sanitizeMealDishName(line))
    .filter(Boolean);
}

export function parseCustomMenuText(rawText?: string): string[] {
  if (!rawText || !rawText.trim()) return [];
  return rawText
    .split(/\r?\n|,/)
    .map((item) => sanitizeMealDishName(item))
    .filter(Boolean);
}

interface NeisMealRow {
  MMEAL_SC_NM?: string;
  DDISH_NM?: string;
  CAL_INFO?: string;
}

export function extractMealCoursesFromNeisPayload(json: unknown): MealCourse[] {
  if (!json || typeof json !== 'object') return [];
  const root = json as {
    mealServiceDietInfo?: Array<{
      head?: unknown;
      row?: NeisMealRow[];
    }>;
  };
  const blocks = root.mealServiceDietInfo;
  if (!Array.isArray(blocks)) return [];
  const rowBlock = blocks.find((b) => Array.isArray(b.row));
  if (!rowBlock || !Array.isArray(rowBlock.row)) return [];

  const courses: MealCourse[] = [];
  for (const r of rowBlock.row) {
    const rawType = (r.MMEAL_SC_NM || '').trim();
    const mealType: MealCourse['mealType'] =
      rawType === '조식' || rawType === '석식' ? rawType : '중식';
    const dishes = parseNeisDishText(r.DDISH_NM || '');
    if (dishes.length === 0) continue;
    courses.push({
      mealType,
      dishes,
      calories: (r.CAL_INFO || '').trim(),
      source: 'neis',
    });
  }
  return courses;
}

interface NeisSchoolRow {
  ATPT_OFCDC_SC_CODE?: string;
  ATPT_OFCDC_SC_NM?: string;
  SD_SCHUL_CODE?: string;
  SCHUL_NM?: string;
  ORG_RDNMA?: string;
}

export function extractSchoolsFromNeisPayload(json: unknown): NeisSchoolSearchResult[] {
  if (!json || typeof json !== 'object') return [];
  const root = json as {
    schoolInfo?: Array<{
      head?: unknown;
      row?: NeisSchoolRow[];
    }>;
  };
  const blocks = root.schoolInfo;
  if (!Array.isArray(blocks)) return [];
  const rowBlock = blocks.find((b) => Array.isArray(b.row));
  if (!rowBlock || !Array.isArray(rowBlock.row)) return [];

  return rowBlock.row
    .filter((r) => Boolean(r.ATPT_OFCDC_SC_CODE && r.SD_SCHUL_CODE && r.SCHUL_NM))
    .map((r) => ({
      officeCode: (r.ATPT_OFCDC_SC_CODE || '').trim(),
      officeName: (r.ATPT_OFCDC_SC_NM || '').trim(),
      schoolCode: (r.SD_SCHUL_CODE || '').trim(),
      schoolName: (r.SCHUL_NM || '').trim(),
      address: (r.ORG_RDNMA || '').trim(),
    }));
}

export interface NeisMealInspection {
  courses: MealCourse[];
  resultCode: string;
  resultMessage: string;
}

export const KOREA_EDUCATION_OFFICES: ReadonlyArray<{ code: string; name: string }> = [
  { code: 'B10', name: '서울특별시교육청' },
  { code: 'C10', name: '부산광역시교육청' },
  { code: 'D10', name: '대구광역시교육청' },
  { code: 'E10', name: '인천광역시교육청' },
  { code: 'F10', name: '광주광역시교육청' },
  { code: 'G10', name: '대전광역시교육청' },
  { code: 'H10', name: '울산광역시교육청' },
  { code: 'I10', name: '세종특별자치시교육청' },
  { code: 'J10', name: '경기도교육청' },
  { code: 'K10', name: '강원특별자치도교육청' },
  { code: 'M10', name: '충청북도교육청' },
  { code: 'N10', name: '충청남도교육청' },
  { code: 'P10', name: '전북특별자치도교육청' },
  { code: 'Q10', name: '전라남도교육청' },
  { code: 'R10', name: '경상북도교육청' },
  { code: 'S10', name: '경상남도교육청' },
  { code: 'T10', name: '제주특별자치도교육청' },
];

export function inspectNeisMealPayload(json: unknown): NeisMealInspection {
  const courses = extractMealCoursesFromNeisPayload(json);
  if (!json || typeof json !== 'object') {
    return { courses, resultCode: '', resultMessage: '' };
  }

  const root = json as {
    RESULT?: { CODE?: string; MESSAGE?: string };
    mealServiceDietInfo?: Array<{
      head?: Array<{ RESULT?: { CODE?: string; MESSAGE?: string } }>;
    }>;
  };

  if (root.RESULT) {
    return {
      courses,
      resultCode: (root.RESULT.CODE || '').trim(),
      resultMessage: (root.RESULT.MESSAGE || '').trim(),
    };
  }

  const headBlock = Array.isArray(root.mealServiceDietInfo)
    ? root.mealServiceDietInfo.find((b) => Array.isArray(b.head))
    : undefined;
  const headResult = headBlock?.head?.find((h) => Boolean(h.RESULT))?.RESULT;

  return {
    courses,
    resultCode: (headResult?.CODE || '').trim(),
    resultMessage: (headResult?.MESSAGE || '').trim(),
  };
}

export async function searchNeisSchoolsDirect(
  schoolName: string,
  neisApiKey?: string,
): Promise<NeisSchoolSearchResult[]> {
  const cleanName = schoolName.trim();
  if (!cleanName) return [];
  const url = new URL('https://open.neis.go.kr/hub/schoolInfo');
  url.searchParams.set('Type', 'json');
  url.searchParams.set('pIndex', '1');
  url.searchParams.set('pSize', '10');
  url.searchParams.set('SCHUL_NM', cleanName);
  if (neisApiKey?.trim()) {
    url.searchParams.set('KEY', neisApiKey.trim());
  }

  const res = await fetch(url.toString(), { cache: 'no-store' });
  if (!res.ok) {
    throw new Error(`나이스 학교 검색 응답 오류 (HTTP ${res.status})`);
  }
  const json = await res.json();
  return extractSchoolsFromNeisPayload(json);
}

export async function fetchNeisMealsDirectRaw(params: {
  officeCode: string;
  schoolCode: string;
  ymd: string;
  neisApiKey?: string;
}): Promise<NeisMealInspection> {
  const url = new URL('https://open.neis.go.kr/hub/mealServiceDietInfo');
  url.searchParams.set('Type', 'json');
  url.searchParams.set('pIndex', '1');
  url.searchParams.set('pSize', '5');
  url.searchParams.set('ATPT_OFCDC_SC_CODE', params.officeCode.trim());
  url.searchParams.set('SD_SCHUL_CODE', params.schoolCode.trim());
  url.searchParams.set('MLSV_YMD', params.ymd);
  if (params.neisApiKey?.trim()) {
    url.searchParams.set('KEY', params.neisApiKey.trim());
  }

  const res = await fetch(url.toString(), { cache: 'no-store' });
  if (!res.ok) {
    throw new Error(`나이스 급식 조회 응답 오류 (HTTP ${res.status})`);
  }
  const json = await res.json();
  return inspectNeisMealPayload(json);
}

export async function fetchNeisMealsDirect(params: {
  officeCode: string;
  schoolCode: string;
  ymd: string;
  neisApiKey?: string;
}): Promise<MealCourse[]> {
  const inspected = await fetchNeisMealsDirectRaw(params);
  return inspected.courses;
}

export async function searchSchoolsUnified(
  schoolName: string,
  neisApiKey?: string,
  gasUrl?: string,
): Promise<NeisSchoolSearchResult[]> {
  if (gasUrl && gasUrl.trim()) {
    try {
      const { searchNeisSchoolsViaGas } = await import('./gasApi');
      const proxyRes = await searchNeisSchoolsViaGas(gasUrl, schoolName, neisApiKey);
      if (proxyRes && proxyRes.neisPayload) {
        return extractSchoolsFromNeisPayload(proxyRes.neisPayload);
      }
    } catch {
      // 구버전 Code.gs 등 미지원 시 직접 호출로 폴백
    }
  }
  return searchNeisSchoolsDirect(schoolName, neisApiKey);
}

export async function testNeisMealsUnified(params: {
  officeCode: string;
  schoolCode: string;
  ymd: string;
  neisApiKey?: string;
  gasUrl?: string;
}): Promise<NeisMealInspection> {
  if (params.gasUrl && params.gasUrl.trim()) {
    try {
      const { fetchNeisMealsViaGas } = await import('./gasApi');
      const proxyRes = await fetchNeisMealsViaGas(params.gasUrl, params);
      if (proxyRes && proxyRes.neisPayload) {
        return inspectNeisMealPayload(proxyRes.neisPayload);
      }
    } catch {
      // 구버전 Code.gs 등 미지원 시 직접 호출로 폴백
    }
  }
  return fetchNeisMealsDirectRaw(params);
}

export async function fetchMealsUnified(params: {
  officeCode: string;
  schoolCode: string;
  ymd: string;
  neisApiKey?: string;
  gasUrl?: string;
}): Promise<MealCourse[]> {
  const inspected = await testNeisMealsUnified(params);
  return inspected.courses;
}

export async function compressLogoFileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('이미지 파일(PNG, JPG, WebP, SVG)만 업로드할 수 있습니다.'));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('이미지 파일을 읽는 중 오류가 발생했습니다.'));
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!dataUrl) {
        reject(new Error('이미지 데이터를 변환할 수 없습니다.'));
        return;
      }

      // SVG 등 작은 파일이거나 이미 12KB 이하인 경우 그대로 사용
      if (file.type === 'image/svg+xml' && dataUrl.length <= 16000) {
        resolve(dataUrl);
        return;
      }

      const img = new Image();
      img.onerror = () => reject(new Error('이미지를 불러올 수 없습니다.'));
      img.onload = () => {
        const maxDim = 320;
        let width = img.naturalWidth || 320;
        let height = img.naturalHeight || 320;
        if (width > maxDim || height > maxDim) {
          const scale = Math.min(maxDim / width, maxDim / height);
          width = Math.max(1, Math.round(width * scale));
          height = Math.max(1, Math.round(height * scale));
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('브라우저 캔버스 변환을 지원하지 않습니다.'));
          return;
        }
        ctx.clearRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);

        // 투명 배경 보존을 위해 WebP 우선 시도 후 PNG 폴백
        const webpUrl = canvas.toDataURL('image/webp', 0.85);
        if (webpUrl.startsWith('data:image/webp') && webpUrl.length <= 24000) {
          resolve(webpUrl);
          return;
        }
        const pngUrl = canvas.toDataURL('image/png');
        if (pngUrl.length <= 28000) {
          resolve(pngUrl);
          return;
        }
        const jpgUrl = canvas.toDataURL('image/jpeg', 0.8);
        resolve(jpgUrl);
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}

export type KstWeekdayKey = 'sun' | 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat';

export interface KstWeekdayInfo {
  key: KstWeekdayKey;
  koShort: string;
  koFull: string;
  isoIndex: number; // 0=Sun, 1=Mon ... 6=Sat
  isWeekend: boolean;
}

const WEEKDAY_TABLE: Record<string, KstWeekdayInfo> = {
  일: { key: 'sun', koShort: '일', koFull: '일요일', isoIndex: 0, isWeekend: true },
  월: { key: 'mon', koShort: '월', koFull: '월요일', isoIndex: 1, isWeekend: false },
  화: { key: 'tue', koShort: '화', koFull: '화요일', isoIndex: 2, isWeekend: false },
  수: { key: 'wed', koShort: '수', koFull: '수요일', isoIndex: 3, isWeekend: false },
  목: { key: 'thu', koShort: '목', koFull: '목요일', isoIndex: 4, isWeekend: false },
  금: { key: 'fri', koShort: '금', koFull: '금요일', isoIndex: 5, isWeekend: false },
  토: { key: 'sat', koShort: '토', koFull: '토요일', isoIndex: 6, isWeekend: true },
};

export function getTodayKstWeekdayInfo(date: Date = new Date()): KstWeekdayInfo {
  try {
    const weekday = new Intl.DateTimeFormat('ko-KR', {
      timeZone: 'Asia/Seoul',
      weekday: 'short',
    }).format(date);
    const cleaned = weekday.replace(/[^일월화수목금토]/g, '');
    if (WEEKDAY_TABLE[cleaned]) {
      return WEEKDAY_TABLE[cleaned];
    }
  } catch {
    // 폴백
  }
  const idx = date.getDay();
  const keys = ['일', '월', '화', '수', '목', '금', '토'];
  return WEEKDAY_TABLE[keys[idx]] || WEEKDAY_TABLE['월'];
}

export interface TimetablePeriodItem {
  period: number;
  subject: string;
  teacher: string;
  room?: string;
  isMoving?: boolean;
}

export interface MovingClassInfo {
  location: string;
  isInferredLocation: boolean;
  cleanSubject: string;
}

export interface TtimeTimetableResult {
  classId: string;
  className?: string;
  dayLabel: string;
  isWeekend: boolean;
  periods: TimetablePeriodItem[];
  hasWeeklyData: boolean;
  previewDayLabel?: string;
  previewPeriods?: TimetablePeriodItem[];
  requestUrl: string;
}

function normalizeDayToken(raw: unknown): KstWeekdayKey | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    const mapNum: Record<number, KstWeekdayKey> = {
      0: 'sun',
      1: 'mon',
      2: 'tue',
      3: 'wed',
      4: 'thu',
      5: 'fri',
      6: 'sat',
    };
    return mapNum[raw] || null;
  }
  const s = String(raw).trim().toLowerCase();
  if (!s) return null;
  if (s === '월' || s === '월요일' || s === 'mon' || s === 'monday') return 'mon';
  if (s === '화' || s === '화요일' || s === 'tue' || s === 'tues' || s === 'tuesday') return 'tue';
  if (s === '수' || s === '수요일' || s === 'wed' || s === 'wednesday') return 'wed';
  if (s === '목' || s === '목요일' || s === 'thu' || s === 'thur' || s === 'thurs' || s === 'thursday')
    return 'thu';
  if (s === '금' || s === '금요일' || s === 'fri' || s === 'friday') return 'fri';
  if (s === '토' || s === '토요일' || s === 'sat' || s === 'saturday') return 'sat';
  if (s === '일' || s === '일요일' || s === 'sun' || s === 'sunday') return 'sun';
  return null;
}

function parsePeriodNumber(raw: unknown, fallbackIndex?: number): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return Math.round(raw);
  }
  if (typeof raw === 'string') {
    const m = raw.match(/\d+/);
    if (m) return Number(m[0]);
  }
  if (typeof fallbackIndex === 'number') {
    return fallbackIndex + 1;
  }
  return null;
}

function parseSinglePeriodEntry(entry: unknown, index?: number): TimetablePeriodItem | null {
  if (entry === null || entry === undefined) return null;

  if (typeof entry === 'string') {
    const clean = entry.trim();
    if (!clean || clean === '-' || clean === '공강') return null;
    const period = typeof index === 'number' ? index + 1 : null;
    if (!period || period < 1 || period > 7) return null;
    const parenMatch = clean.match(/^(.+?)\s*\(([^)]+)\)$/);
    if (parenMatch) {
      return {
        period,
        subject: parenMatch[1].trim(),
        teacher: parenMatch[2].trim(),
      };
    }
    return { period, subject: clean, teacher: '' };
  }

  if (typeof entry !== 'object') return null;
  const obj = entry as Record<string, unknown>;
  const rawPeriod =
    obj.period ??
    obj.periodNumber ??
    obj.periodNo ??
    obj.hour ??
    obj.slot ??
    obj['교시'] ??
    obj.classTime;
  const period = parsePeriodNumber(rawPeriod, index);
  if (!period || period < 1 || period > 7) return null;

  const rawSubject =
    obj.subject ??
    obj.subjectName ??
    obj.course ??
    obj.courseName ??
    obj.name ??
    obj.title ??
    obj['과목명'] ??
    obj['과목'] ??
    '';
  const subject = String(rawSubject || '').trim();
  if (!subject || subject === '-' || subject === '없음') return null;

  const rawTeacher =
    obj.teacher ??
    obj.teacherName ??
    obj.instructor ??
    obj.staff ??
    obj['담당교사'] ??
    obj['교사'] ??
    obj['선생님'] ??
    '';
  const teacher = String(rawTeacher || '').trim();

  const rawRoom =
    obj.room ??
    obj.roomName ??
    obj.classroom ??
    obj.location ??
    obj.place ??
    obj.moveLocation ??
    obj.movingRoom ??
    obj.specialRoom ??
    obj['교실'] ??
    obj['장소'] ??
    obj['이동교실'] ??
    obj['특별실'] ??
    obj['실명'] ??
    '';
  const room = String(rawRoom || '').trim() || undefined;

  const rawMovingFlag =
    obj.isMoving ?? obj.isMove ?? obj.moveClass ?? obj.moving ?? obj['이동수업'];
  const isMoving =
    typeof rawMovingFlag === 'boolean'
      ? rawMovingFlag
      : typeof rawMovingFlag === 'string'
        ? /^(true|1|y|yes|이동)$/i.test(rawMovingFlag.trim())
        : undefined;

  return { period, subject, teacher, room, ...(isMoving !== undefined ? { isMoving } : {}) };
}

function normalizeRoomToken(raw?: string): string {
  return String(raw || '')
    .replace(/학년|반|호실|교실/g, '')
    .replace(/[\s\-_]/g, '')
    .toLowerCase();
}

const FACILITY_HINT_PATTERN = /(실|관|장|동|터|홀|센터|층|호|랩|lab|room|gym|강당|도서관)/i;

const MOVING_SUBJECT_RULES: ReadonlyArray<{ pattern: RegExp; defaultPlace: string }> = [
  { pattern: /(체육|스포츠|운동)/i, defaultPlace: '체육관 · 운동장' },
  { pattern: /(음악|합창|합주|기악|연주|성악)/i, defaultPlace: '음악실' },
  { pattern: /(미술|조소|드로잉|회화|판화|공예|디자인)/i, defaultPlace: '미술실' },
  { pattern: /(제빵|제과)/i, defaultPlace: '제과제빵실' },
  { pattern: /(바리스타|카페|음료)/i, defaultPlace: '바리스타실' },
  { pattern: /(조리|요리|외식|한식|양식|중식|일식)/i, defaultPlace: '조리실습실' },
  {
    pattern: /(프로그래밍|코딩|소프트웨어|네트워크|데이터|인공지능|컴퓨터|정보처리|웹개발|앱개발)/i,
    defaultPlace: '전산 · 실습실',
  },
  {
    pattern: /(쓰리디|\b3d\b|애니메이션|영상|미디어|방송|촬영|편집)/i,
    defaultPlace: '미디어 · 실습실',
  },
  { pattern: /(실험|실습)/i, defaultPlace: '특별 · 실습실' },
  { pattern: /(무용|댄스|연극|뮤지컬)/i, defaultPlace: '다목적실' },
  { pattern: /(도서관|독서)/i, defaultPlace: '도서관' },
];

export function detectMovingClassInfo(
  item: TimetablePeriodItem,
  currentRoomCode?: string,
  currentRoomName?: string,
): MovingClassInfo | null {
  if (item.isMoving === false) {
    return null;
  }

  const normalizedCode = normalizeRoomToken(currentRoomCode);
  const normalizedName = normalizeRoomToken(currentRoomName);

  // 1) API가 명시적으로 room/location을 내려준 경우 최우선 사용
  if (item.room) {
    const normalizedItemRoom = normalizeRoomToken(item.room);
    const isSameHomeroom =
      normalizedItemRoom &&
      ((normalizedCode && normalizedItemRoom === normalizedCode) ||
        (normalizedName && normalizedItemRoom === normalizedName));
    if (!isSameHomeroom) {
      return {
        location: item.room,
        isInferredLocation: false,
        cleanSubject: item.subject,
      };
    }
    if (!item.isMoving) {
      return null;
    }
  }

  // 2) 과목명 내 대괄호·소괄호 장소 표기 감지 (예: "체육 [강당]", "음악(음악실1)")
  const bracketMatch = /^(.+?)\s*[\[(]([^\]()]+)[\])]\s*$/.exec(item.subject);
  if (bracketMatch) {
    const candidatePlace = bracketMatch[2].trim();
    if (
      candidatePlace &&
      (FACILITY_HINT_PATTERN.test(candidatePlace) || /^\d+\s*-\s*\d+$/.test(candidatePlace))
    ) {
      const normalizedPlace = normalizeRoomToken(candidatePlace);
      const isSameHomeroom =
        normalizedPlace &&
        ((normalizedCode && normalizedPlace === normalizedCode) ||
          (normalizedName && normalizedPlace === normalizedName));
      if (!isSameHomeroom) {
        return {
          location: candidatePlace,
          isInferredLocation: false,
          cleanSubject: bracketMatch[1].trim(),
        };
      }
    }
  }

  // 3) API가 isMoving: true를 명시했지만 장소명이 비어 있는 경우
  if (item.isMoving === true) {
    return {
      location: '특별실 이동',
      isInferredLocation: true,
      cleanSubject: item.subject,
    };
  }

  // 4) 일반 교과 vs 실습/예체능/특별실 과목 휴리스틱 (API에 장소 필드가 없을 때 폴백)
  for (const rule of MOVING_SUBJECT_RULES) {
    if (rule.pattern.test(item.subject)) {
      return {
        location: rule.defaultPlace,
        isInferredLocation: true,
        cleanSubject: item.subject,
      };
    }
  }

  return null;
}

export function formatTeacherHonorific(rawTeacher?: string): string {
  const clean = (rawTeacher || '').trim();
  if (!clean) return '';
  if (/(선생님|교사)$/.test(clean)) return clean;
  return `${clean} 선생님`;
}

function normalizePeriodList(rawList: unknown): TimetablePeriodItem[] {
  const byPeriod = new Map<number, TimetablePeriodItem>();

  if (Array.isArray(rawList)) {
    rawList.forEach((item, idx) => {
      const parsed = parseSinglePeriodEntry(item, idx);
      if (parsed && !byPeriod.has(parsed.period)) {
        byPeriod.set(parsed.period, parsed);
      }
    });
  } else if (rawList && typeof rawList === 'object') {
    const rec = rawList as Record<string, unknown>;
    Object.entries(rec).forEach(([k, v]) => {
      const pNum = parsePeriodNumber(k);
      if (!pNum || pNum < 1 || pNum > 7) return;
      if (v && typeof v === 'object') {
        const parsed = parseSinglePeriodEntry({ period: pNum, ...(v as Record<string, unknown>) });
        if (parsed) byPeriod.set(parsed.period, parsed);
      } else if (typeof v === 'string') {
        const parsed = parseSinglePeriodEntry(v, pNum - 1);
        if (parsed) byPeriod.set(parsed.period, parsed);
      }
    });
  }

  return Array.from(byPeriod.values()).sort((a, b) => a.period - b.period);
}

function extractDayKeyedMap(obj: Record<string, unknown>): Map<KstWeekdayKey, TimetablePeriodItem[]> | null {
  const result = new Map<KstWeekdayKey, TimetablePeriodItem[]>();
  let matchedKeys = 0;

  for (const [k, v] of Object.entries(obj)) {
    const dayKey = normalizeDayToken(k);
    if (!dayKey) continue;
    matchedKeys += 1;
    result.set(dayKey, normalizePeriodList(v));
  }

  return matchedKeys > 0 ? result : null;
}

function extractFromFlatArrayWithDays(
  arr: unknown[],
): Map<KstWeekdayKey, TimetablePeriodItem[]> | null {
  let hasDayField = false;
  const grouped = new Map<KstWeekdayKey, unknown[]>();

  for (const item of arr) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const rawDay =
      rec.day ?? rec.weekday ?? rec.dayOfWeek ?? rec.dayKey ?? rec['요일'] ?? rec.dow;
    const dayKey = normalizeDayToken(rawDay);
    if (dayKey) {
      hasDayField = true;
      const list = grouped.get(dayKey) || [];
      list.push(rec);
      grouped.set(dayKey, list);
    }
  }

  if (!hasDayField) return null;

  const result = new Map<KstWeekdayKey, TimetablePeriodItem[]>();
  grouped.forEach((items, dayKey) => {
    result.set(dayKey, normalizePeriodList(items));
  });
  return result;
}

export function buildTtimeRequestUrl(baseUrl: string, classId: string): string {
  const cleanBase = baseUrl.trim();
  if (!cleanBase) {
    throw new Error('쌤타임 시간표 API URL이 설정되지 않았습니다.');
  }
  const url = new URL(cleanBase);
  url.searchParams.set('classId', classId.trim());
  return url.toString();
}

export function parseTtimePayload(
  json: unknown,
  classId: string,
  requestUrl: string,
  now: Date = new Date(),
): TtimeTimetableResult {
  const todayInfo = getTodayKstWeekdayInfo(now);

  if (json && typeof json === 'object' && !Array.isArray(json)) {
    const rootObj = json as Record<string, unknown>;
    if (rootObj.ok === false || rootObj.success === false) {
      const msg =
        (typeof rootObj.error === 'string' && rootObj.error) ||
        (typeof rootObj.message === 'string' && rootObj.message) ||
        '쌤타임 API에서 오류 응답을 반환했습니다.';
      throw new Error(msg);
    }
  }

  const root =
    json && typeof json === 'object' && !Array.isArray(json)
      ? (json as Record<string, unknown>)
      : null;

  const className =
    root && typeof root.className === 'string' && root.className.trim()
      ? root.className.trim()
      : undefined;

  // 응답 내부에서 후보 데이터 컨테이너 탐색
  const candidates: unknown[] = [];
  if (Array.isArray(json)) {
    candidates.push(json);
  } else if (root) {
    const priorityKeys = [
      'today',
      'todayTimetable',
      'todayPeriods',
      'periods',
      'timetable',
      'schedule',
      'days',
      'week',
      'weekly',
      'items',
      'slots',
      'lessons',
      'classes',
      'data',
      'result',
    ];
    for (const key of priorityKeys) {
      if (root[key] !== undefined && root[key] !== null) {
        candidates.push(root[key]);
      }
    }
    candidates.push(root);
  }

  // 1) 요일별 맵({ 월: [...], mon: [...] }) 우선 탐색
  for (const cand of candidates) {
    if (cand && typeof cand === 'object' && !Array.isArray(cand)) {
      const rec = cand as Record<string, unknown>;
      const dayMap = extractDayKeyedMap(rec);
      if (dayMap) {
        const todayPeriods = todayInfo.isWeekend ? [] : dayMap.get(todayInfo.key) || [];
        let previewDayLabel: string | undefined;
        let previewPeriods: TimetablePeriodItem[] | undefined;
        const order: Array<{ key: KstWeekdayKey; label: string }> = [
          { key: 'mon', label: '월요일' },
          { key: 'tue', label: '화요일' },
          { key: 'wed', label: '수요일' },
          { key: 'thu', label: '목요일' },
          { key: 'fri', label: '금요일' },
        ];
        for (const item of order) {
          const list = dayMap.get(item.key);
          if (list && list.length > 0) {
            previewDayLabel = item.label;
            previewPeriods = list;
            break;
          }
        }
        return {
          classId,
          className,
          dayLabel: todayInfo.koFull,
          isWeekend: todayInfo.isWeekend,
          periods: todayPeriods,
          hasWeeklyData: Boolean(previewPeriods && previewPeriods.length > 0),
          previewDayLabel,
          previewPeriods,
          requestUrl,
        };
      }

      // data 내부에 한 단계 더 중첩된 경우 (예: { data: { periods: [...] } } 또는 { data: { timetable: { mon: [...] } } })
      const nestedKeys = ['today', 'periods', 'timetable', 'schedule', 'days', 'items', 'slots'];
      for (const nk of nestedKeys) {
        if (rec[nk] !== undefined && rec[nk] !== null) {
          candidates.push(rec[nk]);
        }
      }
    }
  }

  // 2) 배열 형태 탐색 (요일 필드가 있는 주간 배열 또는 오늘 시간표 배열)
  for (const cand of candidates) {
    if (!Array.isArray(cand)) continue;
    const groupedByDay = extractFromFlatArrayWithDays(cand);
    if (groupedByDay) {
      const todayPeriods = todayInfo.isWeekend ? [] : groupedByDay.get(todayInfo.key) || [];
      let previewDayLabel: string | undefined;
      let previewPeriods: TimetablePeriodItem[] | undefined;
      const order: Array<{ key: KstWeekdayKey; label: string }> = [
        { key: 'mon', label: '월요일' },
        { key: 'tue', label: '화요일' },
        { key: 'wed', label: '수요일' },
        { key: 'thu', label: '목요일' },
        { key: 'fri', label: '금요일' },
      ];
      for (const item of order) {
        const list = groupedByDay.get(item.key);
        if (list && list.length > 0) {
          previewDayLabel = item.label;
          previewPeriods = list;
          break;
        }
      }
      return {
        classId,
        className,
        dayLabel: todayInfo.koFull,
        isWeekend: todayInfo.isWeekend,
        periods: todayPeriods,
        hasWeeklyData: Boolean(previewPeriods && previewPeriods.length > 0),
        previewDayLabel,
        previewPeriods,
        requestUrl,
      };
    }

    const parsedToday = normalizePeriodList(cand);
    if (parsedToday.length > 0) {
      return {
        classId,
        className,
        dayLabel: todayInfo.koFull,
        isWeekend: todayInfo.isWeekend,
        periods: todayInfo.isWeekend ? [] : parsedToday,
        hasWeeklyData: true,
        previewDayLabel: todayInfo.isWeekend ? '정규 시간표' : todayInfo.koFull,
        previewPeriods: parsedToday,
        requestUrl,
      };
    }
  }

  // 3) { "1": { subject, teacher }, ... } 형태 탐색
  for (const cand of candidates) {
    if (cand && typeof cand === 'object' && !Array.isArray(cand)) {
      const parsedMap = normalizePeriodList(cand);
      if (parsedMap.length > 0) {
        return {
          classId,
          className,
          dayLabel: todayInfo.koFull,
          isWeekend: todayInfo.isWeekend,
          periods: todayInfo.isWeekend ? [] : parsedMap,
          hasWeeklyData: true,
          previewDayLabel: todayInfo.isWeekend ? '정규 시간표' : todayInfo.koFull,
          previewPeriods: parsedMap,
          requestUrl,
        };
      }
    }
  }

  return {
    classId,
    className,
    dayLabel: todayInfo.koFull,
    isWeekend: todayInfo.isWeekend,
    periods: [],
    hasWeeklyData: false,
    requestUrl,
  };
}

export async function fetchTtimeTimetable(
  apiUrl: string,
  classId: string,
  now: Date = new Date(),
): Promise<TtimeTimetableResult> {
  const requestUrl = buildTtimeRequestUrl(apiUrl, classId);
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 10000);

  try {
    const res = await fetch(requestUrl, {
      method: 'GET',
      cache: 'no-store',
      signal: controller.signal,
    });

    if (!res.ok) {
      throw new Error(`쌤타임 API 응답 오류 (HTTP ${res.status})`);
    }

    const text = await res.text();
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch {
      throw new Error('쌤타임 API 응답을 JSON으로 해석할 수 없습니다. URL 주소를 확인해 주세요.');
    }

    return parseTtimePayload(json, classId.trim(), requestUrl, now);
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error('쌤타임 API 응답 시간이 초과되었습니다 (10초).');
    }
    throw err instanceof Error ? err : new Error('쌤타임 시간표를 불러오지 못했습니다.');
  } finally {
    window.clearTimeout(timer);
  }
}
