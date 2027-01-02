import { cn } from "@/lib/utils";

/** İskelet: gerçek içeriğin biçimini taklit eder, opaklık nabzıyla. */
function Skeleton({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="skeleton"
      aria-hidden
      className={cn("animate-skeleton rounded-sm bg-surface-2", className)}
      {...props}
    />
  );
}

export { Skeleton };
