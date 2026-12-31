import { cn } from "@/lib/utils";

// 過期庫存的斜線底紋，與圖例共用
export const EXPIRED_STRIPE_STYLE: React.CSSProperties = {
  backgroundImage:
    "repeating-linear-gradient(135deg, color-mix(in oklab, var(--muted-foreground) 70%, transparent) 0 3px, transparent 3px 6px)",
};

// 有效庫存（實色）接著過期庫存（灰色斜線），兩段合計不超過 100%
export function SegmentedProgress({
  value,
  extraValue,
  indicatorColor,
  className,
  label,
}: {
  value: number;
  extraValue: number;
  indicatorColor?: string;
  className?: string;
  label?: string;
}) {
  const valid = Math.max(0, Math.min(100, value));
  const extra = Math.max(0, Math.min(100 - valid, extraValue));

  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(valid)}
      data-slot="segmented-progress"
      className={cn("relative flex h-4 w-full items-center overflow-hidden rounded-full bg-muted border", className)}
    >
      <div data-segment="valid" className={cn("h-full transition-all", indicatorColor)} style={{ width: `${valid}%` }} />
      <div data-segment="expired" className="h-full transition-all bg-muted-foreground/15" style={{ ...EXPIRED_STRIPE_STYLE, width: `${extra}%` }} />
    </div>
  );
}
