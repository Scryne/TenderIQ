import { FileText } from "lucide-react";

import { cn } from "@/lib/utils";

/**
 * Kaynak dili. Her bulgu şartnamedeki yerini aynı sırayla söyler: doküman, sayfa,
 * madde. Alıntı şartnamenin kendi cümlesidir ve her yerde bordo tonlu kutudadır.
 */
export function SourceRef({
  page,
  section,
  documentName,
  className,
}: {
  page: number;
  section?: string | null;
  documentName?: string | null;
  className?: string;
}) {
  const place = section != null && section.trim() !== "" ? section.trim() : null;
  return (
    <span
      title={[documentName, `Sayfa ${page}`, place].filter(Boolean).join(", ")}
      className={cn("inline-flex min-w-0 items-center gap-1.5 text-sm text-ink-2", className)}
    >
      <FileText aria-hidden className="size-3.5 shrink-0" strokeWidth={1.8} />
      {documentName != null && documentName !== "" && (
        <span className="max-w-32 truncate">{documentName},</span>
      )}
      <span className="whitespace-nowrap">s. {page}</span>
      {place !== null && <span className="max-w-56 truncate">{place}</span>}
    </span>
  );
}

export function EvidenceQuote({
  quote,
  page,
  section,
  documentName,
  className,
}: {
  quote: string;
  page: number;
  section?: string | null;
  documentName?: string | null;
  className?: string;
}) {
  return (
    <figure className={cn("min-w-0 rounded-[14px] bg-brand-weak px-4 py-3.5", className)}>
      <figcaption className="text-sm font-semibold text-brand">
        {documentName != null && documentName !== "" ? `${documentName}, s` : "Şartnamede, s"}ayfa{" "}
        {page}
        {section != null && section.trim() !== "" && `, ${section.trim()}`}
      </figcaption>
      <blockquote className="mt-1 leading-[1.55] break-words text-ink-1">{quote}</blockquote>
    </figure>
  );
}
