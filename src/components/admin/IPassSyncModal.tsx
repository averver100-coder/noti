import React, { useMemo, useState } from 'react';
import { AlertTriangle, FileSpreadsheet, Loader2, Upload, X } from 'lucide-react';
import type { ParsedBoardInput } from '../../types';
import { parseIPassBoardsText } from '../../utils/ipassParser';

interface IPassSyncModalProps {
  isOpen: boolean;
  isSubmitting: boolean;
  onClose: () => void;
  onSync: (boards: ParsedBoardInput[], replaceAll: boolean) => Promise<void>;
}

const SAMPLE_FORMAT_TEXT = `호실코드\t교실명\t고정IP
3-1\t3학년 1반\t10.10.31.11
3-2\t3학년 2반\t10.10.31.12
3-3\t3학년 3반\t10.10.31.13
과학1\t제1과학실\t10.10.40.21`;

export const IPassSyncModal: React.FC<IPassSyncModalProps> = ({
  isOpen,
  isSubmitting,
  onClose,
  onSync,
}) => {
  const [rawText, setRawText] = useState('');
  const [replaceAll, setReplaceAll] = useState(false);

  const parsed = useMemo(() => parseIPassBoardsText(rawText), [rawText]);

  if (!isOpen) return null;

  const handleSubmit = async () => {
    if (parsed.boards.length === 0) return;
    await onSync(parsed.boards, replaceAll);
    setRawText('');
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="ipass-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm"
    >
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white text-slate-900 shadow-2xl">
        {/* 헤더 */}
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-sky-600 text-white">
              <FileSpreadsheet className="h-4 w-4" />
            </div>
            <div>
              <h2 id="ipass-modal-title" className="text-base font-bold text-slate-900">
                IPass 전자칠판 목록 일괄 등록
              </h2>
              <p className="text-xs text-slate-500">
                엑셀 또는 IPass에서 복사한 <code className="font-mono">호실코드 [탭] 교실명 [탭] 고정IP</code> 텍스트를 붙여넣으세요.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-2 text-slate-400 hover:bg-slate-200 hover:text-slate-700 cursor-pointer"
            aria-label="닫기"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* 본문 */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          <div>
            <div className="mb-2 flex items-center justify-between">
              <label htmlFor="ipass-textarea" className="text-xs font-bold text-slate-700">
                데이터 붙여넣기 (탭 또는 쉼표 구분 지원)
              </label>
              <button
                type="button"
                onClick={() => setRawText(SAMPLE_FORMAT_TEXT)}
                className="text-xs font-semibold text-sky-600 hover:text-sky-700 hover:underline cursor-pointer"
              >
                입력 형식 예시 채우기
              </button>
            </div>
            <textarea
              id="ipass-textarea"
              rows={6}
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              placeholder={`3-1\t3학년 1반\t10.10.31.11\n3-2\t3학년 2반\t10.10.31.12`}
              className="w-full rounded-xl border border-slate-300 bg-slate-50 p-3.5 font-mono text-xs leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-sky-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-600/20"
            />
          </div>

          {parsed.errors.length > 0 && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900">
              <div className="flex items-center gap-1.5 font-bold">
                <AlertTriangle className="h-4 w-4 text-amber-600" />
                파싱 확인 필요 ({parsed.errors.length}건)
              </div>
              <ul className="mt-1.5 list-disc space-y-0.5 pl-5">
                {parsed.errors.map((err, i) => (
                  <li key={i}>{err}</li>
                ))}
              </ul>
            </div>
          )}

          {/* 미리보기 테이블 */}
          <div>
            <div className="mb-2 flex items-center justify-between text-xs">
              <span className="font-bold text-slate-700">
                미리보기 ({parsed.boards.length}개 교실 인식됨)
              </span>
              <label className="inline-flex items-center gap-2 font-medium text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={replaceAll}
                  onChange={(e) => setReplaceAll(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-sky-600 focus:ring-sky-500"
                />
                기존 시트 목록을 모두 지우고 위 목록으로 대체
              </label>
            </div>

            <div className="max-h-52 overflow-auto rounded-xl border border-slate-200">
              {parsed.boards.length > 0 ? (
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 bg-slate-100 text-slate-600 border-b border-slate-200">
                    <tr>
                      <th className="px-3.5 py-2 font-semibold">호실코드</th>
                      <th className="px-3.5 py-2 font-semibold">교실명</th>
                      <th className="px-3.5 py-2 font-semibold">무선 고정 IP</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {parsed.boards.map((b) => (
                      <tr key={b.roomCode}>
                        <td className="px-3.5 py-2 font-mono-tabular font-semibold text-slate-900">
                          {b.roomCode}
                        </td>
                        <td className="px-3.5 py-2 text-slate-700">{b.roomName}</td>
                        <td className="px-3.5 py-2 font-mono-tabular text-slate-500">
                          {b.ip || '-'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <div className="bg-slate-50 py-8 text-center text-xs text-slate-400">
                  위 입력창에 데이터를 붙여넣으면 교실 목록 미리보기가 표시됩니다.
                </div>
              )}
            </div>
          </div>
        </div>

        {/* 푸터 */}
        <div className="flex items-center justify-end gap-2.5 border-t border-slate-200 bg-slate-50 px-6 py-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            취소
          </button>
          <button
            type="button"
            disabled={isSubmitting || parsed.boards.length === 0}
            onClick={() => void handleSubmit()}
            className="inline-flex items-center gap-2 rounded-xl bg-sky-600 px-5 py-2 text-xs font-bold text-white hover:bg-sky-500 disabled:opacity-40 cursor-pointer"
          >
            {isSubmitting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Upload className="h-4 w-4" />
            )}
            {parsed.boards.length}개 단말기 시트 동기화
          </button>
        </div>
      </div>
    </div>
  );
};
