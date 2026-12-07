import Link from "next/link";
import { notFound } from "next/navigation";
import { requireRole } from "@/lib/auth/requireRole";
import { createClient } from "@/lib/supabase/server";

type Props = {
  params: Promise<{ id: string }>;
};

function formatDate(value: string | null) {
  if (!value) return "—";
  return value.slice(0, 10).split("-").reverse().join("/");
}

export default async function StudentDetailsPage({ params }: Props) {
  await requireRole(["admin"]);

  const { id } = await params;
  const studentId = Number(id);

  if (!Number.isSafeInteger(studentId) || studentId <= 0) {
    notFound();
  }

  const supabase = await createClient();

  const { data: student, error: studentError } = await supabase
    .from("students")
    .select(
      `id, admission_number, first_name, last_name, date_of_birth,
       gender, phone, address, guardian_name, guardian_phone,
       admission_date, created_at`,
    )
    .eq("id", studentId)
    .maybeSingle();

  if (studentError) {
    return (
      <main className="min-h-screen bg-gray-50 p-6">
        <div className="mx-auto max-w-5xl rounded-xl border border-red-200 bg-white p-6">
          <p className="text-red-600">
            Failed to load student: {studentError.message}
          </p>
        </div>
      </main>
    );
  }

  if (!student) notFound();

  const [
    { data: enrollments, error: enrollmentError },
    { data: classes, error: classesError },
    { data: sections, error: sectionsError },
    { data: academicYears, error: yearsError },
  ] = await Promise.all([
    supabase
      .from("enrollments")
      .select(
        "id, student_id, academic_year_id, class_id, section_id, roll_number, enrollment_date, status",
      )
      .eq("student_id", studentId)
      .order("enrollment_date", { ascending: false }),

    supabase.from("classes").select("id, name"),

    supabase.from("sections").select("id, name, class_id"),

    supabase.from("academic_years").select("id, name, is_active"),
  ]);

  type StudentAttendance = { id: number; enrollment_id: number; attendance_date: string; status: "present" | "absent" | "late" | "leave" | "half_day" };
  const attendanceRows: StudentAttendance[] = [];
  let attendanceError: string | null = null;
  if (!enrollmentError && enrollments?.length) {
    const enrollmentIds = enrollments.map((item) => item.id);
    attendanceBatches: for (let index = 0; index < enrollmentIds.length; index += 100) {
      const batchIds = enrollmentIds.slice(index, index + 100);
      for (let from = 0; ; from += 500) {
        const { data, error } = await supabase.from("attendance_records").select("id, enrollment_id, attendance_date, status")
          .in("enrollment_id", batchIds).order("attendance_date", { ascending: false }).range(from, from + 499);
        if (error) { attendanceError = error.message; break attendanceBatches; }
        const batch = (data ?? []) as StudentAttendance[];
        attendanceRows.push(...batch);
        if (batch.length < 500) break;
      }
    }
  }
  const attendanceCounts = { present: 0, absent: 0, late: 0, leave: 0, half_day: 0 };
  for (const record of attendanceRows) attendanceCounts[record.status] += 1;
  const attendancePercent = attendanceRows.length ? Math.round(((attendanceCounts.present + attendanceCounts.late) / attendanceRows.length) * 100) : 0;
  const attendanceEnrollmentMap = new Map((enrollments ?? []).map((item) => [item.id, item]));

  const enrollmentDataError =
    enrollmentError || classesError || sectionsError || yearsError;

  const classMap = new Map((classes ?? []).map((item) => [item.id, item.name]));

  const sectionMap = new Map(
    (sections ?? []).map((item) => [item.id, item.name]),
  );

  const yearMap = new Map(
    (academicYears ?? []).map((item) => [item.id, item.name]),
  );

  return (
    <main className="min-h-screen bg-gray-50 p-6">
      <div className="mx-auto max-w-5xl">
        {/* Header */}
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <Link
              href="/admin/students"
              className="mb-2 inline-block text-sm font-medium text-blue-600 hover:underline"
            >
              ← Back to Students
            </Link>
            <h1 className="text-2xl font-bold text-gray-900">
              Student Profile
            </h1>
            <p className="mt-1 text-sm text-gray-600">
              Admission No: {student.admission_number}
            </p>
          </div>

          <div className="flex items-center gap-3">
            <span className="rounded-full bg-blue-100 px-3 py-1.5 text-sm font-medium text-blue-700">
              Student
            </span>

            <Link
              href={`/admin/students/${student.id}/edit`}
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
            >
              Edit Student
            </Link>
          </div>
        </div>

        {/* Personal Information */}
        <section className="mb-6 overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
          <div className="border-b border-gray-200 px-6 py-4">
            <h2 className="font-semibold text-gray-800">
              Personal Information
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-x-8 gap-y-5 p-6 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <p className="text-xs font-medium uppercase text-gray-500">
                First Name
              </p>
              <p className="mt-1 font-medium text-gray-900">
                {student.first_name}
              </p>
            </div>

            <div>
              <p className="text-xs font-medium uppercase text-gray-500">
                Last Name
              </p>
              <p className="mt-1 font-medium text-gray-900">
                {student.last_name || "—"}
              </p>
            </div>

            <div>
              <p className="text-xs font-medium uppercase text-gray-500">
                Gender
              </p>
              <p className="mt-1 font-medium capitalize text-gray-900">
                {student.gender || "—"}
              </p>
            </div>

            <div>
              <p className="text-xs font-medium uppercase text-gray-500">
                Date of Birth
              </p>
              <p className="mt-1 font-medium text-gray-900">
                {formatDate(student.date_of_birth)}
              </p>
            </div>

            <div>
              <p className="text-xs font-medium uppercase text-gray-500">
                Phone
              </p>
              <p className="mt-1 font-medium text-gray-900">
                {student.phone || "—"}
              </p>
            </div>

            <div>
              <p className="text-xs font-medium uppercase text-gray-500">
                Admission Date
              </p>
              <p className="mt-1 font-medium text-gray-900">
                {formatDate(student.admission_date)}
              </p>
            </div>

            <div className="sm:col-span-2 lg:col-span-3">
              <p className="text-xs font-medium uppercase text-gray-500">
                Address
              </p>
              <p className="mt-1 whitespace-pre-wrap font-medium text-gray-900">
                {student.address || "—"}
              </p>
            </div>
          </div>
        </section>

        {/* Guardian Information */}
        <section className="mb-6 overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
          <div className="border-b border-gray-200 px-6 py-4">
            <h2 className="font-semibold text-gray-800">
              Guardian Information
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-5 p-6 sm:grid-cols-2">
            <div>
              <p className="text-xs font-medium uppercase text-gray-500">
                Guardian Name
              </p>
              <p className="mt-1 font-medium text-gray-900">
                {student.guardian_name || "—"}
              </p>
            </div>

            <div>
              <p className="text-xs font-medium uppercase text-gray-500">
                Guardian Phone
              </p>
              <p className="mt-1 font-medium text-gray-900">
                {student.guardian_phone || "—"}
              </p>
            </div>
          </div>
        </section>

        {/* Enrollment History */}
        <section className="mb-6 overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
          <div className="border-b border-gray-200 px-6 py-4">
            <h2 className="font-semibold text-gray-800">Enrollment History</h2>
          </div>

          {enrollmentDataError ? (
            <p className="p-6 text-sm text-red-600">
              Failed to load enrollment details: {enrollmentDataError.message}
            </p>
          ) : !enrollments || enrollments.length === 0 ? (
            <p className="p-6 text-sm text-gray-500">
              No enrollment records found.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-gray-100 text-xs uppercase text-gray-600">
                  <tr>
                    <th className="whitespace-nowrap px-5 py-3">
                      Academic Year
                    </th>
                    <th className="px-5 py-3">Class</th>
                    <th className="px-5 py-3">Section</th>
                    <th className="whitespace-nowrap px-5 py-3">Roll Number</th>
                    <th className="whitespace-nowrap px-5 py-3">
                      Enrollment Date
                    </th>
                    <th className="px-5 py-3">Status</th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-gray-100">
                  {enrollments.map((enrollment) => (
                    <tr key={enrollment.id} className="hover:bg-gray-50">
                      <td className="whitespace-nowrap px-5 py-4 text-gray-800">
                        {yearMap.get(enrollment.academic_year_id) ?? "—"}
                      </td>
                      <td className="px-5 py-4 text-gray-800">
                        {classMap.get(enrollment.class_id) ?? "—"}
                      </td>
                      <td className="px-5 py-4 text-gray-800">
                        {sectionMap.get(enrollment.section_id) ?? "—"}
                      </td>
                      <td className="px-5 py-4 text-gray-800">
                        {enrollment.roll_number ?? "—"}
                      </td>
                      <td className="whitespace-nowrap px-5 py-4 text-gray-600">
                        {formatDate(enrollment.enrollment_date)}
                      </td>
                      <td className="px-5 py-4">
                        <span className="rounded-full bg-green-100 px-2.5 py-1 text-xs font-medium capitalize text-green-700">
                          {enrollment.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Attendance summary and history */}
        <section className="mb-6 overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
          <div className="border-b border-gray-200 px-6 py-4"><h2 className="font-semibold text-gray-800">Attendance History</h2><p className="mt-1 text-xs text-gray-500">Rate = Present + Late divided by recorded attendance days. Absent, Leave, and Half Day count zero.</p></div>
          {enrollmentError ? <p className="p-6 text-sm text-red-600">Unable to load attendance history because enrollment data could not be loaded.</p> : attendanceError ? <p className="p-6 text-sm text-red-600">Unable to load attendance history: {attendanceError}</p> : <>
            <div className="grid grid-cols-2 gap-3 p-6 sm:grid-cols-3 lg:grid-cols-7"><div><p className="text-xs uppercase text-gray-500">Recorded days</p><p className="mt-1 text-xl font-bold">{attendanceRows.length}</p></div><div><p className="text-xs uppercase text-gray-500">Present</p><p className="mt-1 text-xl font-bold">{attendanceCounts.present}</p></div><div><p className="text-xs uppercase text-gray-500">Absent</p><p className="mt-1 text-xl font-bold">{attendanceCounts.absent}</p></div><div><p className="text-xs uppercase text-gray-500">Late</p><p className="mt-1 text-xl font-bold">{attendanceCounts.late}</p></div><div><p className="text-xs uppercase text-gray-500">Leave</p><p className="mt-1 text-xl font-bold">{attendanceCounts.leave}</p></div><div><p className="text-xs uppercase text-gray-500">Half Day</p><p className="mt-1 text-xl font-bold">{attendanceCounts.half_day}</p></div><div><p className="text-xs uppercase text-gray-500">Attendance rate</p><p className="mt-1 text-xl font-bold">{attendancePercent}%</p></div></div>
            {attendanceRows.length ? <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead className="bg-gray-100 text-xs uppercase text-gray-600"><tr><th className="px-5 py-3">Date</th><th className="px-5 py-3">Academic Year</th><th className="px-5 py-3">Class / Section</th><th className="px-5 py-3">Roll</th><th className="px-5 py-3">Status</th></tr></thead><tbody className="divide-y divide-gray-100">{attendanceRows.map((record) => { const enrollment = attendanceEnrollmentMap.get(record.enrollment_id); return <tr key={record.id}><td className="whitespace-nowrap px-5 py-3">{formatDate(record.attendance_date)}</td><td className="px-5 py-3">{enrollment ? yearMap.get(enrollment.academic_year_id) ?? "—" : "—"}</td><td className="px-5 py-3">{enrollment ? `${classMap.get(enrollment.class_id) ?? "—"} / ${sectionMap.get(enrollment.section_id) ?? "—"}` : "—"}</td><td className="px-5 py-3">{enrollment?.roll_number ?? "—"}</td><td className="px-5 py-3 capitalize">{record.status.replace("_", " ")}</td></tr>; })}</tbody></table></div> : <p className="px-6 pb-6 text-sm text-gray-500">No attendance records are available for this student.</p>}
          </>}
        </section>

        <div>
          <Link
            href="/admin/students"
            className="text-sm font-medium text-blue-600 hover:underline"
          >
            ← Back to Student List
          </Link>
        </div>
      </div>
    </main>
  );
}
