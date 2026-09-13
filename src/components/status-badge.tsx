import { cn } from "@/lib/utils";
import { titleize } from "@/lib/format";

type Tone = "neutral" | "info" | "warning" | "success" | "danger";

const TONES: Record<Tone, string> = {
  neutral: "bg-muted text-muted-foreground border-border",
  info: "bg-info/15 text-info border-info/30",
  warning: "bg-warning/15 text-warning border-warning/30",
  success: "bg-success/15 text-success border-success/30",
  danger: "bg-destructive/15 text-destructive border-destructive/30",
};

const MAP: Record<string, Tone> = {
  pending: "warning",
  confirmed: "info",
  preparing: "info",
  ready: "success",
  served: "neutral",
  cancelled: "danger",
  available: "success",
  occupied: "warning",
  reserved: "info",
  cleaning: "neutral",
  dine_in: "info",
  takeaway: "neutral",
  delivery: "info",
  admin: "danger",
  manager: "warning",
  cashier: "info",
  staff: "neutral",
};

export function StatusBadge({ value, className }: { value: string; className?: string }) {
  const tone = MAP[value] ?? "neutral";
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap",
        TONES[tone],
        className,
      )}
    >
      {titleize(value)}
    </span>
  );
}
