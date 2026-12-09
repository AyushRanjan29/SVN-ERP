import Link from "next/link";
import { requireRole } from "@/lib/auth/requireRole";
import { createClient } from "@/lib/supabase/server";
import AccountLinkManager from "./AccountLinkManager";

export default async function AccountLinksPage() {
  await requireRole(["admin"]);
  const supabase = await createClient();
  const [studentResult, linkResult, teacherResult] = await Promise.all([
    supabase.from("students").select("id,admission_number,first_name,last_name").order("first_name"),
    supabase.from("student_account_links").select("id,profile_id,student_id,account_type").order("id", { ascending: false }),
    supabase.from("teachers").select("id,employee_id,first_name,last_name,user_id").order("first_name"),
  ]);
  const failure = studentResult.error ?? linkResult.error ?? teacherResult.error;
  if (failure) return <main className="min-h-screen bg-slate-50 p-6"><div role="alert" className="mx-auto max-w-5xl rounded-xl border border-rose-200 bg-white p-5 text-sm text-rose-700">Unable to load account links. {failure.message}</div></main>;

  const students = studentResult.data ?? [];
  const studentMap = new Map(students.map((student) => [student.id, student]));
  const links = (linkResult.data ?? []).flatMap((link) => {
    const student = studentMap.get(link.student_id);
    return student ? [{ ...link, account_type: link.account_type as "student" | "parent", student_name: `${student.first_name} ${student.last_name ?? ""}`.trim(), admission_number: student.admission_number }] : [];
  });
  const teachers = teacherResult.data ?? [];

  return <main className="min-h-screen bg-slate-50 px-4 py-8 sm:px-6"><div className="mx-auto max-w-6xl"><Link href="/admin" className="text-sm font-medium text-indigo-700 hover:underline">Back to Admin dashboard</Link><header className="my-5"><p className="text-xs font-bold uppercase tracking-[0.18em] text-indigo-600">SVN ERP · Access</p><h1 className="mt-2 text-3xl font-bold">Account links</h1><p className="mt-2 text-sm text-slate-600">Only administrators can manage account links. Confirm account ownership through the school&apos;s existing identity-verification process.</p></header><div className="space-y-8"><section><h2 className="mb-1 text-xl font-semibold">Account Links</h2><p className="mb-3 text-sm text-slate-600">Link Student and Parent records with their respective Supabase Auth user accounts using User UUIDs.</p><AccountLinkManager students={students.map((student) => ({ id: student.id, admission_number: student.admission_number, name: `${student.first_name} ${student.last_name ?? ""}`.trim() }))} links={links} /></section><section><h2 className="mb-3 text-xl font-semibold">Teacher Account Linking</h2><AccountLinkManager teachers={teachers} /></section></div></div></main>;
}
