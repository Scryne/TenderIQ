import { Fragment } from "react";

import { cn } from "@/lib/utils";

/**
 * Tanıtımda gösterilen örnek şartname sayfası. Metin uydurmadır; kurum ya da
 * gerçek ihale içermez. Kâğıt her temada beyazdır.
 */
export type SpecimenFinding = {
  id: string;
  section: string;
  tag: string;
  tone: "danger" | "warning";
  text: string;
  quote: string;
};

export const SPECIMEN_FINDINGS: SpecimenFinding[] = [
  {
    id: "teminat",
    section: "7.3.1",
    tag: "Zorunlu belge",
    tone: "warning",
    text: "Teklif bedelinin en az %3'ü tutarında geçici teminat sunulacak.",
    quote: "teklif bedelinin %3'ünden az olmamak üzere geçici teminat",
  },
  {
    id: "sure",
    section: "7.3.2",
    tag: "Yüksek risk",
    tone: "danger",
    text: "Teminat süresi (90 gün), teklif geçerlilik süresini (120 gün) kapsamıyor.",
    quote: "Geçici teminat mektubu ihale tarihinden itibaren 90 gün geçerli olmalıdır.",
  },
  {
    id: "alt-yuklenici",
    section: "7.4.1",
    tag: "Orta risk",
    tone: "warning",
    text: "İş alt yükleniciye verilemez; ortaklık yapısı buna göre kurulmalı.",
    quote: "İşin hiçbir kısmı alt yükleniciye yaptırılamaz.",
  },
];

const PARAGRAPHS: { no: string; before: string; finding?: string; after: string }[] = [
  { no: "7.3.1.", before: "İstekliler, teklifleriyle birlikte ", finding: "teminat", after: " sunacaktır. Teminat, standart forma uygun düzenlenir." },
  { no: "7.3.2.", before: "", finding: "sure", after: " Teklif geçerlilik süresi ise 120 takvim günüdür." },
  { no: "7.4.1.", before: "Yüklenici, sözleşme konusu işi bizzat yürütür. ", finding: "alt-yuklenici", after: "" },
  { no: "7.5.", before: "Teminat mektuplarının iadesi, kesin kabulün ardından 30 gün içinde yapılır.", after: "" },
];

export function SpecimenPage({ active, className }: { active: string; className?: string }) {
  return (
    <div className={cn("rounded-[4px] bg-paper px-7 py-8 text-paper-ink shadow-lg sm:px-10", className)}>
      <div className="flex justify-between gap-4 text-xs text-paper-ink-2">
        <span>İdari şartname</span>
        <span>Sayfa 24 / 118</span>
      </div>
      <p className="mt-5 text-lg font-bold">Madde 7. Teminatlar</p>
      <div className="mt-3 flex flex-col gap-3.5 text-[15px] leading-[1.75]">
        {PARAGRAPHS.map((paragraph) => {
          const finding = SPECIMEN_FINDINGS.find((item) => item.id === paragraph.finding);
          return (
            <p key={paragraph.no}>
              <b className="font-semibold">{paragraph.no}</b> {paragraph.before}
              {finding !== undefined && (
                <Fragment>
                  <mark
                    className={cn(
                      "box-decoration-clone rounded-[2px] px-0.5 py-[3px] text-paper-ink transition-colors duration-200",
                      finding.id === active
                        ? "bg-evidence-strong"
                        : finding.tone === "danger"
                          ? "bg-evidence-risk"
                          : "bg-evidence",
                    )}
                  >
                    {finding.quote}
                  </mark>
                </Fragment>
              )}
              {paragraph.after}
            </p>
          );
        })}
      </div>
    </div>
  );
}
