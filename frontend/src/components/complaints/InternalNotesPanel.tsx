"use client";

import React, { useState } from "react";
import { MessageSquarePlus } from "lucide-react";
import { toast } from "sonner";

import { useLanguage } from "@/lib/i18n-context";
import type { InternalNote } from "@/lib/types";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Textarea } from "@/components/ui/textarea";

export function InternalNotesPanel({
  notes,
  onAddNote,
}: {
  notes: InternalNote[];
  onAddNote: (content: string) => Promise<void>;
}) {
  const { t } = useLanguage();
  const [content, setContent] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = content.trim();
    if (!trimmed) {
      setError("Please enter a note before saving.");
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      await onAddNote(trimmed);
      setContent("");
      toast.success("Internal note added.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save note.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <MessageSquarePlus className="h-4 w-4 text-teal" />
          {t("detail.internalNotesTitle")}
        </CardTitle>
        <CardDescription>{t("detail.internalNotesDesc")}</CardDescription>
      </CardHeader>

      <CardContent className="space-y-4">
        {error && <Alert kind="error">{error}</Alert>}

        <form onSubmit={handleSubmit} className="space-y-2.5">
          <Label htmlFor="internal-note-input" className="sr-only">
            Add internal staff note
          </Label>
          <Textarea
            id="internal-note-input"
            rows={3}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="Add an internal investigation note..."
          />
          <div className="flex justify-end">
            <Button type="submit" size="sm" loading={submitting}>
              <MessageSquarePlus className="h-3.5 w-3.5" />
              {t("detail.addNoteBtn")}
            </Button>
          </div>
        </form>

        <Separator />

        <div className="space-y-2.5">
          {notes.length === 0 ? (
            <p className="text-xs text-muted-foreground">{t("detail.noNotes")}</p>
          ) : (
            notes.map((note) => (
              <div
                key={note.id}
                className="rounded-lg border border-border bg-muted/40 p-3"
              >
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span className="font-medium text-foreground">{note.author_name}</span>
                  <time>{new Date(note.created_at).toLocaleString()}</time>
                </div>
                <p className="mt-1 whitespace-pre-wrap text-sm text-foreground">{note.content}</p>
              </div>
            ))
          )}
        </div>
      </CardContent>
    </Card>
  );
}
