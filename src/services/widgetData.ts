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

export function parseNeisDishText(rawDishHtml: string): string[] {
  if (!rawDishHtml) return [];
  return rawDishHtml
    .split(/<br\s*\/?>|\n/gi)
    .map((line) =>
      line
        .replace(/<[^>]+>/g, '')
        // 나이스 알레르기 번호 표기 정리 (예: "김치찌개(5.6.9.10.)" 또는 "김치찌개 5.6.9.")
        .replace(/\s*\(?\d+(?:\.\d+)*\.?\)?\s*$/g, '')
        .replace(/[*@#]/g, '')
        .trim(),
    )
    .filter(Boolean);
}

export function parseCustomMenuText(rawText?: string): string[] {
  if (!rawText || !rawText.trim()) return [];
  return rawText
    .split(/\r?\n|,/)
    .map((item) => item.trim())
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
