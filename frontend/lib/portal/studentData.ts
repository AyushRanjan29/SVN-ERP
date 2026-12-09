import { calculateExamResult, type ExamResult, type SubjectMarkInput } from "@/lib/exams/calculations";
import type { createClient } from "@/lib/supabase/server";

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>;

export type PortalStudent = {
  id: number;
  admission_number: string;
  first_name: string;
  last_name: string | null;
  date_of_birth: string | null;
  gender: string | null;
  phone: string | null;
  address: string | null;
  guardian_name: string | null;
  guardian_phone: string | null;
  admission_date: string | null;
};

export type PortalEnrollment = {
  id: number;
  student_id: number;
  class_id: number;
  section_id: number;
  academic_year_id: number;
  roll_number: number | null;
  enrollment_date: string;
  status: string;
  class_name: string;
  section_name: string;
  year_name: string;
  year_is_active: boolean;
};

export type PortalAttendance = { id: number; enrollment_id: number; attendance_date: string; status: string };
export type PortalMonth = { month: string; present: number; absent: number; late: number; leave: number; half_day: number; total: number };
export type PortalTimetableEntry = { id: number; day_of_week: number; period_number: number; period_name: string; start_time: string; end_time: string; subject_name: string; teacher_name: string };
export type PortalHomework = { id: number; title: string; description: string; subject_name: string; teacher_name: string; assigned_date: string; due_date: string };
export type PortalExamination = { id: number; name: string; exam_type: string; start_date: string; end_date: string; status: string; results_published_at: string; class_name: string; year_name: string; result: ExamResult };
export type PortalFee = { assignment_id: number; enrollment_id: number; academic_year_name: string; fee_name: string; category: string; total_discount: number; total_payable: number; total_paid: number; outstanding: number; due_date: string | null; payment_status: string };
export type PortalPayment = { id: number; assignment_id: number; receipt_number: string; payment_date: string; amount: number; payment_method: string; reference_number: string | null; reversed: boolean };
type PortalExamMark = { examination_subject_id: number; enrollment_id: number; marks_obtained: number | string | null; is_absent: boolean };

export type StudentPortalData = {
  student: PortalStudent;
  enrollments: PortalEnrollment[];
  currentEnrollment: PortalEnrollment | null;
  attendance: PortalAttendance[];
  months: PortalMonth[];
  attendanceSummary: { present: number; absent: number; late: number; leave: number; half_day: number; total: number; percentage: number };
  timetable: PortalTimetableEntry[];
  homework: PortalHomework[];
  examinations: PortalExamination[];
  fees: PortalFee[];
  payments: PortalPayment[];
};

type LoadResult = { data: StudentPortalData; error: null } | { data: null; error: string };

export async function loadStudentPortalData(
  supabase: SupabaseServerClient,
  studentId: number,
  options: { attendanceViaStudentRpc?: boolean; subjectNamesViaStudentRpc?: boolean; subjectNamesViaParentRpc?: boolean; examMarksViaStudentRpc?: boolean; examMarksViaParentRpc?: boolean } = {},
): Promise<LoadResult> {
  const { data: student, error: studentError } = await supabase.from("students").select(
    "id,admission_number,first_name,last_name,date_of_birth,gender,phone,address,guardian_name,guardian_phone,admission_date",
  ).eq("id", studentId).maybeSingle();
  if (studentError) return { data: null, error: studentError.message };
  if (!student) return { data: null, error: "The linked student record is unavailable to this account." };

  const { data: rawEnrollments, error: enrollmentError } = await supabase.from("enrollments")
    .select("id,student_id,class_id,section_id,academic_year_id,roll_number,enrollment_date,status")
    .eq("student_id", studentId).order("enrollment_date", { ascending: false });
  if (enrollmentError) return { data: null, error: enrollmentError.message };
  const enrollmentsRaw = rawEnrollments ?? [];
  const enrollmentIds = enrollmentsRaw.map((item) => item.id);
  const yearIds = [...new Set(enrollmentsRaw.map((item) => item.academic_year_id))];
  const classIds = [...new Set(enrollmentsRaw.map((item) => item.class_id))];
  const sectionIds = [...new Set(enrollmentsRaw.map((item) => item.section_id))];

  const [yearResult, classResult, sectionResult] = await Promise.all([
    yearIds.length ? supabase.from("academic_years").select("id,name,is_active").in("id", yearIds) : Promise.resolve({ data: [], error: null }),
    classIds.length ? supabase.from("classes").select("id,name").in("id", classIds) : Promise.resolve({ data: [], error: null }),
    sectionIds.length ? supabase.from("sections").select("id,name,class_id").in("id", sectionIds) : Promise.resolve({ data: [], error: null }),
  ]);
  const lookupError = yearResult.error ?? classResult.error ?? sectionResult.error;
  if (lookupError) return { data: null, error: lookupError.message };
  const yearMap = new Map((yearResult.data ?? []).map((item) => [item.id, item]));
  const classMap = new Map((classResult.data ?? []).map((item) => [item.id, item.name]));
  const sectionMap = new Map((sectionResult.data ?? []).map((item) => [item.id, item.name]));
  const enrollments: PortalEnrollment[] = enrollmentsRaw.map((item) => ({
    ...item,
    class_name: classMap.get(item.class_id) ?? "Class",
    section_name: sectionMap.get(item.section_id) ?? "Section",
    year_name: yearMap.get(item.academic_year_id)?.name ?? "Academic year",
    year_is_active: yearMap.get(item.academic_year_id)?.is_active ?? false,
  }));
  const currentEnrollment = enrollments.find((item) => item.status === "active" && item.year_is_active) ?? null;

  let portalSubjectNameMap = new Map<number, string>();
  if (options.subjectNamesViaStudentRpc) {
    const { data, error } = await supabase.rpc("student_portal_subject_names");
    if (error) return { data: null, error: error.message };
    portalSubjectNameMap = new Map(((data ?? []) as Array<{ id: number; name: string }>).map((item) => [item.id, item.name]));
  }
  if (options.subjectNamesViaParentRpc) {
    const { data, error } = await supabase.rpc("parent_portal_subject_names", { p_student_id: studentId });
    if (error) return { data: null, error: error.message };
    portalSubjectNameMap = new Map(((data ?? []) as Array<{ id: number; name: string }>).map((item) => [item.id, item.name]));
  }

  const attendance: PortalAttendance[] = [];
  if (options.attendanceViaStudentRpc && enrollmentIds.length > 0) {
    for (let from = 0; ; from += 500) {
      const { data, error } = await supabase.rpc("student_portal_attendance", { p_student_id: studentId })
        .range(from, from + 499);
      if (error) return { data: null, error: error.message };
      attendance.push(...(data ?? []));
      if (!data || data.length < 500) break;
    }
  } else {
    for (let index = 0; index < enrollmentIds.length; index += 100) {
      const batchIds = enrollmentIds.slice(index, index + 100);
      for (let from = 0; ; from += 500) {
        const { data, error } = await supabase.from("attendance_records").select("id,enrollment_id,attendance_date,status")
          .in("enrollment_id", batchIds).order("attendance_date", { ascending: false }).range(from, from + 499);
        if (error) return { data: null, error: error.message };
        attendance.push(...(data ?? []));
        if (!data || data.length < 500) break;
      }
    }
  }
  const attendanceSummary = { present: 0, absent: 0, late: 0, leave: 0, half_day: 0, total: attendance.length, percentage: 0 };
  const monthMap = new Map<string, PortalMonth>();
  for (const record of attendance) {
    if (record.status in attendanceSummary && record.status !== "total" && record.status !== "percentage") {
      attendanceSummary[record.status as "present" | "absent" | "late" | "leave" | "half_day"] += 1;
    }
    const month = record.attendance_date.slice(0, 7);
    const counts = monthMap.get(month) ?? { month, present: 0, absent: 0, late: 0, leave: 0, half_day: 0, total: 0 };
    if (record.status in counts && record.status !== "month" && record.status !== "total") counts[record.status as "present" | "absent" | "late" | "leave" | "half_day"] += 1;
    counts.total += 1;
    monthMap.set(month, counts);
  }
  attendanceSummary.percentage = attendance.length ? Math.round(((attendanceSummary.present + attendanceSummary.late) / attendance.length) * 100) : 0;

  let timetable: PortalTimetableEntry[] = [];
  let homework: PortalHomework[] = [];
  if (currentEnrollment) {
    const [entryResult, homeworkResult, teacherNamesResult] = await Promise.all([
      supabase.from("timetable_entries").select("id,day_of_week,period_id,subject_id,teacher_id")
        .eq("academic_year_id", currentEnrollment.academic_year_id).eq("class_id", currentEnrollment.class_id).eq("section_id", currentEnrollment.section_id),
      supabase.from("homework_assignments").select("id,title,description,subject_id,teacher_id,assigned_date,due_date")
        .eq("academic_year_id", currentEnrollment.academic_year_id).eq("class_id", currentEnrollment.class_id).eq("section_id", currentEnrollment.section_id).order("due_date"),
      supabase.from("student_portal_teacher_names").select("id,first_name,last_name").eq("student_id", studentId),
    ]);
    const error = entryResult.error ?? homeworkResult.error ?? teacherNamesResult.error;
    if (error) return { data: null, error: error.message };
    const entries = entryResult.data ?? [];
    const work = homeworkResult.data ?? [];
    const periodIds = [...new Set(entries.map((item) => item.period_id))];
    const subjectIds = [...new Set([...entries.map((item) => item.subject_id), ...work.map((item) => item.subject_id)])];
    const [{ data: periods, error: periodError }, { data: subjects, error: subjectError }] = await Promise.all([
      periodIds.length ? supabase.from("timetable_periods").select("id,period_number,name,start_time,end_time").in("id", periodIds) : Promise.resolve({ data: [], error: null }),
      !options.subjectNamesViaStudentRpc && !options.subjectNamesViaParentRpc && subjectIds.length ? supabase.from("subjects").select("id,name").in("id", subjectIds) : Promise.resolve({ data: [], error: null }),
    ]);
    if (periodError || subjectError) return { data: null, error: periodError?.message ?? subjectError?.message ?? "Unable to load academic details." };
    const periodMap = new Map((periods ?? []).map((item) => [item.id, item]));
    const subjectNameMap = options.subjectNamesViaStudentRpc || options.subjectNamesViaParentRpc ? portalSubjectNameMap : new Map((subjects ?? []).map((item) => [item.id, item.name]));
    const teachers = new Map((teacherNamesResult.data ?? []).map((item) => [item.id, `${item.first_name} ${item.last_name ?? ""}`.trim()]));
    timetable = entries.flatMap((item) => {
      const period = periodMap.get(item.period_id);
      if (!period) return [];
      return [{ id: item.id, day_of_week: item.day_of_week, period_number: period.period_number, period_name: period.name, start_time: period.start_time, end_time: period.end_time, subject_name: subjectNameMap.get(item.subject_id) ?? "Subject", teacher_name: teachers.get(item.teacher_id) ?? "Teacher" }];
    }).sort((a, b) => a.day_of_week - b.day_of_week || a.period_number - b.period_number);
    homework = work.map((item) => ({ id: item.id, title: item.title, description: item.description, subject_name: subjectNameMap.get(item.subject_id) ?? "Subject", teacher_name: teachers.get(item.teacher_id) ?? "Teacher", assigned_date: item.assigned_date, due_date: item.due_date }));
  }

  let examinations: PortalExamination[] = [];
  if (enrollments.length) {
    const [examResult] = await Promise.all([
      supabase.from("examinations").select("id,academic_year_id,class_id,name,exam_type,start_date,end_date,status,results_published_at")
        .in("academic_year_id", yearIds).in("class_id", classIds).not("results_published_at", "is", null).order("start_date", { ascending: false }),
    ]);
    if (examResult.error) return { data: null, error: examResult.error.message };
    const examRows = examResult.data ?? [];
    const examIds = examRows.map((item) => item.id);
    if (examIds.length) {
      const { data: configs, error: configError } = await supabase.from("examination_subjects")
        .select("id,examination_id,subject_id,section_id,maximum_marks,passing_marks,allow_negative_marks").in("examination_id", examIds);
      if (configError) return { data: null, error: configError.message };
      const configRows = configs ?? [];
      const configIds = configRows.map((item) => item.id);
      const subjectIds = [...new Set(configRows.map((item) => item.subject_id))];
      const [{ data: marks, error: marksError }, { data: subjects, error: subjectError }] = await Promise.all([
        options.examMarksViaParentRpc
          ? supabase.rpc("parent_portal_exam_marks", { p_student_id: studentId })
          : options.examMarksViaStudentRpc
          ? supabase.rpc("student_portal_exam_marks")
          : configIds.length && enrollmentIds.length
            ? supabase.from("exam_marks").select("examination_subject_id,enrollment_id,marks_obtained,is_absent").in("examination_subject_id", configIds).in("enrollment_id", enrollmentIds)
            : Promise.resolve({ data: [], error: null }),
        !options.subjectNamesViaStudentRpc && !options.subjectNamesViaParentRpc && subjectIds.length ? supabase.from("subjects").select("id,name").in("id", subjectIds) : Promise.resolve({ data: [], error: null }),
      ]);
      if (marksError || subjectError) return { data: null, error: marksError?.message ?? subjectError?.message ?? "Unable to load examination results." };
      const subjectMap = options.subjectNamesViaStudentRpc || options.subjectNamesViaParentRpc ? portalSubjectNameMap : new Map((subjects ?? []).map((item) => [item.id, item.name]));
      const markRows = (marks ?? []) as PortalExamMark[];
      const markMap = new Map<string, PortalExamMark>(markRows.map((item) => [`${item.examination_subject_id}:${item.enrollment_id}`, item]));
      examinations = examRows.flatMap((exam) => {
        const enrollment = enrollments.find((item) => item.academic_year_id === exam.academic_year_id && item.class_id === exam.class_id);
        if (!enrollment) return [];
        const inputs: SubjectMarkInput[] = configRows.filter((item) => item.examination_id === exam.id && (item.section_id === null || item.section_id === enrollment.section_id)).map((config) => {
          const mark = markMap.get(`${config.id}:${enrollment.id}`);
          return { subjectId: config.id, subjectName: subjectMap.get(config.subject_id) ?? "Subject", maximumMarks: Number(config.maximum_marks), passingMarks: Number(config.passing_marks), marksObtained: mark?.marks_obtained === null || mark?.marks_obtained === undefined ? null : Number(mark.marks_obtained), isAbsent: mark?.is_absent ?? false, allowNegativeMarks: config.allow_negative_marks };
        });
        return inputs.length ? [{ id: exam.id, name: exam.name, exam_type: exam.exam_type, start_date: exam.start_date, end_date: exam.end_date, status: exam.status, results_published_at: exam.results_published_at, class_name: enrollment.class_name, year_name: enrollment.year_name, result: calculateExamResult(inputs) }] : [];
      });
    }
  }

  let fees: PortalFee[] = [];
  let payments: PortalPayment[] = [];
  if (enrollmentIds.length) {
    const [{ data: feeRows, error: feeError }, { data: paymentRows, error: paymentError }] = await Promise.all([
      supabase.rpc("student_portal_fee_balances", { p_student_id: studentId }),
      supabase.rpc("student_portal_fee_payments", { p_student_id: studentId }),
    ]);
    if (feeError || paymentError) return { data: null, error: feeError?.message ?? paymentError?.message ?? "Unable to load fee information." };
    fees = ((feeRows ?? []) as PortalFee[]).map((item) => ({ ...item, total_discount: Number(item.total_discount), total_payable: Number(item.total_payable), total_paid: Number(item.total_paid), outstanding: Number(item.outstanding) }));
    payments = ((paymentRows ?? []) as PortalPayment[]).map((item) => ({ ...item, amount: Number(item.amount) }));
  }

  return {
    data: { student, enrollments, currentEnrollment, attendance, months: [...monthMap.values()].sort((a, b) => b.month.localeCompare(a.month)), attendanceSummary, timetable, homework, examinations, fees, payments },
    error: null,
  };
}
