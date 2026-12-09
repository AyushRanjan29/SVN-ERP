CREATE SCHEMA private AUTHORIZATION postgres;
REVOKE ALL ON SCHEMA private FROM PUBLIC, anon, service_role;
GRANT USAGE ON SCHEMA private TO authenticated;

CREATE FUNCTION private.phase10_subject_scope_allows(p_subject_id bigint)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_profile_id uuid := auth.uid();
  v_role text;
BEGIN
  IF v_profile_id IS NULL THEN
    RETURN false;
  END IF;

  SELECT p.role::text
    INTO v_role
    FROM public.profiles p
   WHERE p.id = v_profile_id;

  IF v_role NOT IN ('student', 'parent') THEN
    RETURN false;
  END IF;

  IF NOT EXISTS (
    SELECT 1
      FROM public.student_account_links l
     WHERE l.profile_id = v_profile_id
       AND l.account_type = v_role
  ) THEN
    RETURN false;
  END IF;

  RETURN EXISTS (
    SELECT 1
      FROM public.student_account_links l
      JOIN public.enrollments e ON e.student_id = l.student_id
     WHERE l.profile_id = v_profile_id
       AND l.account_type = v_role
       AND (
         EXISTS (
           SELECT 1
             FROM public.timetable_entries te
            WHERE te.subject_id = p_subject_id
              AND te.class_id = e.class_id
              AND te.section_id = e.section_id
              AND te.academic_year_id = e.academic_year_id
         )
         OR EXISTS (
           SELECT 1
             FROM public.homework_assignments h
            WHERE h.subject_id = p_subject_id
              AND h.class_id = e.class_id
              AND h.section_id = e.section_id
              AND h.academic_year_id = e.academic_year_id
         )
         OR EXISTS (
           SELECT 1
             FROM public.examinations x
             JOIN public.examination_subjects xs ON xs.examination_id = x.id
            WHERE xs.subject_id = p_subject_id
              AND x.class_id = e.class_id
              AND x.academic_year_id = e.academic_year_id
              AND (xs.section_id IS NULL OR xs.section_id = e.section_id)
         )
       )
  );
END
$function$;

ALTER FUNCTION private.phase10_subject_scope_allows(bigint) OWNER TO postgres;
REVOKE ALL ON FUNCTION private.phase10_subject_scope_allows(bigint) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION private.phase10_subject_scope_allows(bigint) TO authenticated;

DROP POLICY phase10_portal_subjects_guard ON public.subjects;
CREATE POLICY phase10_portal_subjects_guard
ON public.subjects
AS RESTRICTIVE
FOR SELECT
TO authenticated
USING (
  CASE
    WHEN public.phase10_current_profile_role() = ANY (ARRAY['student'::text, 'parent'::text])
      THEN private.phase10_subject_scope_allows(id)
    WHEN public.phase10_current_profile_role() IS NULL
      THEN false
    ELSE true
  END
);

DROP POLICY phase10_portal_subjects_read ON public.subjects;
CREATE POLICY phase10_portal_subjects_read
ON public.subjects
AS PERMISSIVE
FOR SELECT
TO authenticated
USING (
  CASE
    WHEN public.phase10_current_profile_role() = ANY (ARRAY['student'::text, 'parent'::text])
      THEN private.phase10_subject_scope_allows(id)
    ELSE false
  END
);
