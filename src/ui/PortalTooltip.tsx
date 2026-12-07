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
    const margin = 10;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const effectiveWidth = Math.min(tooltipWidth, vw - margin * 2);

    // Anchor above the card/trigger border when inside a TacticalCard so the
    // tooltip cleanly clears the card frame and doesn't cover the card text.
    const cardRoot = el.closest<HTMLElement>('.tactical-card-frame');
    const anchorRect = cardRoot ? cardRoot.getBoundingClientRect() : rect;

    const idealLeft = rect.left + rect.width / 2 - effectiveWidth / 2;
    const clampedLeft = Math.max(
      margin,
      Math.min(vw - effectiveWidth - margin, idealLeft),
    );

    const placeAbove = anchorRect.top >= 110 || anchorRect.bottom + 110 > vh;
    const aboveGap = cardRoot ? 18 : 8;
    const rawTop = placeAbove ? anchorRect.top - aboveGap : anchorRect.bottom + 8;
    const clampedTop = placeAbove
      ? Math.max(76, rawTop)
      : Math.min(vh - 76, rawTop);
    setCoords({
      left: clampedLeft,
      top: clampedTop,
      placement: placeAbove ? 'above' : 'below',
    });
  }, [tooltipWidth]);

  useEffect(() => {
    if (!open) {
      return;
    }
    updatePosition();
    const onScrollOrResize = () => updatePosition();
    const onOutsidePointer = (evt: PointerEvent) => {
      const target = evt.target as Node | null;
      if (triggerRef.current && target && !triggerRef.current.contains(target)) {
        setOpen(false);
      }
    };
    window.addEventListener('resize', onScrollOrResize);
    window.addEventListener('scroll', onScrollOrResize, true);
    document.addEventListener('pointerdown', onOutsidePointer, true);
    return () => {
      window.removeEventListener('resize', onScrollOrResize);
      window.removeEventListener('scroll', onScrollOrResize, true);
      document.removeEventListener('pointerdown', onOutsidePointer, true);
    };
  }, [open, updatePosition]);

  return (
    <span
      ref={triggerRef}
      data-testid={triggerTestId}
      title={title}
      onClick={(evt) => {
        // On touchscreens, tapping a status badge or underlined keyword toggles its tooltip
        if (
          typeof window !== 'undefined' &&
          typeof window.matchMedia === 'function' &&
          window.matchMedia('(pointer: coarse)').matches
        ) {
          evt.stopPropagation();
          updatePosition();
          setOpen((prev) => !prev);
        }
      }}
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
              width: `${Math.min(tooltipWidth, typeof window !== 'undefined' ? window.innerWidth - 20 : tooltipWidth)}px`,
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
