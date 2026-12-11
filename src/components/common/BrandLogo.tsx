import React, { useState } from 'react';

interface BrandLogoProps {
  darkText?: boolean;
  sizeClass?: string;
  className?: string;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({
  darkText = false,
  sizeClass = 'h-10',
  className = '',
}) => {
  const [imgError, setImgError] = useState(false);

  if (!imgError) {
    return (
      <img
        src="/noti-logo.png"
        alt="알림On 로고"
        onError={() => setImgError(true)}
        className={`${sizeClass} w-auto object-contain select-none shrink-0 ${className}`}
      />
    );
  }

  return (
    <div className={`flex items-center gap-2.5 whitespace-nowrap shrink-0 select-none ${className}`}>
      <svg
        viewBox="0 0 512 512"
        fill="none"
        aria-hidden="true"
        className={`${sizeClass} w-auto shrink-0`}
      >
        <rect width="512" height="512" rx="112" fill="#0F172A" />
        <rect x="28" y="28" width="456" height="456" rx="92" stroke="#334155" strokeWidth="14" />
        <path
          d="M256 116C202.981 116 160 158.981 160 212V278.4L134.8 318.72C130.73 325.23 135.41 333.6 143.09 333.6H368.91C376.59 333.6 381.27 325.23 377.2 318.72L352 278.4V212C352 158.981 309.019 116 256 116Z"
          fill="#38BDF8"
        />
        <path
          d="M222 356C226.4 374.3 240.1 388 256 388C271.9 388 285.6 374.3 290 356H222Z"
          fill="#E0F2FE"
        />
        <circle cx="356" cy="148" r="36" fill="#F97316" />
        <circle cx="356" cy="148" r="14" fill="#FFF7ED" />
      </svg>
      <span
        className={`font-display text-lg font-extrabold tracking-tight ${
          darkText ? 'text-slate-900' : 'text-white'
        }`}
      >
        알림<span className="text-sky-400">On</span>
      </span>
    </div>
  );
};
