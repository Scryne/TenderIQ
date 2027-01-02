import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { api } from "@/lib/api";
import { apiErrorMessage, userMessage } from "@/lib/errors";

/** Silinen ihaleyi belgeleri ve bulgularıyla geri açar (30 günlük pencere içinde). */
export function useRestoreTender() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (tenderId: string) => {
      const { error } = await api.POST("/api/v1/tenders/{tender_id}/restore", {
        params: { path: { tender_id: tenderId } },
      });
      if (error !== undefined) {
        throw new Error(apiErrorMessage(error, "İhale geri alınamadı. Bir kez daha deneyin."));
      }
    },
    onSuccess: () => toast.success("İhale geri alındı."),
    onError: (error) => toast.error(userMessage(error)),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ["tenders"] });
      void queryClient.invalidateQueries({ queryKey: ["panel"] });
    },
  });
}
