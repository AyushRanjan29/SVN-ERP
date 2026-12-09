"use client";

import { useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { deleteNotice, saveNotice } from "@/app/notices/actions";

type Audience = "all" | "students" | "parents" | "teachers";
type Notice = { id: number; title: string; description: string; publication_date: string; audience: Audience; is_published: boolean; created_at: string; updated_at: string };
const fieldClass = "mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm";

export default function NoticeManager({ notices }: { notices: Notice[] }) {
  const router = useRouter();
  const [editing, setEditing] = useState<Notice | null>(null);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");
  const [audience, setAudience] = useState("all");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const visible = useMemo(() => notices.filter((notice) => notice.title.toLowerCase().includes(query.trim().toLowerCase()) && (status === "all" || String(notice.is_published) === status) && (audience === "all" || notice.audience === audience)), [notices, query, status, audience]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(""); setSuccess("");
    const form = new FormData(event.currentTarget);
    const result = await saveNotice({ id: editing?.id ?? null, title: String(form.get("title") ?? ""), description: String(form.get("description") ?? ""), publicationDate: String(form.get("publication_date") ?? ""), audience: String(form.get("audience") ?? "all") as Audience, isPublished: form.get("is_published") === "on" });
    setBusy(false); if (!result.ok) { setError(result.error); return; }
    setSuccess(editing ? "Notice updated." : "Notice created."); setEditing(null); router.refresh();
  }

  async function togglePublished(notice: Notice) {
    setBusy(true); setError("");
    const result = await saveNotice({ id: notice.id, title: notice.title, description: notice.description, publicationDate: notice.publication_date, audience: notice.audience, isPublished: !notice.is_published });
    setBusy(false); if (!result.ok) setError(result.error); else { setSuccess(notice.is_published ? "Notice unpublished." : "Notice published."); router.refresh(); }
  }

  async function remove(notice: Notice) {
    if (!window.confirm(`Delete “${notice.title}”? This cannot be undone.`)) return;
    setBusy(true); setError(""); const result = await deleteNotice(notice.id); setBusy(false);
    if (!result.ok) setError(result.error); else { setSuccess("Notice deleted."); router.refresh(); }
  }

  return <div className="space-y-6">
    <form key={editing?.id ?? "new-notice"} onSubmit={(event) => void submit(event)} className="grid gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm md:grid-cols-2">
      <div className="md:col-span-2"><h2 className="text-lg font-semibold">{editing ? "Edit notice" : "Create notice"}</h2></div>
      {error && <p role="alert" className="md:col-span-2 rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}{success && <p role="status" className="md:col-span-2 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-700">{success}</p>}
      <label className="text-sm">Notice Title<input required maxLength={160} name="title" defaultValue={editing?.title ?? ""} className={fieldClass} /></label>
      <label className="text-sm">Publication Date<input required type="date" name="publication_date" defaultValue={editing?.publication_date ?? ""} className={fieldClass} /></label>
      <label className="text-sm">Audience<select required name="audience" defaultValue={editing?.audience ?? "all"} className={fieldClass}><option value="all">All</option><option value="students">Students</option><option value="parents">Parents</option><option value="teachers">Teachers</option></select></label>
      <label className="flex items-center gap-2 self-end pb-2 text-sm"><input type="checkbox" name="is_published" defaultChecked={editing?.is_published ?? false} />Publish now</label>
      <label className="text-sm md:col-span-2">Description<textarea required maxLength={10000} rows={5} name="description" defaultValue={editing?.description ?? ""} className={fieldClass} /></label>
      <div className="flex gap-2"><button disabled={busy} className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{busy ? "Saving…" : editing ? "Save changes" : "Create notice"}</button>{editing && <button type="button" onClick={() => setEditing(null)} className="rounded-lg border px-4 py-2 text-sm">Cancel</button>}</div>
    </form>

    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"><div className="grid gap-3 border-b p-5 sm:grid-cols-3"><label className="text-sm">Search title<input type="search" value={query} onChange={(event) => setQuery(event.target.value)} className={fieldClass} placeholder="Search notices" /></label><label className="text-sm">Publication status<select value={status} onChange={(event) => setStatus(event.target.value)} className={fieldClass}><option value="all">All statuses</option><option value="true">Published</option><option value="false">Unpublished</option></select></label><label className="text-sm">Audience filter<select value={audience} onChange={(event) => setAudience(event.target.value)} className={fieldClass}><option value="all">All audiences</option><option value="students">Students</option><option value="parents">Parents</option><option value="teachers">Teachers</option></select></label></div><div className="divide-y">{visible.map((notice) => <article key={notice.id} className="flex flex-col gap-3 p-5 md:flex-row md:items-start md:justify-between"><div className="min-w-0"><h3 className="font-semibold">{notice.title}</h3><p className="mt-1 whitespace-pre-wrap text-sm text-slate-700">{notice.description}</p><p className="mt-2 text-xs text-slate-500">Publication {notice.publication_date} · Audience {notice.audience} · {notice.is_published ? "Published" : "Unpublished"}</p><p className="mt-1 text-xs text-slate-400">Created {new Date(notice.created_at).toLocaleString("en-IN")} · Updated {new Date(notice.updated_at).toLocaleString("en-IN")}</p></div><div className="flex shrink-0 flex-wrap gap-3 text-sm"><button type="button" disabled={busy} onClick={() => setEditing(notice)} className="text-indigo-700 hover:underline">Edit</button><button type="button" disabled={busy} onClick={() => void togglePublished(notice)} className="text-indigo-700 hover:underline">{notice.is_published ? "Unpublish" : "Publish"}</button><button type="button" disabled={busy} onClick={() => void remove(notice)} className="text-rose-700 hover:underline">Delete</button></div></article>)}{!visible.length && <p className="p-10 text-center text-sm text-slate-500">No notices match these filters.</p>}</div></section>
  </div>;
}
