"use client";

import { useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createTeacherHomework, deleteHomework, updateHomework } from "./actions";

type YearOption = { id: number; name: string; is_active: boolean };
type Choice = { id: number; name: string };
type SectionOption = Choice & { class_id: number };
type AssignmentOption = { id: number; academic_year_id: number; class_id: number; section_id: number; subject_id: number; teacher_id: number };
export type HomeworkRow = { id: number; academic_year_id: number; class_id: number; section_id: number; subject_id: number; teacher_id: number; title: string; description: string; assigned_date: string; due_date: string; created_at: string; updated_at: string; teacher_name: string; class_name: string; section_name: string; subject_name: string; year_name: string };

type Props = {
  role: "admin" | "teacher";
  homework: HomeworkRow[];
  years: YearOption[];
  classes: Choice[];
  sections: SectionOption[];
  subjects: Choice[];
  teachers: Choice[];
  assignments: AssignmentOption[];
};

type FormState = { academicYearId: number; classId: number; sectionId: number; subjectId: number; title: string; description: string; assignedDate: string; dueDate: string };
const inputClass = "mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100";
const buttonClass = "rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50";

function schoolDateToday() {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  return `${parts.find((part) => part.type === "year")?.value}-${parts.find((part) => part.type === "month")?.value}-${parts.find((part) => part.type === "day")?.value}`;
}

function newForm(yearId: number): FormState {
  const today = schoolDateToday();
  return { academicYearId: yearId, classId: 0, sectionId: 0, subjectId: 0, title: "", description: "", assignedDate: today, dueDate: today };
}

export default function HomeworkManagementDashboard({ role, homework, years, classes, sections, subjects, teachers, assignments }: Props) {
  const router = useRouter();
  const activeYears = years.filter((year) => year.is_active);
  const [selected, setSelected] = useState<HomeworkRow | null>(null);
  const [formOpen, setFormOpen] = useState(role === "teacher");
  const [form, setForm] = useState<FormState>(() => newForm(activeYears[0]?.id ?? 0));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");
  const [yearFilter, setYearFilter] = useState("");
  const [classFilter, setClassFilter] = useState("");
  const [sectionFilter, setSectionFilter] = useState("");
  const [subjectFilter, setSubjectFilter] = useState("");
  const [teacherFilter, setTeacherFilter] = useState("");
  const [dueFrom, setDueFrom] = useState("");
  const [dueTo, setDueTo] = useState("");
  const [search, setSearch] = useState("");

  const currentTeacherId = selected?.teacher_id ?? (role === "teacher" ? assignments[0]?.teacher_id ?? 0 : 0);
  const availableAssignments = useMemo(() => assignments.filter((item) => item.teacher_id === currentTeacherId), [assignments, currentTeacherId]);
  const formClasses = classes.filter((item) => availableAssignments.some((assignment) => assignment.academic_year_id === form.academicYearId && assignment.class_id === item.id));
  const formSections = sections.filter((item) => item.class_id === form.classId && availableAssignments.some((assignment) => assignment.academic_year_id === form.academicYearId && assignment.class_id === form.classId && assignment.section_id === item.id));
  const formSubjects = subjects.filter((item) => availableAssignments.some((assignment) => assignment.academic_year_id === form.academicYearId && assignment.class_id === form.classId && assignment.section_id === form.sectionId && assignment.subject_id === item.id));
  const today = schoolDateToday();

  const filtered = homework.filter((item) =>
    (!yearFilter || item.academic_year_id === Number(yearFilter)) &&
    (!classFilter || item.class_id === Number(classFilter)) &&
    (!sectionFilter || item.section_id === Number(sectionFilter)) &&
    (!subjectFilter || item.subject_id === Number(subjectFilter)) &&
    (!teacherFilter || item.teacher_id === Number(teacherFilter)) &&
    (!dueFrom || item.due_date >= dueFrom) && (!dueTo || item.due_date <= dueTo) &&
    (!search || item.title.toLowerCase().includes(search.trim().toLowerCase())),
  ).sort((a, b) => a.due_date.localeCompare(b.due_date) || b.created_at.localeCompare(a.created_at));

  function startCreate() {
    setSelected(null);
    setForm(newForm(activeYears[0]?.id ?? 0));
    setFormOpen(true);
    setError(""); setFeedback("");
  }

  function startEdit(item: HomeworkRow) {
    setSelected(item);
    setForm({ academicYearId: item.academic_year_id, classId: item.class_id, sectionId: item.section_id, subjectId: item.subject_id, title: item.title, description: item.description, assignedDate: item.assigned_date, dueDate: item.due_date });
    setFormOpen(true);
    setError(""); setFeedback("");
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setSaving(true); setError(""); setFeedback("");
    const result = selected
      ? await updateHomework(selected.id, form)
      : await createTeacherHomework(form);
    setSaving(false);
    if (!result.ok) { setError(result.error); return; }
    setFeedback(selected ? "Homework updated." : "Homework created.");
    setFormOpen(role === "teacher"); setSelected(null); setForm(newForm(activeYears[0]?.id ?? 0));
    router.refresh();
  }

  async function remove(item: HomeworkRow) {
    if (!window.confirm(`Delete “${item.title}”? This cannot be undone.`)) return;
    setError(""); setFeedback(""); setSaving(true);
    const result = await deleteHomework(item.id);
    setSaving(false);
    if (!result.ok) setError(result.error);
    else { setFeedback("Homework deleted."); if (selected?.id === item.id) { setSelected(null); setFormOpen(false); } router.refresh(); }
  }

  function dueLabel(dueDate: string) {
    if (dueDate < today) return { label: `Overdue · ${dueDate}`, className: "bg-rose-50 text-rose-700" };
    if (dueDate === today) return { label: "Due today", className: "bg-amber-50 text-amber-800" };
    return { label: `Due ${dueDate}`, className: "bg-emerald-50 text-emerald-800" };
  }

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-8 text-slate-900 sm:px-6">
      <div className="mx-auto max-w-7xl space-y-6">
        <header className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-[0.18em] text-indigo-600">SVN ERP · Academics</p><h1 className="mt-2 text-3xl font-bold">{role === "teacher" ? "Homework" : "Homework management"}</h1><p className="mt-2 text-sm text-slate-600">{role === "teacher" ? "Create and manage homework for your assigned classes." : "Review and manage homework created by teachers."}</p></div>{role === "admin" && <Link href="/admin" className="text-sm font-medium text-indigo-700 hover:underline">Admin dashboard</Link>}{role === "teacher" && <Link href="/teacher" className="text-sm font-medium text-indigo-700 hover:underline">Teacher dashboard</Link>}</header>
        {feedback && <p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{feedback}</p>}
        {error && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}

        {formOpen && (role === "teacher" || selected) && <form onSubmit={submit} className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div><h2 className="text-lg font-semibold">{selected ? "Edit homework" : "Create homework"}</h2><p className="mt-1 text-sm text-slate-500">{selected && role === "admin" ? `Created by ${selected.teacher_name}. The teacher record is preserved.` : "Choose a class, section, and subject from your teaching assignments."}</p></div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <label className="text-sm font-medium">Title<input required maxLength={160} className={inputClass} value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} placeholder="Homework title" /></label>
            <label className="text-sm font-medium">Academic year<select required className={inputClass} value={form.academicYearId || ""} onChange={(event) => setForm({ ...form, academicYearId: Number(event.target.value), classId: 0, sectionId: 0, subjectId: 0 })}><option value="">Select year</option>{activeYears.map((year) => <option key={year.id} value={year.id}>{year.name}</option>)}</select></label>
            <label className="text-sm font-medium">Class<select required className={inputClass} value={form.classId || ""} onChange={(event) => setForm({ ...form, classId: Number(event.target.value), sectionId: 0, subjectId: 0 })}><option value="">Select class</option>{formClasses.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
            <label className="text-sm font-medium">Section<select required className={inputClass} value={form.sectionId || ""} disabled={!form.classId} onChange={(event) => setForm({ ...form, sectionId: Number(event.target.value), subjectId: 0 })}><option value="">Select section</option>{formSections.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
            <label className="text-sm font-medium">Subject<select required className={inputClass} value={form.subjectId || ""} disabled={!form.sectionId} onChange={(event) => setForm({ ...form, subjectId: Number(event.target.value) })}><option value="">Select subject</option>{formSubjects.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
            <label className="text-sm font-medium">Assigned date<input required type="date" className={inputClass} value={form.assignedDate} onChange={(event) => setForm({ ...form, assignedDate: event.target.value })} /></label>
            <label className="text-sm font-medium">Due date<input required type="date" min={form.assignedDate || undefined} className={inputClass} value={form.dueDate} onChange={(event) => setForm({ ...form, dueDate: event.target.value })} /></label>
            <label className="text-sm font-medium sm:col-span-2 lg:col-span-4">Description and instructions<textarea required maxLength={5000} rows={4} className={inputClass} value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} placeholder="Describe the homework and instructions" /></label>
          </div>
          {availableAssignments.length === 0 && role === "teacher" && <p className="text-sm text-amber-800">No teacher assignments are available for your account.</p>}
          <div className="flex flex-wrap gap-2"><button disabled={saving || !form.subjectId || !activeYears.length} className={buttonClass}>{saving ? "Saving…" : selected ? "Save changes" : "Create homework"}</button>{role === "teacher" && formOpen && <button type="button" disabled={saving} onClick={() => { setFormOpen(false); setSelected(null); setError(""); }} className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-medium text-slate-700">Cancel</button>}{role === "admin" && selected && <button type="button" disabled={saving} onClick={() => { setFormOpen(false); setSelected(null); setError(""); }} className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-medium text-slate-700">Cancel</button>}</div>
        </form>}

        {role === "teacher" && !formOpen && <button type="button" onClick={startCreate} className={buttonClass}>Create homework</button>}

        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div><h2 className="text-lg font-semibold">{role === "teacher" ? "Your homework" : "All homework"}</h2><div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {role === "admin" && <input aria-label="Search homework title" className={inputClass} placeholder="Search title" value={search} onChange={(event) => setSearch(event.target.value)} />}
            {role === "admin" && <select aria-label="Filter academic year" className={inputClass} value={yearFilter} onChange={(event) => setYearFilter(event.target.value)}><option value="">All academic years</option>{years.map((year) => <option key={year.id} value={year.id}>{year.name}</option>)}</select>}
            {role === "teacher" && <select aria-label="Filter academic year" className={inputClass} value={yearFilter} onChange={(event) => setYearFilter(event.target.value)}><option value="">All academic years</option>{years.map((year) => <option key={year.id} value={year.id}>{year.name}</option>)}</select>}
            <select aria-label="Filter class" className={inputClass} value={classFilter} onChange={(event) => { setClassFilter(event.target.value); setSectionFilter(""); }}><option value="">All classes</option>{classes.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select>
            <select aria-label="Filter section" className={inputClass} value={sectionFilter} onChange={(event) => setSectionFilter(event.target.value)}><option value="">All sections</option>{sections.filter((item) => !classFilter || item.class_id === Number(classFilter)).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select>
            <select aria-label="Filter subject" className={inputClass} value={subjectFilter} onChange={(event) => setSubjectFilter(event.target.value)}><option value="">All subjects</option>{subjects.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select>
            {role === "admin" && <select aria-label="Filter teacher" className={inputClass} value={teacherFilter} onChange={(event) => setTeacherFilter(event.target.value)}><option value="">All teachers</option>{teachers.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select>}
            <label className="text-xs font-medium text-slate-600">Due from<input aria-label="Due date from" type="date" className={inputClass} value={dueFrom} onChange={(event) => setDueFrom(event.target.value)} /></label>
            <label className="text-xs font-medium text-slate-600">Due through<input aria-label="Due date through" type="date" className={inputClass} value={dueTo} onChange={(event) => setDueTo(event.target.value)} /></label>
          </div></div>
          {filtered.length === 0 ? <div className="rounded-xl border border-dashed border-slate-300 p-10 text-center"><h3 className="font-semibold text-slate-800">{homework.length ? "No homework matches these filters." : role === "teacher" ? "You have not created any homework yet." : "No homework has been created yet."}</h3><p className="mt-1 text-sm text-slate-500">{homework.length ? "Try changing or clearing a filter." : role === "teacher" ? "Create an assignment for one of your assigned classes." : "Homework created by teachers will appear here."}</p></div> : <div className="space-y-3">{filtered.map((item) => {
            const due = dueLabel(item.due_date);
            return <article key={item.id} className="rounded-xl border border-slate-200 p-4 sm:p-5"><div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0"><h3 className="text-base font-semibold text-slate-900">{item.title}</h3><p className="mt-1 text-sm text-slate-600">{item.class_name} · {item.section_name} · {item.subject_name} · {item.year_name}</p><p className="mt-1 text-xs text-slate-500">Assigned {item.assigned_date}{role === "admin" ? ` · Teacher: ${item.teacher_name}` : ""}</p></div><span className={`rounded-full px-3 py-1 text-xs font-semibold ${due.className}`}>{due.label}</span></div><details className="mt-3"><summary className="cursor-pointer text-sm font-medium text-indigo-700">View details</summary><div className="mt-2 whitespace-pre-wrap rounded-lg bg-slate-50 p-3 text-sm leading-6 text-slate-700">{item.description}</div></details><div className="mt-3 flex flex-wrap gap-3"><button type="button" onClick={() => startEdit(item)} className="text-sm font-semibold text-indigo-700 hover:underline">Edit</button><button type="button" disabled={saving} onClick={() => void remove(item)} className="text-sm font-semibold text-rose-700 hover:underline">Delete</button></div></article>;
          })}</div>}
        </section>
      </div>
    </main>
  );
}
