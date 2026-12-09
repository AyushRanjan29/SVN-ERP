"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth/requireRole";
import { createClient } from "@/lib/supabase/server";

type Audience = "all" | "students" | "parents" | "teachers";
type NoticeInput = { id: number | null; title: string; description: string; publicationDate: string; audience: Audience; isPublished: boolean };

export async function saveNotice(input: NoticeInput): Promise<{ ok: true } | { ok: false; error: string }> {
  await requireRole(["admin"]);
  if (!input || (input.id !== null && (!Number.isSafeInteger(input.id) || input.id <= 0))) return { ok: false, error: "Invalid notice." };
  const title = input.title.trim(); const description = input.description.trim();
  if (!title || title.length > 160 || !description || description.length > 10000) return { ok: false, error: "Enter a title (1–160 characters) and description (1–10,000 characters)." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.publicationDate) || Number.isNaN(Date.parse(`${input.publicationDate}T00:00:00Z`)) || new Date(`${input.publicationDate}T00:00:00Z`).toISOString().slice(0, 10) !== input.publicationDate) return { ok: false, error: "Choose a valid publication date." };
  if (!["all", "students", "parents", "teachers"].includes(input.audience) || typeof input.isPublished !== "boolean") return { ok: false, error: "Choose a valid audience and publication status." };

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Your session has expired. Sign in again." };
  const payload = { title, description, publication_date: input.publicationDate, audience: input.audience, is_published: input.isPublished };
  const result = input.id === null
    ? await supabase.from("notices").insert({ ...payload, created_by: user.id })
    : await supabase.from("notices").update(payload).eq("id", input.id);
  if (result.error) return { ok: false, error: "Unable to save this notice." };
  revalidatePath("/admin/notices"); revalidatePath("/student"); revalidatePath("/parent"); revalidatePath("/teacher");
  return { ok: true };
}

export async function deleteNotice(id: number): Promise<{ ok: true } | { ok: false; error: string }> {
  await requireRole(["admin"]);
  if (!Number.isSafeInteger(id) || id <= 0) return { ok: false, error: "Invalid notice." };
  const supabase = await createClient();
  const { error } = await supabase.from("notices").delete().eq("id", id);
  if (error) return { ok: false, error: "Unable to delete this notice." };
  revalidatePath("/admin/notices"); revalidatePath("/student"); revalidatePath("/parent"); revalidatePath("/teacher");
  return { ok: true };
}
