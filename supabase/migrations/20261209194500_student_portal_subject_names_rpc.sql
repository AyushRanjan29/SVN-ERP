CREATE OR REPLACE FUNCTION public.student_portal_subject_names()
RETURNS TABLE (id bigint, name text)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_profile_id uuid := auth.uid();
BEGIN
  IF v_profile_id IS NULL OR NOT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = v_profile_id
      AND p.role::text = 'student'
  ) THEN
    RAISE EXCEPTION 'Student portal access required' USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.student_account_links l
    WHERE l.profile_id = v_profile_id
      AND l.account_type = 'student'
  ) THEN
    RAISE EXCEPTION 'Linked student account required' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT DISTINCT s.id, s.name
  FROM public.subjects s
  WHERE EXISTS (
    SELECT 1
    FROM public.student_account_links l
    JOIN public.enrollments e ON e.student_id = l.student_id
    WHERE l.profile_id = v_profile_id
      AND l.account_type = 'student'
      AND (
        EXISTS (
          SELECT 1
          FROM public.timetable_entries te
          WHERE te.subject_id = s.id
            AND te.academic_year_id = e.academic_year_id
            AND te.class_id = e.class_id
            AND te.section_id = e.section_id
        )
        OR EXISTS (
          SELECT 1
          FROM public.homework_assignments h
          WHERE h.subject_id = s.id
            AND h.academic_year_id = e.academic_year_id
            AND h.class_id = e.class_id
            AND h.section_id = e.section_id
        )
        OR EXISTS (
          SELECT 1
          FROM public.examinations x
          JOIN public.examination_subjects xs ON xs.examination_id = x.id
          WHERE xs.subject_id = s.id
            AND x.academic_year_id = e.academic_year_id
            AND x.class_id = e.class_id
            AND (xs.section_id IS NULL OR xs.section_id = e.section_id)
        )
      )
  );
END
$function$;

ALTER FUNCTION public.student_portal_subject_names() OWNER TO postgres;
REVOKE ALL ON FUNCTION public.student_portal_subject_names() FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.student_portal_subject_names() TO authenticated;
