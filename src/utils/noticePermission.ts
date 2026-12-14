import type { AuthUser, Notice } from '../types';

/**
 * 백엔드(Code.gs)의 formatActorLabel_와 동일한 작성자 표시 형식("성함 (부서)" 또는 "성함")을 생성합니다.
 */
export function formatNoticeAuthorLabel(
  user: Pick<AuthUser, 'name' | 'department'>,
): string {
  const name = (user.name || '').trim();
  const department = (user.department || '').trim();
  if (!name) return '';
  return department ? `${name} (${department})` : name;
}

/**
 * 공지 작성자가 현재 로그인한 사용자 본인인지 판별합니다.
 * - authorId가 기록된 공지는 authorId 일치 여부만 엄격하게 확인합니다.
 * - authorId가 비어 있는 레거시 공지에 한해 authorName("성함 (부서)" / "성함") 일치 여부를 확인합니다.
 * - 작성자 식별 정보가 없는 공지는 안전하게 false를 반환합니다.
 */
export function isNoticeAuthor(
  notice: Pick<Notice, 'authorId' | 'authorName'>,
  user: AuthUser,
): boolean {
  const noticeAuthorId = (notice.authorId || '').trim();
  const currentUserId = (user.userId || '').trim();

  if (noticeAuthorId) {
    return Boolean(currentUserId) && noticeAuthorId === currentUserId;
  }

  const noticeAuthorName = (notice.authorName || '').trim();
  const expectedActorLabel = formatNoticeAuthorLabel(user);
  if (noticeAuthorName && expectedActorLabel) {
    return noticeAuthorName === expectedActorLabel;
  }

  return false;
}

/**
 * 공지 제어 권한(삭제, 조기 종료, 다시 활성화, 재발송, 예약 취소, 즉시 발송)을 판별합니다.
 * - 최고관리자(SUPER): 모든 공지 제어 가능
 * - 일반 교직원(부장교사 ADMIN · 담임교사 TEACHER 등 비-SUPER 전체): 본인이 작성한 공지만 제어 가능
 */
export function canUserManageNotice(
  notice: Pick<Notice, 'authorId' | 'authorName'>,
  user: AuthUser,
): boolean {
  if (user.role === 'SUPER') return true;
  return isNoticeAuthor(notice, user);
}
