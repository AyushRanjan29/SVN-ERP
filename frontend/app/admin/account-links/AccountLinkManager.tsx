"use client";

import { useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { createStudentAccountLink, deleteStudentAccountLink, setTeacherAccountLink } from "@/app/account-links/actions";

type StudentOption = { id: number; name: string; admission_number: string };
type LinkRow = { id: number; profile_id: string; student_id: number; account_type: "student" | "parent"; student_name: string; admission_number: string };
type TeacherRow = { id: number; employee_id: string; first_name: string; last_name: string | null; user_id: string | null };
const fieldClass = "mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900";
const EMPTY_STUDENTS: StudentOption[] = [];
const EMPTY_LINKS: LinkRow[] = [];
const EMPTY_TEACHERS: TeacherRow[] = [];

export default function AccountLinkManager({ students, links, teachers }: { students?: StudentOption[]; links?: LinkRow[]; teachers?: TeacherRow[] }) {
  const router = useRouter();
  const [profileId, setProfileId] = useState("");
  const [studentId, setStudentId] = useState("");
  const [accountType, setAccountType] = useState<"student" | "parent">("parent");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");
  const [teacherSearch, setTeacherSearch] = useState("");
  const [teacherUuids, setTeacherUuids] = useState<Record<number, string>>({});
  const [editingTeacherIds, setEditingTeacherIds] = useState<Record<number, boolean>>({});
  const studentOptions = students ?? EMPTY_STUDENTS;
  const studentLinks = links ?? EMPTY_LINKS;
  const teacherRows = teachers ?? EMPTY_TEACHERS;

  const filteredTeachers = useMemo(() => {
    const query = teacherSearch.trim().toLowerCase();
    return teacherRows.filter((teacher) => !query || `${teacher.first_name} ${teacher.last_name ?? ""} ${teacher.employee_id}`.toLowerCase().includes(query));
  }, [teacherRows, teacherSearch]);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(""); setFeedback("");
    const result = await createStudentAccountLink({ profileId, studentId: Number(studentId), accountType });
    setBusy(false);
    if (!result.ok) { setError(result.error); return; }
    setProfileId(""); setStudentId(""); setFeedback("Account link created."); router.refresh();
  }

  async function remove(link: LinkRow) {
    if (!window.confirm(`Remove the ${link.account_type} link for ${link.student_name}?`)) return;
    setBusy(true); setError(""); setFeedback(""); const result = await deleteStudentAccountLink(link.id); setBusy(false);
    if (!result.ok) setError(result.error); else { setFeedback("Account link removed."); router.refresh(); }
  }

  async function saveTeacher(teacher: TeacherRow) {
    const submittedId = teacherUuids[teacher.id]?.trim() ?? "";
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(submittedId)) { setError("Enter a valid Supabase Auth User UUID."); return; }
    const action = teacher.user_id ? "Change" : "Link";
    if (!window.confirm(`${action} the account for ${teacher.first_name} ${teacher.last_name ?? ""}?`)) return;
    setBusy(true); setError(""); setFeedback("");
    const result = await setTeacherAccountLink({ teacherId: teacher.id, profileId: submittedId });
    setBusy(false);
    if (!result.ok) { setError(result.error); return; }
    setTeacherUuids((current) => ({ ...current, [teacher.id]: "" }));
    setEditingTeacherIds((current) => ({ ...current, [teacher.id]: false }));
    setFeedback(`Teacher account ${teacher.user_id ? "changed" : "linked"}.`); router.refresh();
  }

  async function unlinkTeacher(teacher: TeacherRow) {
    if (!window.confirm(`Unlink the login account from ${teacher.first_name} ${teacher.last_name ?? ""}? The teacher profile will remain.`)) return;
    setBusy(true); setError(""); setFeedback("");
    const result = await setTeacherAccountLink({ teacherId: teacher.id, profileId: null });
    setBusy(false);
    if (!result.ok) setError(result.error); else { setFeedback("Teacher account unlinked."); router.refresh(); }
  }

  return <div className="space-y-6">
    {teachers !== undefined && <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <p className="text-sm text-slate-600">Enter the existing Supabase Auth User UUID for the teacher account. Each account can be linked to one teacher.</p>
      <label className="block max-w-xl text-sm font-medium">Search teachers<input type="search" className={fieldClass} value={teacherSearch} onChange={(event) => setTeacherSearch(event.target.value)} placeholder="Teacher name or ID" /></label>
      {error && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}{feedback && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{feedback}</p>}
      <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead className="bg-slate-50 text-slate-600"><tr><th className="p-3">Teacher Name</th><th className="p-3">Teacher ID</th><th className="p-3">Account Status</th><th className="p-3">User UUID</th><th className="p-3">Action</th></tr></thead><tbody className="divide-y">{filteredTeachers.map((teacher) => { const editing = editingTeacherIds[teacher.id] === true; return <tr key={teacher.id}><td className="p-3 font-medium">{teacher.first_name} {teacher.last_name ?? ""}</td><td className="p-3">{teacher.employee_id}</td><td className="p-3">{teacher.user_id ? "Linked" : "Not Linked"}</td><td className="min-w-72 p-3">{teacher.user_id && <code className="break-all text-xs">{teacher.user_id}</code>}{(!teacher.user_id || editing) && <input aria-label={`User UUID for ${teacher.first_name} ${teacher.last_name ?? ""}`} type="text" autoComplete="off" spellCheck={false} className={fieldClass} value={teacherUuids[teacher.id] ?? ""} onChange={(event) => setTeacherUuids((current) => ({ ...current, [teacher.id]: event.target.value }))} placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx" />}</td><td className="p-3"><div className="flex gap-2">{!teacher.user_id ? <button type="button" disabled={busy || !teacherUuids[teacher.id]?.trim()} onClick={() => void saveTeacher(teacher)} className="rounded-lg bg-indigo-600 px-3 py-2 font-semibold text-white disabled:opacity-50">Link</button> : <>{editing ? <><button type="button" disabled={busy || !teacherUuids[teacher.id]?.trim()} onClick={() => void saveTeacher(teacher)} className="rounded-lg bg-indigo-600 px-3 py-2 font-semibold text-white disabled:opacity-50">Change</button><button type="button" disabled={busy} onClick={() => { setEditingTeacherIds((current) => ({ ...current, [teacher.id]: false })); setTeacherUuids((current) => ({ ...current, [teacher.id]: "" })); }} className="rounded-lg border px-3 py-2">Cancel</button></> : <button type="button" disabled={busy} onClick={() => { setError(""); setEditingTeacherIds((current) => ({ ...current, [teacher.id]: true })); setTeacherUuids((current) => ({ ...current, [teacher.id]: "" })); }} className="rounded-lg bg-indigo-600 px-3 py-2 font-semibold text-white disabled:opacity-50">Change</button>}<button type="button" disabled={busy} onClick={() => void unlinkTeacher(teacher)} className="rounded-lg border border-rose-200 px-3 py-2 font-semibold text-rose-700 disabled:opacity-50">Unlink</button></>}</div></td></tr>; })}</tbody></table></div>
      {!filteredTeachers.length && <p className="py-8 text-center text-sm text-slate-500">No teachers match this search.</p>}
    </section>}

    {students !== undefined && <>
      <form onSubmit={submit} className="grid gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:grid-cols-2 lg:grid-cols-4"><div className="sm:col-span-2 lg:col-span-4"><h2 className="text-lg font-semibold">Create account link</h2><p className="mt-1 text-sm text-slate-600">Use the profile UUID for the authenticated account. The database checks that its role matches the selected account type. Never use a phone number as proof of access.</p></div><label className="text-sm font-medium">Account type<select className={fieldClass} value={accountType} onChange={(event) => setAccountType(event.target.value as "student" | "parent")}><option value="parent">Parent</option><option value="student">Student</option></select></label><label className="text-sm font-medium">Student<select required className={fieldClass} value={studentId} onChange={(event) => setStudentId(event.target.value)}><option value="">Select student</option>{studentOptions.map((student) => <option key={student.id} value={student.id}>{student.name} · {student.admission_number}</option>)}</select></label><label className="text-sm font-medium sm:col-span-2">Authenticated profile UUID<input required inputMode="text" autoComplete="off" className={fieldClass} value={profileId} onChange={(event) => setProfileId(event.target.value)} placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx" /></label><div className="flex items-end"><button disabled={busy || !studentOptions.length} className="w-full rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">{busy ? "Saving..." : "Create link"}</button></div>{error && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-700 sm:col-span-2 lg:col-span-4">{error}</p>}{feedback && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800 sm:col-span-2 lg:col-span-4">{feedback}</p>}</form>
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"><div className="border-b p-5"><h2 className="font-semibold">Existing links · {studentLinks.length}</h2></div>{studentLinks.length ? <div className="divide-y">{studentLinks.map((link) => <article key={link.id} className="flex flex-wrap items-center justify-between gap-3 p-4"><div><p className="font-medium">{link.student_name} · {link.admission_number}</p><p className="mt-1 text-xs text-slate-500">{link.account_type} account · {link.profile_id}</p></div><button type="button" disabled={busy} onClick={() => void remove(link)} className="text-sm font-semibold text-rose-700 hover:underline disabled:opacity-50">Remove link</button></article>)}</div> : <p className="p-8 text-center text-sm text-slate-500">No student or parent account links exist.</p>}</section>
    </>}
  </div>;
}
