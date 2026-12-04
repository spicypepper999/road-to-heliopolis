import { useEffect, useState } from 'react';
import type { StatusEffectId } from '../../types';
import { getRelicIconPath, getStatusIconPath } from '../assets';

interface IconProps {
  className?: string;
}

export function FuelIcon({ className = 'h-4 w-4' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
      <rect x="5" y="6" width="12" height="15" rx="2" fill="#7c8754" stroke="#1c1917" strokeWidth="1.6" />
      <path d="M8 6V4h5v2" stroke="#d6b475" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M17 8l2.5-2.5" stroke="#d6b475" strokeWidth="2" strokeLinecap="round" />
      <path d="M8.5 10.5l5 7M13.5 10.5l-5 7" stroke="#292524" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

export function SuppliesIcon({ className = 'h-4 w-4' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
      <rect x="3.5" y="5.5" width="17" height="13" rx="1.5" fill="#a87c4b" stroke="#1c1917" strokeWidth="1.6" />
      <path d="M3.5 10h17M3.5 14h17M9 5.5v13M15 5.5v13" stroke="#5c3e1e" strokeWidth="1.4" />
      <rect x="6" y="7.5" width="12" height="9" fill="none" stroke="#e8c88c" strokeWidth="0.9" strokeOpacity="0.6" />
    </svg>
  );
}

export function AmmoIcon({ className = 'h-4 w-4' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
      <path
        d="M9 19l8-8c1.6-1.6 2.5-4.3 2.5-6.5-2.2 0-4.9.9-6.5 2.5l-8 8 4 4z"
        fill="#d4a148"
        stroke="#1c1917"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path d="M12.5 7.5l4 4" stroke="#78350f" strokeWidth="1.6" />
      <path d="M5 15l4 4-2.2 2.2-4-4L5 15z" fill="#b45309" stroke="#1c1917" strokeWidth="1.4" />
    </svg>
  );
}

export function ScrapIcon({ className = 'h-4 w-4' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
      <path
        d="M12 3l1.6 2.3 2.8-.6.6 2.8L19.3 9l-1 2.7 1.7 2.2-2.3 1.7.1 2.8-2.8.4-1.3 2.5-2.6-1.1-2.4 1.5-1.6-2.3-2.8.1-.1-2.8-2.3-1.6 1.5-2.4-1.1-2.6 2.5-1.3.4-2.8 2.8.1L12 3z"
        fill="#9ca3af"
        stroke="#1c1917"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <circle cx="12" cy="12" r="3.4" fill="#292524" stroke="#d6d3d1" strokeWidth="1.3" />
    </svg>
  );
}

export function CargoIcon({ className = 'h-4 w-4' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
      <path d="M4 11l8-4 8 4v7l-8 4-8-4v-7z" fill="#b47e3c" stroke="#1c1917" strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M4 11l8 4 8-4M12 15v7" stroke="#451a03" strokeWidth="1.4" />
      <path d="M7.5 9.2l8 4" stroke="#fde68a" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}

export function BountyIcon({ className = 'h-4 w-4' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="8.5" fill="#7f1d1d" stroke="#fca5a5" strokeWidth="1.5" />
      <circle cx="12" cy="12" r="4" stroke="#fde68a" strokeWidth="1.4" />
      <path d="M12 2v4M12 18v4M2 12h4M18 12h4" stroke="#fca5a5" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

export function ArmorPlateIcon({ className = 'h-3.5 w-3.5' }: IconProps) {
  return (
    <svg viewBox="0 0 20 20" className={className} fill="none" aria-hidden="true">
      <path
        d="M10 2L3.5 4.8v5.1c0 4.1 2.7 7.4 6.5 8.6 3.8-1.2 6.5-4.5 6.5-8.6V4.8L10 2z"
        fill="#78716c"
        stroke="#1c1917"
        strokeWidth="1.5"
      />
      <path d="M10 3.6v13.2" stroke="#d6d3d1" strokeWidth="1" strokeOpacity="0.6" />
      <circle cx="6.5" cy="7" r="0.9" fill="#e7e5e4" />
      <circle cx="13.5" cy="7" r="0.9" fill="#e7e5e4" />
    </svg>
  );
}

export function ShieldIcon({ className = 'h-3.5 w-3.5' }: IconProps) {
  return (
    <svg viewBox="0 0 20 20" className={className} fill="none" aria-hidden="true">
      <path
        d="M10 2L3.5 5v4.8c0 4 2.7 7.2 6.5 8.4 3.8-1.2 6.5-4.4 6.5-8.4V5L10 2z"
        fill="#0284c7"
        stroke="#e0f2fe"
        strokeWidth="1.4"
      />
      <path d="M7 9.8l2.2 2.2 4-4.2" stroke="#ffffff" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function IntentAttackIcon({ className = 'h-4 w-4' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="7" stroke="#f87171" strokeWidth="2" />
      <circle cx="12" cy="12" r="2.2" fill="#fecaca" />
      <path d="M12 2v5M12 17v5M2 12h5M17 12h5" stroke="#ef4444" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

export function IntentArtilleryIcon({ className = 'h-4 w-4' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
      <path d="M4 18Q12 2 20 15" stroke="#fb923c" strokeWidth="2.2" strokeDasharray="3 2" strokeLinecap="round" />
      <circle cx="20" cy="16" r="3.2" fill="#f97316" stroke="#fed7aa" strokeWidth="1.3" />
    </svg>
  );
}

export function IntentFlankIcon({ className = 'h-4 w-4' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
      <path
        d="M19 6C11 5 7 9 6 17"
        stroke="#fb7185"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      <path d="M3.5 14l2.5 4.2 3.5-3.2" stroke="#fda4af" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function MapScrollIcon({ className = 'h-4 w-4' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
      <path d="M4 6l5-2 6 2 5-2v14l-5 2-6-2-5 2V6z" fill="#cbb07c" stroke="#1c1917" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M9 4v14M15 6v14" stroke="#785b30" strokeWidth="1.3" />
    </svg>
  );
}

export function DeckStackIcon({ className = 'h-4 w-4' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
      <rect x="6" y="4" width="12" height="15" rx="1.8" fill="#57534e" stroke="#1c1917" strokeWidth="1.5" />
      <rect x="4" y="6.5" width="12" height="15" rx="1.8" fill="#d6c5a3" stroke="#1c1917" strokeWidth="1.5" />
      <path d="M7 11h6M7 14.5h4" stroke="#57534e" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

export function RelicCompassIcon({ className = 'h-4 w-4' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="8.5" fill="#9a7234" stroke="#1c1917" strokeWidth="1.6" />
      <circle cx="12" cy="12" r="6" fill="#292524" stroke="#f2c063" strokeWidth="1.1" />
      <path d="M12 6.5l2.2 5.5-2.2 5.5L9.8 12 12 6.5z" fill="#f59e0b" />
    </svg>
  );
}

export function RelicIcon({
  relicId,
  className = 'h-5 w-5 shrink-0',
}: {
  relicId: string;
  className?: string;
}) {
  const src = getRelicIconPath(relicId);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [relicId]);

  if (src && !failed) {
    return (
      <img
        src={src}
        alt=""
        aria-hidden="true"
        draggable={false}
        decoding="async"
        onError={() => setFailed(true)}
        className={`${className} object-contain select-none pointer-events-none`}
      />
    );
  }

  return <RelicCompassIcon className={className} />;
}

function StatusEffectFallbackSvg({
  statusId,
  className,
}: {
  statusId: StatusEffectId;
  className: string;
}) {
  switch (statusId) {
    case 'SHIELD':
      return <ShieldIcon className={className} />;
    case 'SUPPRESSED':
      return (
        <svg viewBox="0 0 20 20" className={className} fill="none" aria-hidden="true">
          <path d="M4.5 6.5L10 11.5l5.5-5" stroke="#fda4af" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M4.5 11.5L10 16.5l5.5-5" stroke="#f43f5e" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'MARKED':
      return (
        <svg viewBox="0 0 20 20" className={className} fill="none" aria-hidden="true">
          <circle cx="10" cy="10" r="6" stroke="#fbbf24" strokeWidth="1.8" />
          <circle cx="10" cy="10" r="2" fill="#f59e0b" />
          <path d="M10 1.5v3M10 15.5v3M1.5 10h3M15.5 10h3" stroke="#fde68a" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      );
    case 'STUNNED':
      return (
        <svg viewBox="0 0 20 20" className={className} fill="none" aria-hidden="true">
          <path
            d="M11.5 2L5 10.8h4.7L8.5 18 15 9.2h-4.7L11.5 2z"
            fill="#fb7185"
            stroke="#ffe4e6"
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'SHREDDED':
      return (
        <svg viewBox="0 0 20 20" className={className} fill="none" aria-hidden="true">
          <path
            d="M10 2.5L4 5v4.5c0 3.7 2.4 6.7 6 7.9 3.6-1.2 6-4.2 6-7.9V5l-6-2.5z"
            fill="#9a3412"
            stroke="#fdba74"
            strokeWidth="1.4"
          />
          <path d="M11.5 4.5L8.5 9.5l3 1.5-2.5 4.8" stroke="#fef3c7" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'SMOKE':
      return (
        <svg viewBox="0 0 20 20" className={className} fill="none" aria-hidden="true">
          <path
            d="M5.5 14.8h9.2a3.3 3.3 0 0 0 .4-6.5 4.5 4.5 0 0 0-8.6-1A3 3 0 0 0 5.5 14.8z"
            fill="#a8a29e"
            stroke="#f5f5f4"
            strokeWidth="1.2"
          />
        </svg>
      );
    case 'FORTIFIED':
      return (
        <svg viewBox="0 0 20 20" className={className} fill="none" aria-hidden="true">
          <path
            d="M3 16.5V7h2.8v2.5h2.4V7h3.6v2.5h2.4V7H17v9.5H3z"
            fill="#059669"
            stroke="#a7f3d0"
            strokeWidth="1.3"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'BARRICADE':
      return (
        <svg viewBox="0 0 20 20" className={className} fill="none" aria-hidden="true">
          <path d="M4 15.5l12-11M16 15.5l-12-11" stroke="#6ee7b7" strokeWidth="2.2" strokeLinecap="round" />
          <rect x="4" y="8.5" width="12" height="3" rx="0.8" fill="#047857" stroke="#a7f3d0" strokeWidth="1.2" />
        </svg>
      );
    case 'OVERHEAT':
      return (
        <svg viewBox="0 0 20 20" className={className} fill="none" aria-hidden="true">
          <path
            d="M10.5 2.5c2 3.2 4.5 5 4.5 8.5a5 5 0 1 1-10 0c0-2.1 1-3.8 2.2-5.1.1 1.6.9 2.5 1.8 2.7-.2-2.2.3-4.2 1.5-6.1z"
            fill="#f97316"
            stroke="#fed7aa"
            strokeWidth="1.2"
          />
        </svg>
      );
    case 'GRIDLOCK':
      return (
        <svg viewBox="0 0 20 20" className={className} fill="none" aria-hidden="true">
          <rect x="4.5" y="9" width="11" height="8" rx="1.5" fill="#7e22ce" stroke="#e9d5ff" strokeWidth="1.3" />
          <path d="M7 9V6.5a3 3 0 0 1 6 0V9" stroke="#e9d5ff" strokeWidth="1.5" />
        </svg>
      );
    case 'EXHAUSTION':
      return (
        <svg viewBox="0 0 20 20" className={className} fill="none" aria-hidden="true">
          <circle cx="10" cy="10" r="7" fill="#581c87" stroke="#d8b4fe" strokeWidth="1.4" />
          <path d="M6.5 12.5c1.5-1.5 5.5-1.5 7 0M7.5 8h.01M12.5 8h.01" stroke="#f3e8ff" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      );
  }
}

export function StatusEffectIcon({
  statusId,
  className = 'h-3.5 w-3.5 shrink-0',
}: {
  statusId: StatusEffectId;
  className?: string;
}) {
  const src = getStatusIconPath(statusId);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [statusId]);

  if (src && !failed) {
    return (
      <img
        src={src}
        alt=""
        aria-hidden="true"
        draggable={false}
        decoding="async"
        onError={() => setFailed(true)}
        className={`${className} object-contain select-none pointer-events-none`}
      />
    );
  }

  return <StatusEffectFallbackSvg statusId={statusId} className={className} />;
}
