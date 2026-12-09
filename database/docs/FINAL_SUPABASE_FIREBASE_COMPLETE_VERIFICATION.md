# SKILL NOVA — FINAL SUPABASE vs FIREBASE COMPLETE FORENSIC VERIFICATION

**Audit Date:** 2026-12-09  
**Workspace:** `c:\Users\burla\Downloads\Skill-Nova`  
**Firebase Project:** `skillnova-8c019`  
**Legacy Supabase Project:** `ktjnzjhypwwtpciikwnf` (`https://ktjnzjhypwwtpciikwnf.supabase.co`)  
**Audit Mode:** STRICT READ-ONLY (zero code, rules, config, or database modifications)

---

## Classification Legend

- **CONFIRMED** — Verified directly in source files, rules, or CLI output.
- **PARTIALLY IMPLEMENTED** — Some functionality exists, but is incomplete.
- **NOT IMPLEMENTED** — No equivalent implementation found.
- **NOT DEPLOYED** — Exists in source code but not deployed to `skillnova-8c019`.
- **NOT TRANSFERRED** — Source data/files have not been transferred to `skillnova-8c019`.
- **UNVERIFIED** — Live access or runtime evidence unavailable.
- **FULLY VERIFIED** — Implementation, permissions, data, and live functionality verified end-to-end.

---

## A. Overall Status

**Overall Status: Partially replaced** *(Source code and local emulator rules are replaced, but production Firebase services are not enabled/deployed, production data/auth/storage are not transferred, and specific runtime gaps remain.)*

### Four-Stage Verification Breakdown
1. **Source-Code Implementation:** **CONFIRMED** (with specific gaps noted in Section K) — `@supabase/supabase-js` removed from `package.json`; `src/services/supabaseClient.ts` deleted; `AuthContext.tsx`, `dataService.ts`, `storageService.ts`, `functions/src/*.ts`, `firestore.rules`, `firestore.indexes.json`, `storage.rules`, and `scripts/migrate-supabase-to-firebase.mjs` implemented; `npm run build`, `npm run lint`, and `npm --prefix functions run build` pass (`0` errors).
2. **Local Emulator Testing:** **CONFIRMED (Rules Only)** — `tests/firebase.rules.test.ts` passed `5/5` tests against local Firestore & Storage emulators. End-to-end Cloud Functions + Frontend UI flows were **NOT** executed against live or emulated Auth/Functions.
3. **Firebase Production Deployment (`skillnova-8c019`):** **NOT DEPLOYED** — Web app registrations exist (`apps:list` shows `2` Web apps), but `Cloud Firestore API` returned `HTTP 403` (disabled), and `functions:list` failed (`Failed to list functions for skillnova-8c019`).
4. **Actual Production Data Transfer:** **NOT TRANSFERRED** — `0` Auth users, `0` Firestore documents, and `0` Storage files verified in `skillnova-8c019`.

---

## B. 51-Table Comparison Matrix

All 51 `public` tables from Supabase production (`ktjnzjhypwwtpciikwnf`) vs. Firebase:

| # | Supabase Table | Purpose | Firebase Collection / Doc | Implemented | Fields Mapped | FKs Preserved | CRUD Works (Code) | Rules Preserve Perms | Prod Data Transferred | Frontend Works (Code) | Status |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | `profiles` | Core user identity (`email`, `full_name`, `username`, `avatar_url`, `theme_preference`, `phone_number`) | `profiles/{uid}` + `usernames/{lowerUsername}` | Yes | Yes | `id` = Auth UID | Yes | Yes (`isStaff() \|\| owner`) | No | Yes (`AuthContext`, `dataService`) | **NOT DEPLOYED / NOT TRANSFERRED** |
| 2 | `user_roles` | Authoritative role (`admin`, `sub_admin`, `student`), `assigned_by` | `user_roles/{uid}` + Custom Claims | Yes | Yes | `user_id` = Auth UID | Admin SDK only | Yes (`isStaff() \|\| owner`, write `false`) | No | Yes (`AuthContext`, `authAdmin.ts`) | **NOT DEPLOYED / NOT TRANSFERRED** |
| 3 | `students` | Student academic metadata & `status` | `students/{uid}` | Yes | Yes | `user_id` = Auth UID | Yes | Yes (`isStaff() \|\| owner`) | No | Yes (`AuthContext`, `StudentManagementPage`) | **NOT DEPLOYED / NOT TRANSFERRED** |
| 4 | `sub_admins` | `assigned_courses`, 4 capability booleans | `sub_admins/{uid}` + `assignedCourses` claim | Yes | Yes | `user_id` = Auth UID | Yes | Yes (`isAdmin()`, owner read) | No | Yes (`SubAdminManagementPage`) | **NOT DEPLOYED / NOT TRANSFERRED** |
| 5 | `batches` | Cohort/batch metadata | `batches/{id}` | Rules + migration only | Via migration | N/A | N/A | Yes (`isStaff()` write, signed-in read) | No | Unused in `src/` (same as Supabase) | **NOT DEPLOYED / NOT TRANSFERRED** |
| 6 | `courses` | Course catalog (`title`, `slug`, `is_published`, `curriculum_text`, `roadmap_image_url`) | `courses/{id}` | Yes | Yes | Root entity | Yes | Yes (public if `is_published`, staff manage) | No | Yes (`CourseManagementPage`, Student pages) | **NOT DEPLOYED / NOT TRANSFERRED** |
| 7 | `course_enrollments` | Student-course enrollment | `course_enrollments/{studentId}_{courseId}` | Yes | Yes | Deterministic ID | Yes | Yes (`isStaff() \|\| owner` read, staff write) | No | Yes (`dataService`, `StudentManagementPage`) | **NOT DEPLOYED / NOT TRANSFERRED** |
| 8 | `modules` | Course modules (`course_id`, `order_index`) | `modules/{id}` | Yes | Yes | `course_id` field | Yes | Yes (signed-in read, `canManageCourse`) | No | Yes (`CourseManagementPage`) | **NOT DEPLOYED / NOT TRANSFERRED** |
| 9 | `sub_modules` | Sub-modules under `modules` | `sub_modules/{id}` | Yes | Yes | `module_id`, `course_id` | Yes | Yes (signed-in read, `canManageCourse`) | No | Yes (`CourseManagementPage`) | **NOT DEPLOYED / NOT TRANSFERRED** |
| 10 | `topics` | Video lessons, scheduling, legacy links | `topics/{id}` | Yes | Yes | `course_id`, `module_id`, `sub_module_id` | Yes | Yes (`isStaff() \|\| isReleasedStatus`) | No | Yes (`ResourcePublishingPage`, Student pages) | **NOT DEPLOYED / NOT TRANSFERRED** |
| 11 | `learning_resources` | **Unified** notes/PDF/DOC/external/presentation resources | `learning_resources/{id}` (unified structure preserved) | Yes | Yes | `course_id`, `module_id`, `topic_id` | Yes | Yes (`isStaff() \|\| isReleasedStatus`) | No | Yes (`ResourcePublishingPage`, Student pages) | **NOT DEPLOYED / NOT TRANSFERRED** |
| 12 | `presentations` | Uploaded PPT/PDF presentation metadata | `presentations/{id}` | Yes | Yes | `course_id`, `module_id`, `sub_module_id` | Yes | Yes (`isStaff() \|\| isReleasedStatus`) | No | Yes (`ResourcePublishingPage`) | **NOT DEPLOYED / NOT TRANSFERRED** |
| 13 | `presentation_slide_allocations` | Slide range allocations | `presentation_slide_allocations/{id}` | Yes | Yes | `presentation_id`, `sub_module_id` | Yes | Yes (`isStaff() \|\| isReleasedStatus`) | No | Yes (`dataService`) | **NOT DEPLOYED / NOT TRANSFERRED** |
| 14 | `pdf_page_allocations` | PDF page range allocations | `pdf_page_allocations/{id}` | Yes | Yes | `topic_id`, `course_id`, `sub_module_id` | Yes | Yes (`isStaff() \|\| isReleasedStatus`) | No | Yes (`dataService`) | **NOT DEPLOYED / NOT TRANSFERRED** |
| 15 | `resource_views` | Resource view tracking | `resource_views/{id}` | Rules + migration only | Via migration | `student_id`, `resource_id` | N/A | Yes (`isStaff() \|\| owner`) | No | Unused in `src/` (same as Supabase) | **NOT DEPLOYED / NOT TRANSFERRED** |
| 16 | `quizzes` | Quizzes (`start_time`, `end_time`, `status`, `total_marks`) | `quizzes/{id}` | Yes | Yes | `course_id`, `module_id`, `sub_module_id` | Yes | Yes (public read, `canManageCourse` write) | No | Yes (`AdminQuizManagementPage`, `StudentQuizzesPage`) | **NOT DEPLOYED / NOT TRANSFERRED** |
| 17 | `quiz_questions` | Question prompts, `code_snippet`, `options`, `marks` | `quiz_questions/{id}` | Yes | Yes | `quiz_id` | Yes | Yes (signed-in read, staff write) | No | Yes (Note: missing composite index for `submitQuizAttempt`!) | **PARTIALLY IMPLEMENTED / NOT DEPLOYED** |
| 18 | `quiz_answer_keys` | `correct_answer` & `explanation` | `quiz_answer_keys/{questionId}` | Yes | Yes | `question_id`, `quiz_id` | Yes | Yes (`isStaff()` ONLY — verified in emulator) | No | Yes (staff reads; `submitQuizAttempt` evaluates server-side) | **NOT DEPLOYED / NOT TRANSFERRED** |
| 19 | `quiz_attempts` | Student quiz submissions | `quiz_attempts/{id}` | Yes | Yes | `quiz_id`, `student_id` | Create via CF | Yes (`isStaff() \|\| owner` read, write `false`) | No | Partial (`GlobalQuizLeaderboardView` doesn't call `getQuizLeaderboard` CF) | **PARTIALLY IMPLEMENTED / NOT DEPLOYED** |
| 20 | `flashcards` | Study flashcards + scheduling | `flashcards/{id}` | Yes | Yes | `course_id`, `module_id`, `topic_id`, `job_id` | Yes | Yes (`isStaff() \|\| isReleasedStatus`) | No | Yes (`ResourcePublishingPage`, `StudentPracticePage`) | **NOT DEPLOYED / NOT TRANSFERRED** |
| 21 | `interview_questions` | Interview prep Q&A + docs | `interview_questions/{id}` | Yes | Yes | `course_id`, `module_id`, `topic_id`, `job_id` | Yes | Yes (`isStaff() \|\| isReleasedStatus`) | No | Yes (`ResourcePublishingPage`, `StudentInterviewPrepPage`) | **NOT DEPLOYED / NOT TRANSFERRED** |
| 22 | `practical_submissions` | Python lab submissions | `practical_submissions/{id}` | Yes | Yes | `student_id`, `course_id`, `practical_id` | Yes | Yes (`isStaff() \|\| owner`) | No | Yes (`PythonCodingLab`) | **NOT DEPLOYED / NOT TRANSFERRED** |
| 23 | `student_saved_codes` | Saved Python lab snippets | `student_saved_codes/{id}` | Yes | Yes | `student_id` | Yes | Yes (`isStaff() \|\| owner`) | No | Yes (`PythonCodingLab`) | **NOT DEPLOYED / NOT TRANSFERRED** |
| 24 | `student_progress` | Course completion % & sub-modules | `student_progress/{studentId}_{courseId}` | Yes | Yes | `student_id`, `course_id` | Yes | Yes (`isStaff() \|\| owner`) | No | Yes (`StudentDashboardPage`, `StudentCourseDetailPage`) | **NOT DEPLOYED / NOT TRANSFERRED** |
| 25 | `student_activities` | Activity & XP log | `student_activities/{id}` | Yes | Yes | `student_id`, `course_id` | Yes | Yes (`isStaff() \|\| owner`) | No | Yes (`StudentDashboardPage`) | **NOT DEPLOYED / NOT TRANSFERRED** |
| 26 | `discussion_posts` | Forum posts (`likes_count`, `replies_count`, `liked_by`) | `discussion_posts/{id}` | Yes | Yes | `author_id` | Yes | Yes (signed-in read/create, owner/staff update/delete) | No | Yes (`StudentDiscussionPage`, `AdminDiscussionPage`) | **NOT DEPLOYED / NOT TRANSFERRED** |
| 27 | `discussion_replies` | Forum replies | `discussion_replies/{id}` | Yes | Yes | `post_id`, `author_id` | Yes | Yes (signed-in read/create, owner/staff delete) | No | Yes (`StudentDiscussionPage`, `AdminDiscussionPage`) | **NOT DEPLOYED / NOT TRANSFERRED** |
| 28 | `discussion_likes` | Post likes | `discussion_likes/{postId}_{uid}` | Yes | Yes | `post_id`, `user_id` | Via CF | Yes (signed-in read, write `false` — via `toggleDiscussionLike`) | No | Yes (`toggleDiscussionLike`) | **NOT DEPLOYED / NOT TRANSFERRED** |
| 29 | `mentor_requests` | 1:1 doubt tickets | `mentor_requests/{id}` | Yes | Yes | `student_id`, `course_id` | Yes | Yes (`isStaff() \|\| owner`) | No | Yes (`StudentDiscussionPage`, `AdminDiscussionPage`) | **NOT DEPLOYED / NOT TRANSFERRED** |
| 30 | `mentor_request_replies` | Replies on mentor requests | `mentor_request_replies/{id}` | Yes | Yes | `request_id`, `author_id` | Yes | Yes (`isStaff() \|\| parent owner`) | No | Yes (`StudentDiscussionPage`, `AdminDiscussionPage`) | **NOT DEPLOYED / NOT TRANSFERRED** |
| 31 | `saturday_special` | Saturday Special sessions | `saturday_special/{id}` | Yes | Yes | Root entity | Yes | Yes (`isStaff() \|\| isReleasedStatus`) | No | Yes (`AdminSaturdaySpecialPage`, `StudentSaturdaySpecialPage`) | **NOT DEPLOYED / NOT TRANSFERRED** |
| 32 | `saturday_special_resources` | Multi-file attachments for Saturday Special | `saturday_special_resources/{id}` | Yes | Yes | `session_id` | Yes | Yes (`isStaff() \|\| isReleasedStatus`) | No | Yes (`AdminSaturdaySpecialPage`, `StudentSaturdaySpecialPage`) | **NOT DEPLOYED / NOT TRANSFERRED** |
| 33 | `opportunities` | Internships, jobs, hackathons | `opportunities/{id}` | Yes | Yes | Root entity | Yes | Yes (signed-in read, staff write) | No | Yes (`AdminOpportunitiesPage`, `StudentOpportunitiesPage`) | **NOT DEPLOYED / NOT TRANSFERRED** |
| 34 | `announcements` | Broadcast announcements | `announcements/{id}` | Yes | Yes | `created_by` | Yes | Yes (signed-in read, staff write) | No | Yes (`StudentNotificationTicker`, `StudentDashboardPage`) | **NOT DEPLOYED / NOT TRANSFERRED** |
| 35 | `notifications` | User notifications | `notifications_archive/{id}` *(UI & live feature removed)* | Archive rules + migration | Yes | `user_id` | Read-only archive | Yes (`isAdmin()` read, write `false`) | No | Intentionally removed from `src/` | **NOT TRANSFERRED (Archived by design)** |
| 36 | `homepage_settings` | Singleton landing config | `homepage_settings/{id}` | Yes | Yes | Singleton | Yes | Yes (public read, `isAdmin()` write) | No | Yes (`HomepageManagementPage`, `LiveMeetingManagementCard`) | **NOT DEPLOYED / NOT TRANSFERRED** |
| 37 | `homepage_courses` | Featured landing course cards | `homepage_courses/{id}` | Yes | Yes | Root entity | Yes | Yes (public read, `isAdmin()` write) | No | Yes (`HomepageManagementPage`) | **NOT DEPLOYED / NOT TRANSFERRED** |
| 38 | `projects` | Landing project showcase | `projects/{id}` | Yes | Yes | Root entity | Yes | Yes (public if `published`, `isAdmin()` write) | No | Yes (`ProjectShowcaseManagementCard`, `LandingPage`) | **NOT DEPLOYED / NOT TRANSFERRED** |
| 39 | `student_access_requests` | Public enrollment requests | `student_access_requests/{id}` | Yes | Yes | Root entity | Yes | Yes (public create, `isStaff()` read/update, `isAdmin()` delete) | No | Yes (`StudentAccessRequestModal`) | **NOT DEPLOYED / NOT TRANSFERRED** |
| 40 | `student_access_request_events` | Access request lifecycle audit | `student_access_request_events/{id}` | Rules + migration only | Via migration | `request_id` | N/A | Yes (`isStaff()`) | No | Unused in `src/` (same as Supabase) | **NOT DEPLOYED / NOT TRANSFERRED** |
| 41 | `ai_generation_jobs` | AI content generation jobs | `ai_generation_jobs/{id}` | Yes | Yes | `course_id`, `topic_id` | Yes | Yes (`isStaff()`) | No | Yes (`AIContentGeneratorPage`, redirected in `App.tsx`) | **NOT DEPLOYED / NOT TRANSFERRED** |
| 42 | `generated_summaries` | AI topic summaries | `generated_summaries/{id}` | Rules + migration only | Via migration | `topic_id` | N/A | Yes (`isStaff()`) | No | Unused in `src/` (same as Supabase) | **NOT DEPLOYED / NOT TRANSFERRED** |
| 43 | `audit_logs` | Admin/sub-admin audit trail | `audit_logs/{id}` | Yes | Yes | `actor_id`, `course_id` | Yes | Yes (`isStaff()` read/create, no update/delete) | No | Yes (`AdminAuditLogsPage`) | **NOT DEPLOYED / NOT TRANSFERRED** |
| 44 | `forms` | Dynamic forms definitions | `forms/{id}` | Backend + rules + migration | Yes | `created_by` | Via CFs/rules | Yes (`isFormsAdmin() \|\| is_published`) | No | No UI in `src/` (same as Supabase) | **PARTIALLY IMPLEMENTED / NOT DEPLOYED** |
| 45 | `form_admins` | Forms admin registry | `form_admins/{uid}` | Backend + rules + migration | Yes | `user_id` | Admin only | Yes (`isAdmin() \|\| owner` read, `isAdmin()` write) | No | No UI in `src/` | **PARTIALLY IMPLEMENTED / NOT DEPLOYED** |
| 46 | `form_sections` | Form sections | `form_sections/{id}` | Backend + rules + migration | Yes | `form_id` | Via CFs/rules | Yes (`isFormsAdmin() \|\| signed-in/public`) | No | No UI in `src/` | **PARTIALLY IMPLEMENTED / NOT DEPLOYED** |
| 47 | `form_questions` | Form questions | `form_questions/{id}` | Backend + rules + migration | Yes | `form_id`, `section_id` | Via CFs/rules | Yes (`isFormsAdmin() \|\| public`) | No | No UI in `src/` | **PARTIALLY IMPLEMENTED / NOT DEPLOYED** |
| 48 | `form_responses` | Form submissions | `form_responses/{id}` | Backend + rules + migration | Yes | `form_id` | Via `submitFormResponse` CF | Yes (`isFormsAdmin()` read, write `false`) | No | No UI in `src/` | **PARTIALLY IMPLEMENTED / NOT DEPLOYED** |
| 49 | `form_response_answers` | Form answers | `form_response_answers/{id}` | Backend + rules + migration | Yes | `response_id`, `question_id` | Via `submitFormResponse` CF | Yes (`isFormsAdmin()` read, write `false`) | No | No UI in `src/` | **PARTIALLY IMPLEMENTED / NOT DEPLOYED** |
| 50 | `form_payment_details` | UTR payment records | `form_payment_details/{id}` + `utr_registry/{formId}_{utr}` | Backend + rules + migration | Yes | `form_id`, `response_id` | Via `submitFormResponse` CF | Yes (`isFormsAdmin()` read, write `false`) | No | No UI in `src/` | **PARTIALLY IMPLEMENTED / NOT DEPLOYED** |
| 51 | `form_file_uploads` | Form file metadata | `form_file_uploads/{id}` | Backend + rules + migration | Yes | `form_id`, `response_id` | Via `submitFormResponse` CF | Yes (`isFormsAdmin()` read, write `false`) | No | No UI in `src/` | **PARTIALLY IMPLEMENTED / NOT DEPLOYED** |

---

## C. 8-Bucket Storage Comparison

| # | Supabase Bucket | Firebase Storage Path | Files Transferred | Nested Folders | Metadata | Download/Display URLs | Upload / Delete Perms | Public/Private Access | Legacy URL Rewrite | Status |
|---|---|---|---|---|---|---|---|---|---|---|
| 1 | `course-materials` | `course-materials/{subFolder}/{ts}_{name}` | **NO (0)** | Not handled in migration script | `contentType` preserved | `getDownloadURL()` (`storageService.ts`) | `isStaff()` & `<=100MB` | Authenticated read (`storage.rules:22`) | **NOT IMPLEMENTED** in migration script | **PARTIALLY IMPLEMENTED / NOT TRANSFERRED** |
| 2 | `course-roadmaps` | `course-roadmaps/course_{ts}_{name}` | **NO (0)** | Flat path in `storageService.ts` | `contentType` | `getDownloadURL()` | `isStaff()`, `<=20MB`, `image/*` | Public read (`storage.rules:28`) | **NOT IMPLEMENTED** | **PARTIALLY IMPLEMENTED / NOT TRANSFERRED** |
| 3 | `saturday-special-materials` | `saturday-special-materials/{sessionFolder}/{ts}_{name}` | **NO (0)** | Not handled in migration script | `contentType` | `getDownloadURL()` | `isStaff()` & `<=100MB` | Authenticated read (`storage.rules:34`) | **NOT IMPLEMENTED** | **PARTIALLY IMPLEMENTED / NOT TRANSFERRED** |
| 4 | `project-showcase` | `project-showcase/project_{ts}_{name}` | **NO (0)** | Flat path | `contentType` | `getDownloadURL()` | `isStaff()`, `<=10MB`, `image/*` | Public read (`storage.rules:40`) | **NOT IMPLEMENTED** | **PARTIALLY IMPLEMENTED / NOT TRANSFERRED** |
| 5 | `user-avatars` | `user-avatars/{uid}.{ext}` | **NO (0)** | Flat path | `contentType` | `getDownloadURL()` | Owner (`fileName.matches(uid + '\\..*')`) or `isStaff()`, `<=5MB`, `image/*` | Public read (`storage.rules:46`) | **NOT IMPLEMENTED** | **PARTIALLY IMPLEMENTED / NOT TRANSFERRED** |
| 6 | `ai-docs` | `ai-docs/{allPaths=**}` | **NO (0)** | Not handled in migration script | `contentType` | N/A | `isStaff()` & `<=50MB` | Private (`isStaff()` read/write) | N/A | **NOT DEPLOYED / NOT TRANSFERRED** |
| 7 | `skillnova-form-submissions` | `skillnova-form-submissions/{allPaths=**}` | **NO (0)** | Not handled in migration script | `contentType` | N/A | Public `create <=20MB`; `isStaff()` update/delete | Private (`isStaff()` read) | N/A | **NOT DEPLOYED / NOT TRANSFERRED** |
| 8 | `skillnova-forms-assets` | `skillnova-forms-assets/{allPaths=**}` | **NO (0)** | Not handled in migration script | `contentType` | N/A | `isStaff()` & `<=20MB` | Public read (`storage.rules:66`) | N/A | **NOT DEPLOYED / NOT TRANSFERRED** |

---

## D. Authentication Comparison

| Auth Capability | Supabase Implementation | Firebase Implementation | Verification Status |
|---|---|---|---|
| Admin Login | `signInWithPassword` + `profiles`/`user_roles` | `signInWithEmailAndPassword` + `profiles/{uid}` + `user_roles/{uid}` + `getIdTokenResult()` (`AuthContext.tsx:213-240`) | **CONFIRMED (Code)** / **NOT TRANSFERRED** |
| Sub-Admin Login | `signInWithPassword` + `sub_admins` | `signInWithEmailAndPassword` + `sub_admins/{uid}` + `assignedCourses` claims | **CONFIRMED (Code)** / **NOT TRANSFERRED** |
| Student Login & Username-to-Email | `${lowerId}@student.skillnova.edu` | Same canonical `${lowerId}@student.skillnova.edu` + case-sensitive `username` check (`AuthContext.tsx`) | **CONFIRMED (Code)** / **NOT TRANSFERRED** |
| Existing Password Compatibility | `auth.users.encrypted_password` (bcrypt) | `fbAuth.importUsers(..., { hash: { algorithm: "BCRYPT" } })` in `migrate-supabase-to-firebase.mjs:214` | **PARTIALLY IMPLEMENTED / UNVERIFIED** (not tested live) |
| Student Status (`active`/`inactive`/`suspended`) | `students.status` check in `AuthContext` | Same `students/{uid}` `status === 'active'` check in `AuthContext.tsx` | **CONFIRMED (Code)** |
| Student Account Creation | `create-student` Edge Function + `create_student_records` RPC | `createStudent` Cloud Function (`authAdmin.ts:64`) creates **actual Firebase Auth user** (`auth.createUser`), custom claims `{ role: "student" }`, `usernames`, `profiles`, `user_roles`, `students`, `course_enrollments` in transaction | **CONFIRMED (Code)** / **NOT DEPLOYED** |
| Student Update & Password Reset | `update-student` Edge Function | `updateStudent` Cloud Function (`authAdmin.ts:223`) updates Auth email/password + Firestore `profiles`/`students`/`usernames` | **CONFIRMED (Code)** / **NOT DEPLOYED** |
| Student Deletion | `delete-student` Edge Function | `deleteStudent` Cloud Function (`authAdmin.ts:333`) deletes Auth user + cascades Firestore collections | **CONFIRMED (Code)** / **NOT DEPLOYED** |
| Sub-Admin Account Creation | `create-subadmin` Edge Function | `createSubAdmin` Cloud Function (`authAdmin.ts:436`) creates Auth user + custom claims + `sub_admins` | **CONFIRMED (Code)** / **NOT DEPLOYED** |
| Session Persistence & Logout | `onAuthStateChange` + `signOut` | `onAuthStateChanged` + `signOut(auth)` + `clearUserScopedCaches()` | **CONFIRMED (Code)** |

---

## E. Database Functions and Edge Functions Comparison

- **Edge Functions (`4/4`):** `create-student`, `update-student`, `delete-student`, `create-subadmin` → `createStudent`, `updateStudent`, `deleteStudent`, `createSubAdmin` in `functions/src/authAdmin.ts`. (**CONFIRMED in code / NOT DEPLOYED**)
- **Quiz & Community RPCs (`4/4`):**
  - `submit_quiz_attempt` → `submitQuizAttempt` (`functions/src/quizAndCommunity.ts:11`). **PARTIALLY IMPLEMENTED**: queries `quiz_questions` with `.where("quiz_id", "==", quizId).orderBy("order_index", "asc")` (`line 27`), which **lacks a matching composite index in `firestore.indexes.json`**, and returns `breakdown` as an object instead of an array.
  - `get_quiz_leaderboard` → `getQuizLeaderboard` (`functions/src/quizAndCommunity.ts:142`). **PARTIALLY IMPLEMENTED**: CF exists, but `dataService.ts:11205` and `GlobalQuizLeaderboardView.tsx:31` do **not** call it.
  - `toggle_discussion_like` → `toggleDiscussionLike` (`functions/src/quizAndCommunity.ts:178`) — **CONFIRMED (Code) / NOT DEPLOYED**.
  - `sync_discussion_reply_count` → `onDiscussionReplyCreated` & `onDiscussionReplyDeleted` (`functions/src/quizAndCommunity.ts:229,242`) — **CONFIRMED (Code) / NOT DEPLOYED**.
- **Auth & Role Helpers (`7`):** `handle_new_user`, `is_admin`, `is_sub_admin`, `is_sub_admin_or_admin`, `can_manage_course`, `can_access_course` → `authAdmin.ts` triggers (`syncUserRoleClaims`, `syncSubAdminCourseClaims`) + `firestore.rules` helpers. `handle_course_creation_assignment()` → **NOT IMPLEMENTED** as a Firestore trigger.
- **Scheduler (`1`):** `process_scheduled_releases()` → `processScheduledReleases` (`functions/src/scheduler.ts:8`). **CONFIRMED (Code) / NOT DEPLOYED** (uses single 500-op batch).
- **Notifications Lifecycle (`15` functions/triggers):** `cleanup_expired_notifications`, `click_notification`, `notify_students_for_content`, and 13 `handle_*_notification` triggers → **INTENTIONALLY DECOMMISSIONED** (notifications feature removed).
- **Forms Subsystem (`9` functions):** `check_is_forms_admin`, `is_forms_admin`, `check_utr_available`, `delete_question_safely`, `duplicate_form`, `get_public_form_by_slug`, `submit_form_response` implemented in `functions/src/forms.ts` & `firebaseAdmin.ts`; `set_forms_updated_at` handled inline; `url_decode_text` replaced by native JS. (**CONFIRMED in backend code / No `src/` UI / NOT DEPLOYED**)

---

## F. Admin and Student Feature Comparison

- **PPTs, PDFs, Notes, Documents, Videos (`learning_resources`, `presentations`, `topics`):** Stored in Firestore (`learning_resources` unified structure preserved) + Firebase Storage (`course-materials`); course/module/topic relationships preserved; scheduled visibility enforced by `firestore.rules` (`isReleasedStatus`) + `processScheduledReleases`. (**CONFIRMED in code / NOT DEPLOYED**)
- **Flashcards & Interview Questions:** Stored in Firestore (`flashcards`, `interview_questions`, plus unified `learning_resources`); staff CRUD + student filtered retrieval preserved. (**CONFIRMED in code / NOT DEPLOYED**)
- **Quizzes:** Staff creation/editing writes `quizzes`, `quiz_questions`, `quiz_answer_keys`; students cannot read `quiz_answer_keys`; `submitQuizAttempt` evaluates server-side. **Gaps:** Missing `quiz_questions` composite index in `firestore.indexes.json` and `GlobalQuizLeaderboardView` not wired to `getQuizLeaderboard` CF. (**PARTIALLY IMPLEMENTED**)
- **Saturday Special, Opportunities, Announcements:** Stored in Firestore + `saturday-special-materials` Storage; `announcements` and `StudentNotificationTicker.tsx` preserved. (**CONFIRMED in code / NOT DEPLOYED**)

---

## G. Security Rules and Permissions Comparison

- **Emulator Verification (`tests/firebase.rules.test.ts`):** `5/5` tests passed (`anon`, `student`, `sub_admin`, `admin` for Firestore & Storage).
- **Key Protections Confirmed:**
  - `quiz_answer_keys`: `allow read, write: if isStaff();` (`firestore.rules:175-178`) — equivalent to the remediated Supabase staff-only policy.
  - `profiles`: `allow read: if isStaff() || (isSignedIn() && request.auth.uid == userId);` (`firestore.rules:60`).
  - `user_roles`, `quiz_attempts`, `discussion_likes`, `form_responses`, `form_payment_details`, `utr_registry`: client writes locked (`allow write: if false;`), mutated exclusively by Admin SDK / Cloud Functions.
  - `storage.rules`: `user-avatars` enforces owner/staff write + `image/*` + `5MB`; `course-materials` & `saturday-special-materials` require `isSignedIn()` read and `isStaff()` write.

---

## H. Realtime and Scheduled Publishing Comparison

- **Realtime:** `supabase.channel("skillnova_data_sync")` replaced by role-scoped Firestore `onSnapshot` listeners in `setupRealtimeChannel()` (`dataService.ts`). Students only listen to public collections + their own `student_id == user.id` queries, preventing permission-denied errors. (**CONFIRMED in code / NOT DEPLOYED**)
- **Duplicate Auth Listeners:** Removed; `AuthContext.tsx` uses a single `onAuthStateChanged` listener with `loginInProgressRef`, `authActionSeqRef`, and `sessionLoadInFlightRef`. (**CONFIRMED in code**)
- **Scheduled Publishing:** `pg_cron` (`* * * * *`) replaced by `processScheduledReleases` (`onSchedule("every 1 minutes")`) in `functions/src/scheduler.ts`. (**CONFIRMED in code / NOT DEPLOYED**)

---

## I. Actual Production Deployment Status (`skillnova-8c019`)

| Firebase Service | Production Status on `skillnova-8c019` | Evidence |
|---|---|---|
| Firebase Web App Registration | **CONFIRMED** (`2` Web apps registered) | `npx firebase-tools apps:list --project skillnova-8c019` |
| Cloud Firestore Database | **NOT DEPLOYED / DISABLED** | `firestore:databases:list` → `HTTP 403: Cloud Firestore API has not been used in project skillnova-8c019 before or it is disabled` |
| Firestore Rules & Indexes | **NOT DEPLOYED** | Blocked by disabled Firestore API |
| Cloud Functions & Scheduler | **NOT DEPLOYED** | `functions:list` → `Failed to list functions for skillnova-8c019` |
| Firebase Auth Users | **UNVERIFIED / NOT TRANSFERRED** | Migration script not executed |
| Cloud Storage Buckets/Files | **UNVERIFIED / NOT TRANSFERRED** | Migration script not executed |

---

## J. Remaining Supabase References

| Category | Exact Files & Locations | Active Runtime Dependency? |
|---|---|---|
| **1. Active runtime dependency** | **NONE** (`@supabase/supabase-js` removed; `supabaseClient.ts` deleted; `0` `.from`/`.rpc`/`.channel` calls in `src/`) | **No** |
| **2. Unused legacy source code** | None in `src/` | **No** |
| **3. Migration utility** | `scripts/migrate-supabase-to-firebase.mjs` (`SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`) | **No** |
| **4. Documentation** | `SUPABASE_SETUP.md:1–109`, `.gitignore:31–33`, comments in `functions/src/authAdmin.ts:62`, `functions/src/scheduler.ts:5` | **No** |
| **5. Historical database migrations & infra** | `supabase/` (`migrations/*`, `functions/*`, `schema.sql`, `README.md`, `fix_inserts.py`, `.temp/project-ref` = `ktjnzjhypwwtpciikwnf`), `package.json:38` (`"supabase": "^3.5.0"` CLI devDependency) | **No** |
| **6. Obsolete test scripts** | `test_concurrent_quiz.cjs:2–125`, `scripts/verify-learning-content-persistence.js:1–276`, `scripts/verify-learning-resources-unified.js` (reference `ktjnzjhypwwtpciikwnf.supabase.co` & `@supabase/supabase-js`) | **No** |
| **7. Cosmetic naming** | `dataService.ts` (`sync*FromSupabase`, `persistQuizQuestionsToSupabase`), `mockData.ts:829,831`, `LandingPage.tsx:495`, and ~18 UI files with "Supabase" strings (`LiveMeetingManagementCard.tsx:296`, `PythonCodingLab.tsx:462,533,1072`, `StudentAccessRequestModal.tsx:284`, `GlobalQuizLeaderboardView.tsx:175,193,220,295`, `AdminOpportunitiesPage.tsx:160,211`, `AdminQuizManagementPage.tsx:227,318`, `AdminSaturdaySpecialPage.tsx:292,364,921`, `AIContentGeneratorPage.tsx:88,107,156`, `CourseManagementPage.tsx:157,214,238,285,641,1155`, `HomepageManagementPage.tsx:226`, `ResourcePublishingPage.tsx`, `StudentManagementPage.tsx:298,1252`, `SubAdminManagementPage.tsx:65,73,410`, `AdminLoginPage.tsx:44,229`, `StudentDashboardPage.tsx:298`, `StudentInterviewPrepPage.tsx:229`, `StudentPracticePage.tsx:123`, `StudentProfilePage.tsx:402`) | **No** |

---

## K. Missing Features and Incomplete Replacements

1. **Missing `quiz_questions` Composite Index (`submitQuizAttempt`):** `functions/src/quizAndCommunity.ts:27` runs `.where("quiz_id", "==", quizId).orderBy("order_index", "asc")`, which is missing from `firestore.indexes.json` and will fail in production Firestore without an index or in-memory sort.
2. **`GlobalQuizLeaderboardView` Local-Only Fallback:** `src/components/quizzes/GlobalQuizLeaderboardView.tsx:31` & `dataService.ts:11205` do not invoke the `getQuizLeaderboard` Cloud Function; students cannot see other students' rankings.
3. **Quiz Submission Local Fallback Bug:** If `submitQuizAttempt` throws, `dataService.ts:11087` falls back to local scoring without `quiz_answer_keys` (which students cannot read), resulting in 0% score.
4. **Missing Sub-Admin Course Auto-Assignment Trigger:** `handle_course_creation_assignment()` has no Firestore `onDocumentCreated("courses/{courseId}")` equivalent.
5. **Migration Script Storage Limitations:** `scripts/migrate-supabase-to-firebase.mjs` only lists top-level bucket entries (no recursive subfolder traversal) and does not rewrite Supabase Storage URLs inside Firestore documents.
6. **Forms Subsystem Frontend:** No UI exists in `src/` (same as Supabase).

---

## L. Data Transfer Verification and Record Counts

- **Verification Result:** **NOT TRANSFERRED** (`Cloud Firestore API` disabled on `skillnova-8c019`; `migrate-supabase-to-firebase.mjs` only executed in static `--dry-run` mode without live Supabase credentials).
- **Supabase Baseline (from Forensic Readiness Audit) vs. Firebase:**
  - `auth.users`: `15` in Supabase → `0` in Firebase
  - `profiles` / `user_roles` / `students`: `10` / `10` / `8` → `0` / `0` / `0`
  - `courses` / `course_enrollments` / `modules` / `topics` / `learning_resources` / `flashcards`: `1` / `9` / `20` / `7` / `20` / `85` → `0`
  - `quizzes` / `quiz_questions` / `quiz_answer_keys` / `quiz_attempts`: `2` / `10` / `10` / `2` → `0`
  - `student_progress` / `student_activities` / `student_saved_codes` / `practical_submissions`: `1` / `636` / `4` / `1` → `0`
  - `discussion_posts` / `discussion_likes` / `mentor_requests` / `mentor_request_replies`: `2` / `1` / `1` / `4` → `0`
  - `saturday_special` / `opportunities` / `homepage_settings` / `audit_logs`: `1` / `5` / `1` / `527` → `0`
  - `notifications` (`137`) → `0` in `notifications_archive`
  - `forms*` (`8` tables: `2 / 0 / 3 / 8 / 6 / 30 / 6 / 6`) → `0`
  - Storage buckets (`8`): `0` transferred

---

## M. Final Pending-Work Checklist

1. **Enable Firebase APIs & Blaze Plan:** Enable Cloud Firestore, Cloud Storage, Firebase Authentication (Email/Password), Cloud Functions, Cloud Scheduler, and Blaze billing on `skillnova-8c019`.
2. **Fix Pre-Deployment Code Gaps:**
   - Add `(quiz_id ASC, order_index ASC)` on `quiz_questions` to `firestore.indexes.json` (or sort in memory in `submitQuizAttempt`) and align `breakdown` return type.
   - Wire `GlobalQuizLeaderboardView.tsx` / `dataService.ts` to call the `getQuizLeaderboard` Cloud Function.
   - Update `scripts/migrate-supabase-to-firebase.mjs` for recursive Storage folder migration and legacy Supabase Storage URL rewriting.
   - (Optional) Add `onDocumentCreated("courses/{courseId}")` for sub-admin auto-assignment; rename `sync*FromSupabase` methods and UI "Supabase" strings.
3. **Deploy Firebase Infrastructure:** Run `npx firebase-tools deploy --only firestore:rules,firestore:indexes,storage,functions --project skillnova-8c019`.
4. **Execute & Verify Data Migration:** Run `node scripts/migrate-supabase-to-firebase.mjs` (live dry-run, then `--execute`), verify row counts, Auth bcrypt login, custom claims, and Storage files.
5. **End-to-End Live Testing:** Test student/admin/sub-admin login, `createStudent` / `updateStudent` / `deleteStudent`, quiz submission + leaderboard, file uploads/downloads, and `processScheduledReleases`.
6. **Final Cutover & Cleanup:** Deploy frontend with `VITE_FIREBASE_*` env vars, then remove `supabase/`, `SUPABASE_SETUP.md`, obsolete test scripts, and `"supabase"` CLI devDependency.
