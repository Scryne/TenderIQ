import { useQuery } from "@tanstack/react-query";

import { api } from "@/lib/api";

/**
 * Dokümanın PDF içeriği. Dosya imzalı adresten tek yalın GET ile iner (özel
 * başlık yok, CORS ön isteği yok); önizleme ve panel aynı önbelleği paylaşır.
 */
export function useDocumentPdf(documentId: string | null, enabled = true) {
  return useQuery({
    queryKey: ["document-pdf", documentId],
    enabled: enabled && documentId !== null,
    staleTime: Infinity,
    queryFn: async () => {
      const { data, error } = await api.GET("/api/v1/documents/{document_id}/file", {
        params: { path: { document_id: documentId ?? "" } },
      });
      if (error !== undefined) throw new Error("Önizleme bağlantısı alınamadı.");
      const response = await fetch(data.url).catch(() => null);
      if (response === null || !response.ok) throw new Error("Doküman indirilemedi.");
      return response.blob();
    },
  });
}
