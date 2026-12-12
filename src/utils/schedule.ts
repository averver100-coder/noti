import { DEFAULT_CLASS_PERIODS } from '../constants/config';
import type { ClassPeriod, NoticeType, SystemSettings } from '../types';

const HHMM_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function parseHHMMToMinutes(hhmm: string): number | null {
  const match = HHMM_REGEX.exec(hhmm.trim());
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

export function isValidHHMM(hhmm: string): boolean {
  return HHMM_REGEX.test(hhmm.trim());
}

/**
 * 현재 시각이 정규 수업 교시(start 이상, end 미만)에 해당하는지 판별합니다.
 */
export function findActiveClassPeriod(
  classPeriods: ClassPeriod[] | undefined,
  now: Date = new Date(),
): ClassPeriod | null {
  const periods =
    Array.isArray(classPeriods) && classPeriods.length > 0
      ? classPeriods
      : DEFAULT_CLASS_PERIODS;
  const currentMinutes = now.getHours() * 60 + now.getMinutes();

  for (const period of periods) {
    const startMin = parseHHMMToMinutes(period.start);
    const endMin = parseHHMMToMinutes(period.end);
    if (startMin === null || endMin === null || startMin >= endMin) continue;
    if (currentMinutes >= startMin && currentMinutes < endMin) {
      return period;
    }
  }
  return null;
}

export interface SilentEvaluation {
  silent: boolean;
  reason: 'manual_off' | 'exam' | 'class_period' | 'sound_on';
  activePeriod: ClassPeriod | null;
}

/**
 * 새 공지 도착 시 차임벨/음성 안내를 무음 처리할지 판별합니다.
 */
export function evaluateNoticeSilence(
  noticeType: NoticeType,
  soundEnabled: boolean,
  settings: SystemSettings,
  now: Date = new Date(),
): SilentEvaluation {
  const activePeriod = findActiveClassPeriod(settings.classPeriods, now);

  if (!soundEnabled) {
    return { silent: true, reason: 'manual_off', activePeriod };
  }
  if (settings.examSilentMode) {
    return { silent: true, reason: 'exam', activePeriod };
  }
  if (settings.scheduleAutoSilent && activePeriod && noticeType !== '긴급공지') {
    return { silent: true, reason: 'class_period', activePeriod };
  }
  return { silent: false, reason: 'sound_on', activePeriod };
}
