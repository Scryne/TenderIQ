"use client";

import Link from "next/link";
import { useState } from "react";

import { BOS_PANEL, ORNEK_BULGULAR, ORNEK_IHALELER, ORNEK_PANEL } from "@/app/design/ornek-veri";
import { PanelView } from "@/components/panel/panel-view";
import { FindingQueue, NO_FILTERS, type QueueFilters } from "@/components/review/finding-queue";
import { SectionHeader } from "@/components/shell/page-header";
import { PipelineProgress } from "@/components/tenders/pipeline";
import { TenderListView } from "@/components/tenders/tender-list-view";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";

type ScreenState = "ready" | "empty" | "loading" | "error";

const STATES: { value: ScreenState; label: string }[] = [
  { value: "ready", label: "Dolu" },
  { value: "empty", label: "Boş" },
  { value: "loading", label: "Yükleniyor" },
  { value: "error", label: "Hata" },
];

/** Canlı hesapta sipariş üzerine üretilemeyen durumlar; sunucu gerekmez. */
export default function DesignPreviewPage() {
  const [state, setState] = useState<ScreenState>("ready");
  const [filters, setFilters] = useState<QueueFilters>({ category: "all", ...NO_FILTERS });
  const [selected, setSelected] = useState("b1");
  const view = state === "empty" ? "ready" : state;

  return (
    <div className="flex flex-col gap-12">
      <div>
        <h1 className="text-2xl font-medium">Ekran önizlemeleri</h1>
        <p className="mt-1 max-w-[68ch] text-ink-2">
          Ekranlar uydurma veriyle çizilir. Süzgeçte boş durumu, listede eşleşmeyen bir şey
          arayarak görünür.
        </p>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <SegmentedControl label="Durum" value={state} onValueChange={setState} options={STATES} />
          <Button asChild variant="secondary">
            <Link href="/design/shell">Kabuğu tam sayfada aç</Link>
          </Button>
        </div>
      </div>

      <section>
        <SectionHeader title="Panel" />
        <PanelView
          firstName="Deniz"
          data={state === "empty" ? BOS_PANEL : ORNEK_PANEL}
          focus={null}
          state={view}
          onRetry={() => undefined}
          newTenderAction={<Button>Yeni ihale</Button>}
        />
      </section>

      <section>
        <SectionHeader title="İhale listesi" />
        <TenderListView
          tenders={state === "empty" ? [] : ORNEK_IHALELER}
          state={view}
          onRetry={() => undefined}
          newTenderAction={<Button>Yeni ihale</Button>}
        />
      </section>

      <section>
        <SectionHeader title="İnceleme kuyruğu" />
        <FindingQueue
          className="max-w-[380px] rounded-lg border border-border"
          items={state === "empty" ? [] : ORNEK_BULGULAR}
          rows={state === "empty" ? [] : ORNEK_BULGULAR}
          filters={filters}
          onFiltersChange={setFilters}
          kindOptions={[]}
          selectedId={selected}
          onSelect={(item) => setSelected(item.id)}
          checked={null}
          onBulk={() => undefined}
          bulkPending={false}
          pending={state === "loading"}
          emptyText="Bu belgeden bulgu çıkarılmadı."
        />
      </section>

      <section>
        <SectionHeader title="İşleme hattı" />
        <div className="flex flex-col gap-3">
          {(["queued", "parsing", "extracting", "review_ready"] as const).map((status) => (
            <div key={status} className="rounded-lg bg-surface-2 p-5">
              <PipelineProgress status={status} />
            </div>
          ))}
          <div className="rounded-lg bg-surface-2 p-5">
            <PipelineProgress
              status="failed"
              errorMessage="Dosya şifre korumalı olduğu için metne çevrilemedi."
              attempts={3}
              onRetry={() => undefined}
            />
          </div>
        </div>
      </section>
    </div>
  );
}
