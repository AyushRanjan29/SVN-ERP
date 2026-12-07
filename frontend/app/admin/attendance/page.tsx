import AttendancePageContent from "@/app/attendance/page-content";
import AttendanceDashboard from "./AttendanceDashboard";
import { requireRole } from "@/lib/auth/requireRole";

export default async function AdminAttendancePage() {
  await requireRole(["admin"]);
  return <><div className="bg-slate-50 px-4 pt-7 sm:px-6 lg:px-8"><div className="mx-auto max-w-6xl"><AttendanceDashboard /></div></div><AttendancePageContent role="admin" /></>;
}
