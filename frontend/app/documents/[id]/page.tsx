"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { FormEvent, useEffect, useRef, useState } from "react";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

type DocumentItem = {
  id: string;
  filename: string;
  size_bytes: number | null;
};

type SourceChunk = {
  chunk_id: string | null;
  chunk_index: number;
  source_number: number;
  content: string;
  similarity_score: number;
};

type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  created_at?: string;
  source_chunks: SourceChunk[];
};

type ChatResponse = {
  answer: string;
  source_chunks: SourceChunk[];
};

async function readJson(response: Response): Promise<unknown> {
  let data: unknown;

  try {
    data = await response.json();
  } catch {
    throw new Error(
      response.ok
        ? "The server returned an invalid response."
        : `Request failed (${response.status}).`,
    );
  }

  if (!response.ok) {
    const detail =
      typeof data === "object" && data !== null && "detail" in data
        ? data.detail
        : undefined;
    throw new Error(
      typeof detail === "string" ? detail : `Request failed (${response.status}).`,
    );
  }

  return data;
}

export default function DocumentChatPage() {
  const { id: documentId } = useParams<{ id: string }>();
  const router = useRouter();
  const [token, setToken] = useState<string | null>(null);
  const [document, setDocument] = useState<DocumentItem | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, sending]);

  useEffect(() => {
    const storedToken = localStorage.getItem("docuchat_token");
    if (!storedToken) {
      router.replace("/login");
      return;
    }

    setToken(storedToken);
    let active = true;

    async function loadDocumentAndHistory() {
      try {
        const headers = { Authorization: `Bearer ${storedToken}` };
        const [documentsData, historyData] = await Promise.all([
          fetch(`${API_URL}/documents`, { headers }).then(readJson),
          fetch(`${API_URL}/chat/${documentId}`, { headers }).then(readJson),
        ]);

        if (!Array.isArray(documentsData) || !Array.isArray(historyData)) {
          throw new Error("The server returned an invalid chat response.");
        }

        const selectedDocument = (documentsData as DocumentItem[]).find(
          (item) => item.id === documentId,
        );
        if (!selectedDocument) {
          throw new Error("Document not found.");
        }

        if (active) {
          setDocument(selectedDocument);
          setMessages(historyData as ChatMessage[]);
        }
      } catch (loadError) {
        if (active) {
          setError(
            loadError instanceof Error
              ? loadError.message
              : "Unable to load this document chat.",
          );
        }
      } finally {
        if (active) setLoadingHistory(false);
      }
    }

    void loadDocumentAndHistory();
    return () => {
      active = false;
    };
  }, [documentId, router]);

  async function sendQuestion(question: string) {
    const trimmedQuestion = question.trim();
    if (!trimmedQuestion || !token || sending || loadingHistory) return;

    const previousMessages = messages;
    const userMessage: ChatMessage = {
      id: `${Date.now()}-user`,
      role: "user",
      content: trimmedQuestion,
      source_chunks: [],
    };

    setError("");
    setSending(true);
    setDraft("");
    setMessages([...previousMessages, userMessage]);

    try {
      const response = await fetch(`${API_URL}/chat`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ document_id: documentId, question: trimmedQuestion }),
      });
      const data = (await readJson(response)) as ChatResponse;

      if (typeof data.answer !== "string" || !Array.isArray(data.source_chunks)) {
        throw new Error("The server returned an invalid answer.");
      }

      setMessages([
        ...previousMessages,
        userMessage,
        {
          id: `${Date.now()}-assistant`,
          role: "assistant",
          content: data.answer,
          source_chunks: data.source_chunks,
        },
      ]);
    } catch (sendError) {
      setMessages(previousMessages);
      setDraft((currentDraft) => currentDraft || trimmedQuestion);
      setError(
        sendError instanceof Error ? sendError.message : "Unable to send your message.",
      );
    } finally {
      setSending(false);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void sendQuestion(draft);
  }

  return (
    <main className="flex min-h-screen flex-col bg-slate-950 text-slate-100">
      <header className="border-b border-slate-800 bg-slate-950/90 px-4 py-4 sm:px-6">
        <div className="mx-auto flex w-full max-w-4xl items-center gap-4">
          <Link
            href="/dashboard"
            aria-label="Back to dashboard"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-800 text-slate-300 transition hover:border-slate-600 hover:bg-slate-900"
          >
            <svg viewBox="0 0 24 24" fill="none" className="h-5 w-5" aria-hidden="true">
              <path d="m15 18-6-6 6-6M9 12h12" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </Link>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-indigo-400">
              Document chat
            </p>
            <h1 className="mt-1 truncate text-base font-semibold sm:text-lg">
              {document?.filename || "Opening document"}
            </h1>
          </div>
          <div className="hidden items-center gap-2 rounded-full border border-emerald-500/20 bg-emerald-500/10 px-3 py-1.5 text-xs font-medium text-emerald-300 sm:flex">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
            Grounded in your document
          </div>
        </div>
      </header>

      <section
        aria-label="Conversation"
        className="mx-auto flex w-full max-w-4xl flex-1 flex-col px-4 sm:px-6"
      >
        <div className="flex-1 space-y-8 py-8 sm:py-10">
          {loadingHistory ? (
            <div className="flex min-h-64 items-center justify-center gap-3 text-sm text-slate-400" role="status">
              <span className="h-5 w-5 animate-spin rounded-full border-2 border-slate-700 border-t-indigo-400" />
              Loading your conversation...
            </div>
          ) : error && !document ? (
            <div className="mx-auto mt-12 max-w-lg rounded-2xl border border-red-500/30 bg-red-500/10 p-5 text-center">
              <p className="font-medium text-red-200">{error}</p>
              <Link href="/dashboard" className="mt-4 inline-block text-sm font-medium text-indigo-300 hover:text-indigo-200">
                Return to dashboard
              </Link>
            </div>
          ) : messages.length === 0 ? (
            <div className="mx-auto flex min-h-72 max-w-xl flex-col items-center justify-center text-center">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-indigo-400/20 bg-indigo-400/10 text-indigo-300">
                <svg viewBox="0 0 24 24" fill="none" className="h-7 w-7" aria-hidden="true">
                  <path d="M7 3.75h7l5 5v11.5H7a2 2 0 0 1-2-2v-12.5a2 2 0 0 1 2-2Z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
                  <path d="M14 4v5h5M8.5 13h7M8.5 16.5h7" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </div>
              <h2 className="mt-5 text-xl font-semibold">Ask anything about this document</h2>
              <p className="mt-2 text-sm leading-6 text-slate-400">
                Answers are generated from relevant passages in {document?.filename || "your document"}.
              </p>
              <div className="mt-6 flex flex-wrap justify-center gap-2">
                {["Summarize this document", "What are the key points?", "What should I know first?"].map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => void sendQuestion(prompt)}
                    disabled={sending || loadingHistory}
                    className="rounded-full border border-slate-800 bg-slate-900 px-3.5 py-2 text-sm text-slate-300 transition hover:border-indigo-400/40 hover:text-white disabled:opacity-50"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((message) => (
              <article
                key={message.id}
                className={`flex gap-3 sm:gap-4 ${message.role === "user" ? "justify-end" : "justify-start"}`}
              >
                {message.role === "assistant" ? (
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-500/15 text-indigo-300">
                    <svg viewBox="0 0 24 24" fill="none" className="h-5 w-5" aria-hidden="true">
                      <path d="m12 3 1.7 5.3L19 10l-5.3 1.7L12 17l-1.7-5.3L5 10l5.3-1.7L12 3Z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
                      <path d="m19 15 .8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8L19 15Z" fill="currentColor" />
                    </svg>
                  </div>
                ) : null}
                <div className={`min-w-0 max-w-[88%] sm:max-w-[80%] ${message.role === "user" ? "rounded-2xl rounded-br-md bg-indigo-600 px-4 py-3 text-white" : "flex-1 pt-1"}`}>
                  <p className="whitespace-pre-wrap break-words text-sm leading-7">{message.content}</p>
                  {message.role === "assistant" && message.source_chunks.length > 0 ? (
                    <div className="mt-5 border-t border-slate-800 pt-4">
                      <p className="mb-3 text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">
                        Sources · {message.source_chunks.length}
                      </p>
                      <div className="space-y-2">
                        {message.source_chunks.map((source, index) => (
                          <details
                            key={source.chunk_id || `${source.chunk_index}-${index}`}
                            className="group rounded-xl border border-slate-800 bg-slate-900/70"
                          >
                            <summary className="flex cursor-pointer list-none items-center gap-2 px-3.5 py-3 text-sm text-slate-300 marker:hidden">
                              <span className="flex h-6 min-w-6 items-center justify-center rounded-md bg-indigo-500/15 px-1.5 text-xs font-semibold text-indigo-300">
                                {source.source_number}
                              </span>
                              <span className="flex-1">Passage from your document</span>
                              <span className="text-xs text-slate-500">Passage {source.chunk_index + 1}</span>
                              <svg viewBox="0 0 20 20" fill="none" className="h-4 w-4 text-slate-500 transition group-open:rotate-180" aria-hidden="true">
                                <path d="m5 7.5 5 5 5-5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                              </svg>
                            </summary>
                            <p className="border-t border-slate-800 px-3.5 py-3 text-sm leading-6 text-slate-400">
                              {source.content}
                            </p>
                          </details>
                        ))}
                      </div>
                    </div>
                  ) : null}
                </div>
                {message.role === "user" ? (
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-slate-700 bg-slate-800 text-xs font-semibold text-slate-300">
                    You
                  </div>
                ) : null}
              </article>
            ))
          )}

          {sending ? (
            <div className="flex items-start gap-3 sm:gap-4" role="status" aria-label="AI is answering">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-500/15 text-indigo-300">
                <span className="h-2 w-2 animate-pulse rounded-full bg-indigo-300" />
              </div>
              <div className="flex items-center gap-1.5 pt-4">
                <span className="h-2 w-2 animate-bounce rounded-full bg-slate-500 [animation-delay:-0.3s]" />
                <span className="h-2 w-2 animate-bounce rounded-full bg-slate-500 [animation-delay:-0.15s]" />
                <span className="h-2 w-2 animate-bounce rounded-full bg-slate-500" />
                <span className="ml-2 text-sm text-slate-500">Thinking through your document...</span>
              </div>
            </div>
          ) : null}
          <div ref={messagesEndRef} />
        </div>

        <div className="sticky bottom-0 -mx-4 border-t border-slate-800/80 bg-slate-950/95 px-4 pb-4 pt-4 backdrop-blur sm:-mx-6 sm:px-6">
          <div className="mx-auto max-w-4xl">
            {error && document ? (
              <div className="mb-3 flex items-start justify-between gap-3 rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-3 text-sm text-red-200" role="alert">
                <span>{error}</span>
                <button type="button" onClick={() => setError("")} aria-label="Dismiss error" className="shrink-0 text-red-200/70 hover:text-red-100">
                  <svg viewBox="0 0 20 20" fill="none" className="h-4 w-4" aria-hidden="true">
                    <path d="m5 5 10 10M15 5 5 15" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                  </svg>
                </button>
              </div>
            ) : null}
            <form onSubmit={handleSubmit} className="flex items-end gap-3 rounded-2xl border border-slate-700 bg-slate-900 p-2 shadow-lg shadow-black/20 transition focus-within:border-indigo-500/70">
              <label htmlFor="question" className="sr-only">Ask a question about this document</label>
              <textarea
                id="question"
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.shiftKey) {
                    event.preventDefault();
                    void sendQuestion(draft);
                  }
                }}
                placeholder="Ask a question about this document..."
                rows={1}
                disabled={loadingHistory || !document || sending}
                className="max-h-40 min-h-11 flex-1 resize-y bg-transparent px-3 py-3 text-sm text-slate-100 outline-none placeholder:text-slate-500 disabled:cursor-not-allowed"
              />
              <button
                type="submit"
                disabled={!draft.trim() || loadingHistory || !document || sending}
                aria-label="Send message"
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:bg-slate-800 disabled:text-slate-500"
              >
                {sending ? (
                  <span className="h-4 w-4 animate-spin rounded-full border-2 border-slate-400 border-t-white" />
                ) : (
                  <svg viewBox="0 0 24 24" fill="none" className="h-5 w-5" aria-hidden="true">
                    <path d="M5 12h14M13 6l6 6-6 6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                )}
              </button>
            </form>
            <p className="mt-2 text-center text-xs text-slate-600">
              Answers are based on the content of this document. Press Enter to send, Shift + Enter for a new line.
            </p>
          </div>
        </div>
      </section>
    </main>
  );
}
