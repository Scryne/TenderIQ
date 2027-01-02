"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { InlineError } from "@/components/states";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { api } from "@/lib/api";
import { apiErrorMessage, userMessage } from "@/lib/errors";
import { CATEGORIES } from "@/lib/use-tender-findings";

/** Tek belgeyi bulgularıyla kaldırır. Arayüzden geri alınamaz; pencere bunu söyler. */
export function DeleteDocumentDialog({
  tenderId,
  documentId,
  filename,
  onDeleted,
}: {
  tenderId: string;
  documentId: string;
  filename: string;
  onDeleted: () => void;
}) {
  const [open, setOpen] = useState(false);
  const queryClient = useQueryClient();
  const remove = useMutation({
    mutationFn: async () => {
      const { error } = await api.DELETE("/api/v1/documents/{document_id}", {
        params: { path: { document_id: documentId } },
      });
      if (error !== undefined) {
        throw new Error(apiErrorMessage(error, "Belge silinemedi. Bir kez daha deneyin."));
      }
    },
    onSuccess: () => {
      setOpen(false);
      onDeleted();
      for (const key of ["documents", "analysis", "tender", ...CATEGORIES]) {
        void queryClient.invalidateQueries({ queryKey: [key, tenderId] });
      }
      void queryClient.invalidateQueries({ queryKey: ["tenders"] });
      void queryClient.invalidateQueries({ queryKey: ["panel"] });
      toast.success(`"${filename}" silindi.`);
    },
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={`Belgeyi sil: ${filename}`}
          title="Belgeyi sil"
        >
          <Trash2 aria-hidden />
        </Button>
      </DialogTrigger>
      <DialogContent size="sm">
        <DialogHeader>
          <DialogTitle>Belgeyi sil</DialogTitle>
          <DialogDescription className="break-words">
            <span className="font-medium text-ink-1">{filename}</span> ve bu belgeden çıkan
            bulgular, kararlarınızla birlikte ihaleden kaldırılır.
          </DialogDescription>
        </DialogHeader>
        <DialogBody>
          <p className="text-ink-2">
            Bu işlem geri alınamaz; belge gerekirse yeniden yüklenir ve baştan analiz edilir. Öbür
            belgeler etkilenmez.
          </p>
          {remove.isError && <InlineError className="mt-3" message={userMessage(remove.error)} />}
        </DialogBody>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="secondary" disabled={remove.isPending}>
              Vazgeç
            </Button>
          </DialogClose>
          <Button variant="danger" loading={remove.isPending} onClick={() => remove.mutate()}>
            Belgeyi sil
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
