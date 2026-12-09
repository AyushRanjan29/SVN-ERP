import Link from "next/link";
import { requireRole } from "@/lib/auth/requireRole";
import { createClient } from "@/lib/supabase/server";
import NoticeManager from "./NoticeManager";

export default async function AdminNoticesPage() {
  await requireRole(["admin"]);
  const supabase = await createClient();
  const { data, error } = await supabase.from("notices").select("id,title,description,publication_date,audience,is_published,created_at,updated_at").order("created_at", { ascending: false }).limit(500);
  return <main className="min-h-screen bg-gray-50 px-4 py-8 sm:px-6"><div className="mx-auto max-w-7xl"><Link href="/admin" className="text-sm text-indigo-700 hover:underline">Back to Admin dashboard</Link><header className="my-5"><h1 className="text-3xl font-bold">Notices &amp; Announcements</h1><p className="mt-2 text-sm text-slate-600">Create notices for Students, Parents, Teachers, or everyone.</p></header>{error ? <p role="alert" className="rounded-xl bg-white p-5 text-sm text-rose-700">Unable to load notices. {error.message}</p> : <NoticeManager notices={data ?? []} />}</div></main>;
}
