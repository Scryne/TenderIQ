import type { components } from "@tenderiq/api-client";
import { useQuery } from "@tanstack/react-query";

import { api } from "@/lib/api";

export type TenderOverview = components["schemas"]["TenderOverview"];

/** İhale başına belge, bulgu, karar sayıları ve teklif tarihi; panel, liste ve menü ortak kullanır. */
export function useTenderOverviews() {
  return useQuery({
    queryKey: ["tenders", "overview"],
    queryFn: async () => {
      const { data, error } = await api.GET("/api/v1/tenders/overview");
      if (error !== undefined) throw new Error("İhale özetleri alınamadı.");
      return data;
    },
  });
}
