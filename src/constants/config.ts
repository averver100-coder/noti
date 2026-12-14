import type {
  AuthSession,
  AutoExpireSchedule,
  ClassPeriod,
  CustomExpirationPreset,
  NoticeTemplate,
  NoticeType,
  PublicRoom,
  StandbyThemeId,
  StandbyWidgetKey,
  StandbyWidgetSettings,
  SystemSettings,
  UserRole,
} from '../types';
import {
  DEFAULT_STANDBY_THEME,
  parseStandbyTheme,
  resolveEffectiveStandbyTheme,
} from './standbyThemes';

/**
 * 전자칠판 스마트 폴링 주기 (20초)
 */
export const POLL_INTERVAL_MS = 20_000;

/**
 * 관리자 대시보드 자동 새로고침 주기 (20초)
 */
export const ADMIN_POLL_INTERVAL_MS = 20_000;

/**
 * PIN 5회 연속 실패 시 잠금 시간 (10분 = 600초)
 */
export const LOGIN_MAX_FAILURES = 5;
export const LOGIN_LOCKOUT_MS = 10 * 60 * 1000;

/**
 * 교실 전용 접속 URL 기본 도메인 (표시 및 복사용)
 * 현재 접속한 호스트가 로컬/프리뷰일 경우 window.location.origin을 자동 사용할 수도 있습니다.
 */
export const DEFAULT_PRODUCTION_BASE_URL = 'https://noti.srider.kr';

export const STORAGE_KEYS = {
  GAS_URL: 'alim_on_gas_url',
  DEVICE_ID: 'noti_device_id',
  FIXED_ROOM: 'noti_classroom_id',
  LEGACY_FIXED_ROOM: 'noti_fixed_room',
  FIXED_ROOM_NAME: 'noti_fixed_room_name',
  CACHED_PUBLIC_ROOMS: 'noti_cached_public_rooms',
  STAFF_SESSION: 'noti_user',
  LEGACY_STAFF_SESSION: 'noti_staff_session',
  SOUND_ENABLED: 'alim_on_sound_enabled',
  TTS_ENABLED: 'alim_on_tts_enabled',
  WAKE_LOCK_ENABLED: 'alim_on_wake_lock_enabled',
  LAST_LOGIN_ID: 'alim_on_last_login_id',
  LOGIN_COOLDOWN: 'alim_on_login_cooldown',
  CUSTOM_EXPIRATION_PRESETS: 'alim_on_custom_expiration_presets',
  CUSTOM_NOTICE_TEMPLATES: 'alim_on_custom_notice_templates',
  ACKED_PREFIX: 'alim_on_acked_',
  PENDING_ACKS_PREFIX: 'alim_on_pending_acks_',
  RELOAD_TOKEN: 'noti_reload_token',
  WIDGET_ORDER: 'noti_widget_order',
  STANDBY_THEME: 'noti_standby_theme',
  STANDBY_THEME_AUTO: 'noti_standby_theme_auto',
  STANDBY_WIDGETS_OVERRIDE: 'noti_standby_widgets_override',
} as const;

export const DEFAULT_CLASS_PERIODS: ClassPeriod[] = [
  { label: '1교시', start: '08:50', end: '09:40' },
  { label: '2교시', start: '09:50', end: '10:40' },
  { label: '3교시', start: '10:50', end: '11:40' },
  { label: '4교시', start: '11:50', end: '12:40' },
  { label: '5교시', start: '13:40', end: '14:30' },
  { label: '6교시', start: '14:40', end: '15:30' },
  { label: '7교시', start: '15:40', end: '16:30' },
];

export const DEFAULT_AUTO_EXPIRE_SCHEDULE: AutoExpireSchedule = {
  mon: '16:30',
  tue: '16:30',
  wed: '15:30',
  thu: '15:30',
  fri: '15:30',
};

export const KOREA_WEATHER_CITIES: ReadonlyArray<{
  name: string;
  latitude: number;
  longitude: number;
}> = [
  { name: '서울특별시', latitude: 37.5665, longitude: 126.978 },
  { name: '수원시', latitude: 37.2636, longitude: 127.0286 },
  { name: '화성시', latitude: 37.1995, longitude: 126.8312 },
  { name: '성남시', latitude: 37.4201, longitude: 127.1262 },
  { name: '용인시', latitude: 37.2411, longitude: 127.1776 },
  { name: '인천광역시', latitude: 37.4563, longitude: 126.7052 },
  { name: '대전광역시', latitude: 36.3504, longitude: 127.3845 },
  { name: '세종특별자치시', latitude: 36.4801, longitude: 127.289 },
  { name: '대구광역시', latitude: 35.8714, longitude: 128.6014 },
  { name: '부산광역시', latitude: 35.1796, longitude: 129.0756 },
  { name: '울산광역시', latitude: 35.5384, longitude: 129.3114 },
  { name: '광주광역시', latitude: 35.1595, longitude: 126.8526 },
  { name: '춘천시', latitude: 37.8813, longitude: 127.7298 },
  { name: '청주시', latitude: 36.6424, longitude: 127.489 },
  { name: '전주시', latitude: 35.8242, longitude: 127.148 },
  { name: '제주시', latitude: 33.4996, longitude: 126.5312 },
];

export const DEFAULT_TTIME_API_URL = 'https://ttime.srider.kr/api/public/timetable';

export const DEFAULT_WIDGET_ORDER: StandbyWidgetKey[] = ['weather', 'meal', 'timetable'];
export const DEFAULT_WIDGET_ORDER_STRING = 'weather,meal,timetable';

export function parseWidgetOrder(
  raw?: string | ReadonlyArray<string> | null,
): StandbyWidgetKey[] {
  const tokens = Array.isArray(raw)
    ? raw
    : typeof raw === 'string'
      ? raw.split(',')
      : [];

  const result: StandbyWidgetKey[] = [];
  for (const token of tokens) {
    const clean = String(token || '').trim().toLowerCase();
    if (
      (clean === 'weather' || clean === 'meal' || clean === 'timetable') &&
      !result.includes(clean)
    ) {
      result.push(clean);
    }
  }

  for (const fallback of DEFAULT_WIDGET_ORDER) {
    if (!result.includes(fallback)) {
      result.push(fallback);
    }
  }

  return result;
}

export function serializeWidgetOrder(
  raw?: string | ReadonlyArray<string> | null,
): string {
  return parseWidgetOrder(raw).join(',');
}

export function loadCachedWidgetOrder(): StandbyWidgetKey[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.WIDGET_ORDER);
    if (!raw || !raw.trim()) {
      return [...DEFAULT_WIDGET_ORDER];
    }
    const trimmed = raw.trim();
    if (trimmed.startsWith('[')) {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        return parseWidgetOrder(parsed);
      }
    }
    return parseWidgetOrder(trimmed);
  } catch {
    return [...DEFAULT_WIDGET_ORDER];
  }
}

export function saveCachedWidgetOrder(
  raw?: string | ReadonlyArray<string> | null,
): StandbyWidgetKey[] {
  const normalized = parseWidgetOrder(raw);
  try {
    const nextSerialized = JSON.stringify(normalized);
    const existingRaw = localStorage.getItem(STORAGE_KEYS.WIDGET_ORDER);
    if (existingRaw !== nextSerialized) {
      localStorage.setItem(STORAGE_KEYS.WIDGET_ORDER, nextSerialized);
    }
  } catch {
    // localStorage 접근 불가 환경 예외 무시
  }
  return normalized;
}

export function loadCachedAutoThemeEnabled(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEYS.STANDBY_THEME_AUTO) === 'true';
  } catch {
    return false;
  }
}

export function saveCachedAutoThemeEnabled(enabled: boolean): boolean {
  const normalized = Boolean(enabled);
  try {
    const serialized = normalized ? 'true' : 'false';
    if (localStorage.getItem(STORAGE_KEYS.STANDBY_THEME_AUTO) !== serialized) {
      localStorage.setItem(STORAGE_KEYS.STANDBY_THEME_AUTO, serialized);
    }
  } catch {
    // localStorage 접근 불가 환경 예외 무시
  }
  return normalized;
}

export function loadCachedStandbyTheme(): StandbyThemeId {
  try {
    const autoEnabled = loadCachedAutoThemeEnabled();
    const raw = localStorage.getItem(STORAGE_KEYS.STANDBY_THEME);
    const savedTheme = raw && raw.trim() ? parseStandbyTheme(raw) : DEFAULT_STANDBY_THEME;
    return resolveEffectiveStandbyTheme(savedTheme, autoEnabled);
  } catch {
    return DEFAULT_STANDBY_THEME;
  }
}

export function loadCachedSelectedTheme(): StandbyThemeId {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.STANDBY_THEME);
    if (!raw || !raw.trim()) {
      return DEFAULT_STANDBY_THEME;
    }
    return parseStandbyTheme(raw);
  } catch {
    return DEFAULT_STANDBY_THEME;
  }
}

export function saveCachedStandbyTheme(
  rawSelectedTheme?: string | null,
  autoThemeEnabled?: boolean,
): StandbyThemeId {
  const normalizedTheme = parseStandbyTheme(rawSelectedTheme);
  const autoFlag =
    autoThemeEnabled !== undefined ? saveCachedAutoThemeEnabled(autoThemeEnabled) : loadCachedAutoThemeEnabled();
  try {
    if (localStorage.getItem(STORAGE_KEYS.STANDBY_THEME) !== normalizedTheme) {
      localStorage.setItem(STORAGE_KEYS.STANDBY_THEME, normalizedTheme);
    }
  } catch {
    // localStorage 접근 불가 환경 예외 무시
  }
  return resolveEffectiveStandbyTheme(normalizedTheme, autoFlag);
}

export const DEFAULT_STANDBY_WIDGETS: StandbyWidgetSettings = {
  enabled: true,
  order: [...DEFAULT_WIDGET_ORDER],
  theme: DEFAULT_STANDBY_THEME,
  selectedTheme: DEFAULT_STANDBY_THEME,
  autoThemeEnabled: false,
  weather: {
    enabled: true,
    locationName: '서울특별시',
    latitude: 37.5665,
    longitude: 126.978,
  },
  meal: {
    enabled: true,
    schoolName: '',
    officeCode: '',
    schoolCode: '',
    neisApiKey: '',
    customLunchMenu: '',
    customDinnerMenu: '',
  },
  timetable: {
    enabled: true,
    apiUrl: DEFAULT_TTIME_API_URL,
  },
  logoSlider: {
    enabled: true,
    schoolName: '우리 학교 알림On',
    schoolMotto: '바른 인성과 창의성을 갖춘 행복한 배움터',
    intervalSeconds: 6,
    slides: [
      {
        id: 'slide_default_emblem',
        imageUrl: '/noti-logo.png',
        title: '우리 학교 교표 · 엠블럼',
        subtitle: '위젯 설정에서 학교 로고 이미지와 교훈 문구를 자유롭게 등록하세요',
      },
      {
        id: 'slide_default_values',
        imageUrl: '',
        title: '오늘도 서로 배려하며 즐거운 하루',
        subtitle: '수업 집중 · 안전 생활 · 친구 존중',
      },
    ],
  },
};

export const DEFAULT_SYSTEM_SETTINGS: SystemSettings = {
  clientReloadToken: '',
  examSilentMode: false,
  scheduleAutoSilent: true,
  keepScreenAwake: true,
  classPeriods: DEFAULT_CLASS_PERIODS,
  autoExpireEnabled: true,
  autoExpireSchedule: DEFAULT_AUTO_EXPIRE_SCHEDULE,
  lastAutoExpireDate: '',
  standbyWidgets: DEFAULT_STANDBY_WIDGETS,
  timetableEnabled: true,
  ttimeApiUrl: DEFAULT_TTIME_API_URL,
  widgetOrder: DEFAULT_WIDGET_ORDER_STRING,
  standbyTheme: DEFAULT_STANDBY_THEME,
  selectedTheme: DEFAULT_STANDBY_THEME,
  autoThemeEnabled: false,
  themeMode: 'manual',
  effectiveTheme: DEFAULT_STANDBY_THEME,
};

export const BUILT_IN_NOTICE_TEMPLATES: NoticeTemplate[] = [
  {
    id: 'builtin_morning',
    icon: '🌅',
    label: '아침조회 전달',
    type: '일반안내',
    title: '오늘의 아침조회 전달사항',
    content:
      '1. 등교 후 스마트폰 제출을 완료해 주세요.\n2. 오늘 7교시 이후 청소 당번은 구역 정리를 철저히 해주세요.\n3. 기타 전달사항: ',
    expiration: '1h',
  },
  {
    id: 'builtin_dismissal',
    icon: '🌇',
    label: '종례·하교 안내',
    type: '일반안내',
    title: '하교 및 교실 정리 안내',
    content:
      '1. 개인 사물함 및 책상 서랍 정리를 완료해 주세요.\n2. 창문 시건 및 냉난방기·조명 소등을 확인해 주세요.\n3. 하교 시 교통안전에 유의하세요.',
    expiration: '1h',
  },
  {
    id: 'builtin_lost_found',
    icon: '🎒',
    label: '분실물 안내',
    type: '분실물',
    title: '분실물 주인을 찾습니다',
    content:
      '• 습득 물품: \n• 습득 장소 및 시간: \n• 보관 장소: 교무실(또는 분실물 보관함)\n\n해당 물품을 잃어버린 학생은 쉬는 시간에 찾아가세요.',
    expiration: 'today17',
  },
  {
    id: 'builtin_device_return',
    icon: '💻',
    label: '대여 노트북·태블릿 반납',
    type: '대여·반납',
    title: '대여 노트북·태블릿 반납 안내',
    content:
      '오늘 수업 시간에 대여한 노트북(디벗/태블릿)을 아직 반납하지 않은 학생은 수업 종료 즉시 충전함에 꽂아 반납해 주세요.',
    expiration: '1h',
  },
  {
    id: 'builtin_urgent_call',
    icon: '🚨',
    label: '긴급 호출·전달',
    type: '긴급공지',
    title: '[긴급] 교무실 호출 안내',
    content: '아래 학생은 지금 즉시 교무실로 방문해 주시기 바랍니다.\n\n• 대상 학생: ',
    expiration: '30m',
  },
];

export const ROLE_LABELS: Record<UserRole, { label: string; shortDesc: string }> = {
  SUPER: {
    label: '최고관리자',
    shortDesc: '전체 기능 · 칠판 IP · 감사로그 · 교직원 권한 관리',
  },
  ADMIN: {
    label: '교감/부장교사',
    shortDesc: '전체/개별 공지 · 긴급공지 발송 및 현황 관리',
  },
  TEACHER: {
    label: '담임/일반교사',
    shortDesc: '담당호실 일반 공지 발송 · 본인 공지 관리',
  },
};

export const NOTICE_TYPES: NoticeType[] = ['긴급공지', '분실물', '대여·반납', '일반안내'];

export interface NoticeThemeConfig {
  label: NoticeType;
  shortDesc: string;
  accentBg: string;
  accentHover: string;
  accentText: string;
  softBg: string;
  softBorder: string;
  overlayGradient: string;
  ringColor: string;
}

export const NOTICE_TYPE_THEMES: Record<NoticeType, NoticeThemeConfig> = {
  긴급공지: {
    label: '긴급공지',
    shortDesc: '전 교실 즉시 확인 필요',
    accentBg: 'bg-rose-600',
    accentHover: 'hover:bg-rose-500',
    accentText: 'text-rose-400',
    softBg: 'bg-rose-500/15',
    softBorder: 'border-rose-500/40',
    overlayGradient: 'from-rose-950 via-slate-950 to-slate-950',
    ringColor: 'ring-rose-500/50',
  },
  분실물: {
    label: '분실물',
    shortDesc: '교내 습득 및 분실 안내',
    accentBg: 'bg-amber-600',
    accentHover: 'hover:bg-amber-500',
    accentText: 'text-amber-400',
    softBg: 'bg-amber-500/15',
    softBorder: 'border-amber-500/40',
    overlayGradient: 'from-amber-950 via-slate-950 to-slate-950',
    ringColor: 'ring-amber-500/50',
  },
  '대여·반납': {
    label: '대여·반납',
    shortDesc: '기자재·도서·물품 대여 관리',
    accentBg: 'bg-indigo-600',
    accentHover: 'hover:bg-indigo-500',
    accentText: 'text-indigo-400',
    softBg: 'bg-indigo-500/15',
    softBorder: 'border-indigo-500/40',
    overlayGradient: 'from-indigo-950 via-slate-950 to-slate-950',
    ringColor: 'ring-indigo-500/50',
  },
  일반안내: {
    label: '일반안내',
    shortDesc: '학사 일정 및 일반 공지',
    accentBg: 'bg-emerald-600',
    accentHover: 'hover:bg-emerald-500',
    accentText: 'text-emerald-400',
    softBg: 'bg-emerald-500/15',
    softBorder: 'border-emerald-500/40',
    overlayGradient: 'from-emerald-950 via-slate-950 to-slate-950',
    ringColor: 'ring-emerald-500/50',
  },
};

export function getStoredGasUrl(): string {
  try {
    const params = new URLSearchParams(window.location.search);
    const paramGas = params.get('gas')?.trim();
    if (paramGas && paramGas.startsWith('https://script.google.com/')) {
      localStorage.setItem(STORAGE_KEYS.GAS_URL, paramGas);
      return paramGas;
    }
    const saved = localStorage.getItem(STORAGE_KEYS.GAS_URL)?.trim();
    if (saved) return saved;
  } catch {
    // localStorage 접근 불가 환경 예외 처리
  }
  const envUrl = import.meta.env.VITE_GAS_URL;
  return typeof envUrl === 'string' ? envUrl.trim() : '';
}

export function saveGasUrl(url: string): void {
  try {
    const trimmed = url.trim();
    if (trimmed) {
      localStorage.setItem(STORAGE_KEYS.GAS_URL, trimmed);
    } else {
      localStorage.removeItem(STORAGE_KEYS.GAS_URL);
    }
  } catch {
    // 무시
  }
}

export function buildClassroomUrl(roomCode: string, includeGas = false): string {
  const origin =
    typeof window !== 'undefined' && window.location.hostname !== 'localhost'
      ? window.location.origin
      : DEFAULT_PRODUCTION_BASE_URL;
  const url = new URL(origin);
  url.searchParams.set('room', roomCode);
  if (includeGas) {
    const gas = getStoredGasUrl();
    if (gas) {
      url.searchParams.set('gas', gas);
    }
  }
  return url.toString();
}

export function getStoredLastLoginId(): string {
  try {
    return localStorage.getItem(STORAGE_KEYS.LAST_LOGIN_ID)?.trim() || '';
  } catch {
    return '';
  }
}

export function saveLastLoginId(identifier: string): void {
  try {
    const trimmed = identifier.trim();
    if (trimmed) {
      localStorage.setItem(STORAGE_KEYS.LAST_LOGIN_ID, trimmed);
    } else {
      localStorage.removeItem(STORAGE_KEYS.LAST_LOGIN_ID);
    }
  } catch {
    // 무시
  }
}

export interface LoginCooldownState {
  failCount: number;
  lockedUntil: number;
}

function getCooldownStorageKey(scopeKey?: string): string {
  const clean = scopeKey ? scopeKey.trim().toLowerCase() : '';
  return clean ? `${STORAGE_KEYS.LOGIN_COOLDOWN}:${clean}` : STORAGE_KEYS.LOGIN_COOLDOWN;
}

export function loadLoginCooldown(scopeKey?: string): LoginCooldownState {
  const storageKey = getCooldownStorageKey(scopeKey);
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return { failCount: 0, lockedUntil: 0 };
    const parsed = JSON.parse(raw) as Partial<LoginCooldownState>;
    const failCount = typeof parsed.failCount === 'number' ? parsed.failCount : 0;
    const lockedUntil = typeof parsed.lockedUntil === 'number' ? parsed.lockedUntil : 0;
    if (lockedUntil > 0 && Date.now() >= lockedUntil) {
      localStorage.removeItem(storageKey);
      return { failCount: 0, lockedUntil: 0 };
    }
    return { failCount, lockedUntil };
  } catch {
    return { failCount: 0, lockedUntil: 0 };
  }
}

export function saveLoginCooldown(state: LoginCooldownState, scopeKey?: string): void {
  const storageKey = getCooldownStorageKey(scopeKey);
  try {
    if (state.failCount === 0 && state.lockedUntil === 0) {
      localStorage.removeItem(storageKey);
    } else {
      localStorage.setItem(storageKey, JSON.stringify(state));
    }
  } catch {
    // 무시
  }
}

export function formatKoreanLockoutRemaining(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  return `${String(min).padStart(2, '0')}분 ${String(sec).padStart(2, '0')}초`;
}

export function loadCustomExpirationPresets(): CustomExpirationPreset[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.CUSTOM_EXPIRATION_PRESETS);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveCustomExpirationPresets(presets: CustomExpirationPreset[]): void {
  try {
    localStorage.setItem(STORAGE_KEYS.CUSTOM_EXPIRATION_PRESETS, JSON.stringify(presets));
  } catch {
    // 무시
  }
}

export function loadCustomNoticeTemplates(): NoticeTemplate[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.CUSTOM_NOTICE_TEMPLATES);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveCustomNoticeTemplates(templates: NoticeTemplate[]): void {
  try {
    localStorage.setItem(STORAGE_KEYS.CUSTOM_NOTICE_TEMPLATES, JSON.stringify(templates));
  } catch {
    // 무시
  }
}

export function getFixedRoom(): string {
  try {
    const current = localStorage.getItem(STORAGE_KEYS.FIXED_ROOM)?.trim() || '';
    if (current) return current;
    const legacy = localStorage.getItem(STORAGE_KEYS.LEGACY_FIXED_ROOM)?.trim() || '';
    if (legacy) {
      localStorage.setItem(STORAGE_KEYS.FIXED_ROOM, legacy);
      return legacy;
    }
    return '';
  } catch {
    return '';
  }
}

export function getFixedRoomName(): string {
  try {
    return localStorage.getItem(STORAGE_KEYS.FIXED_ROOM_NAME)?.trim() || '';
  } catch {
    return '';
  }
}

export function saveFixedRoom(roomCode: string, roomName?: string): void {
  try {
    const cleanCode = roomCode.trim();
    if (!cleanCode) {
      localStorage.removeItem(STORAGE_KEYS.FIXED_ROOM);
      localStorage.removeItem(STORAGE_KEYS.LEGACY_FIXED_ROOM);
      localStorage.removeItem(STORAGE_KEYS.FIXED_ROOM_NAME);
      return;
    }
    localStorage.setItem(STORAGE_KEYS.FIXED_ROOM, cleanCode);
    localStorage.removeItem(STORAGE_KEYS.LEGACY_FIXED_ROOM);
    if (roomName && roomName.trim()) {
      localStorage.setItem(STORAGE_KEYS.FIXED_ROOM_NAME, roomName.trim());
    } else {
      localStorage.removeItem(STORAGE_KEYS.FIXED_ROOM_NAME);
    }
  } catch {
    // 무시
  }
}

export function clearFixedRoom(): void {
  try {
    localStorage.removeItem(STORAGE_KEYS.FIXED_ROOM);
    localStorage.removeItem(STORAGE_KEYS.LEGACY_FIXED_ROOM);
    localStorage.removeItem(STORAGE_KEYS.FIXED_ROOM_NAME);
  } catch {
    // 무시
  }
}

const DEVICE_ID_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateDeviceId(): string {
  const length = 8;
  let suffix = '';
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      const bytes = new Uint8Array(length);
      crypto.getRandomValues(bytes);
      for (let i = 0; i < length; i += 1) {
        suffix += DEVICE_ID_ALPHABET[bytes[i] % DEVICE_ID_ALPHABET.length];
      }
      return `DEV-${suffix}`;
    }
  } catch {
    // fallback below
  }
  for (let i = 0; i < length; i += 1) {
    suffix += DEVICE_ID_ALPHABET[Math.floor(Math.random() * DEVICE_ID_ALPHABET.length)];
  }
  return `DEV-${suffix}`;
}

export function getStoredDeviceId(): string {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.DEVICE_ID)?.trim() || '';
    return /^[A-Za-z0-9_-]{4,64}$/.test(raw) ? raw : '';
  } catch {
    return '';
  }
}

export function getOrCreateDeviceId(): string {
  const existing = getStoredDeviceId();
  if (existing) return existing;
  const created = generateDeviceId();
  try {
    localStorage.setItem(STORAGE_KEYS.DEVICE_ID, created);
  } catch {
    // localStorage 사용 불가 시 메모리 ID 반환
  }
  return created;
}

export function loadCachedPublicRooms(): PublicRoom[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.CACHED_PUBLIC_ROOMS);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is PublicRoom =>
          Boolean(item) &&
          typeof item.roomCode === 'string' &&
          item.roomCode.trim().length > 0 &&
          typeof item.roomName === 'string',
      )
      .map((item) => ({
        roomCode: item.roomCode.trim(),
        roomName: item.roomName.trim() || item.roomCode.trim(),
      }));
  } catch {
    return [];
  }
}

export function saveCachedPublicRooms(rooms: PublicRoom[]): void {
  try {
    const sanitized = rooms
      .filter((r) => r.roomCode.trim().length > 0)
      .map((r) => ({
        roomCode: r.roomCode.trim(),
        roomName: (r.roomName || r.roomCode).trim(),
      }));
    localStorage.setItem(STORAGE_KEYS.CACHED_PUBLIC_ROOMS, JSON.stringify(sanitized));
  } catch {
    // 무시
  }
}

export function loadStaffSession(): AuthSession | null {
  try {
    let raw = localStorage.getItem(STORAGE_KEYS.STAFF_SESSION);
    if (!raw) {
      const legacy = sessionStorage.getItem(STORAGE_KEYS.LEGACY_STAFF_SESSION);
      if (legacy) {
        localStorage.setItem(STORAGE_KEYS.STAFF_SESSION, legacy);
        sessionStorage.removeItem(STORAGE_KEYS.LEGACY_STAFF_SESSION);
        raw = legacy;
      }
    }
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<AuthSession>;
    if (!parsed || typeof parsed.token !== 'string' || !parsed.token || !parsed.user?.userId) {
      return null;
    }
    return parsed as AuthSession;
  } catch {
    return null;
  }
}

export function saveStaffSession(session: AuthSession | null): void {
  try {
    if (!session) {
      localStorage.removeItem(STORAGE_KEYS.STAFF_SESSION);
      sessionStorage.removeItem(STORAGE_KEYS.LEGACY_STAFF_SESSION);
    } else {
      localStorage.setItem(STORAGE_KEYS.STAFF_SESSION, JSON.stringify(session));
    }
  } catch {
    // 무시
  }
}

export function sanitizeStandbyWidgetSettings(
  raw?: Partial<StandbyWidgetSettings> | null,
): StandbyWidgetSettings {
  const base = DEFAULT_STANDBY_WIDGETS;
  if (!raw || typeof raw !== 'object') {
    return {
      ...base,
      order: [...DEFAULT_WIDGET_ORDER],
      weather: { ...base.weather },
      meal: { ...base.meal },
      timetable: { ...base.timetable },
      logoSlider: {
        ...base.logoSlider,
        slides: base.logoSlider.slides.map((s) => ({ ...s })),
      },
    };
  }

  const rawWeather = raw.weather || ({} as Partial<StandbyWidgetSettings['weather']>);
  const rawMeal = raw.meal || ({} as Partial<StandbyWidgetSettings['meal']>);
  const rawTimetable = raw.timetable || ({} as Partial<StandbyWidgetSettings['timetable']>);
  const rawSlider = raw.logoSlider || ({} as Partial<StandbyWidgetSettings['logoSlider']>);

  const lat = Number(rawWeather.latitude);
  const lon = Number(rawWeather.longitude);
  const intervalSec = Number(rawSlider.intervalSeconds);

  const sanitizedSlides = Array.isArray(rawSlider.slides)
    ? rawSlider.slides
        .filter((s) => s && typeof s === 'object')
        .slice(0, 10)
        .map((s, idx) => ({
          id: typeof s.id === 'string' && s.id.trim() ? s.id.trim() : `slide_${idx + 1}`,
          imageUrl: typeof s.imageUrl === 'string' ? s.imageUrl.trim() : '',
          title: typeof s.title === 'string' ? s.title.trim() : '',
          subtitle: typeof s.subtitle === 'string' ? s.subtitle.trim() : '',
        }))
        .filter((s) => s.imageUrl || s.title || s.subtitle)
    : base.logoSlider.slides.map((s) => ({ ...s }));

  const cleanApiUrl =
    typeof rawTimetable.apiUrl === 'string' && rawTimetable.apiUrl.trim()
      ? rawTimetable.apiUrl.trim()
      : DEFAULT_TTIME_API_URL;

  const cleanOrder = parseWidgetOrder(raw.order);
  const cleanTheme = parseStandbyTheme(raw.selectedTheme ?? raw.theme);
  const cleanAutoTheme = Boolean(raw.autoThemeEnabled);

  return {
    enabled: typeof raw.enabled === 'boolean' ? raw.enabled : base.enabled,
    order: cleanOrder,
    theme: cleanTheme,
    selectedTheme: cleanTheme,
    autoThemeEnabled: cleanAutoTheme,
    weather: {
      enabled:
        typeof rawWeather.enabled === 'boolean' ? rawWeather.enabled : base.weather.enabled,
      locationName:
        typeof rawWeather.locationName === 'string' && rawWeather.locationName.trim()
          ? rawWeather.locationName.trim()
          : base.weather.locationName,
      latitude: Number.isFinite(lat) && lat >= -90 && lat <= 90 ? lat : base.weather.latitude,
      longitude: Number.isFinite(lon) && lon >= -180 && lon <= 180 ? lon : base.weather.longitude,
    },
    meal: {
      enabled: typeof rawMeal.enabled === 'boolean' ? rawMeal.enabled : base.meal.enabled,
      schoolName: typeof rawMeal.schoolName === 'string' ? rawMeal.schoolName.trim() : '',
      officeCode:
        typeof rawMeal.officeCode === 'string' ? rawMeal.officeCode.trim().toUpperCase() : '',
      schoolCode: typeof rawMeal.schoolCode === 'string' ? rawMeal.schoolCode.trim() : '',
      neisApiKey: typeof rawMeal.neisApiKey === 'string' ? rawMeal.neisApiKey.trim() : '',
      customLunchMenu:
        typeof rawMeal.customLunchMenu === 'string' ? rawMeal.customLunchMenu : '',
      customDinnerMenu:
        typeof rawMeal.customDinnerMenu === 'string' ? rawMeal.customDinnerMenu : '',
    },
    timetable: {
      enabled:
        typeof rawTimetable.enabled === 'boolean'
          ? rawTimetable.enabled
          : base.timetable.enabled,
      apiUrl: cleanApiUrl,
    },
    logoSlider: {
      enabled:
        typeof rawSlider.enabled === 'boolean' ? rawSlider.enabled : base.logoSlider.enabled,
      schoolName:
        typeof rawSlider.schoolName === 'string' && rawSlider.schoolName.trim()
          ? rawSlider.schoolName.trim()
          : base.logoSlider.schoolName,
      schoolMotto:
        typeof rawSlider.schoolMotto === 'string'
          ? rawSlider.schoolMotto.trim()
          : base.logoSlider.schoolMotto,
      intervalSeconds:
        Number.isFinite(intervalSec) && intervalSec >= 3 && intervalSec <= 30
          ? Math.round(intervalSec)
          : base.logoSlider.intervalSeconds,
      slides:
        sanitizedSlides.length > 0
          ? sanitizedSlides
          : base.logoSlider.slides.map((s) => ({ ...s })),
    },
  };
}

export function loadLocalStandbyWidgetOverride(): StandbyWidgetSettings | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.STANDBY_WIDGETS_OVERRIDE);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StandbyWidgetSettings>;
    return sanitizeStandbyWidgetSettings(parsed);
  } catch {
    return null;
  }
}

export function saveLocalStandbyWidgetOverride(settings: StandbyWidgetSettings | null): void {
  try {
    if (!settings) {
      localStorage.removeItem(STORAGE_KEYS.STANDBY_WIDGETS_OVERRIDE);
    } else {
      localStorage.setItem(
        STORAGE_KEYS.STANDBY_WIDGETS_OVERRIDE,
        JSON.stringify(sanitizeStandbyWidgetSettings(settings)),
      );
    }
  } catch {
    // 무시
  }
}

