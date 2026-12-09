"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth/requireRole";
import { createClient } from "@/lib/supabase/server";

type Result = { ok: true } | { ok: false; error: string };

function validateRoute(input: { routeNumber: string; driverName: string; driverPhone: string; transportFee: number }) {
  if (typeof input.routeNumber !== "string" || typeof input.driverName !== "string" || typeof input.driverPhone !== "string") throw new Error("Enter valid route and driver details.");
  const routeNumber = input.routeNumber.trim();
  const driverName = input.driverName.trim();
  if (!routeNumber || routeNumber.length > 30) throw new Error("Route number must contain 1 to 30 characters.");
  if (!driverName || driverName.length > 120) throw new Error("Driver name must contain 1 to 120 characters.");
  if (!/^[6-9]\d{9}$/.test(input.driverPhone)) throw new Error("Enter a valid 10-digit Indian mobile number.");
  if (!Number.isFinite(input.transportFee) || input.transportFee < 0 || Math.abs(Math.round(input.transportFee * 100) - input.transportFee * 100) > 1e-7) throw new Error("Transport fee must be non-negative with at most two decimal places.");
  return { route_number: routeNumber, driver_name: driverName, driver_phone: input.driverPhone, transport_fee: input.transportFee };
}

export async function saveTransportRoute(input: { id: number | null; routeNumber: string; driverName: string; driverPhone: string; transportFee: number; isActive: boolean }): Promise<Result> {
  await requireRole(["admin"]);
  if (!input || typeof input !== "object") return { ok: false, error: "Enter valid route details." };
  if (input.id !== null && (!Number.isSafeInteger(input.id) || input.id <= 0)) return { ok: false, error: "Choose a valid route." };
  if (typeof input.isActive !== "boolean") return { ok: false, error: "Choose a valid route status." };
  let payload;
  try { payload = validateRoute(input); } catch (error) { return { ok: false, error: error instanceof Error ? error.message : "Invalid route details." }; }
  const supabase = await createClient();
  const query = input.id === null
    ? supabase.from("transport_routes").insert({ ...payload, is_active: input.isActive })
    : supabase.from("transport_routes").update({ ...payload, is_active: input.isActive }).eq("id", input.id);
  const { error } = await query;
  if (error) {
    if (error.code === "23505") return { ok: false, error: "That route number is already in use." };
    return { ok: false, error: "Unable to save this route. Check the route details and try again." };
  }
  revalidatePath("/admin/transport");
  return { ok: true };
}

export async function deleteTransportRoute(routeId: number): Promise<Result> {
  await requireRole(["admin"]);
  if (!Number.isSafeInteger(routeId) || routeId <= 0) return { ok: false, error: "Choose a valid route." };
  const supabase = await createClient();
  const { error } = await supabase.from("transport_routes").delete().eq("id", routeId);
  if (error?.code === "23503") return { ok: false, error: "This route has assignment or fee history. Mark it inactive instead." };
  if (error) return { ok: false, error: "Unable to delete this route." };
  revalidatePath("/admin/transport");
  return { ok: true };
}

export async function setStudentTransportRoute(studentId: number, routeId: number | null): Promise<Result> {
  await requireRole(["admin"]);
  if (!Number.isSafeInteger(studentId) || studentId <= 0 || (routeId !== null && (!Number.isSafeInteger(routeId) || routeId <= 0))) return { ok: false, error: "Choose a valid student and route." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_student_transport_route", { p_student_id: studentId, p_route_id: routeId });
  if (error) return { ok: false, error: error.message.includes("Reverse received payments") ? "Reverse recorded payments before changing or removing this route assignment. Historical payment records are preserved." : error.message };
  revalidatePath("/admin/transport"); revalidatePath("/student"); revalidatePath("/parent");
  return { ok: true };
}

export async function assignStudentTransportFee(transportAssignmentId: number): Promise<Result> {
  await requireRole(["admin"]);
  if (!Number.isSafeInteger(transportAssignmentId) || transportAssignmentId <= 0) return { ok: false, error: "Choose a valid transport assignment." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("assign_student_transport_fee", { p_transport_assignment_id: transportAssignmentId });
  if (error) return { ok: false, error: error.message };
  revalidatePath("/admin/transport"); revalidatePath("/admin/fees"); revalidatePath("/admin/fees/assignments"); revalidatePath("/admin/fees/pending"); revalidatePath("/student"); revalidatePath("/parent");
  return { ok: true };
}
