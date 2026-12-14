import React from 'react';
import { Lock } from 'lucide-react';

interface FooterProps {
  variant?: 'dark' | 'light';
  surfaceClassName?: string;
  onOpenSuperLogin?: () => void;
}

export const Footer: React.FC<FooterProps> = ({
  variant = 'dark',
  surfaceClassName,
  onOpenSuperLogin,
}) => {
  const resolvedSurface =
    surfaceClassName ||
    (variant === 'dark'
      ? 'border-slate-800/80 bg-slate-950/80 text-slate-500'
      : 'border-slate-200 bg-white text-slate-500');

  return (
    <footer
      className={`w-full border-t py-3 px-6 text-center text-xs transition-colors duration-200 ${resolvedSurface}`}
    >
      <div className="inline-flex items-center justify-center gap-1.5 text-xs">
        <span className="tracking-wide">copyright 2026 버버&amp;싱글라이더</span>
        {onOpenSuperLogin && (
          <button
            type="button"
            onClick={onOpenSuperLogin}
            title="시스템 관리자 접속"
            aria-label="시스템 관리자 접속"
            className={`inline-flex items-center justify-center rounded p-0.5 text-slate-500 opacity-50 hover:opacity-100 transition cursor-pointer ${
              variant === 'dark' ? 'hover:text-slate-300' : 'hover:text-slate-700'
            }`}
          >
            <Lock className="h-3 w-3" />
          </button>
        )}
      </div>
    </footer>
  );
};
