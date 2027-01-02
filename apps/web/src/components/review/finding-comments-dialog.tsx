"use client";

/** Bulgu yorumları: liste + not ekleme. */

import { useState } from "react";

import {
  useAddFindingComment,
  useFindingComments,
} from "@/components/review/use-finding-review";
import { InlineError } from "@/components/states";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { userMessage } from "@/lib/errors";
import type { FindingKind } from "@/lib/findings";
import { formatDateTimeMedium } from "@/lib/format";

export type CommentsTarget = { kind: FindingKind; findingId: string; title: string };

export function FindingCommentsDialog({
  target,
  onClose,
  canWrite = true,
}: {
  target: CommentsTarget | null;
  canWrite?: boolean;
  onClose: () => void;
}) {
  const comments = useFindingComments(target?.kind ?? "requirement", target?.findingId ?? null);
  const addComment = useAddFindingComment();
  const [draft, setDraft] = useState("");
  // Taslak bulguya aittir: başka bulgu açılınca oraya gönderilmemeli.
  const [draftFor, setDraftFor] = useState<string | null>(null);
  const findingId = target?.findingId ?? null;
  if (findingId !== null && findingId !== draftFor) {
    setDraftFor(findingId);
    setDraft("");
  }

  function submit() {
    const body = draft.trim();
    if (target === null || body === "") return;
    addComment.mutate(
      { kind: target.kind, findingId: target.findingId, body },
      { onSuccess: () => setDraft("") },
    );
  }

  return (
    <Dialog open={target !== null} onOpenChange={(open) => open || onClose()}>
      <DialogContent size="md">
        <DialogHeader>
          <DialogTitle>Yorumlar</DialogTitle>
          <DialogDescription className="line-clamp-2">{target?.title}</DialogDescription>
        </DialogHeader>

        <DialogBody className="flex flex-col gap-2">
          {comments.isPending && target !== null ? (
            <>
              <Skeleton className="h-16 w-full" />
              <Skeleton className="h-16 w-full" />
            </>
          ) : comments.isError ? (
            <InlineError
              message={userMessage(comments.error)}
              onRetry={() => void comments.refetch()}
            />
          ) : (comments.data?.length ?? 0) === 0 ? (
            <p className="rounded-md bg-surface-2 p-4 text-ink-2">
              Henüz yorum yok.{canWrite && " İlk notu aşağıdan ekleyin."}
            </p>
          ) : (
            comments.data?.map((comment) => (
              <div key={comment.id} className="rounded-md bg-surface-2 px-4 py-3">
                <p className="break-words whitespace-pre-wrap">{comment.body}</p>
                <p className="mt-1 text-sm text-ink-2">
                  {formatDateTimeMedium(comment.created_at)}
                </p>
              </div>
            ))
          )}
        </DialogBody>

        {canWrite && (
          <form
            className="flex flex-col gap-2.5 border-t border-border px-5 py-4"
            onSubmit={(event) => {
              event.preventDefault();
              submit();
            }}
          >
            <Textarea
              aria-label="Yeni yorum"
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              placeholder="Ekip için not düşün"
              rows={3}
              maxLength={4000}
            />
            <Button
              type="submit"
              className="self-end"
              loading={addComment.isPending}
              disabled={draft.trim() === ""}
            >
              Yorum ekle
            </Button>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
