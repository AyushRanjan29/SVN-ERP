"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth/requireRole";
import { createClient } from "@/lib/supabase/server";

type Result = { ok: true } | { ok: false; error: string };
type PeriodInput = { id?: number; academicYearId: number; periodNumber: number; name: string; startTime: string; endTime: string; periodType: "teaching" | "break"; isActive: boolean };
type EntryInput = { id?: number; academicYearId: number; classId: number; sectionId: number; dayOfWeek: number; periodId: number; subjectId: number; teacherId: number };

function validId(value: number) { return Number.isSafeInteger(value) && value > 0; }
function dbError(message: string) {
  const text = message.toLowerCase();
  if (text.includes("teacher") && (text.includes("already scheduled") || text.includes("overlapping"))) return "This teacher is already scheduled for an overlapping period.";
  if (text.includes("class and section already")) return "This class and section already has a scheduled period during that time.";
  if (text.includes("overlap")) return "This time overlaps another period or scheduled class/teacher slot. Adjust the period times or choose another slot.";
  if (text.includes("not assigned") || text.includes("eligible assignment")) return "That teacher is not assigned to this subject, class, section, and academic year. Existing timetable entries may need to be removed before changing the assignment.";
  if (text.includes("break")) return "Break periods cannot have a subject or teacher assignment.";
  if (text.includes("inactive") || text.includes("active academic year")) return "Only active academic years and periods can be changed or scheduled.";
  if (text.includes("period") && (text.includes("active") || text.includes("select an"))) return "Choose an active teaching period in the selected academic year.";
  if (text.includes("duplicate key") || text.includes("unique constraint")) return "A timetable entry already exists for that class, section, day, and period.";
  if (text.includes("time_order") || text.includes("end_time")) return "The end time must be later than the start time.";
  return message;
}

export async function saveTimetablePeriod(input: PeriodInput): Promise<Result> {
  await requireRole(["admin"]);
  try {
    if (!validId(input.academicYearId) || !Number.isSafeInteger(input.periodNumber) || input.periodNumber < 1 || input.periodNumber > 100 || typeof input.name !== "string" || !input.name.trim() || input.name.trim().length > 80 || typeof input.startTime !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(input.startTime) || typeof input.endTime !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(input.endTime) || input.endTime <= input.startTime || !["teaching", "break"].includes(input.periodType) || typeof input.isActive !== "boolean") return { ok: false, error: "Enter a valid period number, name, type, and time range." };
    if (input.id !== undefined && !validId(input.id)) return { ok: false, error: "Invalid period." };
    const supabase = await createClient();
    const values = { academic_year_id: input.academicYearId, period_number: input.periodNumber, name: input.name.trim(), start_time: input.startTime, end_time: input.endTime, period_type: input.periodType, is_active: input.isActive };
    const { error } = input.id === undefined
      ? await supabase.from("timetable_periods").insert(values)
      : await supabase.from("timetable_periods").update(values).eq("id", input.id);
    if (error) return { ok: false, error: dbError(error.message) };
    revalidatePath("/admin/timetable"); revalidatePath("/teacher/timetable");
    return { ok: true };
  } catch (error) { return { ok: false, error: error instanceof Error ? dbError(error.message) : "Unable to save period." }; }
}

export async function saveTimetableEntry(input: EntryInput): Promise<Result> {
  await requireRole(["admin"]);
  try {
    if (![input.academicYearId, input.classId, input.sectionId, input.periodId, input.subjectId, input.teacherId].every(validId) || !Number.isSafeInteger(input.dayOfWeek) || input.dayOfWeek < 1 || input.dayOfWeek > 6 || (input.id !== undefined && !validId(input.id))) return { ok: false, error: "Choose a valid year, class, section, day, period, subject, and teacher." };
    const supabase = await createClient();
    // Verify the selected tuple against current assignments. The database trigger remains authoritative.
    const { data: assignment, error: assignmentError } = await supabase.from("teacher_assignments").select("id")
      .eq("academic_year_id", input.academicYearId).eq("class_id", input.classId).eq("section_id", input.sectionId).eq("subject_id", input.subjectId).eq("teacher_id", input.teacherId).limit(1).maybeSingle();
    if (assignmentError) return { ok: false, error: assignmentError.message };
    if (!assignment) return { ok: false, error: "Choose a teacher assigned to this subject, class, section, and academic year." };
    const values = { academic_year_id: input.academicYearId, class_id: input.classId, section_id: input.sectionId, day_of_week: input.dayOfWeek, period_id: input.periodId, subject_id: input.subjectId, teacher_id: input.teacherId };
    const { error } = input.id === undefined
      ? await supabase.from("timetable_entries").insert(values)
      : await supabase.from("timetable_entries").update(values).eq("id", input.id);
    if (error) return { ok: false, error: dbError(error.message) };
    revalidatePath("/admin/timetable"); revalidatePath("/teacher/timetable");
    return { ok: true };
  } catch (error) { return { ok: false, error: error instanceof Error ? dbError(error.message) : "Unable to save timetable entry." }; }
}

export async function deleteTimetableEntry(id: number): Promise<Result> {
  await requireRole(["admin"]);
  try {
    if (!validId(id)) return { ok: false, error: "Invalid timetable entry." };
    const supabase = await createClient();
    const { error } = await supabase.from("timetable_entries").delete().eq("id", id);
    if (error) return { ok: false, error: dbError(error.message) };
    revalidatePath("/admin/timetable"); revalidatePath("/teacher/timetable");
    return { ok: true };
  } catch (error) { return { ok: false, error: error instanceof Error ? dbError(error.message) : "Unable to delete timetable entry." }; }
}
