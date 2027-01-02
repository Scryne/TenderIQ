import { CircleAlert, Info, TriangleAlert, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/**
 * Başarıyla gelmiş verinin anlamını söyleyen uyarı. İsteğin başarısızlığı için
 * `InlineError` kullanılır.
 */

type NoticeTone = "info" | "warning" | "danger";

const SHELL: Record<NoticeTone, string> = {
  info: "bg-info-weak",
  warning: "bg-warning-weak",
  danger: "bg-danger-weak",
};

const MARK: Record<NoticeTone, string> = {
  info: "text-info",
  warning: "text-warning",
  danger: "text-danger",
};

const DEFAULT_ICON: Record<NoticeTone, LucideIcon> = {
  info: Info,
  warning: TriangleAlert,
  danger: CircleAlert,
};

export function Notice({
  tone,
  icon,
  children,
  action,
  className,
}: {
  tone: NoticeTone;
  /** Tonun varsayılan ikonunu ezer (ör. bekleyen plan değişiminde takvim). */
  icon?: LucideIcon;
  children: ReactNode;
  /** Kullanıcının bu uyarı hakkında YAPABİLECEĞİ şey; metnin altında durur. */
  action?: ReactNode;
  className?: string;
}) {
  const Icon = icon ?? DEFAULT_ICON[tone];

  return (
    <div className={cn("flex items-start gap-2.5 rounded-md px-3.5 py-3", SHELL[tone], className)}>
      <Icon aria-hidden className={cn("mt-0.5 size-4 shrink-0", MARK[tone])} strokeWidth={1.75} />
      <div className="min-w-0 flex-1">
        <p className="max-w-[90ch] text-ink-1">{children}</p>
        {action !== undefined && <div className="mt-2.5 flex flex-wrap gap-2">{action}</div>}
      </div>
    </div>
  );
}
