import type { ParsedBoardInput } from '../types';

export interface ParseResult {
  boards: ParsedBoardInput[];
  errors: string[];
}

/**
 * IPass 앱 또는 엑셀에서 복사한 탭/쉼표 구분 텍스트를 파싱합니다.
 * 지원 형식: "호실코드 [탭 또는 쉼표] 교실명 [탭 또는 쉼표] 고정IP"
 */
export function parseIPassBoardsText(rawText: string): ParseResult {
  const lines = rawText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  const boards: ParsedBoardInput[] = [];
  const errors: string[] = [];
  const seenCodes = new Set<string>();

  lines.forEach((line, index) => {
    const lineNum = index + 1;
    // 탭 우선 분리, 탭이 없으면 쉼표 분리
    const cols = line.includes('\t')
      ? line.split('\t').map((c) => c.trim())
      : line.split(',').map((c) => c.trim());

    if (cols.length < 2) {
      errors.push(`${lineNum}번째 줄: 호실코드와 교실명을 구분할 수 없습니다 ("${line}")`);
      return;
    }

    const roomCode = cols[0];
    const roomName = cols[1] || roomCode;
    const ip = cols[2] || '';

    // 헤더 행 자동 무시
    if (
      index === 0 &&
      (roomCode === '호실코드' ||
        roomCode.toLowerCase() === 'room' ||
        roomCode.toLowerCase() === 'code' ||
        roomName === '교실명')
    ) {
      return;
    }

    if (!roomCode) {
      errors.push(`${lineNum}번째 줄: 호실코드가 비어 있습니다.`);
      return;
    }

    if (seenCodes.has(roomCode)) {
      errors.push(`${lineNum}번째 줄: 중복된 호실코드(${roomCode})가 있어 마지막 항목만 반영하지 않고 건너뜁니다.`);
      return;
    }

    seenCodes.add(roomCode);
    boards.push({
      roomCode,
      roomName,
      ip,
    });
  });

  return { boards, errors };
}
