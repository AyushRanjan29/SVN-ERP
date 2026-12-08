"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth/requireRole";
import { createClient } from "@/lib/supabase/server";

export type HomeworkInput = {
  academicYearId: number;
  classId: number;
  sectionId: number;
  subjectId: number;
  title: string;
  description: string;
  assignedDate: string;
  dueDate: string;
};

type ActionResult = { ok: true } | { ok: false; error: string };

function validId(value: number) {
  return Number.isSafeInteger(value) && value > 0;
}

function validDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}

function validateInput(input: HomeworkInput): string | null {
  if (!input || typeof input !== "object") return "Enter all required homework details.";
  if (![input.academicYearId, input.classId, input.sectionId, input.subjectId].every(validId)) {
    return "Choose a valid academic year, class, section, and subject.";
  }
  if (typeof input.title !== "string" || input.title.trim().length < 1 || input.title.trim().length > 160) {
    return "Enter a homework title (up to 160 characters).";
  }
  if (typeof input.description !== "string" || input.description.trim().length < 1 || input.description.trim().length > 5000) {
    return "Enter instructions (up to 5,000 characters).";
  }
  if (typeof input.assignedDate !== "string" || !validDate(input.assignedDate) || typeof input.dueDate !== "string" || !validDate(input.dueDate) || input.dueDate < input.assignedDate) {
    return "Choose valid dates. The due date must be on or after the assigned date.";
  }
  return null;
}

function friendlyDatabaseError(message: string) {
  const value = message.toLowerCase();
  if (value.includes("inactive academic year") || value.includes("active academic year")) return "This academic year is inactive. Homework can only be created or edited in an active year.";
  if (value.includes("not assigned") || value.includes("assignment")) return "This teacher is no longer assigned to that subject, class, section, and academic year.";
  if (value.includes("section does not belong")) return "The selected section does not belong to this class.";
  if (value.includes("due date") || value.includes("due_after_assigned")) return "The due date must be on or after the assigned date.";
  if (value.includes("permission denied") || value.includes("row-level security") || value.includes("rls")) return "You do not have permission to change this homework.";
  if (value.includes("foreign key") || value.includes("violates foreign key")) return "One of the selected records is no longer available. Refresh and choose the options again.";
  if (value.includes("duplicate key") || value.includes("unique constraint")) return "This homework record conflicts with an existing record.";
  return "The homework could not be saved. Refresh the page and try again.";
}

async function signedInTeacherId(supabase: Awaited<ReturnType<typeof createClient>>, userId: string) {
  const { data: teacher, error } = await supabase.from("teachers").select("id").eq("user_id", userId).maybeSingle();
  if (error) throw new Error(error.message);
  return teacher?.id ?? null;
}

async function checkActiveYear(supabase: Awaited<ReturnType<typeof createClient>>, academicYearId: number) {
  const { data, error } = await supabase.from("academic_years").select("id").eq("id", academicYearId).eq("is_active", true).maybeSingle();
  if (error) throw new Error(error.message);
  return Boolean(data);
}

async function checkAssignment(
  supabase: Awaited<ReturnType<typeof createClient>>,
  input: HomeworkInput,
  teacherId: number,
) {
  const { data, error } = await supabase.from("teacher_assignments").select("id").eq("teacher_id", teacherId)
    .eq("academic_year_id", input.academicYearId).eq("class_id", input.classId)
    .eq("section_id", input.sectionId).eq("subject_id", input.subjectId).limit(1).maybeSingle();
  if (error) throw new Error(error.message);
  return Boolean(data);
}

export async function createTeacherHomework(input: HomeworkInput): Promise<ActionResult> {
  await requireRole(["teacher"]);
  const invalid = validateInput(input);
  if (invalid) return { ok: false, error: invalid };

  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) return { ok: false, error: "Your session has expired. Sign in again." };
    const teacherId = await signedInTeacherId(supabase, user.id);
    if (!teacherId) return { ok: false, error: "No teacher profile is linked to your account." };
    if (!(await checkActiveYear(supabase, input.academicYearId))) return { ok: false, error: "Select an active academic year." };
    if (!(await checkAssignment(supabase, input, teacherId))) return { ok: false, error: "You are not assigned to this subject, class, section, and academic year." };

    const { error } = await supabase.from("homework_assignments").insert({
      academic_year_id: input.academicYearId,
      class_id: input.classId,
      section_id: input.sectionId,
      subject_id: input.subjectId,
      teacher_id: teacherId,
      title: input.title.trim(),
      description: input.description.trim(),
      assigned_date: input.assignedDate,
      due_date: input.dueDate,
    });
    if (error) return { ok: false, error: friendlyDatabaseError(error.message) };
    revalidatePath("/teacher/homework");
    revalidatePath("/admin/homework");
    return { ok: true };
  } catch (error) {
    return { ok: false, error: friendlyDatabaseError(error instanceof Error ? error.message : "") };
  }
}

export async function updateHomework(id: number, input: HomeworkInput): Promise<ActionResult> {
  const role = await requireRole(["admin", "teacher"]);
  if (!validId(id)) return { ok: false, error: "Invalid homework record." };
  const invalid = validateInput(input);
  if (invalid) return { ok: false, error: invalid };

  try {
    const supabase = await createClient();
    const { data: current, error: currentError } = await supabase.from("homework_assignments")
      .select("id,teacher_id").eq("id", id).maybeSingle();
    if (currentError) return { ok: false, error: friendlyDatabaseError(currentError.message) };
    if (!current) return { ok: false, error: "Homework was not found or you do not have access to it." };

    let ownerTeacherId = current.teacher_id;
    if (role === "teacher") {
      const { data: { user }, error: authError } = await supabase.auth.getUser();
      if (authError || !user) return { ok: false, error: "Your session has expired. Sign in again." };
      const teacherId = await signedInTeacherId(supabase, user.id);
      if (!teacherId || teacherId !== current.teacher_id) return { ok: false, error: "You can edit only homework you created." };
      ownerTeacherId = teacherId;
    }
    if (!(await checkActiveYear(supabase, input.academicYearId))) return { ok: false, error: "Select an active academic year." };
    if (!(await checkAssignment(supabase, input, ownerTeacherId))) return { ok: false, error: "The homework owner is not assigned to this subject, class, section, and academic year." };

    const { error } = await supabase.from("homework_assignments").update({
      academic_year_id: input.academicYearId,
      class_id: input.classId,
      section_id: input.sectionId,
      subject_id: input.subjectId,
      title: input.title.trim(),
      description: input.description.trim(),
      assigned_date: input.assignedDate,
      due_date: input.dueDate,
    }).eq("id", id);
    if (error) return { ok: false, error: friendlyDatabaseError(error.message) };
    revalidatePath("/teacher/homework");
    revalidatePath("/admin/homework");
    return { ok: true };
  } catch (error) {
    return { ok: false, error: friendlyDatabaseError(error instanceof Error ? error.message : "") };
  }
}

export async function deleteHomework(id: number): Promise<ActionResult> {
  const role = await requireRole(["admin", "teacher"]);
  if (!validId(id)) return { ok: false, error: "Invalid homework record." };

  try {
    const supabase = await createClient();
    if (role === "teacher") {
      const { data: { user }, error: authError } = await supabase.auth.getUser();
      if (authError || !user) return { ok: false, error: "Your session has expired. Sign in again." };
      const teacherId = await signedInTeacherId(supabase, user.id);
      if (!teacherId) return { ok: false, error: "No teacher profile is linked to your account." };
      const { data: current, error: currentError } = await supabase.from("homework_assignments").select("id")
        .eq("id", id).eq("teacher_id", teacherId).maybeSingle();
      if (currentError) return { ok: false, error: friendlyDatabaseError(currentError.message) };
      if (!current) return { ok: false, error: "You can delete only homework you created." };
    }
    const { error } = await supabase.from("homework_assignments").delete().eq("id", id);
    if (error) return { ok: false, error: friendlyDatabaseError(error.message) };
    revalidatePath("/teacher/homework");
    revalidatePath("/admin/homework");
    return { ok: true };
  } catch (error) {
    return { ok: false, error: friendlyDatabaseError(error instanceof Error ? error.message : "") };
  }
}
