"use client";

import { Check, CircleCheck, RotateCcw, X } from "lucide-react";
import { useState } from "react";

import { EvidenceQuote } from "@/components/evidence";
import { SPECIMEN_FINDINGS, SpecimenPage } from "@/components/marketing/specimen";
import { SegmentBar } from "@/components/metric";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";

type Decision = "approved" | "rejected";

/** İnceleme ekranının denenebilir örneği: seç, kaynağı gör, karar ver. Sunucuya gitmez. */
export function EvidenceDemo() {
  const [active, setActive] = useState(SPECIMEN_FINDINGS[1].id);
  const [decisions, setDecisions] = useState<Record<string, Decision>>({});
  const finding = SPECIMEN_FINDINGS.find((item) => item.id === active) ?? SPECIMEN_FINDINGS[0];
  const total = SPECIMEN_FINDINGS.length;
  const decided = Object.keys(decisions).length;
  const current = decisions[finding.id];

  function decide(decision: Decision) {
    const next = { ...decisions, [finding.id]: decision };
    setDecisions(next);
    const waiting = SPECIMEN_FINDINGS.find((item) => next[item.id] === undefined);
    if (waiting !== undefined) setActive(waiting.id);
  }

  return (
    <div className="grid overflow-hidden rounded-xl bg-surface shadow-frame lg:grid-cols-[290px_minmax(0,1fr)_320px]">
      <div className="flex flex-col p-4 max-lg:order-2 max-lg:border-t max-lg:border-border lg:p-5">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-lg font-semibold">Bulgular</h2>
          <p className="text-sm text-ink-2" role="status">
            {formatNumber(decided)} / {formatNumber(total)} karar
          </p>
        </div>
        <SegmentBar value={decided} max={total} className="mt-2.5 mb-3 h-2.5" />
        <ul className="flex flex-col gap-1.5">
          {SPECIMEN_FINDINGS.map((item) => {
            const decision = decisions[item.id];
            return (
              <li key={item.id}>
                <button
                  type="button"
                  aria-pressed={item.id === finding.id}
                  onClick={() => setActive(item.id)}
                  className={cn(
                    "w-full rounded-[13px] px-3.5 py-3 text-left transition-colors",
                    item.id === finding.id ? "bg-brand-weak" : "hover:bg-surface-2",
                  )}
                >
                  <span className="line-clamp-2 font-medium">{item.text}</span>
                  <span className="mt-2 flex items-center gap-2 text-sm text-ink-2">
                    <Badge tone={item.tone}>{item.tag}</Badge>
                    {decision === undefined
                      ? `Madde ${item.section}`
                      : decision === "approved"
                        ? "Onaylandı"
                        : "Reddedildi"}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>

      <div className="bg-surface-3 px-4 py-6 max-lg:order-1 sm:px-8 lg:px-10 lg:py-8">
        <SpecimenPage active={finding.id} className="mx-auto max-w-[620px]" />
      </div>

      <div className="flex flex-col p-4 max-lg:order-3 max-lg:border-t max-lg:border-border lg:p-5">
        <Badge tone={finding.tone}>{finding.tag}</Badge>
        <h3 className="mt-2.5 text-xl leading-[1.32] font-medium">{finding.text}</h3>
        <EvidenceQuote
          className="mt-4"
          quote={`“${finding.quote}”`}
          page={24}
          section={`madde ${finding.section}`}
        />
        <div className="mt-auto pt-5">
          {decided === total ? (
            <>
              <p className="flex items-start gap-2 font-medium">
                <CircleCheck aria-hidden className="mt-0.5 size-[18px] shrink-0 text-success" />
                Bütün kararlar verildi. Gerçek ihalede rapor bu noktada hazırdır.
              </p>
              <Button
                variant="secondary"
                className="mt-3 w-full"
                onClick={() => {
                  setDecisions({});
                  setActive(SPECIMEN_FINDINGS[1].id);
                }}
              >
                <RotateCcw aria-hidden />
                Baştan dene
              </Button>
            </>
          ) : current === undefined ? (
            <div className="grid grid-cols-2 gap-2">
              <Button variant="brand" size="lg" onClick={() => decide("approved")}>
                <Check aria-hidden strokeWidth={2.4} />
                Onayla
              </Button>
              <Button variant="secondary" size="lg" onClick={() => decide("rejected")}>
                <X aria-hidden />
                Reddet
              </Button>
            </div>
          ) : (
            <p className="text-ink-2">
              Bu bulguyu {current === "approved" ? "onayladınız" : "reddettiniz"}. Soldan bekleyen
              bir bulguyu seçin.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
