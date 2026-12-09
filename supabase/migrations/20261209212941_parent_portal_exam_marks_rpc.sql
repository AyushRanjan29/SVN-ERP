CREATE FUNCTION public.parent_portal_exam_marks(p_student_id bigint)
RETURNS TABLE (
  examination_subject_id bigint,
  enrollment_id bigint,
  marks_obtained numeric,
  is_absent boolean
)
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
  SELECT em.examination_subject_id, em.enrollment_id, em.marks_obtained, em.is_absent
  FROM public.enrollments e
  JOIN public.examinations x
    ON x.academic_year_id = e.academic_year_id
   AND x.class_id = e.class_id
   AND x.results_published_at IS NOT NULL
  JOIN public.examination_subjects es
    ON es.examination_id = x.id
   AND (es.section_id IS NULL OR es.section_id = e.section_id)
  JOIN public.exam_marks em
    ON em.examination_subject_id = es.id
   AND em.enrollment_id = e.id
  WHERE e.student_id = p_student_id
    AND e.status = 'active';
END
$function$;

ALTER FUNCTION public.parent_portal_exam_marks(bigint) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.parent_portal_exam_marks(bigint) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.parent_portal_exam_marks(bigint) TO authenticated;
