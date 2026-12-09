import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers":
        "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const jsonResponse = (data: unknown, status = 200) =>
    new Response(JSON.stringify(data), {
        status,
        headers: {
            ...corsHeaders,
            "Content-Type": "application/json",
        },
    });

const UUID_REGEX =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const withTimeout = async <T>(
    promise: Promise<T>,
    ms: number,
    timeoutMessage: string,
): Promise<T> => {
    let timerId: number | undefined;
    try {
        return await Promise.race([
            promise,
            new Promise<never>((_, reject) => {
                timerId = setTimeout(() => {
                    const err = new Error(timeoutMessage);
                    (err as { code?: string }).code = "AUTH_TIMEOUT";
                    reject(err);
                }, ms);
            }),
        ]);
    } finally {
        if (timerId !== undefined) clearTimeout(timerId);
    }
};

const isDuplicateAuthError = (err: unknown): boolean => {
    const msg = String(
        (err as { message?: string })?.message ?? err ?? "",
    ).toLowerCase();
    const status = (err as { status?: number })?.status;
    return (
        status === 422 ||
        status === 409 ||
        msg.includes("already been registered") ||
        msg.includes("already exists") ||
        msg.includes("duplicate")
    );
};

Deno.serve(async (req: Request) => {
    if (req.method === "OPTIONS") {
        return new Response("ok", { headers: corsHeaders });
    }

    if (req.method !== "POST") {
        return jsonResponse(
            { success: false, message: "Method not allowed" },
            405,
        );
    }

    const supabaseUrl =
        Deno.env.get("SUPABASE_URL") ??
        Deno.env.get("SUPABASE_PROJECT_URL");

    const serviceRoleKey =
        Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ??
        Deno.env.get("SERVICE_ROLE_KEY");

    if (!supabaseUrl || !serviceRoleKey) {
        return jsonResponse(
            {
                success: false,
                message: "Server configuration is missing",
            },
            500,
        );
    }

    const supabase = createClient(supabaseUrl, serviceRoleKey, {
        auth: {
            autoRefreshToken: false,
            persistSession: false,
        },
    });

    const requestId = crypto.randomUUID();
    let callerIdForLogs: string | null = null;
    let createdUserId: string | null = null;
    let ownedByThisRequest = false;

    const compensateAuthUser = async (userId: string) => {
        for (let attempt = 1; attempt <= 2; attempt += 1) {
            try {
                const { error: delErr } = await withTimeout(
                    supabase.auth.admin.deleteUser(userId),
                    8000,
                    "Auth compensation delete timed out",
                );
                if (!delErr) {
                    console.info("[create-student] Auth compensation succeeded", {
                        request_id: requestId,
                        caller_id: callerIdForLogs,
                        user_id: userId,
                        attempt,
                    });
                    return true;
                }
                const msg = String(delErr.message ?? "").toLowerCase();
                if (delErr.status === 404 || msg.includes("not found")) {
                    console.info("[create-student] Auth compensation already absent (404)", {
                        request_id: requestId,
                        caller_id: callerIdForLogs,
                        user_id: userId,
                        attempt,
                    });
                    return true;
                }
                console.warn("[create-student] Compensation attempt failed", {
                    request_id: requestId,
                    caller_id: callerIdForLogs,
                    user_id: userId,
                    attempt,
                    error: delErr.message,
                });
            } catch (compErr) {
                console.warn("[create-student] Compensation attempt exception", {
                    request_id: requestId,
                    caller_id: callerIdForLogs,
                    user_id: userId,
                    attempt,
                    error: compErr instanceof Error ? compErr.message : String(compErr),
                });
            }
        }
        console.error(
            "[create-student] RECONCILIATION_REQUIRED: Failed to compensate newly created Auth user",
            {
                request_id: requestId,
                caller_id: callerIdForLogs,
                user_id: userId,
            },
        );
        return false;
    };

    try {
        // 1. Verify logged-in Admin via Bearer JWT
        const authHeader = req.headers.get("Authorization");

        if (!authHeader?.startsWith("Bearer ")) {
            return jsonResponse(
                {
                    success: false,
                    message: "Authorization token is required",
                },
                401,
            );
        }

        const token = authHeader.slice("Bearer ".length);

        const { data: authData, error: authError } =
            await supabase.auth.getUser(token);

        if (authError || !authData.user) {
            return jsonResponse(
                {
                    success: false,
                    message: "Invalid or expired login session",
                },
                401,
            );
        }

        const callerId = authData.user.id;
        callerIdForLogs = callerId;

        // 2. Verify Admin role
        const { data: callerRoles, error: roleError } = await supabase
            .from("user_roles")
            .select("role")
            .eq("user_id", callerId);

        if (roleError) {
            console.error("[create-student] Role lookup error:", roleError.message);
            return jsonResponse(
                { success: false, message: "Unable to verify caller permissions" },
                500,
            );
        }

        const isAdmin = callerRoles?.some((r) => r.role === "admin");
        if (!isAdmin) {
            return jsonResponse(
                {
                    success: false,
                    message: "Only Admin users can create student accounts",
                },
                403,
            );
        }

        // 3. Read and validate input (never trust assigned_by or user_id from request body)
        const body = await req.json();

        const username = String(body.username ?? "").trim();
        const password = String(body.password ?? "");
        const fullName = String(body.full_name ?? "").trim();
        const phoneNumber = String(body.phone_number ?? "").trim();

        const college =
            typeof body.college === "string" && body.college.trim()
                ? body.college.trim()
                : null;

        const branch =
            typeof body.branch === "string" && body.branch.trim()
                ? body.branch.trim()
                : null;

        const yearOfStudy =
            typeof body.year_of_study === "string" &&
                body.year_of_study.trim()
                ? body.year_of_study.trim()
                : null;

        const rawCourseIds: unknown[] = Array.isArray(body.course_ids)
            ? body.course_ids
            : [];

        const courseIds: string[] = [
            ...new Set(
                rawCourseIds
                    .filter((id): id is string => typeof id === "string")
                    .map((id) => id.trim())
                    .filter((id) => id !== ""),
            ),
        ];

        if (!username || !password || !fullName) {
            return jsonResponse(
                {
                    success: false,
                    message: "Username, password and full name are required",
                },
                400,
            );
        }

        if (!/^[a-zA-Z0-9._-]{3,50}$/.test(username)) {
            return jsonResponse(
                {
                    success: false,
                    message:
                        "Username must be 3-50 characters and contain only letters (case-sensitive), numbers, dots, underscores or hyphens",
                },
                400,
            );
        }

        if (password.length < 8) {
            return jsonResponse(
                {
                    success: false,
                    message: "Password must contain at least 8 characters",
                },
                400,
            );
        }

        for (const cid of courseIds) {
            if (!UUID_REGEX.test(cid)) {
                return jsonResponse(
                    {
                        success: false,
                        message: "One or more course IDs are invalid UUIDs",
                    },
                    400,
                );
            }
        }

        const email = `${username.toLowerCase()}@student.skillnova.edu`;

        // 4. Preflight conflict checks (username case-insensitive + canonical email)
        const [{ data: existingUsernames, error: unameErr }, { data: existingEmails, error: emailErr }] =
            await Promise.all([
                supabase
                    .from("profiles")
                    .select("id")
                    .ilike("username", username)
                    .limit(1),
                supabase
                    .from("profiles")
                    .select("id")
                    .ilike("email", email)
                    .limit(1),
            ]);

        if (unameErr || emailErr) {
            console.error(
                "[create-student] Preflight check error:",
                unameErr?.message || emailErr?.message,
            );
            return jsonResponse(
                { success: false, message: "Unable to validate account uniqueness" },
                500,
            );
        }

        if ((existingUsernames && existingUsernames.length > 0) || (existingEmails && existingEmails.length > 0)) {
            return jsonResponse(
                {
                    success: false,
                    message: `Username "${username}" is already taken.`,
                },
                409,
            );
        }

        // 5. Preflight course validation (reject missing/unpublished courses before calling Auth)
        if (courseIds.length > 0) {
            const { data: validCourses, error: courseErr } = await supabase
                .from("courses")
                .select("id, is_published")
                .in("id", courseIds);

            if (courseErr) {
                console.error("[create-student] Course check error:", courseErr.message);
                return jsonResponse(
                    { success: false, message: "Unable to validate selected courses" },
                    500,
                );
            }

            const publishedSet = new Set(
                (validCourses || [])
                    .filter((c) => c.is_published === true)
                    .map((c) => c.id),
            );

            if (publishedSet.size !== courseIds.length) {
                return jsonResponse(
                    {
                        success: false,
                        message: "One or more selected courses do not exist or are not published.",
                    },
                    400,
                );
            }
        }

        // 6. Create Supabase Auth account (handle timeout/ambiguity without deleting existing users)
        let newAuth: { user: { id: string } | null } | null = null;
        let createAuthError: { message?: string; status?: number } | null = null;
        try {
            const authRes = await withTimeout(
                supabase.auth.admin.createUser({
                    email,
                    password,
                    email_confirm: true,
                    user_metadata: {
                        full_name: fullName,
                        username: username,
                        phone_number: phoneNumber || null,
                        request_id: requestId,
                    },
                }),
                10000,
                "Authentication user creation timed out",
            );
            newAuth = authRes.data;
            createAuthError = authRes.error;
        } catch (authTimeoutOrNetErr) {
            const code = (authTimeoutOrNetErr as { code?: string })?.code;
            console.error(
                "[create-student] RECONCILIATION_REQUIRED: Ambiguous Auth createUser outcome",
                {
                    request_id: requestId,
                    caller_id: callerIdForLogs,
                    code: code || "NETWORK_OR_TIMEOUT",
                },
            );
            return jsonResponse(
                {
                    success: false,
                    message:
                        "Authentication service timed out while creating the account. Please check if the account was created before retrying.",
                },
                503,
            );
        }

        if (createAuthError) {
            if (isDuplicateAuthError(createAuthError)) {
                return jsonResponse(
                    {
                        success: false,
                        message: `Username "${username}" is already registered.`,
                    },
                    409,
                );
            }
            console.error("[create-student] Auth createUser failed", {
                request_id: requestId,
                caller_id: callerIdForLogs,
                status: createAuthError.status ?? null,
                message: createAuthError.message || "Unknown Auth error",
            });
            return jsonResponse(
                {
                    success: false,
                    message: createAuthError.message || "Failed to create authentication account",
                },
                400,
            );
        }

        if (!newAuth?.user?.id) {
            console.error(
                "[create-student] RECONCILIATION_REQUIRED: Auth createUser returned empty user without error",
                {
                    request_id: requestId,
                    caller_id: callerIdForLogs,
                },
            );
            return jsonResponse(
                {
                    success: false,
                    message: "Unable to create authentication account",
                },
                500,
            );
        }

        createdUserId = newAuth.user.id;
        ownedByThisRequest = true;

        // 7. Execute atomic, INSERT-only Postgres RPC for profiles, user_roles, students, and enrollments
        const { error: rpcError } = await supabase.rpc("create_student_records", {
            p_user_id: createdUserId,
            p_email: email,
            p_full_name: fullName,
            p_username: username,
            p_phone_number: phoneNumber || null,
            p_college: college,
            p_branch: branch,
            p_year_of_study: yearOfStudy,
            p_assigned_by: callerId,
            p_course_ids: courseIds,
        });

        if (rpcError) {
            console.error("[create-student] Atomic RPC error:", {
                request_id: requestId,
                caller_id: callerIdForLogs,
                user_id: createdUserId,
                code: rpcError.code,
                message: rpcError.message,
            });

            // Compensate ONLY the Auth user created by this request
            if (ownedByThisRequest && createdUserId) {
                await compensateAuthUser(createdUserId);
            }

            if (rpcError.code === "23505") {
                return jsonResponse(
                    {
                        success: false,
                        message: `Username "${username}" conflicts with an existing account.`,
                    },
                    409,
                );
            }
            if (rpcError.code === "P0002" || rpcError.code === "22023") {
                return jsonResponse(
                    {
                        success: false,
                        message: rpcError.message || "Invalid student or course input.",
                    },
                    400,
                );
            }

            return jsonResponse(
                {
                    success: false,
                    message: "Failed to persist student records. Account creation was rolled back.",
                },
                500,
            );
        }

        // 8. Success (preserve exact response structure)
        return jsonResponse(
            {
                success: true,
                message: "Student account created successfully",
                user: {
                    id: createdUserId,
                    username,
                    email,
                    full_name: fullName,
                    phone_number: phoneNumber || null,
                    college,
                    branch,
                    year_of_study: yearOfStudy,
                },
            },
            201,
        );
    } catch (error) {
        console.error("[create-student] Unhandled error:", {
            request_id: requestId,
            caller_id: callerIdForLogs,
            user_id: createdUserId,
            message: error instanceof Error ? error.message : String(error),
        });

        if (ownedByThisRequest && createdUserId) {
            await compensateAuthUser(createdUserId);
        }

        return jsonResponse(
            {
                success: false,
                message:
                    error instanceof Error
                        ? error.message
                        : "Failed to create student",
            },
            500,
        );
    }
});
