import React, { useState } from 'react';
import {
  Check,
  CheckCircle2,
  Code2,
  Copy,
  Link2,
  Loader2,
  X,
  AlertCircle,
} from 'lucide-react';
import codeGsSource from '../../../gas/Code.gs?raw';
import { getStoredGasUrl, saveGasUrl } from '../../constants/config';
import { pingGas } from '../../services/gasApi';

interface GasSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSaved: (newUrl: string) => void;
}

export const GasSettingsModal: React.FC<GasSettingsModalProps> = ({
  isOpen,
  onClose,
  onSaved,
}) => {
  const [activeTab, setActiveTab] = useState<'connect' | 'guide'>('connect');
  const [urlInput, setUrlInput] = useState<string>(() => getStoredGasUrl());
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{
    ok: boolean;
    message: string;
    latencyMs?: number;
  } | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  if (!isOpen) return null;

  const handleTest = async () => {
    const trimmed = urlInput.trim();
    if (!trimmed) {
      setTestResult({ ok: false, message: '웹 앱 URL을 먼저 입력해 주세요.' });
      return;
    }

    setTesting(true);
    setTestResult(null);
    const start = performance.now();
    try {
      const res = await pingGas(trimmed);
      const latencyMs = Math.round(performance.now() - start);
      setTestResult({
        ok: true,
        latencyMs,
        message: `연결 성공 · 시트 "${res.spreadsheetName || '알림On'}" 확인됨 (응답 ${latencyMs}ms)`,
      });
    } catch (err) {
      setTestResult({
        ok: false,
        message: err instanceof Error ? err.message : '연결 테스트에 실패했습니다.',
      });
    } finally {
      setTesting(false);
    }
  };

  const handleSave = () => {
    const trimmed = urlInput.trim();
    saveGasUrl(trimmed);
    onSaved(trimmed);
    onClose();
  };

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(codeGsSource);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      // 클립보드 권한 예외 무시
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="gas-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm"
    >
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white text-slate-900 shadow-2xl">
        {/* 헤더 */}
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-900 text-sky-400">
              <Link2 className="h-4 w-4" />
            </div>
            <div>
              <h2 id="gas-modal-title" className="text-base font-bold text-slate-900">
                Google Apps Script (GAS) 백엔드 연동 설정
              </h2>
              <p className="text-xs text-slate-500">
                Google Sheets 웹 앱 URL을 연결하고 배포 코드를 확인할 수 있습니다.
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

        {/* 탭 */}
        <div className="flex items-center gap-2 border-b border-slate-200 bg-white px-6 py-2.5">
          <button
            type="button"
            onClick={() => setActiveTab('connect')}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'connect'
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            웹 앱 URL 연결 및 테스트
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('guide')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'guide'
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Code2 className="h-3.5 w-3.5" />
            Code.gs 코드 및 4단계 배포 가이드
          </button>
        </div>

        {/* 본문 */}
        <div className="flex-1 overflow-y-auto p-6">
          {activeTab === 'connect' ? (
            <div className="space-y-5">
              <div>
                <label
                  htmlFor="gas-url-input"
                  className="block text-sm font-semibold text-slate-800"
                >
                  GAS 웹 앱 URL (배포 후 생성된 `/exec` 주소)
                </label>
                <p className="mt-1 text-xs text-slate-500">
                  환경변수 <code className="font-mono text-slate-700">VITE_GAS_URL</code> 또는 브라우저{' '}
                  <code className="font-mono text-slate-700">localStorage</code>에 저장됩니다.
                </p>
                <div className="mt-2.5 flex flex-col sm:flex-row gap-2.5">
                  <input
                    id="gas-url-input"
                    type="url"
                    value={urlInput}
                    onChange={(e) => {
                      setUrlInput(e.target.value);
                      setTestResult(null);
                    }}
                    placeholder="https://script.google.com/macros/s/AKfycb.../exec"
                    className="flex-1 rounded-xl border border-slate-300 bg-white px-4 py-2.5 font-mono-tabular text-sm text-slate-900 placeholder:text-slate-400 focus:border-sky-600 focus:outline-none focus:ring-2 focus:ring-sky-600/20"
                  />
                  <button
                    type="button"
                    disabled={testing}
                    onClick={() => void handleTest()}
                    className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-slate-50 px-4 py-2.5 text-xs font-bold text-slate-800 hover:bg-slate-100 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {testing ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                    연결 테스트
                  </button>
                </div>
              </div>

              {testResult && (
                <div
                  className={`flex items-start gap-2.5 rounded-xl border p-4 text-sm ${
                    testResult.ok
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                      : 'border-rose-200 bg-rose-50 text-rose-800'
                  }`}
                >
                  {testResult.ok ? (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                  ) : (
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                  )}
                  <span className="font-medium">{testResult.message}</span>
                </div>
              )}

              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs leading-relaxed text-slate-600">
                <p className="font-semibold text-slate-800">참고사항</p>
                <ul className="mt-1.5 list-disc space-y-1 pl-4">
                  <li>
                    전자칠판 태블릿에서는 URL 끝에 <code className="font-mono text-slate-800">&amp;gas=웹앱URL</code>을
                    붙여 접속하면 별도 설정 없이 자동으로 GAS 주소가 저장됩니다.
                  </li>
                  <li>
                    연결 오류(CORS)가 발생할 경우 Apps Script 배포 시 액세스 권한이{' '}
                    <strong>모든 사용자(Anyone)</strong>로 설정되어 있는지 확인해 주세요.
                  </li>
                </ul>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                <h3 className="text-sm font-bold text-slate-900">GAS 배포 및 시트 초기화 4단계 가이드</h3>
                <ol className="mt-2.5 space-y-1.5 text-xs leading-relaxed text-slate-700">
                  <li>
                    <strong>1단계:</strong> Google Drive에서 새 스프레드시트를 만들고 상단 메뉴{' '}
                    <strong>확장 프로그램 → Apps Script</strong>를 엽니다.
                  </li>
                  <li>
                    <strong>2단계:</strong> 아래 <strong>Code.gs</strong> 전체 코드를 붙여넣고 저장(Ctrl+S)합니다.
                  </li>
                  <li>
                    <strong>3단계:</strong> 상단 함수 선택에서 <strong>setupSheets</strong>를 고르고{' '}
                    <strong>실행</strong>을 눌러 권한을 승인하고 시트 5개와 기본 관리자 계정(<code className="font-mono">admin</code> / <code className="font-mono">2026</code>)을 초기화합니다.
                  </li>
                  <li>
                    <strong>4단계:</strong> 우측 상단 <strong>배포 → 새 배포 → 웹 앱</strong> 선택 후, 액세스 권한을{' '}
                    <strong>모든 사용자</strong>로 지정하여 배포하고 생성된 <code className="font-mono">/exec</code> URL을
                    연결합니다.
                  </li>
                </ol>
              </div>

              <div>
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-700">gas/Code.gs 전체 소스 코드</span>
                  <button
                    type="button"
                    onClick={() => void handleCopyCode()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    {copiedCode ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                        복사 완료
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        Code.gs 전체 복사
                      </>
                    )}
                  </button>
                </div>
                <pre className="max-h-72 overflow-auto rounded-xl border border-slate-800 bg-slate-950 p-4 font-mono text-xs leading-relaxed text-slate-200">
                  <code>{codeGsSource}</code>
                </pre>
              </div>
            </div>
          )}
        </div>

        {/* 푸터 액션 */}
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
            onClick={handleSave}
            className="rounded-xl bg-slate-900 px-5 py-2 text-xs font-bold text-white hover:bg-slate-800 cursor-pointer"
          >
            저장 및 적용
          </button>
        </div>
      </div>
    </div>
  );
};
