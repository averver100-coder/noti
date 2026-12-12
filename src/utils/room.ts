import type { BoardDevice } from '../types';

/**
 * '1-1', '3-12' 같은 깔끔한 학년-반 코드인지 판별 ('005', '006' 등 임의 숫자 코드 제외)
 */
export function isCleanGradeClassCode(code: string): boolean {
  return /^\d{1,2}-\d{1,2}$/.test(code.trim());
}

/**
 * 학년반 문자열에서 [학년, 반] 숫자 쌍 추출 (예: '1학년 2반', '1-2', '1학년2반')
 */
export function extractGradeClassNumbers(text: string): [number, number] | null {
  const trimmed = text.trim();
  const match = trimmed.match(/^(\d{1,2})\s*(?:학년|-)\s*(\d{1,2})(?:\s*반)?(?:\s|$)/);
  if (!match) return null;
  return [Number(match[1]), Number(match[2])];
}

/**
 * 일반 학급(학년반) 여부 판별
 * - '1학년 1반', '1-1', '2학년 10반' 또는 숫자로 시작하는 교실명이 최우선 학년반 그룹
 * - 단, '005' 등 roomCode만 숫자이고 roomName이 '시각디자인실'인 특별실은 특별실 그룹으로 분류
 */
export function isGradeClassRoom(board: Pick<BoardDevice, 'roomName' | 'roomCode'>): boolean {
  const name = board.roomName.trim();
  const code = board.roomCode.trim();
  if (/^\d{1,2}\s*학년\s*\d{1,2}\s*반/.test(name)) return true;
  if (/^\d{1,2}\s*-\s*\d{1,2}/.test(name)) return true;
  if (/^\d/.test(name)) return true;
  if (isCleanGradeClassCode(code)) return true;
  return false;
}

/**
 * 교실 목록 스마트 정렬:
 * 1순위: 일반 학급(학년반) 최우선, 그 다음 특별실/실습실
 * 2순위: 자연수(Natural Sort) 오름차순 (1학년 1반 → 1학년 2반 → ... → 1학년 10반 → 2학년 1반)
 */
export function compareBoardsSmart(
  a: Pick<BoardDevice, 'roomName' | 'roomCode'>,
  b: Pick<BoardDevice, 'roomName' | 'roomCode'>,
): number {
  const aIsGrade = isGradeClassRoom(a);
  const bIsGrade = isGradeClassRoom(b);

  if (aIsGrade && !bIsGrade) return -1;
  if (!aIsGrade && bIsGrade) return 1;

  if (aIsGrade && bIsGrade) {
    const aNums =
      extractGradeClassNumbers(a.roomName) || extractGradeClassNumbers(a.roomCode);
    const bNums =
      extractGradeClassNumbers(b.roomName) || extractGradeClassNumbers(b.roomCode);
    if (aNums && bNums) {
      if (aNums[0] !== bNums[0]) return aNums[0] - bNums[0];
      if (aNums[1] !== bNums[1]) return aNums[1] - bNums[1];
    }
  }

  const nameCmp = a.roomName.localeCompare(b.roomName, 'ko', {
    numeric: true,
    sensitivity: 'base',
  });
  if (nameCmp !== 0) return nameCmp;

  return a.roomCode.localeCompare(b.roomCode, 'ko', {
    numeric: true,
    sensitivity: 'base',
  });
}

/**
 * 교실 검색 매칭 (교실명 + 학년반 코드 + '1학년 2반' ↔ '1-2' 상호 검색 지원, IP는 검색 대상에서 제외)
 */
export function matchesBoardSearch(
  board: Pick<BoardDevice, 'roomName' | 'roomCode'>,
  query: string,
): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;

  const nameLower = board.roomName.toLowerCase();
  const codeLower = board.roomCode.toLowerCase();

  if (nameLower.includes(q)) return true;
  if (isCleanGradeClassCode(board.roomCode) && codeLower.includes(q)) return true;

  const nums = extractGradeClassNumbers(board.roomName);
  if (nums) {
    const hyphenForm = `${nums[0]}-${nums[1]}`;
    const korForm = `${nums[0]}학년 ${nums[1]}반`;
    const korCompact = `${nums[0]}학년${nums[1]}반`;
    if (
      hyphenForm.includes(q) ||
      korForm.includes(q) ||
      korCompact.includes(q)
    ) {
      return true;
    }
  }

  return false;
}

/**
 * 교실명 표기 통일 (formatClassName):
 * - '1학년2반', '2학년5반', '3학년  1반' → '1학년 2반', '2학년 5반', '3학년 1반' (학년과 반 사이 공백 1칸)
 * - '1-2', '3-1' 단독 코드 폴백인 경우 '1학년 2반', '3학년 1반'으로 변환
 */
export function formatClassName(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const codeOnlyMatch = trimmed.match(/^(\d{1,2})\s*-\s*(\d{1,2})(?:\s*반)?$/);
  if (codeOnlyMatch) {
    return `${codeOnlyMatch[1]}학년 ${codeOnlyMatch[2]}반`;
  }
  return trimmed.replace(/(\d{1,2})\s*학년\s*(\d{1,2})\s*반/g, '$1학년 $2반');
}

export const formatRoomNameDisplay = formatClassName;

/**
 * 공지 대상 문자열('ALL' 또는 '005,006,3-1')을 교실/특별실 이름 목록으로 변환
 */
export function formatTargetRoomsDisplay(
  target: string,
  boardMap: Map<string, BoardDevice>,
): string {
  const trimmed = target.trim();
  if (!trimmed || trimmed.toUpperCase() === 'ALL') {
    return '전체 교실';
  }
  const codes = trimmed
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (codes.length === 0) return '-';

  return codes
    .map((code) => {
      const board = boardMap.get(code);
      return formatRoomNameDisplay(board ? board.roomName : code);
    })
    .join(', ');
}

export type BoardGroupId = 'grade1' | 'grade2' | 'grade3' | 'special';

/**
 * 교실 그룹 분류:
 * - grade1: 교실명 또는 학년반 코드가 '1학년' 또는 '1-'로 시작하는 일반 학급
 * - grade2: 교실명 또는 학년반 코드가 '2학년' 또는 '2-'로 시작하는 일반 학급
 * - grade3: 교실명 또는 학년반 코드가 '3학년' 또는 '3-'로 시작하는 일반 학급
 * - special: 위 1·2·3학년 일반 학급에 속하지 않는 모든 특별실·실습실
 */
export function getBoardGroup(
  board: Pick<BoardDevice, 'roomName' | 'roomCode'>,
): BoardGroupId {
  const name = board.roomName.trim();
  const code = board.roomCode.trim();

  if (/^(?:1\s*학년|1\s*-)/.test(name) || /^1-/.test(code)) return 'grade1';
  if (/^(?:2\s*학년|2\s*-)/.test(name) || /^2-/.test(code)) return 'grade2';
  if (/^(?:3\s*학년|3\s*-)/.test(name) || /^3-/.test(code)) return 'grade3';
  return 'special';
}
