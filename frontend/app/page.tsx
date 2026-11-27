import Link from "next/link";

export default function Home() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-950 px-6">
      <div className="w-full max-w-5xl rounded-[2rem] border border-slate-800 bg-slate-900/80 p-8 shadow-2xl shadow-indigo-950/30 backdrop-blur md:p-12">
        <div className="grid items-center gap-10 md:grid-cols-2">
          <div>
            <p className="text-sm font-semibold uppercase tracking-[0.28em] text-indigo-400">DocuChat AI</p>
            <h1 className="mt-5 text-4xl font-bold tracking-tight text-white md:text-6xl">
              AI document assistant for your PDFs
            </h1>
            <p className="mt-6 max-w-lg text-lg leading-8 text-slate-300">
              Upload PDFs, organize them securely, and build a future-ready RAG workflow for document understanding.
            </p>
            <div className="mt-8 flex flex-wrap gap-4">
              <Link
                href="/signup"
                className="rounded-xl bg-indigo-600 px-5 py-3 font-semibold text-white transition hover:bg-indigo-500"
              >
                Get started
              </Link>
              <Link
                href="/login"
                className="rounded-xl border border-slate-700 px-5 py-3 font-semibold text-slate-200 transition hover:border-slate-500"
              >
                Sign in
              </Link>
            </div>
          </div>

          <div className="rounded-3xl border border-slate-800 bg-slate-950/70 p-6">
            <div className="space-y-4">
              <div className="rounded-2xl border border-indigo-500/30 bg-indigo-500/10 p-4">
                <p className="text-sm text-indigo-200">Secure storage</p>
                <p className="mt-2 text-xl font-semibold text-white">PDF upload with S3 fallback</p>
              </div>
              <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
                <p className="text-sm text-slate-400">Document coverage</p>
                <p className="mt-2 text-xl font-semibold text-white">Signed-in user workspace</p>
              </div>
              <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
                <p className="text-sm text-slate-400">API access</p>
                <p className="mt-2 text-xl font-semibold text-white">FastAPI + PostgreSQL + pgvector</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
