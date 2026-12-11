import React, { useEffect } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  ArrowRight,
  BellRing,
  ClipboardCheck,
  PackageSearch,
  X,
} from 'lucide-react';
import { NOTICE_TYPE_THEMES } from '../../constants/config';
import type { Notice, NoticeType } from '../../types';
import { formatShortDateTime } from '../../utils/date';

interface AckedNoticesModalProps {
  isOpen: boolean;
  notices: Notice[];
  roomDisplayTitle: string;
  onClose: () => void;
  onSelectNotice: (notice: Notice) => void;
}

function getNoticeIcon(type: NoticeType) {
  switch (type) {
    case '긴급공지':
      return AlertTriangle;
    case '분실물':
      return PackageSearch;
    case '대여·반납':
      return ArrowLeftRight;
    default:
      return BellRing;
  }
}

export const AckedNoticesModal: React.FC<AckedNoticesModalProps> = ({
  isOpen,
  notices,
  roomDisplayTitle,
  onClose,
  onSelectNotice,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="acked-notices-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex w-full max-w-2xl max-h-[85vh] flex-col overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 text-slate-100 shadow-2xl">
        {/* 헤더 */}
        <div className="flex items-center justify-between border-b border-slate-800 bg-[#14325C] px-5 py-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-500/20 border border-sky-400/30">
              <ClipboardCheck className="h-5 w-5 text-sky-300" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h3
                  id="acked-notices-modal-title"
                  className="font-display text-base sm:text-lg font-bold text-white"
                >
                  확인 완료 공지 다시 보기
                </h3>
                <span className="rounded-lg bg-sky-500/25 border border-sky-400/40 px-2 py-0.5 text-xs font-bold font-mono-tabular text-sky-200 whitespace-nowrap">
                  {notices.length}건
                </span>
              </div>
              <p className="truncate text-xs text-slate-300">{roomDisplayTitle}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="닫기"
            className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* 안내 문구 */}
        <div className="border-b border-slate-800 bg-slate-950/60 px-5 py-3 text-xs text-slate-300 break-keep shrink-0">
          실수로 닫았거나 다시 확인이 필요한 유효 공지를 선택하면 전자칠판 전체 화면으로 크게 띄워줍니다.
        </div>

        {/* 공지 목록 */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3">
          {notices.length === 0 ? (
            <div className="rounded-xl border border-slate-800 bg-slate-950/50 py-10 text-center text-sm text-slate-400">
              현재 다시 볼 수 있는 유효한 공지가 없습니다.
            </div>
          ) : (
            notices.map((notice) => {
              const theme = NOTICE_TYPE_THEMES[notice.type] || NOTICE_TYPE_THEMES.일반안내;
              const Icon = getNoticeIcon(notice.type);
              const isUrgent = notice.type === '긴급공지';

              return (
                <button
                  key={notice.id}
                  type="button"
                  onClick={() => onSelectNotice(notice)}
                  className={`group w-full rounded-xl border p-4 text-left transition-all cursor-pointer ${
                    isUrgent
                      ? 'border-red-500/40 bg-red-950/25 hover:border-red-400/70 hover:bg-red-950/40'
                      : 'border-slate-700/80 bg-slate-800/50 hover:border-sky-400/60 hover:bg-slate-800'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-0.5 text-xs font-bold whitespace-nowrap ${theme.softBorder} ${theme.softBg} ${theme.accentText}`}
                      >
                        <Icon className="h-3.5 w-3.5 shrink-0" />
                        {notice.type}
                      </span>
                      <span className="text-xs font-mono-tabular text-slate-400">
                        발송 {formatShortDateTime(notice.createdAt)}
                      </span>
                      <span className="text-xs font-mono-tabular text-slate-500">
                        · {notice.expiresAt ? `만료 ${formatShortDateTime(notice.expiresAt)}` : '수동 종료 시까지'}
                      </span>
                    </div>
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-sky-300 opacity-85 group-hover:opacity-100 whitespace-nowrap shrink-0">
                      크게 보기
                      <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                    </span>
                  </div>

                  <h4 className="mt-2.5 text-base sm:text-lg font-bold text-white break-keep">
                    {notice.title}
                  </h4>
                  <p className="mt-1 line-clamp-2 text-xs sm:text-sm text-slate-300 leading-relaxed break-keep">
                    {notice.content}
                  </p>
                </button>
              );
            })
          )}
        </div>

        {/* 하단 닫기 */}
        <div className="border-t border-slate-800 bg-slate-950/60 px-5 py-3 flex justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-700 bg-slate-800 px-5 py-2 text-xs sm:text-sm font-semibold text-slate-200 hover:bg-slate-700 hover:text-white transition-colors cursor-pointer"
          >
            목록 닫기
          </button>
        </div>
      </div>
    </div>
  );
};
