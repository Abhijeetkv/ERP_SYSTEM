import React from 'react';

const LoadingSpinner = ({ fullPage = false, size = 24, className = '' }) => {
  const colorClass = /\btext-/.test(className) ? '' : 'text-primary-500';
  const spinner = (
    <svg
      className={`animate-spin ${colorClass} ${className}`.trim()}
      style={{ width: size, height: size }}
      xmlns="http://www.w3.org/2000/svg"
      fill="none"
      viewBox="0 0 24 24"
    >
      <circle
        className="opacity-25"
        cx="12"
        cy="12"
        r="10"
        stroke="currentColor"
        strokeWidth="4"
      />
      <path
        className="opacity-75"
        fill="currentColor"
        d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
      />
    </svg>
  );

  if (fullPage) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-white/80 backdrop-blur-sm">
        <div className="flex flex-col items-center gap-3">
          {React.cloneElement(spinner, {
            style: { width: 40, height: 40 },
          })}
          <p className="text-sm font-medium text-slate-500 animate-fade-in">
            Loading…
          </p>
        </div>
      </div>
    );
  }

  return spinner;
};

export default LoadingSpinner;
