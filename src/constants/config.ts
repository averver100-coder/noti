import type {
  AuthSession,
  AutoExpireSchedule,
  ClassPeriod,
  CustomExpirationPreset,
  NoticeTemplate,
  NoticeType,
  PublicRoom,
  SystemSettings,
  UserRole,
} from '../types';

/**
 * 전자칠판 스마트 폴링 주기 (20초)
 */
export const POLL_INTERVAL_MS = 20_000;

/**
 * 관리자 대시보드 자동 새로고침 주기 (20초)
 */
export const ADMIN_POLL_INTERVAL_MS = 20_000;

/**
 * 로그인 5회 연속 실패 시 잠금 시간 (3분)
 */
export const LOGIN_MAX_FAILURES = 5;
export const LOGIN_LOCKOUT_MS = 3 * 60 * 1000;

/**
 * 교실 전용 접속 URL 기본 도메인 (표시 및 복사용)
 * 현재 접속한 호스트가 로컬/프리뷰일 경우 window.location.origin을 자동 사용할 수도 있습니다.
 */
export const DEFAULT_PRODUCTION_BASE_URL = 'https://noti.srider.kr';

export const STORAGE_KEYS = {
  GAS_URL: 'alim_on_gas_url',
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

export const DEFAULT_SYSTEM_SETTINGS: SystemSettings = {
  clientReloadToken: '',
  examSilentMode: false,
  scheduleAutoSilent: true,
  classPeriods: DEFAULT_CLASS_PERIODS,
  autoExpireEnabled: true,
  autoExpireSchedule: DEFAULT_AUTO_EXPIRE_SCHEDULE,
  lastAutoExpireDate: '',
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

export function loadLoginCooldown(): LoginCooldownState {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.LOGIN_COOLDOWN);
    if (!raw) return { failCount: 0, lockedUntil: 0 };
    const parsed = JSON.parse(raw) as Partial<LoginCooldownState>;
    const failCount = typeof parsed.failCount === 'number' ? parsed.failCount : 0;
    const lockedUntil = typeof parsed.lockedUntil === 'number' ? parsed.lockedUntil : 0;
    if (lockedUntil > 0 && Date.now() >= lockedUntil) {
      localStorage.removeItem(STORAGE_KEYS.LOGIN_COOLDOWN);
      return { failCount: 0, lockedUntil: 0 };
    }
    return { failCount, lockedUntil };
  } catch {
    return { failCount: 0, lockedUntil: 0 };
  }
}

export function saveLoginCooldown(state: LoginCooldownState): void {
  try {
    if (state.failCount === 0 && state.lockedUntil === 0) {
      localStorage.removeItem(STORAGE_KEYS.LOGIN_COOLDOWN);
    } else {
      localStorage.setItem(STORAGE_KEYS.LOGIN_COOLDOWN, JSON.stringify(state));
    }
  } catch {
    // 무시
  }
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

