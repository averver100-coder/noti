import type { PublicStaffEntry } from '../types';
import { extractGradeClassNumbers, formatRoomNameDisplay } from './room';

const CHOSEONG_LIST = [
  'ㄱ',
  'ㄲ',
  'ㄴ',
  'ㄷ',
  'ㄸ',
  'ㄹ',
  'ㅁ',
  'ㅂ',
  'ㅃ',
  'ㅅ',
  'ㅆ',
  'ㅇ',
  'ㅈ',
  'ㅉ',
  'ㅊ',
  'ㅋ',
  'ㅌ',
  'ㅍ',
  'ㅎ',
] as const;

const COMPOUND_CONSONANT_MAP: Record<string, string> = {
  ㄳ: 'ㄱㅅ',
  ㄵ: 'ㄴㅈ',
  ㄶ: 'ㄴㅎ',
  ㄺ: 'ㄹㄱ',
  ㄻ: 'ㄹㅁ',
  ㄼ: 'ㄹㅂ',
  ㄽ: 'ㄹㅅ',
  ㄾ: 'ㄹㅌ',
  ㄿ: 'ㄹㅍ',
  ㅀ: 'ㄹㅎ',
  ㅄ: 'ㅂㅅ',
};

const HANGUL_SYLLABLE_START = 0xac00;
const HANGUL_SYLLABLE_END = 0xd7a3;
const CHOSEONG_STEP = 588; // 21 * 28

export function isHangulSyllable(ch: string): boolean {
  if (!ch) return false;
  const code = ch.charCodeAt(0);
  return code >= HANGUL_SYLLABLE_START && code <= HANGUL_SYLLABLE_END;
}

export function isChoseongJamo(ch: string): boolean {
  if (!ch) return false;
  const code = ch.charCodeAt(0);
  return code >= 0x3131 && code <= 0x314e;
}

/**
 * 겹자음 11종(ㄳ, ㄵ, ㄶ, ㄺ, ㄻ, ㄼ, ㄽ, ㄾ, ㄿ, ㅀ, ㅄ)을 각각 단일 자음 2개로 분리
 * 예: 'ㄳㅌ' -> 'ㄱㅅㅌ'
 */
export function expandCompoundConsonants(text: string): string {
  let result = '';
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    result += COMPOUND_CONSONANT_MAP[ch] ?? ch;
  }
  return result;
}

export function getChoseongChar(ch: string): string {
  if (!isHangulSyllable(ch)) return ch;
  const idx = Math.floor((ch.charCodeAt(0) - HANGUL_SYLLABLE_START) / CHOSEONG_STEP);
  return CHOSEONG_LIST[idx] || ch;
}

/**
 * 겹자음 11종을 단일 자음으로 분해하고 완성형 한글 음절을 초성으로 정규화
 * 예: normalizeChosung('김성태') === 'ㄱㅅㅌ', normalizeChosung('ㄳㅌ') === 'ㄱㅅㅌ'
 */
export function normalizeChosung(text: string): string {
  const expanded = expandCompoundConsonants(text);
  let result = '';
  for (let i = 0; i < expanded.length; i++) {
    result += getChoseongChar(expanded[i]);
  }
  return result;
}

export function extractChoseong(text: string): string {
  return normalizeChosung(text);
}

/**
 * 공백을 무시하고 원문에서 부분 문자열 또는 한글 초성(ㅎㄱㄷ, ㄳㅌ 등)이 일치하는 문자 인덱스 범위를 반환
 */
export function findKoreanMatchRange(
  text: string,
  rawQuery: string,
): { start: number; end: number; isPrefix: boolean } | null {
  const compactQuery = expandCompoundConsonants(rawQuery.replace(/\s+/g, '')).toLowerCase();
  if (!compactQuery) return null;

  // 공백 제외한 원문 문자와 원래 인덱스 매핑 (대상 텍스트 내 겹자음도 분해 가능하도록 매핑)
  const chars: string[] = [];
  const origIndices: number[] = [];
  for (let i = 0; i < text.length; i++) {
    if (!/\s/.test(text[i])) {
      const decomposed = COMPOUND_CONSONANT_MAP[text[i]] ?? text[i];
      for (let j = 0; j < decomposed.length; j++) {
        chars.push(decomposed[j]);
        origIndices.push(i);
      }
    }
  }

  if (chars.length < compactQuery.length) return null;

  for (let start = 0; start <= chars.length - compactQuery.length; start++) {
    let matched = true;
    for (let offset = 0; offset < compactQuery.length; offset++) {
      const targetChar = chars[start + offset];
      const queryChar = compactQuery[offset];

      if (isChoseongJamo(queryChar)) {
        const targetChoseong = getChoseongChar(targetChar);
        if (targetChoseong !== queryChar) {
          matched = false;
          break;
        }
      } else if (targetChar.toLowerCase() !== queryChar) {
        matched = false;
        break;
      }
    }

    if (matched) {
      return {
        start: origIndices[start],
        end: origIndices[start + compactQuery.length - 1] + 1,
        isPrefix: start === 0,
      };
    }
  }

  return null;
}

export function formatStaffRoleBadge(
  staff: PublicStaffEntry,
  cachedRoomMap: Map<string, string>,
): string {
  if (staff.role === 'TEACHER') {
    const rawRoomToken = (staff.homeroom || staff.target || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)[0];

    const isClassLike =
      Boolean(staff.homeroom) ||
      (Boolean(rawRoomToken) &&
        (cachedRoomMap.has(rawRoomToken) ||
          Boolean(extractGradeClassNumbers(rawRoomToken)) ||
          /반|호|담임/.test(rawRoomToken)));

    if (isClassLike && rawRoomToken) {
      const tokens = (staff.homeroom || staff.target || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const firstRaw = cachedRoomMap.get(tokens[0]) || tokens[0];
      const firstDisplay = formatRoomNameDisplay(firstRaw);
      if (firstDisplay) {
        const roomBadge =
          tokens.length > 1
            ? `${firstDisplay} 외 ${tokens.length - 1}실 담임`
            : /담임/.test(firstDisplay)
              ? firstDisplay
              : `${firstDisplay} 담임`;
        if (staff.subject) {
          return `${roomBadge} · ${staff.subject}`;
        }
        return roomBadge;
      }
    }

    if (staff.subject) {
      return staff.subject;
    }
    if (staff.department) {
      return staff.department;
    }
    return '교과 선생님';
  }

  const cleanTarget = (staff.target || staff.department || '').trim();
  return cleanTarget || '학교 관리자';
}

function buildTargetSearchVariants(
  staff: PublicStaffEntry,
  badgeLabel: string,
  cachedRoomMap: Map<string, string>,
): string[] {
  const variants = new Set<string>();
  const addVariant = (val: string) => {
    const compact = val.replace(/\s+/g, '').toLowerCase();
    if (compact) variants.add(compact);
  };

  addVariant(staff.target || '');
  addVariant(staff.department || '');
  addVariant(staff.subject || '');
  addVariant(staff.homeroom || '');
  addVariant(badgeLabel);

  const tokens = [staff.homeroom || '', staff.target || '']
    .join(',')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  for (const token of tokens) {
    addVariant(token);
    const resolvedName = cachedRoomMap.get(token) || token;
    addVariant(resolvedName);
    const formatted = formatRoomNameDisplay(resolvedName);
    addVariant(formatted);

    const nums =
      extractGradeClassNumbers(formatted) ||
      extractGradeClassNumbers(resolvedName) ||
      extractGradeClassNumbers(token);

    if (nums) {
      const [grade, cls] = nums;
      addVariant(`${grade}-${cls}`);
      addVariant(`${grade}${cls}`);
      addVariant(`${grade}학년${cls}반`);
      addVariant(`${grade}학년 ${cls}반`);
    }
  }

  return Array.from(variants);
}

export interface StaffSuggestionItem {
  staff: PublicStaffEntry;
  badgeLabel: string;
  nameMatchRange: { start: number; end: number } | null;
}

export function filterAndRankStaff(
  staffList: PublicStaffEntry[],
  rawQuery: string,
  cachedRoomMap: Map<string, string>,
  limit = 8,
): StaffSuggestionItem[] {
  const compactQuery = expandCompoundConsonants(
    rawQuery.replace(/\s+/g, ''),
  ).toLowerCase();
  if (!compactQuery) return [];

  const normalizedQueryChosung = normalizeChosung(compactQuery);

  const scored: {
    item: StaffSuggestionItem;
    score: number;
  }[] = [];

  for (const staff of staffList) {
    const badgeLabel = formatStaffRoleBadge(staff, cachedRoomMap);
    const nameCompact = staff.name.replace(/\s+/g, '').toLowerCase();
    const nameMatch = findKoreanMatchRange(staff.name, rawQuery);

    let score = -1;
    if (nameCompact === compactQuery) {
      score = 100;
    } else if (
      normalizedQueryChosung &&
      normalizeChosung(nameCompact) === normalizedQueryChosung
    ) {
      score = 95;
    } else if (nameMatch) {
      score = nameMatch.isPrefix ? 85 : 70;
    } else {
      const variants = buildTargetSearchVariants(staff, badgeLabel, cachedRoomMap);
      for (const variant of variants) {
        if (variant === compactQuery) {
          score = Math.max(score, 65);
        } else if (variant.startsWith(compactQuery)) {
          score = Math.max(score, 55);
        } else if (variant.includes(compactQuery)) {
          score = Math.max(score, 45);
        } else if (findKoreanMatchRange(variant, rawQuery)) {
          score = Math.max(score, 40);
        }
      }
    }

    if (score > 0) {
      scored.push({
        score,
        item: {
          staff,
          badgeLabel,
          nameMatchRange: nameMatch
            ? { start: nameMatch.start, end: nameMatch.end }
            : null,
        },
      });
    }
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.item.staff.name.localeCompare(b.item.staff.name, 'ko');
  });

  return scored.slice(0, limit).map((entry) => entry.item);
}
