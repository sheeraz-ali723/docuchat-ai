"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChangeEvent, useEffect, useState } from "react";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

type User = {
  id: string;
  email: string;
  full_name: string | null;
  created_at: string;
};

type DocumentItem = {
  id: string;
  filename: string;
  content_type: string | null;
  storage_provider: string;
  storage_key: string | null;
  local_path: string | null;
  size_bytes: number | null;
  created_at: string;
};

export default function DashboardPage() {
  const router = useRouter();
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");

  useEffect(() => {
    const storedToken = localStorage.getItem("docuchat_token");
    const storedUser = localStorage.getItem("docuchat_user");

    if (!storedToken || !storedUser) {
      router.push("/login");
      return;
    }

    setToken(storedToken);
    setUser(JSON.parse(storedUser));
    void fetchDocuments(storedToken).catch((err: unknown) => {
      setError(err instanceof Error ? err.message : "Unable to load documents.");
    });
  }, [router]);

  async function fetchDocuments(currentToken: string) {
    const response = await fetch(`${API_URL}/documents`, {
      headers: { Authorization: `Bearer ${currentToken}` },
    });

    if (!response.ok) {
      throw new Error("Unable to load documents");
    }

    const data = await response.json();
    setDocuments(data);
  }

  async function handleUpload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file || !token) return;

    if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) {
      setError("Only PDF documents are supported.");
      return;
    }

    if (file.size > 10 * 1024 * 1024) {
      setError("Files must be 10MB or smaller.");
      return;
    }

    const formData = new FormData();
    formData.append("file", file);

    try {
      setUploading(true);
      setError("");
      setStatus("Uploading document...");

      const response = await fetch(`${API_URL}/documents/upload`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.detail || "Upload failed.");
      }

      setStatus(`Uploaded ${data.filename}`);
      setDocuments((prev) => [data, ...prev]);
      event.target.value = "";
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed.");
    } finally {
      setUploading(false);
    }
  }

  async function handleDelete(id: string) {
    if (!token) return;

    try {
      setError("");
      const response = await fetch(`${API_URL}/documents/${id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });

      if (!response.ok) {
        throw new Error("Unable to delete document.");
      }
      setDocuments((prev) => prev.filter((document) => document.id !== id));
      setStatus("Document deleted.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to delete document.");
    }
  }

  function logout() {
    localStorage.removeItem("docuchat_token");
    localStorage.removeItem("docuchat_user");
    router.push("/login");
  }

  return (
    <main className="min-h-screen bg-slate-950 p-6 text-slate-100">
      <div className="mx-auto max-w-6xl">
        <header className="mb-8 flex items-center justify-between rounded-3xl border border-slate-800 bg-slate-900 p-5 shadow-lg shadow-slate-950/30">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.25em] text-indigo-400">DocuChat AI</p>
            <h1 className="mt-2 text-2xl font-bold">Dashboard</h1>
          </div>

          <div className="flex items-center gap-3">
            <div className="text-right">
              <p className="text-sm text-slate-400">Signed in as</p>
              <p className="font-medium">{user?.full_name || user?.email}</p>
            </div>
            <button
              onClick={logout}
              className="rounded-xl border border-slate-700 bg-slate-800 px-4 py-2 text-sm font-medium text-slate-100 hover:border-slate-500"
            >
              Logout
            </button>
          </div>
        </header>

        <div className="grid gap-6 lg:grid-cols-[1.4fr_0.6fr]">
          <section className="rounded-3xl border border-slate-800 bg-slate-900 p-6">
            <div className="mb-6 flex items-center justify-between gap-4">
              <div>
                <h2 className="text-lg font-semibold">Your documents</h2>
                <p className="text-sm text-slate-400">Upload PDFs, then open a private chat for each document.</p>
              </div>
              <label className="cursor-pointer rounded-xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white transition hover:bg-indigo-500">
                {uploading ? "Uploading..." : "Upload PDF"}
                <input type="file" accept="application/pdf,.pdf" className="hidden" disabled={uploading} onChange={handleUpload} />
              </label>
            </div>

            {error ? <p className="mb-4 rounded-xl border border-red-500/40 bg-red-500/10 px-3 py-2 text-sm text-red-200">{error}</p> : null}
            {status ? <p className="mb-4 text-sm text-emerald-300">{status}</p> : null}

            <div className="space-y-3">
              {documents.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-700 bg-slate-950/60 p-8 text-center text-slate-400">
                  No documents uploaded yet.
                </div>
              ) : (
                documents.map((document) => (
                  <div key={document.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-950/70 p-4">
                    <div>
                      <p className="font-medium text-slate-100">{document.filename}</p>
                      <p className="mt-1 text-xs text-slate-400">
                        {document.size_bytes ? `${Math.round(document.size_bytes / 1024)} KB` : "Unknown size"} • {document.storage_provider}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Link
                        href={`/documents/${document.id}`}
                        className="rounded-xl bg-indigo-600 px-3 py-2 text-sm font-semibold text-white transition hover:bg-indigo-500"
                      >
                        Open chat
                      </Link>
                      <button
                        onClick={() => handleDelete(document.id)}
                        className="rounded-xl border border-red-500/40 bg-red-500/10 px-3 py-2 text-sm font-medium text-red-200 hover:bg-red-500/20"
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>

          <aside className="rounded-3xl border border-slate-800 bg-slate-900 p-6">
            <h2 className="text-lg font-semibold">Document chat</h2>
            <div className="mt-5 space-y-4 text-sm text-slate-300">
              <div className="rounded-2xl bg-slate-950/60 p-4">
                <p className="font-medium text-slate-100">One conversation per PDF</p>
                <p className="mt-2 text-slate-400">Open a document chat to ask questions, review citations, and continue your saved history.</p>
              </div>
              <div className="rounded-2xl bg-slate-950/60 p-4">
                <p className="font-medium text-slate-100">Private and grounded</p>
                <p className="mt-2 text-slate-400">Your document is searched for relevant passages before each answer is generated.</p>
              </div>
            </div>
          </aside>
        </div>
      </div>
    </main>
  );
}
