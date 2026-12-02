import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';

interface PortalTooltipProps {
  trigger: ReactNode;
  content: ReactNode;
  triggerClassName?: string;
  triggerTestId?: string;
  tooltipTestId?: string;
  title?: string;
  tooltipWidth?: number;
}

interface TooltipCoords {
  left: number;
  top: number;
  placement: 'above' | 'below';
}

/**
 * Renders a floating tooltip into `document.body` via React Portal so it can
 * never be clipped by `overflow-hidden`, `line-clamp-*`, or transformed card/tile
 * containers, while clamping horizontally within the viewport.
 */
export function PortalTooltip({
  trigger,
  content,
  triggerClassName = '',
  triggerTestId,
  tooltipTestId,
  title,
  tooltipWidth = 224,
}: PortalTooltipProps) {
  const triggerRef = useRef<HTMLSpanElement | null>(null);
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<TooltipCoords | null>(null);

  const updatePosition = useCallback(() => {
    const el = triggerRef.current;
    if (!el || typeof window === 'undefined') {
      return;
    }
    const rect = el.getBoundingClientRect();
    const margin = 12;
    const vw = window.innerWidth;

    // Anchor above the card/trigger border when inside a TacticalCard so the
    // tooltip cleanly clears the card frame and doesn't cover the card text.
    const cardRoot = el.closest<HTMLElement>('.tactical-card-frame');
    const anchorRect = cardRoot ? cardRoot.getBoundingClientRect() : rect;

    const idealLeft = rect.left + rect.width / 2 - tooltipWidth / 2;
    const clampedLeft = Math.max(
      margin,
      Math.min(vw - tooltipWidth - margin, idealLeft),
    );

    const placeAbove = anchorRect.top >= 120;
    const aboveGap = cardRoot ? 22 : 10;
    setCoords({
      left: clampedLeft,
      top: placeAbove ? anchorRect.top - aboveGap : anchorRect.bottom + 10,
      placement: placeAbove ? 'above' : 'below',
    });
  }, [tooltipWidth]);

  useEffect(() => {
    if (!open) {
      return;
    }
    updatePosition();
    const onScrollOrResize = () => updatePosition();
    window.addEventListener('resize', onScrollOrResize);
    window.addEventListener('scroll', onScrollOrResize, true);
    return () => {
      window.removeEventListener('resize', onScrollOrResize);
      window.removeEventListener('scroll', onScrollOrResize, true);
    };
  }, [open, updatePosition]);

  return (
    <span
      ref={triggerRef}
      data-testid={triggerTestId}
      title={title}
      onMouseEnter={() => {
        updatePosition();
        setOpen(true);
      }}
      onMouseLeave={() => setOpen(false)}
      onFocus={() => {
        updatePosition();
        setOpen(true);
      }}
      onBlur={() => setOpen(false)}
      className={triggerClassName}
    >
      {trigger}
      {open &&
        coords &&
        typeof document !== 'undefined' &&
        createPortal(
          <span
            role="tooltip"
            data-testid={tooltipTestId}
            style={{
              position: 'fixed',
              left: `${coords.left}px`,
              top: `${coords.top}px`,
              width: `${tooltipWidth}px`,
              transform:
                coords.placement === 'above'
                  ? 'translateY(-100%)'
                  : 'translateY(0)',
            }}
            className="pointer-events-none z-[9999] block rounded-md border border-amber-500/85 bg-stone-950/98 p-2.5 text-left font-sans text-[11px] font-normal leading-snug text-stone-200 shadow-[0_12px_32px_rgba(0,0,0,0.85)] ring-1 ring-amber-300/25"
          >
            {content}
          </span>,
          document.body,
        )}
    </span>
  );
}
