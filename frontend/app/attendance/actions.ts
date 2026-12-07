"use server";

import { requireRole } from "@/lib/auth/requireRole";
import { createClient } from "@/lib/supabase/server";

const allowedStatuses = new Set(["present", "absent", "late", "leave", "half_day"]);
type SaveAttendanceInput = {
  academicYearId: number;
  classId: number;
  sectionId: number;
  date: string;
  rows: { enrollmentId: number; status: string }[];
};

function todayInSchoolTimezone() {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  return `${parts.find((part) => part.type === "year")!.value}-${parts.find((part) => part.type === "month")!.value}-${parts.find((part) => part.type === "day")!.value}`;
}

function validDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === value;
}

export async function saveAttendance(input: SaveAttendanceInput): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const role = await requireRole(["admin", "teacher"]);
    const { academicYearId, classId, sectionId, date, rows } = input;
    if (![academicYearId, classId, sectionId].every((value) => Number.isSafeInteger(value) && value > 0)) return { ok: false, error: "Choose a valid academic year, class, and section." };
    if (!validDate(date) || date > todayInSchoolTimezone()) return { ok: false, error: "Choose a valid attendance date that is not in the future." };
    if (!Array.isArray(rows) || rows.length < 1 || rows.length > 1000) return { ok: false, error: "Attendance must include between 1 and 1000 students." };
    if (rows.some((row) => !Number.isSafeInteger(row.enrollmentId) || row.enrollmentId <= 0 || !allowedStatuses.has(row.status))) return { ok: false, error: "Attendance contains an invalid enrollment or status." };
    const requestedIds = rows.map((row) => row.enrollmentId);
    if (new Set(requestedIds).size !== requestedIds.length) return { ok: false, error: "Attendance contains duplicate students." };

    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) return { ok: false, error: "Your session has expired. Sign in again." };

    if (role === "teacher") {
      const { data: teacher, error: teacherError } = await supabase.from("teachers").select("id").eq("user_id", user.id).maybeSingle();
      if (teacherError) throw new Error(teacherError.message);
      if (!teacher) return { ok: false, error: "No teacher profile is linked to your account." };
      const { data: assignment, error: assignmentError } = await supabase.from("teacher_assignments").select("id")
        .eq("teacher_id", teacher.id).eq("academic_year_id", academicYearId).eq("class_id", classId).eq("section_id", sectionId).limit(1).maybeSingle();
      if (assignmentError) throw new Error(assignmentError.message);
      if (!assignment) return { ok: false, error: "This class and section are not assigned to your account." };
    }

    const activeEnrollmentIds = new Set<number>();
    for (let from = 0; ; from += 500) {
      const { data: enrollments, error: enrollmentError } = await supabase.from("enrollments").select("id")
        .eq("academic_year_id", academicYearId).eq("class_id", classId).eq("section_id", sectionId).eq("status", "active").order("id").range(from, from + 499);
      if (enrollmentError) throw new Error(enrollmentError.message);
      for (const enrollment of enrollments ?? []) activeEnrollmentIds.add(enrollment.id);
      if (!enrollments || enrollments.length < 500) break;
    }
    if (activeEnrollmentIds.size !== requestedIds.length || requestedIds.some((id) => !activeEnrollmentIds.has(id))) return { ok: false, error: "Include exactly the active students enrolled in the selected class and section." };

    const updatedAt = new Date().toISOString();
    const payload = rows.map((row) => ({ enrollment_id: row.enrollmentId, attendance_date: date, status: row.status, marked_by: user.id, updated_at: updatedAt }));
    const { error: saveError } = await supabase.from("attendance_records").upsert(payload, { onConflict: "enrollment_id,attendance_date" });
    if (saveError) throw new Error(saveError.message);
    return { ok: true };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Unable to save attendance." };
  }
}
