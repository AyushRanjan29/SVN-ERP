import Link from "next/link";
import { requireRole } from "@/lib/auth/requireRole";
import LogoutButton from "@/components/LogoutButton";

export default async function AdminDashboard() {
  await requireRole(["admin"]);

  return (
    <main className="min-h-screen bg-gray-100 px-6 py-10">
      <div className="mx-auto max-w-5xl">
        <header className="flex items-center justify-between rounded-2xl bg-white p-6 shadow-sm">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">
              Admin Dashboard
            </h1>
            <p className="mt-2 text-gray-600">
              Welcome to the SVN ERP Admin Dashboard
            </p>
          </div>
          <LogoutButton />
        </header>

        <div className="mt-8 space-y-8">
          <section aria-labelledby="student-management-heading">
            <h2 id="student-management-heading" className="mb-4 text-sm font-semibold uppercase tracking-wide text-gray-500">Student Management</h2>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              <DashboardCard href="/admin/students" title="Students" description="View, search, and manage student profiles and enrollment details." action="Open students" />
              <DashboardCard href="/admin/students/new" title="Register Student" description="Add a student and assign an academic year, class, and section." action="Register student" />
            </div>
          </section>

          <section aria-labelledby="staff-academics-heading">
            <h2 id="staff-academics-heading" className="mb-4 text-sm font-semibold uppercase tracking-wide text-gray-500">Staff &amp; Academics</h2>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              <DashboardCard href="/admin/teachers" title="Teachers" description="View teacher profiles and manage teacher accounts." action="Manage teachers" />
              <DashboardCard href="/admin/classes" title="Classes & Sections" description="Browse classes, their sections, and assigned curriculum." action="Manage classes" />
              <DashboardCard href="/admin/teacher-assignments" title="Teacher Assignments" description="Assign teachers to subjects, classes, sections, and academic years." action="Manage assignments" />
              <DashboardCard href="/admin/account-links" title="Account Links" description="Link Student and Parent records with their respective Supabase Auth user accounts using User UUIDs." action="Manage account links" />
              <DashboardCard href="/admin/timetable" title="Timetable" description="Build weekly class schedules, configure periods, and resolve scheduling conflicts." action="Manage timetable" />
            </div>
          </section>

          <section aria-labelledby="school-operations-heading">
            <h2 id="school-operations-heading" className="mb-4 text-sm font-semibold uppercase tracking-wide text-gray-500">School Operations</h2>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              <DashboardCard href="/admin/attendance" title="Attendance" description="Take the daily register and review attendance reports." action="Open attendance" />
              <DashboardCard href="/admin/homework" title="Homework" description="Review, filter, edit, and remove homework created by teachers." action="Manage homework" />
              <DashboardCard href="/admin/examinations" title="Examinations" description="Schedule exams, configure subjects, enter marks, and review results." action="Manage examinations" />
              <DashboardCard href="/admin/fees" title="Fees" description="Manage fee structures, student assignments, payments, balances, and reports." action="Manage fees" />
              <DashboardCard href="/admin/transport" title="Transport" description="Manage transport routes, drivers, student assignments, and optional route fees." action="Manage transport" />
              <DashboardCard href="/admin/notices" title="Notices & Announcements" description="Create and publish school notices for students, parents, teachers, or everyone." action="Manage notices" />
            </div>
          </section>
        </div>
      </div>
    </main>
  );
}

function DashboardCard({ href, title, description, action }: { href: string; title: string; description: string; action: string }) {
  return (
    <Link href={href} className="group flex min-h-40 flex-col rounded-2xl border border-gray-200 bg-white p-5 shadow-sm transition hover:border-indigo-200 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2">
      <h3 className="text-lg font-semibold text-gray-900">{title}</h3>
      <p className="mt-2 flex-1 text-sm leading-6 text-gray-600">{description}</p>
      <span className="mt-4 text-sm font-semibold text-indigo-600 group-hover:text-indigo-700">{action} <span aria-hidden="true">→</span></span>
    </Link>
  );
}
