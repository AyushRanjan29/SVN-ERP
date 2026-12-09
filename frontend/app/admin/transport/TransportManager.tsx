"use client";

import { useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { assignStudentTransportFee, deleteTransportRoute, saveTransportRoute, setStudentTransportRoute } from "@/app/transport/actions";

type Route = { id: number; route_number: string; driver_name: string; driver_phone: string; transport_fee: number; is_active: boolean };
type Student = { id: number; admission_number: string; name: string };
type Assignment = { id: number; student_id: number; route_id: number; fee_assignment_id: number | null };
const inputClass = "mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm";

export default function TransportManager({ routes, students, assignments }: { routes: Route[]; students: Student[]; assignments: Assignment[] }) {
  const router = useRouter();
  const [editing, setEditing] = useState<Route | null>(null);
  const [query, setQuery] = useState("");
  const [studentId, setStudentId] = useState("");
  const [routeId, setRouteId] = useState("");
  const [routeChoices, setRouteChoices] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const studentMap = useMemo(() => new Map(students.map((student) => [student.id, student])), [students]);
  const routeMap = useMemo(() => new Map(routes.map((route) => [route.id, route])), [routes]);
  const filteredRoutes = routes.filter((route) => `${route.route_number} ${route.driver_name} ${route.driver_phone}`.toLowerCase().includes(query.trim().toLowerCase()));

  async function saveRoute(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(""); setSuccess("");
    const form = new FormData(event.currentTarget);
    const result = await saveTransportRoute({ id: editing?.id ?? null, routeNumber: String(form.get("route_number") ?? ""), driverName: String(form.get("driver_name") ?? ""), driverPhone: String(form.get("driver_phone") ?? ""), transportFee: Number(form.get("transport_fee")), isActive: form.get("is_active") === "on" });
    setBusy(false);
    if (!result.ok) { setError(result.error); return; }
    setSuccess(editing ? "Route updated." : "Route created."); setEditing(null); router.refresh();
  }

  async function assign(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const student = Number(studentId); const route = Number(routeId);
    if (!Number.isSafeInteger(student) || student <= 0 || !Number.isSafeInteger(route) || route <= 0) { setError("Choose a student and an active route."); return; }
    const current = assignments.find((item) => item.student_id === student);
    if (current && !window.confirm("Change this student’s transport route? Any active transport fee assignment will be safely cancelled first; unreversed payments must be reversed before changing routes.")) return;
    if (!current && !window.confirm("Assign this student to the selected route? No fee will be charged automatically.")) return;
    setBusy(true); setError(""); setSuccess("");
    const result = await setStudentTransportRoute(student, route);
    setBusy(false); if (!result.ok) { setError(result.error); return; }
    setSuccess("Transport assignment saved."); router.refresh();
  }

  async function removeAssignment(assignment: Assignment) {
    const student = studentMap.get(assignment.student_id);
    if (!window.confirm(`Remove the transport route for ${student?.name ?? "this student"}? Any active transport fee assignment will be safely cancelled first.`)) return;
    setBusy(true); setError(""); setSuccess("");
    const result = await setStudentTransportRoute(assignment.student_id, null);
    setBusy(false); if (!result.ok) { setError(result.error); return; }
    setSuccess("Transport assignment removed."); router.refresh();
  }

  async function addFee(assignment: Assignment) {
    if (!window.confirm("Add the current route fee to this student’s active enrollment using the existing Fees module? No payment will be collected.")) return;
    setBusy(true); setError(""); setSuccess("");
    const result = await assignStudentTransportFee(assignment.id);
    setBusy(false); if (!result.ok) { setError(result.error); return; }
    setSuccess("Transport fee added to the existing fee assignment workflow."); router.refresh();
  }

  async function removeRoute(route: Route) {
    if (!window.confirm(`Delete route ${route.route_number}? Routes with assignment or fee history must be marked inactive instead.`)) return;
    setBusy(true); setError(""); setSuccess(""); const result = await deleteTransportRoute(route.id); setBusy(false);
    if (!result.ok) setError(result.error); else { setSuccess("Route deleted."); router.refresh(); }
  }

  return <div className="space-y-6">
    <form key={editing?.id ?? "new-route"} onSubmit={(event) => void saveRoute(event)} className="grid gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:grid-cols-2 lg:grid-cols-3">
      <div className="sm:col-span-2 lg:col-span-3"><h2 className="text-lg font-semibold">{editing ? "Edit route" : "Create route"}</h2><p className="mt-1 text-sm text-slate-600">Deleting routes with assignment or fee history is blocked; mark those routes inactive.</p></div>
      <label className="text-sm">Route Number<input required maxLength={30} name="route_number" defaultValue={editing?.route_number ?? ""} className={inputClass} /></label>
      <label className="text-sm">Driver Name<input required maxLength={120} name="driver_name" defaultValue={editing?.driver_name ?? ""} className={inputClass} /></label>
      <label className="text-sm">Driver Phone (10-digit Indian mobile)<input required inputMode="numeric" pattern="[6-9][0-9]{9}" maxLength={10} name="driver_phone" defaultValue={editing?.driver_phone ?? ""} className={inputClass} /></label>
      <label className="text-sm">Transport Fee (₹)<input required type="number" min="0" step="0.01" name="transport_fee" defaultValue={editing?.transport_fee ?? "0"} className={inputClass} /></label>
      <label className="flex items-center gap-2 self-end pb-2 text-sm"><input type="checkbox" name="is_active" defaultChecked={editing?.is_active ?? true} />Active route</label>
      <div className="flex items-end gap-2"><button disabled={busy} className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{busy ? "Saving…" : editing ? "Save route" : "Create route"}</button>{editing && <button type="button" onClick={() => setEditing(null)} className="rounded-lg border px-4 py-2 text-sm">Cancel</button>}</div>
    </form>

    <form onSubmit={(event) => void assign(event)} className="grid gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:grid-cols-[1fr_1fr_auto]"><div className="sm:col-span-3"><h2 className="text-lg font-semibold">Assign a student to a route</h2><p className="mt-1 text-sm text-slate-600">Changing an assignment keeps its history and safely ends future fees linked to the previous route.</p></div><label className="text-sm">Student<select required value={studentId} onChange={(event) => setStudentId(event.target.value)} className={inputClass}><option value="">Select student</option>{students.map((student) => <option key={student.id} value={student.id}>{student.name} · {student.admission_number}</option>)}</select></label><label className="text-sm">Active route<select required value={routeId} onChange={(event) => setRouteId(event.target.value)} className={inputClass}><option value="">Select route</option>{routes.filter((route) => route.is_active).map((route) => <option key={route.id} value={route.id}>{route.route_number} · ₹{Number(route.transport_fee).toFixed(2)}</option>)}</select></label><button disabled={busy || !students.length || !routes.some((route) => route.is_active)} className="self-end rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">Save assignment</button></form>

    {(error || success) && <p role={error ? "alert" : "status"} className={`rounded-lg p-3 text-sm ${error ? "bg-rose-50 text-rose-700" : "bg-emerald-50 text-emerald-700"}`}>{error || success}</p>}

    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"><div className="flex flex-wrap items-center justify-between gap-3 border-b p-5"><h2 className="font-semibold">Transport Routes · {routes.length}</h2><input type="search" aria-label="Search routes" placeholder="Search route or driver" value={query} onChange={(event) => setQuery(event.target.value)} className="rounded-lg border px-3 py-2 text-sm" /></div><div className="overflow-x-auto"><table className="w-full min-w-[850px] text-left text-sm"><thead className="bg-slate-50 text-slate-600"><tr><th className="p-3">Route Number</th><th className="p-3">Driver</th><th className="p-3">Driver Phone</th><th className="p-3">Transport Fee</th><th className="p-3">Assigned Students</th><th className="p-3">Status</th><th className="p-3">Actions</th></tr></thead><tbody className="divide-y">{filteredRoutes.map((route) => <tr key={route.id}><td className="p-3 font-medium">{route.route_number}</td><td className="p-3">{route.driver_name}</td><td className="p-3">{route.driver_phone}</td><td className="p-3">₹{Number(route.transport_fee).toFixed(2)}</td><td className="p-3">{assignments.filter((assignment) => assignment.route_id === route.id).length}</td><td className="p-3">{route.is_active ? "Active" : "Inactive"}</td><td className="p-3"><div className="flex gap-3"><button type="button" disabled={busy} onClick={() => setEditing(route)} className="text-indigo-700 hover:underline">Edit</button><button type="button" disabled={busy} onClick={() => void removeRoute(route)} className="text-rose-700 hover:underline">Delete</button></div></td></tr>)}</tbody></table>{!routes.length && <p className="p-8 text-center text-sm text-slate-500">No transport routes have been created.</p>}</div></section>

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"><div className="border-b p-5"><h2 className="font-semibold">Current Student Assignments · {assignments.length}</h2></div><div className="overflow-x-auto"><table className="w-full min-w-[850px] text-left text-sm"><thead className="bg-slate-50 text-slate-600"><tr><th className="p-3">Student</th><th className="p-3">Admission Number</th><th className="p-3">Route</th><th className="p-3">Transport Fee</th><th className="p-3">Fee Assignment</th><th className="p-3">Actions</th></tr></thead><tbody className="divide-y">{assignments.map((assignment) => { const student = studentMap.get(assignment.student_id); const route = routeMap.get(assignment.route_id); return <tr key={assignment.id}><td className="p-3 font-medium">{student?.name ?? "Student"}</td><td className="p-3">{student?.admission_number ?? "—"}</td><td className="p-3">{route?.route_number ?? "Inactive route"}</td><td className="p-3">{route ? `₹${Number(route.transport_fee).toFixed(2)}` : "—"}</td><td className="p-3">{assignment.fee_assignment_id ? "Added to Fees" : "Not added"}</td><td className="p-3"><div className="flex flex-wrap items-center gap-2"><select aria-label={`Change route for ${student?.name ?? "student"}`} value={routeChoices[assignment.student_id] ?? ""} onChange={(event) => setRouteChoices((current) => ({ ...current, [assignment.student_id]: event.target.value }))} className="rounded-lg border px-2 py-1.5"><option value="">Change route…</option>{routes.filter((item) => item.is_active).map((item) => <option key={item.id} value={item.id}>{item.route_number}</option>)}</select><button type="button" disabled={busy || !routeChoices[assignment.student_id]} onClick={async () => { const chosen = Number(routeChoices[assignment.student_id]); if (!window.confirm("Change this route? Existing fee handling and historical payment protection will be applied.")) return; setBusy(true); setError(""); const result = await setStudentTransportRoute(assignment.student_id, chosen); setBusy(false); if (!result.ok) setError(result.error); else { setSuccess("Transport route changed."); router.refresh(); } }} className="text-indigo-700 hover:underline">Save</button>{!assignment.fee_assignment_id && route && Number(route.transport_fee) > 0 && <button type="button" disabled={busy} onClick={() => void addFee(assignment)} className="text-indigo-700 hover:underline">Add transport fee</button>}<button type="button" disabled={busy} onClick={() => void removeAssignment(assignment)} className="text-rose-700 hover:underline">Remove</button></div></td></tr>; })}</tbody></table>{!assignments.length && <p className="p-8 text-center text-sm text-slate-500">No students are assigned to transport.</p>}</div></section>
  </div>;
}
