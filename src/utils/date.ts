import type { CustomExpirationPreset, ExpirationPreset } from '../types';

const KOREAN_WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

export function formatClockHMS(date: Date): string {
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  const ss = String(date.getSeconds()).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}

export function formatKoreanDateFull(date: Date): string {
  const yyyy = date.getFullYear();
  const m = date.getMonth() + 1;
  const d = date.getDate();
  const day = KOREAN_WEEKDAYS[date.getDay()];
  return `${yyyy}년 ${m}월 ${d}일 (${day}요일)`;
}

export function formatShortDateTime(iso: string): string {
  if (!iso) return '-';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  const m = parsed.getMonth() + 1;
  const d = parsed.getDate();
  const hh = String(parsed.getHours()).padStart(2, '0');
  const mm = String(parsed.getMinutes()).padStart(2, '0');
  return `${m}/${d} ${hh}:${mm}`;
}

export function formatRelativeTime(iso: string): string {
  if (!iso) return '접속 기록 없음';
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return iso;
  const diffSec = Math.floor((Date.now() - ts) / 1000);
  if (diffSec < 10) return '방금 전';
  if (diffSec < 60) return `${diffSec}초 전`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}분 전`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour}시간 전`;
  const diffDay = Math.floor(diffHour / 24);
  return `${diffDay}일 전`;
}

export function formatLocalDatetimeInput(date: Date): string {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  const hh = String(date.getHours()).padStart(2, '0');
  const min = String(date.getMinutes()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}T${hh}:${min}`;
}

function nextOccurrenceOfTime(now: Date, hours: number, minutes: number): Date {
  const target = new Date(now);
  target.setHours(hours, minutes, 0, 0);
  if (target.getTime() <= now.getTime()) {
    target.setDate(target.getDate() + 1);
  }
  return target;
}

export function computeExpirationIso(
  preset: ExpirationPreset,
  customPresets: CustomExpirationPreset[] = [],
  customDatetimeLocal = '',
  baseDate: Date = new Date(),
): string {
  const now = baseDate;

  if (preset === '30m') {
    return new Date(now.getTime() + 30 * 60 * 1000).toISOString();
  }
  if (preset === '1h') {
    return new Date(now.getTime() + 60 * 60 * 1000).toISOString();
  }
  if (preset === '2h') {
    return new Date(now.getTime() + 2 * 60 * 60 * 1000).toISOString();
  }
  if (preset === 'today1630') {
    return nextOccurrenceOfTime(now, 16, 30).toISOString();
  }
  if (preset === 'today17') {
    return nextOccurrenceOfTime(now, 17, 0).toISOString();
  }
  if (preset === 'tomorrow17') {
    const tomorrow = new Date(now);
    tomorrow.setDate(tomorrow.getDate() + 1);
    tomorrow.setHours(17, 0, 0, 0);
    return tomorrow.toISOString();
  }
  if (preset === '3d') {
    return new Date(now.getTime() + 3 * 24 * 60 * 60 * 1000).toISOString();
  }
  if (preset === 'manual') {
    return '';
  }
  if (preset === 'custom_datetime') {
    if (!customDatetimeLocal) return '';
    const parsed = new Date(customDatetimeLocal);
    return Number.isNaN(parsed.getTime()) ? '' : parsed.toISOString();
  }

  const matched = customPresets.find((p) => p.id === preset);
  if (!matched) return '';

  if (matched.mode === 'relative') {
    const amount = Math.max(1, Number(matched.relativeAmount) || 30);
    const ms =
      matched.relativeUnit === 'hours' ? amount * 60 * 60 * 1000 : amount * 60 * 1000;
    return new Date(now.getTime() + ms).toISOString();
  }

  if (matched.mode === 'timeOfDay' && matched.timeHHmm) {
    const [hhStr, mmStr] = matched.timeHHmm.split(':');
    const hh = Number(hhStr);
    const mm = Number(mmStr);
    if (!Number.isNaN(hh) && !Number.isNaN(mm)) {
      return nextOccurrenceOfTime(now, hh, mm).toISOString();
    }
  }

  return '';
}

export function isNoticeExpired(expiresAt: string, nowMs = Date.now()): boolean {
  if (!expiresAt) return false;
  const expMs = Date.parse(expiresAt);
  if (Number.isNaN(expMs)) return false;
  return expMs <= nowMs;
}

export function isNoticeScheduledPending(
  scheduledAt?: string,
  active = true,
  expiresAt = '',
  nowMs = Date.now(),
): boolean {
  if (!active || !scheduledAt) return false;
  const schedMs = Date.parse(scheduledAt);
  if (Number.isNaN(schedMs)) return false;
  if (schedMs <= nowMs) return false;
  if (isNoticeExpired(expiresAt, nowMs)) return false;
  return true;
}

export function isBeforeMorningAssembly(now: Date = new Date()): boolean {
  const today0830 = new Date(now);
  today0830.setHours(8, 30, 0, 0);
  return now.getTime() < today0830.getTime();
}

export function getMorningPresetLabel(now: Date = new Date()): string {
  return isBeforeMorningAssembly(now)
    ? '오늘 아침조회 (08:30)'
    : '내일 아침조회 (08:30)';
}

export function getSchedulePresetDate(
  preset: 'morning' | 'lunch' | 'dismissal',
  now: Date = new Date(),
): Date {
  const target = new Date(now);
  if (preset === 'morning') {
    target.setHours(8, 30, 0, 0);
    if (!isBeforeMorningAssembly(now)) {
      target.setDate(target.getDate() + 1);
    }
    return target;
  }
  if (preset === 'lunch') {
    target.setHours(12, 40, 0, 0);
    return target;
  }
  target.setHours(16, 20, 0, 0);
  return target;
}

export function isSameLocalDay(iso: string): boolean {
  if (!iso) return false;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return false;
  const now = new Date();
  return (
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate()
  );
}
