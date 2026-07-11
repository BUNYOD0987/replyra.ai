"use client";

import {
  CheckCircle2,
  FileText,
  Link2,
  Loader2,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "@/i18n/routing";
import { api } from "@/lib/api";

type Source = {
  id: string;
  type: string;
  name: string;
  status: string;
  createdAt: string | Date;
};
type Chunk = { chunkIndex: number; content: string };

export default function KnowledgeManager() {
  const tc = useTranslations("common");
  const router = useRouter();
  const [sources, setSources] = useState<Source[]>([]);
  const [loadError, setLoadError] = useState(false);
  const [name, setName] = useState("");
  const [text, setText] = useState("");
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [openChunks, setOpenChunks] = useState<Chunk[] | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const refresh = useCallback(async () => {
    try {
      const { data, error } = await api.knowledge.sources.get();
      if (error) {
        // Session expired mid-use: send to login. Other errors: show state.
        if (error.status === 401 || error.status === 403) {
          router.push("/login");
          return;
        }
        setLoadError(true);
        return;
      }
      setLoadError(false);
      setSources(data as Source[]);
    } catch {
      // Network failure (Eden throws on fetch rejection)
      setLoadError(true);
    }
  }, [router]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // Poll while anything is still processing.
  useEffect(() => {
    const pending = sources.some(
      (s) => s.status === "pending" || s.status === "processing",
    );
    if (!pending) return;
    const t = setInterval(() => {
      void refresh();
    }, 3000);
    return () => clearInterval(t);
  }, [sources, refresh]);

  async function addText() {
    if (!text.trim()) return;
    setBusy(true);
    try {
      await api.knowledge.sources.text.post({
        name: name.trim() || "Matn manba",
        text: text.trim(),
      });
      setText("");
      setName("");
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  async function addUrl() {
    if (!url.trim()) return;
    setBusy(true);
    try {
      await api.knowledge.sources.url.post({ url: url.trim() });
      setUrl("");
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  async function addFile(file: File) {
    setBusy(true);
    try {
      await api.knowledge.sources.file.post({ file });
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    await api.knowledge.sources({ id }).delete();
    await refresh();
  }

  async function viewChunks(id: string) {
    const { data } = await api.knowledge.sources({ id }).chunks.get();
    setOpenChunks((data as Chunk[]) ?? []);
  }

  return (
    <div className="space-y-6">
      {loadError && (
        <div
          role="alert"
          className="flex items-center justify-between rounded-lg border border-[#ff6b6b]/30 bg-[#ff6b6b]/[0.06] px-3 py-2 text-sm text-[#ff6b6b]"
        >
          <span>{tc("loadError")}</span>
          <button
            type="button"
            onClick={() => void refresh()}
            className="font-medium underline underline-offset-2 hover:opacity-80"
          >
            {tc("retry")}
          </button>
        </div>
      )}
      {/* Add sources */}
      <div className="grid md:grid-cols-[1.4fr_1fr] gap-4">
        <div className="card-pro rounded-2xl p-5">
          <div className="text-sm font-medium text-[var(--color-silk)] mb-3">
            Matn qo'shish
          </div>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Nomi (ixtiyoriy)"
            className="w-full mb-2 rounded-lg bg-white/5 border border-[var(--color-line)] px-3 py-2 text-sm text-[var(--color-silk)] placeholder:text-[var(--color-muted)]/60 focus:outline-none focus:border-[var(--color-gold)]/60"
          />
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Bilim bazasiga matn joylashtiring…"
            rows={4}
            className="w-full rounded-lg bg-white/5 border border-[var(--color-line)] px-3 py-2 text-sm text-[var(--color-silk)] placeholder:text-[var(--color-muted)]/60 focus:outline-none focus:border-[var(--color-gold)]/60 resize-none"
          />
          <button
            type="button"
            onClick={addText}
            disabled={busy || !text.trim()}
            className="mt-2 rounded-lg bg-[var(--color-gold)] px-4 py-2 text-sm font-medium text-[var(--color-ink)] hover:bg-[var(--color-gold-soft)] disabled:opacity-40"
          >
            Qo'shish
          </button>
        </div>

        <div className="space-y-4">
          <div className="card-pro rounded-2xl p-5">
            <div className="flex items-center gap-2 mb-3 text-sm text-[var(--color-muted)]">
              <Link2 className="h-4 w-4" /> URL orqali
            </div>
            <input
              type="url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://…"
              className="w-full mb-2 rounded-lg bg-white/5 border border-[var(--color-line)] px-3 py-2 text-sm text-[var(--color-silk)] placeholder:text-[var(--color-muted)]/60 focus:outline-none focus:border-[var(--color-gold)]/60"
            />
            <button
              type="button"
              onClick={addUrl}
              disabled={busy || !url.trim()}
              className="rounded-lg bg-white/5 border border-[var(--color-line)] px-4 py-2 text-sm text-[var(--color-silk)] hover:bg-white/10 disabled:opacity-40"
            >
              Qo'shish
            </button>
          </div>

          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            disabled={busy}
            className="w-full card-pro rounded-2xl p-5 border-dashed border-2 border-[var(--color-line)] flex flex-col items-center justify-center text-center hover:border-[var(--color-gold)]/40 disabled:opacity-40"
          >
            <Upload className="h-5 w-5 text-[var(--color-gold)] mb-2" />
            <span className="text-sm text-[var(--color-silk)]">Fayl yuklash</span>
            <span className="text-xs text-[var(--color-muted)]">PDF, TXT, MD</span>
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".pdf,.txt,.md,text/plain,application/pdf"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) addFile(f);
              e.target.value = "";
            }}
          />
        </div>
      </div>

      {/* Sources list */}
      <div>
        <h3 className="text-base font-semibold text-[var(--color-silk)] mb-3">
          Manbalar
        </h3>
        <div className="card-pro rounded-2xl overflow-hidden">
          {sources.length === 0 && (
            <div className="px-5 py-8 text-center text-sm text-[var(--color-muted)]">
              Hali manba yo'q. Matn, URL yoki fayl qo'shing.
            </div>
          )}
          {sources.map((s, i) => (
            <div
              key={s.id}
              className={`flex items-center gap-4 px-5 py-4 ${
                i !== sources.length - 1 ? "border-b border-[var(--color-line)]" : ""
              }`}
            >
              <div className="h-9 w-9 rounded-lg bg-white/[0.04] border border-[var(--color-line)] grid place-items-center text-[var(--color-muted)]">
                <FileText className="h-4 w-4" strokeWidth={1.5} />
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-sm font-medium text-[var(--color-silk)] truncate">
                  {s.name}
                </div>
                <div className="text-xs text-[var(--color-muted)]">{s.type}</div>
              </div>
              <StatusBadge status={s.status} />
              {s.status === "ready" && (
                <button
                  type="button"
                  onClick={() => viewChunks(s.id)}
                  className="text-xs text-[var(--color-muted)] hover:text-[var(--color-gold)]"
                >
                  Chunklar
                </button>
              )}
              <button
                type="button"
                onClick={() => remove(s.id)}
                className="text-[var(--color-muted)] hover:text-red-400"
                aria-label="O'chirish"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Chunks modal */}
      {openChunks && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4">
          <div className="card-pro rounded-2xl max-w-2xl w-full max-h-[80vh] overflow-hidden flex flex-col">
            <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--color-line)]">
              <span className="text-sm font-medium text-[var(--color-silk)]">
                {openChunks.length} chunk
              </span>
              <button
                type="button"
                onClick={() => setOpenChunks(null)}
                aria-label="Yopish"
              >
                <X className="h-5 w-5 text-[var(--color-muted)]" />
              </button>
            </div>
            <div className="overflow-y-auto p-5 space-y-3">
              {openChunks.map((c) => (
                <div
                  key={c.chunkIndex}
                  className="rounded-lg border border-[var(--color-line)] bg-white/[0.02] p-3 text-xs text-[var(--color-silk)]/80"
                >
                  <span className="text-[var(--color-muted)]">#{c.chunkIndex}</span>{" "}
                  {c.content}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  if (status === "ready")
    return (
      <span className="flex items-center gap-1.5 text-xs text-[#3ddc84]">
        <CheckCircle2 className="h-3.5 w-3.5" /> tayyor
      </span>
    );
  if (status === "error")
    return <span className="text-xs text-red-400">xato</span>;
  return (
    <span className="flex items-center gap-1.5 text-xs text-[var(--color-gold)]">
      <Loader2 className="h-3.5 w-3.5 animate-spin" /> {status}
    </span>
  );
}
