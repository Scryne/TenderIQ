import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

/** Beş kanonik durum tonu — altıncı renk eklenmez. */
export type StatusTone = "success" | "warning" | "danger" | "info" | "neutral";

/** Durum etiketi: nokta + metin. */
export function StatusPill({
  tone,
  label,
  className,
}: {
  tone: StatusTone;
  label: string;
  className?: string;
}) {
  return (
    <Badge tone={tone} dot className={cn("shrink-0", className)}>
      {label}
    </Badge>
  );
}
