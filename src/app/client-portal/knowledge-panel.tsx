"use client";

import { type ChangeEvent, useCallback, useEffect, useState } from "react";
import { Plus, Send } from "lucide-react";
import { api, canWrite, describeError, formatDate, type Role } from "./api";
import { ActionButton, EmptyNote, ErrorNote, inputClass, Panel, Spinner, StatusBadge } from "./ui";

type KnowledgeDocument = { id: string; title: string; status: string; chunkCount: number; createdAt: string };
type Answer = { answer: string; sources: Array<{ number: number; documentId: string; title: string; snippet: string; score: number }> };

const MAX_DOCUMENT_CHARS = 200_000;

export default function KnowledgePanel({ role, onChanged }: { role: Role; onChanged: () => void }) {
  const [documents, setDocuments] = useState<KnowledgeDocument[] | null>(null);
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      setDocuments(await api<KnowledgeDocument[]>("/api/documents"));
    } catch (loadError) {
      setError(describeError(loadError));
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  async function pickFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      setText(await file.text());
      if (!title.trim()) setTitle(file.name.replace(/\.[^.]+$/, ""));
    } catch {
      setError("That file could not be read as text.");
    }
  }

  async function addDocument() {
    if (!title.trim() || !text.trim()) {
      setError("Give the document a title and some text.");
      return;
    }
    if (text.length > MAX_DOCUMENT_CHARS) {
      setError(`Documents are limited to ${MAX_DOCUMENT_CHARS.toLocaleString()} characters.`);
      return;
    }
    setBusy("add");
    setError("");
    try {
      await api<KnowledgeDocument>("/api/documents", { body: { title: title.trim(), text } });
      setTitle("");
      setText("");
      await load();
      onChanged();
    } catch (addError) {
      setError(describeError(addError));
    } finally {
      setBusy("");
    }
  }

  async function removeDocument(id: string) {
    setBusy(id);
    setError("");
    try {
      await api<unknown>(`/api/documents/${encodeURIComponent(id)}`, { method: "DELETE" });
      await load();
      onChanged();
    } catch (removeError) {
      setError(describeError(removeError));
    } finally {
      setBusy("");
    }
  }

  async function ask() {
    if (question.trim().length < 3) return;
    setBusy("ask");
    setError("");
    setAnswer(null);
    try {
      setAnswer(await api<Answer>("/api/knowledge", { body: { question: question.trim() } }));
    } catch (askError) {
      setError(describeError(askError));
    } finally {
      setBusy("");
    }
  }

  return (
    <Panel id="knowledge" title="Knowledge base" description="Add text documents, then ask questions. Answers cite the passages they are based on.">
      <div className="space-y-3">
        <div className="flex gap-2">
          <input
            value={question}
            onChange={event => setQuestion(event.target.value)}
            onKeyDown={event => {
              if (event.key === "Enter") void ask();
            }}
            maxLength={2000}
            placeholder="Ask a question about your documents"
            className={inputClass}
          />
          <ActionButton busy={busy === "ask"} disabled={busy !== ""} onClick={() => void ask()}>
            <Send className="h-4 w-4" />
            Ask
          </ActionButton>
        </div>
        {answer && (
          <div className="rounded-xl border border-nexus-border/50 bg-nexus-bg/50 p-4">
            <p className="whitespace-pre-wrap text-sm leading-relaxed">{answer.answer}</p>
            {answer.sources.length > 0 && (
              <ol className="mt-4 space-y-2 border-t border-nexus-border/50 pt-3 text-xs text-nexus-secondary">
                {answer.sources.map(source => (
                  <li key={`${source.documentId}-${source.number}`}>
                    <span className="text-nexus-accent">[{source.number}]</span> <span className="text-nexus-text">{source.title}</span> — {source.snippet}
                  </li>
                ))}
              </ol>
            )}
          </div>
        )}
      </div>
      <ErrorNote message={error} />
      {canWrite(role) && (
        <div className="mt-5 space-y-3 rounded-xl border border-nexus-border/50 bg-nexus-bg/40 p-4">
          <input value={title} onChange={event => setTitle(event.target.value)} maxLength={200} placeholder="Document title" className={inputClass} />
          <textarea value={text} onChange={event => setText(event.target.value)} rows={5} placeholder="Paste the document text, or choose a text file below." className={inputClass} />
          <div className="flex flex-wrap items-center gap-3">
            <ActionButton busy={busy === "add"} disabled={busy !== ""} onClick={() => void addDocument()}>
              <Plus className="h-4 w-4" />
              Add document
            </ActionButton>
            <input type="file" accept=".txt,.md,.csv,.json,text/plain" aria-label="Choose a text file" onChange={event => void pickFile(event)} className="text-xs text-nexus-secondary" />
          </div>
        </div>
      )}
      <div className="mt-5 space-y-3">
        {documents === null ? (
          <Spinner />
        ) : documents.length === 0 ? (
          <EmptyNote>No documents yet.</EmptyNote>
        ) : (
          documents.map(item => (
            <div key={item.id} className="flex items-center justify-between gap-3 rounded-xl border border-nexus-border/50 bg-nexus-bg/50 p-4">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{item.title}</p>
                <p className="mt-1 text-xs text-nexus-secondary">
                  {item.chunkCount} passages · {formatDate(item.createdAt)}
                </p>
              </div>
              <div className="flex items-center gap-3">
                <StatusBadge status={item.status} />
                {canWrite(role) && (
                  <ActionButton variant="danger" busy={busy === item.id} disabled={busy !== ""} onClick={() => void removeDocument(item.id)}>
                    Delete
                  </ActionButton>
                )}
              </div>
            </div>
          ))
        )}
      </div>
    </Panel>
  );
}
