CREATE FUNCTION public.parent_portal_subject_names(p_student_id bigint)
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
      AND p.role::text = 'parent'
  ) THEN
    RAISE EXCEPTION 'Parent portal access required' USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.student_account_links l
    WHERE l.profile_id = v_profile_id
      AND l.student_id = p_student_id
      AND l.account_type = 'parent'
  ) THEN
    RAISE EXCEPTION 'Linked child account required' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT DISTINCT s.id, s.name
  FROM public.subjects s
  WHERE EXISTS (
    SELECT 1
    FROM public.enrollments e
    JOIN public.academic_years ay
      ON ay.id = e.academic_year_id
     AND ay.is_active
    JOIN public.timetable_entries te
      ON te.academic_year_id = e.academic_year_id
     AND te.class_id = e.class_id
     AND te.section_id = e.section_id
     AND te.subject_id = s.id
    WHERE e.student_id = p_student_id
      AND e.status = 'active'
  ) OR EXISTS (
    SELECT 1
    FROM public.enrollments e
    JOIN public.academic_years ay
      ON ay.id = e.academic_year_id
     AND ay.is_active
    JOIN public.homework_assignments h
      ON h.academic_year_id = e.academic_year_id
     AND h.class_id = e.class_id
     AND h.section_id = e.section_id
     AND h.subject_id = s.id
    WHERE e.student_id = p_student_id
      AND e.status = 'active'
  ) OR EXISTS (
    SELECT 1
    FROM public.enrollments e
    JOIN public.examinations x
      ON x.academic_year_id = e.academic_year_id
     AND x.class_id = e.class_id
     AND x.results_published_at IS NOT NULL
    JOIN public.examination_subjects es
      ON es.examination_id = x.id
     AND es.subject_id = s.id
     AND (es.section_id IS NULL OR es.section_id = e.section_id)
    WHERE e.student_id = p_student_id
  );
END
$function$;

ALTER FUNCTION public.parent_portal_subject_names(bigint) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.parent_portal_subject_names(bigint) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.parent_portal_subject_names(bigint) TO authenticated;
