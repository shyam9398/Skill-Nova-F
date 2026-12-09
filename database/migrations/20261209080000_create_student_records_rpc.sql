-- 20261209080000_create_student_records_rpc.sql
-- Atomic RPC for finalizing student records after Auth user creation (profiles, user_roles, students, course_enrollments).
-- Compatible with on_auth_user_created (handle_new_user) trigger: safely populates missing username/phone_number
-- and assigned_by on trigger-created rows, while strictly rejecting any pre-existing/conflicting account data.
-- Restricted exclusively to service_role.

CREATE OR REPLACE FUNCTION public.create_student_records(
    p_user_id UUID,
    p_email TEXT,
    p_full_name TEXT,
    p_username TEXT,
    p_phone_number TEXT DEFAULT NULL,
    p_college TEXT DEFAULT NULL,
    p_branch TEXT DEFAULT NULL,
    p_year_of_study TEXT DEFAULT NULL,
    p_assigned_by UUID DEFAULT NULL,
    p_course_ids UUID[] DEFAULT '{}'::UUID[]
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_email TEXT;
    v_full_name TEXT;
    v_username TEXT;
    v_phone TEXT;
    v_college TEXT;
    v_branch TEXT;
    v_year_of_study TEXT;
    v_course_ids UUID[];
    v_requested_count INT;
    v_valid_count INT;
    v_existing_profile RECORD;
    v_existing_role RECORD;
BEGIN
    IF p_user_id IS NULL THEN
        RAISE EXCEPTION 'p_user_id is required' USING ERRCODE = '22023';
    END IF;

    v_email := LOWER(NULLIF(BTRIM(p_email), ''));
    v_full_name := NULLIF(BTRIM(p_full_name), '');
    v_username := NULLIF(BTRIM(p_username), '');
    v_phone := NULLIF(BTRIM(p_phone_number), '');
    v_college := NULLIF(BTRIM(p_college), '');
    v_branch := NULLIF(BTRIM(p_branch), '');
    v_year_of_study := NULLIF(BTRIM(p_year_of_study), '');

    IF v_email IS NULL OR v_full_name IS NULL OR v_username IS NULL THEN
        RAISE EXCEPTION 'Email, full_name, and username are required' USING ERRCODE = '22023';
    END IF;

    -- Confirm the target Auth user exists and matches the expected email.
    IF NOT EXISTS (
        SELECT 1
        FROM auth.users u
        WHERE u.id = p_user_id
          AND LOWER(BTRIM(u.email)) = v_email
    ) THEN
        RAISE EXCEPTION 'Target auth user does not exist or email mismatch' USING ERRCODE = '23503';
    END IF;

    -- Confirm assigned_by exists in profiles when provided.
    IF p_assigned_by IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM public.profiles p WHERE p.id = p_assigned_by
    ) THEN
        RAISE EXCEPTION 'Assigned-by administrator profile does not exist' USING ERRCODE = '23503';
    END IF;

    -- Deduplicate and validate requested course IDs against published courses.
    SELECT COALESCE(array_agg(DISTINCT cid), '{}'::UUID[])
    INTO v_course_ids
    FROM unnest(COALESCE(p_course_ids, '{}'::UUID[])) AS cid
    WHERE cid IS NOT NULL;

    v_requested_count := COALESCE(cardinality(v_course_ids), 0);

    IF v_requested_count > 0 THEN
        SELECT COUNT(*)
        INTO v_valid_count
        FROM public.courses c
        WHERE c.id = ANY(v_course_ids)
          AND c.is_published = true;

        IF v_valid_count <> v_requested_count THEN
            RAISE EXCEPTION 'One or more requested courses do not exist or are not published'
                USING ERRCODE = 'P0002';
        END IF;
    END IF;

    -- 1. Handle public.profiles (trigger handle_new_user() creates initial row with username = NULL).
    SELECT p.id, p.email, p.full_name, p.username, p.phone_number
    INTO v_existing_profile
    FROM public.profiles p
    WHERE p.id = p_user_id
    FOR UPDATE;

    IF FOUND THEN
        IF LOWER(BTRIM(v_existing_profile.email)) <> v_email THEN
            RAISE EXCEPTION 'Existing profile email does not match target account'
                USING ERRCODE = '23505';
        END IF;

        IF NULLIF(BTRIM(v_existing_profile.username), '') IS NOT NULL THEN
            RAISE EXCEPTION 'Profile already has a registered username'
                USING ERRCODE = '23505';
        END IF;

        IF NULLIF(BTRIM(v_existing_profile.full_name), '') IS DISTINCT FROM v_full_name THEN
            RAISE EXCEPTION 'Existing profile full_name does not match request'
                USING ERRCODE = '23505';
        END IF;

        IF NULLIF(BTRIM(v_existing_profile.phone_number), '') IS NOT NULL THEN
            RAISE EXCEPTION 'Profile already has a registered phone_number'
                USING ERRCODE = '23505';
        END IF;

        UPDATE public.profiles
        SET username = v_username,
            phone_number = v_phone,
            updated_at = NOW()
        WHERE id = p_user_id
          AND username IS NULL;
    ELSE
        INSERT INTO public.profiles (
            id,
            email,
            full_name,
            username,
            phone_number
        ) VALUES (
            p_user_id,
            v_email,
            v_full_name,
            v_username,
            v_phone
        );
    END IF;

    -- 2. Handle public.user_roles (trigger handle_new_user() creates initial 'student' row with assigned_by = NULL).
    SELECT ur.role, ur.assigned_by
    INTO v_existing_role
    FROM public.user_roles ur
    WHERE ur.user_id = p_user_id
    FOR UPDATE;

    IF FOUND THEN
        IF v_existing_role.role <> 'student'::public.app_role THEN
            RAISE EXCEPTION 'Conflicting non-student role exists for target user'
                USING ERRCODE = '23505';
        END IF;

        IF v_existing_role.assigned_by IS NOT NULL THEN
            RAISE EXCEPTION 'Role assignment metadata already exists for target user'
                USING ERRCODE = '23505';
        END IF;

        IF p_assigned_by IS NOT NULL THEN
            UPDATE public.user_roles
            SET assigned_by = p_assigned_by
            WHERE user_id = p_user_id
              AND role = 'student'::public.app_role
              AND assigned_by IS NULL;
        END IF;
    ELSE
        INSERT INTO public.user_roles (
            user_id,
            role,
            assigned_by
        ) VALUES (
            p_user_id,
            'student'::public.app_role,
            p_assigned_by
        );
    END IF;

    -- 3. Strict INSERT-only for public.students (never overwrite an existing student row).
    INSERT INTO public.students (
        user_id,
        college,
        branch,
        year_of_study,
        status
    ) VALUES (
        p_user_id,
        v_college,
        v_branch,
        v_year_of_study,
        'active'
    );

    -- 4. Safe duplicate-protected course_enrollments insert.
    IF v_requested_count > 0 THEN
        INSERT INTO public.course_enrollments (
            course_id,
            student_id,
            status
        )
        SELECT
            cid,
            p_user_id,
            'enrolled'
        FROM unnest(v_course_ids) AS cid
        ON CONFLICT (course_id, student_id) DO NOTHING;
    END IF;

    RETURN jsonb_build_object(
        'user_id', p_user_id,
        'role', 'student',
        'enrolled_count', v_requested_count
    );
END;
$$;

ALTER FUNCTION public.create_student_records(
    UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, UUID, UUID[]
) OWNER TO postgres;

REVOKE ALL ON FUNCTION public.create_student_records(
    UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, UUID, UUID[]
) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.create_student_records(
    UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, UUID, UUID[]
) TO service_role;
