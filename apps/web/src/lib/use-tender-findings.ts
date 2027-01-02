import { useQueries, type UseQueryResult } from "@tanstack/react-query";

import { api } from "@/lib/api";
import { toFindingItem, type AnyFinding, type FindingCategory } from "@/lib/findings";

export const CATEGORIES: FindingCategory[] = [
  "requirements",
  "deliverables",
  "risks",
  "timeline",
  "compliance",
];

const LOAD_ERROR: Record<FindingCategory, string> = {
  requirements: "Gereksinimler yüklenemedi.",
  deliverables: "İstenen belgeler yüklenemedi.",
  risks: "Riskler yüklenemedi.",
  timeline: "Takvim yüklenemedi.",
  compliance: "Uygunluk sonuçları yüklenemedi.",
};

/** Modül düzeyinde durur: kimliği sabit olduğu için veri değişmedikçe yeniden çalışmaz. */
function combine(results: UseQueryResult<AnyFinding[]>[]) {
  return {
    items: CATEGORIES.flatMap((category, index) =>
      (results[index].data ?? []).map((finding) => toFindingItem(category, finding)),
    ),
    isPending: results.some((result) => result.isPending),
    /** Yüklenemeyen türler; öbürleri yine gösterilir. */
    failed: CATEGORIES.filter((_, index) => results[index].isError),
    retry: () => {
      for (const result of results) if (result.isError) void result.refetch();
    },
  };
}

/**
 * İhalenin beş türdeki bulguları. Önbellek anahtarı `[tür, ihale]`dir; karar
 * mutasyonları aynı anahtarları günceller.
 */
export function useTenderFindings(tenderId: string | null) {
  return useQueries({
    queries: CATEGORIES.map((category) => ({
      queryKey: [category, tenderId],
      enabled: tenderId !== null,
      queryFn: async (): Promise<AnyFinding[]> => {
        const { data, error } = await api.GET(`/api/v1/tenders/{tender_id}/${category}`, {
          params: { path: { tender_id: tenderId ?? "" } },
        });
        if (error !== undefined) throw new Error(LOAD_ERROR[category]);
        return data;
      },
    })),
    combine,
  });
}
