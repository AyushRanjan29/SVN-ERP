import Link from "next/link";
import { requireRole } from "@/lib/auth/requireRole";
import { createClient } from "@/lib/supabase/server";
import AssignmentBoard from "./AssignmentBoard";

export default async function FeeAssignmentsPage({ searchParams }: { searchParams: Promise<{ year?: string; class?: string; section?: string; page?: string }> }) {
  await requireRole(["admin"]);
  const params = await searchParams; const yearId = Number(params.year) || 0; const classId = Number(params.class) || 0; const sectionId = Number(params.section) || 0; const page = Math.max(1, Number(params.page) || 1); const perPage = 100;
  const supabase = await createClient();
  const [years, classes, sections] = await Promise.all([
    supabase.from("academic_years").select("id,name,is_active").order("start_date", { ascending: false }),
    supabase.from("classes").select("id,name").order("name"),
    supabase.from("sections").select("id,class_id,name").order("name"),
  ]);
  if (years.error || classes.error || sections.error) return <main className="p-6 text-sm text-rose-700">Unable to load fee assignment filters: {years.error?.message ?? classes.error?.message ?? sections.error?.message}</main>;
  let enrollments: { id: number; student_id: number; class_id: number; section_id: number; academic_year_id: number; roll_number: number | null }[] = [];
  let students: { id: number; admission_number: string; first_name: string; last_name: string | null }[] = [];
  let existing: { enrollment_id: number; fee_structure_id: number }[] = [];
  let count = 0; let error = "";
  if (yearId && classId && sectionId) {
    const start = (page - 1) * perPage;
    const { data, error: enrollmentError, count: rowCount } = await supabase.from("enrollments").select("id,student_id,class_id,section_id,academic_year_id,roll_number", { count: "exact" }).eq("academic_year_id", yearId).eq("class_id", classId).eq("section_id", sectionId).eq("status", "active").order("roll_number").range(start, start + perPage - 1);
    if (enrollmentError) error = enrollmentError.message;
    enrollments = data ?? []; count = rowCount ?? 0;
    const ids = enrollments.map((item) => item.student_id); const enrollmentIds = enrollments.map((item) => item.id);
    const [studentResult, assignmentResult] = await Promise.all([
      ids.length ? supabase.from("students").select("id,admission_number,first_name,last_name").in("id", ids) : Promise.resolve({ data: [], error: null }),
      enrollmentIds.length ? supabase.from("student_fee_assignments").select("enrollment_id,fee_structure_id").in("enrollment_id", enrollmentIds) : Promise.resolve({ data: [], error: null }),
    ]);
    if (studentResult.error || assignmentResult.error) error = studentResult.error?.message ?? assignmentResult.error?.message ?? "Unable to load existing fee assignments.";
    students = studentResult.data ?? []; existing = assignmentResult.data ?? [];
  }
  const [structures, balances] = await Promise.all([
    supabase.from("fee_structures").select("id,academic_year_id,class_id,section_id,name,category,amount,due_date,is_active").eq("is_active", true).order("name"),
    enrollments.length ? supabase.from("fee_assignment_balances").select("enrollment_id,outstanding").in("enrollment_id", enrollments.map((item) => item.id)) : Promise.resolve({ data: [], error: null }),
  ]);
  if (structures.error || balances.error) error ||= structures.error?.message ?? balances.error?.message ?? "Unable to load fees.";
  return <main className="min-h-screen bg-gray-50 px-4 py-8 sm:px-6"><div className="mx-auto max-w-7xl"><Link href="/admin/fees" className="text-sm text-indigo-600 hover:underline">← Fee management</Link><h1 className="my-5 text-3xl font-bold">Assign student fees</h1><AssignmentBoard years={years.data ?? []} classes={classes.data ?? []} sections={sections.data ?? []} structures={structures.data ?? []} enrollments={enrollments} students={students} existing={existing} balances={balances.data ?? []} selected={{ yearId, classId, sectionId, page }} count={count} perPage={perPage} error={error} /></div></main>;
}
