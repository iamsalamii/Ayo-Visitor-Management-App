import React from 'react';

export function BrandLogo({
  size = 'md',
  showWordmark = true,
  inverted = false,
  subtitle,
}: {
  size?: 'sm' | 'md' | 'lg';
  showWordmark?: boolean;
  inverted?: boolean;
  subtitle?: string;
}) {
  const boxSize =
    size === 'sm' ? 'w-8 h-8 rounded-xl' : size === 'lg' ? 'w-11 h-11 rounded-2xl' : 'w-9 h-9 rounded-xl';
  const iconSize = size === 'sm' ? 'w-4 h-4' : size === 'lg' ? 'w-6 h-6' : 'w-5 h-5';
  const textSize = size === 'sm' ? 'text-sm' : size === 'lg' ? 'text-xl' : 'text-base';

  return (
    <span className="inline-flex items-center gap-2.5 min-w-0">
      <span
        className={`${boxSize} ${
          inverted
            ? 'bg-white/15 border border-white/25 text-white backdrop-blur-sm'
            : 'bg-indigo-700 text-white shadow-xs'
        } inline-flex items-center justify-center shrink-0`}
        aria-hidden="true"
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          className={iconSize}
          xmlns="http://www.w3.org/2000/svg"
        >
          {/* Minimalist architectural arch + key-dot emblem */}
          <path
            d="M7 19V11C7 8.23858 9.23858 6 12 6C14.7614 6 17 8.23858 17 11V19"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <circle cx="12" cy="11.5" r="2" fill="currentColor" />
          <path
            d="M12 13.5V17.5"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <path
            d="M5 19H19"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
            opacity="0.7"
          />
        </svg>
      </span>
      {showWordmark && (
        <span className="min-w-0 flex flex-col">
          <span
            className={`font-display font-bold tracking-tight leading-none ${textSize} ${
              inverted ? 'text-white' : 'text-slate-900 dark:text-white'
            } truncate`}
          >
            AYO
          </span>
          {subtitle && (
            <span
              className={`text-[11px] leading-tight mt-0.5 truncate ${
                inverted ? 'text-indigo-100/80' : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              {subtitle}
            </span>
          )}
        </span>
      )}
    </span>
  );
}
