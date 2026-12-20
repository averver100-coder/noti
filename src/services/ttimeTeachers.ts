import {
  DEFAULT_TTIME_API_URL,
  DEFAULT_TTIME_TEACHERS_API_URL,
  STORAGE_KEYS,
} from '../constants/config';
import type { PublicStaffEntry, TtimeTeacherEntry } from '../types';
import {
  detectMovingClassInfo,
  fetchTtimeTimetable,
  getTodayKstWeekdayInfo,
  getTodayKstYmd,
  type MovingClassInfo,
} from './widgetData';

const TEACHERS_CACHE_TTL_MS = 60 * 60 * 1000; // 1시간 캐시
const SCHEDULE_CACHE_TTL_MS = 30 * 60 * 1000; // 30분 캐시
const TEACHERS_FETCH_TIMEOUT_MS = 8_000;

interface CachedTeachersPayload {
  fetchedAt: number;
  updatedAt?: string;
  teachers: TtimeTeacherEntry[];
}

function normalizeNameKey(name: string): string {
  return String(name || '').replace(/\s+/g, '').trim();
}

function sanitizeTeacherList(raw: unknown): TtimeTeacherEntry[] {
  if (!Array.isArray(raw)) return [];
  const result: TtimeTeacherEntry[] = [];
  const seen = new Set<string>();

  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const name = typeof rec.name === 'string' ? rec.name.trim() : '';
    if (!name) continue;
    const key = normalizeNameKey(name);
    if (!key || seen.has(key)) continue;
    seen.add(key);

    result.push({
      name,
      subject: typeof rec.subject === 'string' ? rec.subject.trim() : '',
      homeroom: typeof rec.homeroom === 'string' ? rec.homeroom.trim() : '',
    });
  }

  return result;
}

function readCachedTeachers(allowExpired = false): TtimeTeacherEntry[] | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.CACHED_TTIME_TEACHERS);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedTeachersPayload>;
    if (
      !parsed ||
      typeof parsed.fetchedAt !== 'number' ||
      !Number.isFinite(parsed.fetchedAt) ||
      !Array.isArray(parsed.teachers)
    ) {
      localStorage.removeItem(STORAGE_KEYS.CACHED_TTIME_TEACHERS);
      return null;
    }
    if (!allowExpired && Date.now() - parsed.fetchedAt > TEACHERS_CACHE_TTL_MS) {
      return null;
    }
    const sanitized = sanitizeTeacherList(parsed.teachers);
    return sanitized.length > 0 ? sanitized : null;
  } catch {
    return null;
  }
}

function writeCachedTeachers(teachers: TtimeTeacherEntry[], updatedAt?: string): void {
  try {
    const payload: CachedTeachersPayload = {
      fetchedAt: Date.now(),
      updatedAt,
      teachers,
    };
    localStorage.setItem(STORAGE_KEYS.CACHED_TTIME_TEACHERS, JSON.stringify(payload));
  } catch {
    // localStorage 사용 불가 환경에서는 캐시 생략
  }
}

/**
 * 쌤타임 전체 교원 목록을 1시간 캐시로 조회합니다.
 * API 실패 시 만료된 로컬 캐시 또는 빈 배열을 반환해 시트 명단만으로 정상 동작하도록 폴백합니다.
 */
export async function fetchTtimeTeachers(
  apiUrl: string = DEFAULT_TTIME_TEACHERS_API_URL,
): Promise<TtimeTeacherEntry[]> {
  const cached = readCachedTeachers(false);
  if (cached) {
    return cached;
  }

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), TEACHERS_FETCH_TIMEOUT_MS);

  try {
    const res = await fetch(apiUrl, {
      method: 'GET',
      cache: 'default',
      signal: controller.signal,
    });
    if (!res.ok) {
      return readCachedTeachers(true) ?? [];
    }
    const json = (await res.json()) as { updatedAt?: string; teachers?: unknown };
    const teachers = sanitizeTeacherList(json?.teachers);
    if (teachers.length > 0) {
      writeCachedTeachers(teachers, typeof json.updatedAt === 'string' ? json.updatedAt : undefined);
      return teachers;
    }
    return readCachedTeachers(true) ?? [];
  } catch {
    return readCachedTeachers(true) ?? [];
  } finally {
    window.clearTimeout(timer);
  }
}

/**
 * 기존 구글 시트 교원 명단(교감·부장·담임)과 쌤타임 전체 교원 목록을 name 기준으로 병합합니다.
 * - 시트에 이미 등록된 교원은 기존 userId·role·target을 유지하고 subject·homeroom 정보를 보강합니다.
 * - 시트에 없는 일반 교과 선생님은 role='TEACHER', source='ttime'으로 추가합니다.
 */
export function mergeStaffDirectories(
  sheetStaff: PublicStaffEntry[],
  ttimeTeachers: TtimeTeacherEntry[],
): PublicStaffEntry[] {
  const ttimeByName = new Map<string, TtimeTeacherEntry>();
  for (const teacher of ttimeTeachers) {
    const key = normalizeNameKey(teacher.name);
    if (key) {
      ttimeByName.set(key, teacher);
    }
  }

  const matchedNames = new Set<string>();
  const merged: PublicStaffEntry[] = sheetStaff.map((entry) => {
    const key = normalizeNameKey(entry.name);
    const ttime = key ? ttimeByName.get(key) : undefined;
    if (ttime) {
      matchedNames.add(key);
    }

    const homeroom = entry.homeroom || ttime?.homeroom || '';
    const subject = entry.subject || ttime?.subject || '';
    const target = entry.target || homeroom || subject || '';

    return {
      ...entry,
      target,
      ...(subject ? { subject } : {}),
      ...(homeroom ? { homeroom } : {}),
      source: entry.source || 'sheet',
    };
  });

  for (const teacher of ttimeTeachers) {
    const key = normalizeNameKey(teacher.name);
    if (!key || matchedNames.has(key)) continue;

    merged.push({
      userId: `ttime:${teacher.name}`,
      name: teacher.name,
      role: 'TEACHER',
      target: teacher.homeroom || teacher.subject || '',
      subject: teacher.subject || undefined,
      homeroom: teacher.homeroom || undefined,
      source: 'ttime',
      hasPin: false,
    });
  }

  merged.sort((a, b) => a.name.localeCompare(b.name, 'ko'));
  return merged;
}

export interface TeacherScheduleItem {
  period: number;
  classId: string;
  subject: string;
  teacher: string;
  room?: string;
  movingInfo: MovingClassInfo | null;
}

export interface TeacherTodayScheduleResult {
  dateYmd: string;
  dayLabel: string;
  isWeekend: boolean;
  items: TeacherScheduleItem[];
  taughtClassIds: string[];
  failedClassCount: number;
}

interface CachedTeacherScheduleEntry {
  fetchedAt: number;
  dateYmd: string;
  teacherKey: string;
  result: TeacherTodayScheduleResult;
}

function doesTeacherMatchPeriod(periodTeacher: string, teacherName: string): boolean {
  const target = normalizeNameKey(teacherName);
  if (!target) return false;
  const raw = String(periodTeacher || '').trim();
  if (!raw) return false;
  const tokens = raw.split(/[,/&·\s]+/).map((t) => normalizeNameKey(t)).filter(Boolean);
  for (const token of tokens) {
    if (token === target) return true;
    // "김철수T", "김철수선생님", "김철수A" 같은 표기 보조 매칭
    const stripped = token.replace(/(선생님|교사|T|t|[A-Za-z])$/, '');
    if (stripped && stripped === target) return true;
  }
  return false;
}

function readCachedTeacherSchedule(
  dateYmd: string,
  teacherKey: string,
): TeacherTodayScheduleResult | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.CACHED_TTIME_TEACHER_SCHEDULE);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedTeacherScheduleEntry>;
    if (
      !parsed ||
      typeof parsed.fetchedAt !== 'number' ||
      parsed.dateYmd !== dateYmd ||
      parsed.teacherKey !== teacherKey ||
      !parsed.result
    ) {
      return null;
    }
    if (Date.now() - parsed.fetchedAt > SCHEDULE_CACHE_TTL_MS) {
      return null;
    }
    return parsed.result;
  } catch {
    return null;
  }
}

function writeCachedTeacherSchedule(
  dateYmd: string,
  teacherKey: string,
  result: TeacherTodayScheduleResult,
): void {
  try {
    const payload: CachedTeacherScheduleEntry = {
      fetchedAt: Date.now(),
      dateYmd,
      teacherKey,
      result,
    };
    localStorage.setItem(STORAGE_KEYS.CACHED_TTIME_TEACHER_SCHEDULE, JSON.stringify(payload));
  } catch {
    // localStorage 사용 불가 시 캐시 생략
  }
}

/**
 * 쌤타임 학급별 시간표 API를 병렬(동시 6개 제한) 조회하여
 * 오늘 해당 선생님의 수업 시간표와 담당 수업 반 목록을 반환합니다.
 */
export async function fetchTeacherTodaySchedule(
  teacherName: string,
  roomCodes: string[],
  apiUrl: string = DEFAULT_TTIME_API_URL,
  options?: { forceRefresh?: boolean; now?: Date },
): Promise<TeacherTodayScheduleResult> {
  const now = options?.now ?? new Date();
  const weekday = getTodayKstWeekdayInfo(now);
  const { ymd: dateYmd } = getTodayKstYmd(now);
  const teacherKey = normalizeNameKey(teacherName);

  if (weekday.isWeekend) {
    return {
      dateYmd,
      dayLabel: weekday.koFull,
      isWeekend: true,
      items: [],
      taughtClassIds: [],
      failedClassCount: 0,
    };
  }

  if (!teacherKey) {
    return {
      dateYmd,
      dayLabel: weekday.koFull,
      isWeekend: false,
      items: [],
      taughtClassIds: [],
      failedClassCount: 0,
    };
  }

  if (!options?.forceRefresh) {
    const cached = readCachedTeacherSchedule(dateYmd, teacherKey);
    if (cached) {
      return cached;
    }
  }

  // 정규 학급 코드(예: 1-1, 2-9, 3-10)만 우선 조회
  const uniqueRooms = Array.from(
    new Set(
      roomCodes
        .map((c) => c.trim())
        .filter((c) => /^\d+-\d+$/.test(c)),
    ),
  );

  const items: TeacherScheduleItem[] = [];
  const taughtClassSet = new Set<string>();
  let failedClassCount = 0;

  const CONCURRENCY = 6;
  for (let i = 0; i < uniqueRooms.length; i += CONCURRENCY) {
    const batch = uniqueRooms.slice(i, i + CONCURRENCY);
    const settled = await Promise.allSettled(
      batch.map((classId) => fetchTtimeTimetable(apiUrl, classId, now)),
    );

    settled.forEach((res, idx) => {
      if (res.status !== 'fulfilled') {
        failedClassCount += 1;
        return;
      }
      const classId = batch[idx];
      for (const period of res.value.periods) {
        if (!doesTeacherMatchPeriod(period.teacher, teacherName)) continue;
        taughtClassSet.add(classId);
        items.push({
          period: period.period,
          classId,
          subject: period.subject,
          teacher: period.teacher,
          room: period.room,
          movingInfo: detectMovingClassInfo(period, classId),
        });
      }
    });
  }

  items.sort((a, b) => {
    if (a.period !== b.period) return a.period - b.period;
    return a.classId.localeCompare(b.classId, 'ko', { numeric: true });
  });

  const taughtClassIds = Array.from(taughtClassSet).sort((a, b) =>
    a.localeCompare(b, 'ko', { numeric: true }),
  );

  const result: TeacherTodayScheduleResult = {
    dateYmd,
    dayLabel: weekday.koFull,
    isWeekend: false,
    items,
    taughtClassIds,
    failedClassCount,
  };

  if (uniqueRooms.length > 0 && failedClassCount < uniqueRooms.length) {
    writeCachedTeacherSchedule(dateYmd, teacherKey, result);
  }

  return result;
}
