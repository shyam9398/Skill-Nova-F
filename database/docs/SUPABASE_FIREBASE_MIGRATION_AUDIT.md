# SkillNova – Complete Supabase to Firebase Migration Audit

**Audit Date:** 2026-12-09  
**Workspace:** `c:\Users\burla\Downloads\Skill-Nova`  
**Target Firebase Project:** `skillnova-8c019`  
**Legacy Supabase Project:** `ktjnzjhypwwtpciikwnf` (`https://ktjnzjhypwwtpciikwnf.supabase.co`)  
**Audit Mode:** Read-Only Inspection (no code, schema, rules, or data modified)

---

## A. Overall Migration Status

**Status: Code replaced but production migration pending**

### Summary Verdict
- **Frontend runtime:** `@supabase/supabase-js` has been uninstalled from `package.json` and `src/services/supabaseClient.ts` has been deleted. `AuthContext.tsx`, `dataService.ts`, and `storageService.ts` are wired to Firebase (`firebase/auth`, `firebase/firestore`, `firebase/storage`, `firebase/functions`) and pass `tsc -b && vite build` and `oxlint` (`0` errors).
- **Backend & Rules:** Cloud Functions v2 (`functions/src/*.ts`), `firestore.rules`, `firestore.indexes.json`, `storage.rules`, and `scripts/migrate-supabase-to-firebase.mjs` are implemented and compile cleanly (`npm --prefix functions run build` passes; `5/5` emulator rules tests pass in `tests/firebase.rules.test.ts`).
- **Production & Data Status:** **Not deployed and not migrated.** `Cloud Firestore API` is disabled (`HTTP 403`) on `skillnova-8c019`, Cloud Functions are not deployed (`Failed to list functions for skillnova-8c019`), and `scripts/migrate-supabase-to-firebase.mjs` has only run in static `--dry-run` mode. Production data, Auth users, and Storage objects still reside exclusively in Supabase.
- **Known Runtime Gap Found:** `GlobalQuizLeaderboardView.tsx` / `dataService.getQuizLeaderboard()` reads from local `this.quizAttemptsList` rather than invoking the `getQuizLeaderboard` Cloud Function, so students cannot view cross-student leaderboard rankings under strict Firestore `quiz_attempts` rules.

---

## B. Supabase-to-Firebase Migration Comparison

### B.1. All 51 Public Supabase Tables

| # | Supabase Component | Firebase Replacement | Implementation Status | Production Status | Remaining Work |
|---|---|---|---|---|---|
| 1 | `public.profiles` | Firestore `profiles` + `usernames` index | Implemented (`AuthContext.tsx`, `dataService.ts`, `authAdmin.ts`, `firestore.rules`) | Pending (Firestore API disabled) | Enable Firestore, deploy rules, run data migration |
| 2 | `public.user_roles` | Firestore `user_roles` + Auth Custom Claims (`role`) | Implemented (`AuthContext.tsx`, `authAdmin.ts`, `syncUserRoleClaims`, `firestore.rules`) | Pending | Deploy `syncUserRoleClaims`, run migration & claims sync |
| 3 | `public.students` | Firestore `students` | Implemented (`AuthContext.tsx`, `dataService.ts`, `authAdmin.ts`, `firestore.rules`) | Pending | Deploy rules, migrate `8` rows (plus resolve Account #5 gap) |
| 4 | `public.sub_admins` | Firestore `sub_admins` + Custom Claims (`assignedCourses`) | Implemented (`AuthContext.tsx`, `dataService.ts`, `authAdmin.ts`, `firestore.rules`) | Pending | Deploy `syncSubAdminCourseClaims` & rules |
| 5 | `public.batches` | Firestore `batches` (rules + migration map) | Rules & migration only (unused in `src/` UI, same as Supabase) | Pending | Migrate schema/collection if needed |
| 6 | `public.courses` | Firestore `courses` | Implemented (`dataService.ts`, `firestore.rules`) | Pending | Deploy rules, migrate `1` row |
| 7 | `public.course_enrollments` | Firestore `course_enrollments` (`{studentId}_{courseId}`) | Implemented (`dataService.ts`, `authAdmin.ts`, `firestore.rules`) | Pending | Deploy rules, migrate `9` rows |
| 8 | `public.modules` | Firestore `modules` | Implemented (`dataService.ts`, `firestore.rules`) | Pending | Deploy rules, migrate `20` rows |
| 9 | `public.sub_modules` | Firestore `sub_modules` | Implemented (`dataService.ts`, `firestore.rules`) | Pending | Deploy rules |
| 10 | `public.topics` | Firestore `topics` | Implemented (`dataService.ts`, `scheduler.ts`, `firestore.rules`) | Pending | Deploy rules & scheduler, migrate `7` rows |
| 11 | `public.learning_resources` | Firestore `learning_resources` | Implemented (`dataService.ts`, `scheduler.ts`, `firestore.rules`) | Pending | Deploy rules & scheduler, migrate `20` rows |
| 12 | `public.presentations` | Firestore `presentations` | Implemented (`dataService.ts`, `scheduler.ts`, `firestore.rules`) | Pending | Deploy rules & scheduler |
| 13 | `public.presentation_slide_allocations` | Firestore `presentation_slide_allocations` | Implemented (`dataService.ts`, `scheduler.ts`, `firestore.rules`) | Pending | Deploy rules & scheduler |
| 14 | `public.pdf_page_allocations` | Firestore `pdf_page_allocations` | Implemented (`dataService.ts`, `scheduler.ts`, `firestore.rules`) | Pending | Deploy rules & scheduler |
| 15 | `public.resource_views` | Firestore `resource_views` (rules + migration map) | Rules & migration only (unused in `src/` UI, same as Supabase) | Pending | Deploy rules |
| 16 | `public.quizzes` | Firestore `quizzes` | Implemented (`dataService.ts`, `scheduler.ts`, `firestore.rules`) | Pending | Deploy rules & scheduler, migrate `2` rows |
| 17 | `public.quiz_questions` | Firestore `quiz_questions` | Implemented (`dataService.ts`, `quizAndCommunity.ts`, `firestore.rules`) | Pending | Deploy rules, migrate `10` rows |
| 18 | `public.quiz_answer_keys` | Firestore `quiz_answer_keys` (staff-only rules) | Implemented (`dataService.ts` staff-only, `quizAndCommunity.ts`, `firestore.rules`) | Pending | Deploy rules, migrate `10` rows |
| 19 | `public.quiz_attempts` | Firestore `quiz_attempts` | Implemented (`dataService.ts`, `submitQuizAttempt`, `firestore.rules`) | Pending | Deploy rules & functions, migrate `2` rows; wire `getQuizLeaderboard` CF |
| 20 | `public.flashcards` | Firestore `flashcards` | Implemented (`dataService.ts`, `scheduler.ts`, `firestore.rules`) | Pending | Deploy rules & scheduler, migrate `85` rows |
| 21 | `public.interview_questions` | Firestore `interview_questions` | Implemented (`dataService.ts`, `scheduler.ts`, `firestore.rules`) | Pending | Deploy rules & scheduler |
| 22 | `public.practical_submissions` | Firestore `practical_submissions` | Implemented (`dataService.ts`, `firestore.rules`) | Pending | Deploy rules, migrate `1` row |
| 23 | `public.student_saved_codes` | Firestore `student_saved_codes` | Implemented (`dataService.ts`, `firestore.rules`) | Pending | Deploy rules, migrate `4` rows |
| 24 | `public.student_progress` | Firestore `student_progress` (`{studentId}_{courseId}`) | Implemented (`dataService.ts`, `firestore.rules`) | Pending | Deploy rules, migrate `1` row |
| 25 | `public.student_activities` | Firestore `student_activities` | Implemented (`dataService.ts`, `firestore.rules`) | Pending | Deploy rules, migrate `636` rows |
| 26 | `public.discussion_posts` | Firestore `discussion_posts` | Implemented (`dataService.ts`, `quizAndCommunity.ts`, `firestore.rules`) | Pending | Deploy rules & triggers, migrate `2` rows |
| 27 | `public.discussion_replies` | Firestore `discussion_replies` | Implemented (`dataService.ts`, `quizAndCommunity.ts`, `firestore.rules`) | Pending | Deploy rules & reply-count triggers |
| 28 | `public.discussion_likes` | Firestore `discussion_likes` (`{postId}_{userId}`) | Implemented in `toggleDiscussionLike` CF + `firestore.rules` + migration | Pending | Deploy `toggleDiscussionLike`, migrate `1` row |
| 29 | `public.mentor_requests` | Firestore `mentor_requests` | Implemented (`dataService.ts`, `firestore.rules`) | Pending | Deploy rules, migrate `1` row |
| 30 | `public.mentor_request_replies` | Firestore `mentor_request_replies` | Implemented (`dataService.ts`, `firestore.rules`) | Pending | Deploy rules, migrate `4` rows |
| 31 | `public.saturday_special` | Firestore `saturday_special` | Implemented (`dataService.ts`, `scheduler.ts`, `firestore.rules`) | Pending | Deploy rules & scheduler, migrate `1` row |
| 32 | `public.saturday_special_resources` | Firestore `saturday_special_resources` | Implemented (`dataService.ts`, `scheduler.ts`, `firestore.rules`) | Pending | Deploy rules & scheduler |
| 33 | `public.opportunities` | Firestore `opportunities` | Implemented (`dataService.ts`, `firestore.rules`) | Pending | Deploy rules, migrate `5` rows |
| 34 | `public.announcements` | Firestore `announcements` | Implemented (`dataService.ts`, `firestore.rules`, UI ticker preserved) | Pending | Deploy rules |
| 35 | `public.notifications` | Firestore `notifications_archive` (UI & live feature removed) | Intentionally decommissioned in UI; archived in `migrate-supabase-to-firebase.mjs` & read-only `firestore.rules` | Pending | Run migration to archive `137` historical rows |
| 36 | `public.homepage_settings` | Firestore `homepage_settings` | Implemented (`dataService.ts`, `firestore.rules`) | Pending | Deploy rules, migrate `1` row |
| 37 | `public.homepage_courses` | Firestore `homepage_courses` | Implemented (`dataService.ts`, `firestore.rules`) | Pending | Deploy rules |
| 38 | `public.projects` | Firestore `projects` | Implemented (`dataService.ts`, `firestore.rules`) | Pending | Deploy rules |
| 39 | `public.student_access_requests` | Firestore `student_access_requests` | Implemented (`dataService.ts`, `firestore.rules`) | Pending | Deploy rules |
| 40 | `public.student_access_request_events` | Firestore `student_access_request_events` (rules + migration) | Rules & migration only (unused in `src/` UI, same as Supabase) | Pending | Deploy rules |
| 41 | `public.ai_generation_jobs` | Firestore `ai_generation_jobs` | Implemented (`dataService.ts`, `firestore.rules`) | Pending | Deploy rules |
| 42 | `public.generated_summaries` | Firestore `generated_summaries` (rules + migration) | Rules & migration only (unused in `src/` UI, same as Supabase) | Pending | Deploy rules |
| 43 | `public.audit_logs` | Firestore `audit_logs` | Implemented (`dataService.ts`, `authAdmin.ts`, `firestore.rules`) | Pending | Deploy rules & functions, migrate `527` rows |
| 44 | `public.forms` | Firestore `forms` + `forms.ts` CFs | Backend/Rules/Migration implemented; **no UI in `src/`** (same as Supabase) | Pending | Deploy rules & CFs, migrate `2` rows |
| 45 | `public.form_admins` | Firestore `form_admins` + `requireFormsAdmin` | Backend/Rules/Migration implemented; no UI in `src/` | Pending | Deploy rules & CFs |
| 46 | `public.form_sections` | Firestore `form_sections` | Backend/Rules/Migration implemented; no UI in `src/` | Pending | Deploy rules & CFs, migrate `3` rows |
| 47 | `public.form_questions` | Firestore `form_questions` | Backend/Rules/Migration implemented; no UI in `src/` | Pending | Deploy rules & CFs, migrate `8` rows |
| 48 | `public.form_responses` | Firestore `form_responses` | Backend/Rules/Migration implemented; no UI in `src/` | Pending | Deploy rules & CFs, migrate `6` rows |
| 49 | `public.form_response_answers` | Firestore `form_response_answers` | Backend/Rules/Migration implemented; no UI in `src/` | Pending | Deploy rules & CFs, migrate `30` rows |
| 50 | `public.form_payment_details` | Firestore `form_payment_details` + `utr_registry` | Backend/Rules/Migration implemented; no UI in `src/` | Pending | Deploy rules & CFs, migrate `6` rows |
| 51 | `public.form_file_uploads` | Firestore `form_file_uploads` | Backend/Rules/Migration implemented; no UI in `src/` | Pending | Deploy rules & CFs, migrate `6` rows |

### B.2. All 8 Supabase Storage Buckets

| # | Supabase Component | Firebase Replacement | Implementation Status | Production Status | Remaining Work |
|---|---|---|---|---|---|
| 1 | `course-materials` | Firebase Storage `course-materials/{path}` | Implemented (`firebase/storageService.ts`, `storage.rules`) | Pending | Enable Storage, deploy `storage.rules`, migrate files |
| 2 | `course-roadmaps` | Firebase Storage `course-roadmaps/{path}` | Implemented (`firebase/storageService.ts`, `storage.rules`) | Pending | Enable Storage, deploy `storage.rules`, migrate files |
| 3 | `saturday-special-materials` | Firebase Storage `saturday-special-materials/{path}` | Implemented (`firebase/storageService.ts`, `storage.rules`) | Pending | Enable Storage, deploy `storage.rules`, migrate files |
| 4 | `project-showcase` | Firebase Storage `project-showcase/{path}` | Implemented (`firebase/storageService.ts`, `storage.rules`) | Pending | Enable Storage, deploy `storage.rules`, migrate files |
| 5 | `user-avatars` | Firebase Storage `user-avatars/{path}` | Implemented (`firebase/storageService.ts`, `storage.rules`) | Pending | Enable Storage, deploy `storage.rules`, migrate files |
| 6 | `ai-docs` | Firebase Storage `ai-docs/{path}` | Rules & migration implemented (`storage.rules`) | Pending | Enable Storage, deploy `storage.rules`, migrate files |
| 7 | `skillnova-form-submissions` | Firebase Storage `skillnova-form-submissions/{path}` | Rules & migration implemented (`storage.rules`; no `src/` UI) | Pending | Enable Storage, deploy `storage.rules`, migrate files |
| 8 | `skillnova-forms-assets` | Firebase Storage `skillnova-forms-assets/{path}` | Rules & migration implemented (`storage.rules`; no `src/` UI) | Pending | Enable Storage, deploy `storage.rules`, migrate files |

### B.3. All 39 PostgreSQL Functions & 4 Edge Functions

| # | Supabase Component | Firebase Replacement | Implementation Status | Production Status | Remaining Work |
|---|---|---|---|---|---|
| 1 | `handle_new_user()` | `createStudent` / `createSubAdmin` Cloud Functions + `syncUserRoleClaims` | Implemented (`functions/src/authAdmin.ts`) | Pending | Deploy Cloud Functions |
| 2–6 | `is_admin`, `is_sub_admin`, `is_sub_admin_or_admin`, `can_manage_course`, `can_access_course` | `firestore.rules` helpers (`isAdmin()`, `isSubAdmin()`, `isStaff()`, `canManageCourse()`) + `firebaseAdmin.ts` guards | Implemented (`firestore.rules`, `firebaseAdmin.ts`) | Pending | Deploy `firestore.rules` |
| 7 | `handle_course_creation_assignment()` | Client/Sub-admin course assignment in `dataService.ts` & `sub_admins` doc | Partial (sub-admin self-created courses are not auto-added via trigger) | Pending | Add Firestore `onDocumentCreated("courses/{courseId}")` trigger if sub-admins create courses |
| 8 | `submit_quiz_attempt(...)` | Cloud Function `submitQuizAttempt` (`functions/src/quizAndCommunity.ts`) | Implemented & wired in `dataService.ts` | Pending | Deploy Cloud Functions |
| 9 | `get_quiz_leaderboard(uuid)` | Cloud Function `getQuizLeaderboard` (`functions/src/quizAndCommunity.ts`) | **Partial** (CF implemented, **not called** by `dataService.ts` / `GlobalQuizLeaderboardView.tsx`) | Pending | Wire `GlobalQuizLeaderboardView` / `dataService` to call `getQuizLeaderboard` CF |
| 10 | `toggle_discussion_like(uuid)` | Cloud Function `toggleDiscussionLike` (`functions/src/quizAndCommunity.ts`) | Implemented & wired in `dataService.ts` | Pending | Deploy Cloud Functions |
| 11 | `sync_discussion_reply_count()` | Firestore triggers `onDiscussionReplyCreated` & `onDiscussionReplyDeleted` | Implemented (`functions/src/quizAndCommunity.ts`) | Pending | Deploy Cloud Functions |
| 12 | `process_scheduled_releases()` | Scheduled Function `processScheduledReleases` (`onSchedule("every 1 minutes")`) | Implemented (`functions/src/scheduler.ts`) | Pending | Enable Blaze + Cloud Scheduler, deploy Functions |
| 13–28 | `cleanup_expired_notifications()`, `click_notification()`, `notify_students_for_content()`, + 13 `handle_*_notification()` triggers | **Decommissioned** (notifications UI & cleanup removed per specification) | Intentionally removed | N/A | None |
| 29–30 | `check_is_forms_admin()`, `is_forms_admin(uuid)` | `requireFormsAdmin()` in `firebaseAdmin.ts` + `isFormsAdmin()` in `firestore.rules` | Implemented (backend/rules only; no `src/` UI) | Pending | Deploy rules & functions |
| 31 | `check_utr_available(text)` | Cloud Function `checkUtrAvailable` (`functions/src/forms.ts`) | Implemented (backend only; no `src/` UI) | Pending | Deploy Cloud Functions |
| 32 | `delete_question_safely(uuid)` | Cloud Function `deleteQuestionSafely` (`functions/src/forms.ts`) | Implemented (backend only; no `src/` UI) | Pending | Deploy Cloud Functions |
| 33 | `duplicate_form(uuid)` | Cloud Function `duplicateForm` (`functions/src/forms.ts`) | Implemented (backend only; no `src/` UI) | Pending | Deploy Cloud Functions |
| 34 | `get_public_form_by_slug(text)` | Cloud Function `getPublicFormBySlug` (`functions/src/forms.ts`) | Implemented (backend only; no `src/` UI) | Pending | Deploy Cloud Functions |
| 35 | `submit_form_response(jsonb)` | Cloud Function `submitFormResponse` (`functions/src/forms.ts`) | Implemented (backend only; no `src/` UI) | Pending | Deploy Cloud Functions |
| 36 | `set_forms_updated_at()` | Explicit `updated_at: new Date().toISOString()` in `forms.ts` | Implemented | Pending | Deploy Cloud Functions |
| 37 | `url_decode_text(text)` | Native JS `decodeURIComponent` | Native JS | N/A | None |
| 38–39 | Edge Functions: `create-student`, `update-student`, `delete-student`, `create-subadmin` | Cloud Functions `createStudent`, `updateStudent`, `deleteStudent`, `createSubAdmin` | Implemented & wired in `dataService.ts` | Pending | Deploy Cloud Functions |

### B.4. Auth, Security, Realtime & Scheduling

| Supabase Component | Firebase Replacement | Implementation Status | Production Status | Remaining Work |
|---|---|---|---|---|
| Supabase Auth (`signInWithPassword`, `onAuthStateChange`) | Firebase Auth (`signInWithEmailAndPassword`, `onAuthStateChanged`, `getIdTokenResult`) | Implemented in `AuthContext.tsx` | Pending | Import Auth users & claims via migration script |
| Row Level Security (`51` tables + `storage.objects`) | `firestore.rules` + `storage.rules` | Implemented & verified (`5/5` emulator tests pass) | Pending | Deploy `firestore.rules` & `storage.rules` |
| Realtime (`supabase_realtime` channel `skillnova_data_sync`) | Firestore `onSnapshot` listeners (`setupRealtimeChannel` in `dataService.ts`) | Implemented (role-scoped queries) | Pending | Enable Firestore & test live updates |
| `pg_cron` job `skillnova_scheduled_releases` (`* * * * *`) | `processScheduledReleases` (`onSchedule("every 1 minutes")`) | Implemented in `functions/src/scheduler.ts` | Pending | Enable Blaze + Cloud Scheduler & deploy |

---

## C. Fully Migrated Components (Code & Rules Complete, Pending Deployment)

1. **Frontend Firebase SDK & Client (`src/services/firebase/firebaseClient.ts`, `firestoreHelpers.ts`):** Single centralized initialization; zero `@supabase/supabase-js` imports anywhere in `src/`.
2. **Authentication & Session Restoration (`src/context/AuthContext.tsx`):** Canonical `@student.skillnova.edu` mapping, case-sensitive `username` check, `status === 'active'` enforcement, role verification via `user_roles` + ID token claims, and deferred dashboard sync.
3. **Storage Service (`src/services/firebase/storageService.ts`, `src/services/storageService.ts`):** Upload, signed download URL (`getDownloadURL`), and object deletion for course materials, roadmaps, Saturday Special files, project showcase images, and user avatars.
4. **Core LMS Data Layer (`src/services/dataService.ts`):** Courses, modules, sub-modules, topics, learning resources, presentations, slide allocations, PDF allocations, flashcards, interview questions, practical submissions, saved Python codes, roadmap progress, student activities, discussions, mentor requests, Saturday Special, opportunities, announcements, homepage settings/courses, projects, student access requests, AI generation jobs, and audit logs.
5. **Notifications Decommissioning:** Notification dropdowns and `/student/notifications` route removed cleanly from `Header.tsx`, `Navbar.tsx`, `App.tsx`, and `dataService.ts`, while `announcements` remain intact.
6. **Account Management Cloud Functions (`functions/src/authAdmin.ts`):** `createStudent`, `updateStudent`, `deleteStudent`, `createSubAdmin`, `syncUserRoleClaims`, `syncSubAdminCourseClaims`.
7. **Quiz Submission & Discussion Triggers (`functions/src/quizAndCommunity.ts`):** `submitQuizAttempt`, `toggleDiscussionLike`, `onDiscussionReplyCreated`, `onDiscussionReplyDeleted`.
8. **Scheduled Releases (`functions/src/scheduler.ts`):** `processScheduledReleases` covering all 9 scheduled entity types + quiz status transitions (`upcoming` → `active` → `closed`).
9. **Security Rules & Composite Indexes (`firestore.rules`, `firestore.indexes.json`, `storage.rules`):** Verified locally via `tests/firebase.rules.test.ts` (`5/5` passed in Firebase Emulator Suite).

---

## D. Partially Migrated Components

1. **Quiz Leaderboard (`getQuizLeaderboard`):**
   - **Implemented:** `functions/src/quizAndCommunity.ts` exports `getQuizLeaderboard` (`onCall`) which aggregates first-attempt scores from `quiz_attempts` securely on the server.
   - **Missing:** `dataService.getQuizLeaderboard(quizId)` (`src/services/dataService.ts:11205`) still computes rankings synchronously from `this.quizAttemptsList`, and `GlobalQuizLeaderboardView.tsx` calls `dataService.getQuizLeaderboard(quiz.id)`. Because `firestore.rules` restricts `quiz_attempts` reads to `isStaff() || resource.data.student_id == request.auth.uid`, students will only see their own attempt in the leaderboard until `GlobalQuizLeaderboardView.tsx` / `dataService.ts` invokes the `getQuizLeaderboard` Cloud Function.
2. **Sub-Admin Auto-Course Assignment (`handle_course_creation_assignment`):**
   - **Implemented:** Sub-admin course permissions (`assigned_courses` + custom claims) are enforced in `firestore.rules` and `syncSubAdminCourseClaims`.
   - **Missing:** No Firestore `onDocumentCreated("courses/{courseId}")` trigger automatically appends a newly created course ID to the creating sub-admin's `sub_admins.assigned_courses` array.
3. **Forms Subsystem (`functions/src/forms.ts`):**
   - **Implemented:** All 5 Forms Cloud Functions (`checkUtrAvailable`, `getPublicFormBySlug`, `submitFormResponse`, `duplicateForm`, `deleteQuestionSafely`), all 8 `forms*` + `utr_registry` Firestore rules, both Storage bucket rules, and migration mappings.
   - **Missing:** No frontend UI exists in `src/` (same as in the original Supabase codebase, where Forms was an undocumented backend-only subsystem).
4. **Migration Script Storage URL Rewriting (`scripts/migrate-supabase-to-firebase.mjs`):**
   - **Implemented:** Copies objects from all 8 Supabase Storage buckets to Firebase Storage `{bucket}/{name}` and migrates all 51 tables.
   - **Missing:** Does not automatically rewrite historical `https://ktjnzjhypwwtpciikwnf.supabase.co/storage/v1/object/...` URLs stored inside existing Firestore fields (`learning_resources.url`, `courses.thumbnail_url`, `profiles.avatar_url`, etc.) to Firebase Storage URLs, nor handle nested subfolder recursion in Storage buckets if objects live deeper than top-level prefix.

---

## E. Not Migrated Components

- **Intentional Decommissioning (Not Missing):** The `notifications` feature (`cleanup_expired_notifications()`, `click_notification()`, `notify_students_for_content()`, and 13 notification triggers) was intentionally removed from the application UI/runtime per project requirements, with historical rows preserved in `notifications_archive`.
- **Unconnected / Legacy Tables:** `batches`, `resource_views`, `student_access_request_events`, and `generated_summaries` have Firestore security rules and migration mappings, but no active UI consumers in `src/` (matching their unused state in Supabase).
- **Production Infrastructure & Live Data:** Nothing is deployed or migrated to `skillnova-8c019` yet because `Cloud Firestore API` is disabled (`HTTP 403`).

---

## F. Remaining Supabase References

| Location | Exact Reference / Lines | Classification | Active Runtime Dependency? |
|---|---|---|---|
| `package.json:38`, `package-lock.json:36, 2459–2571, 5058–5079` | `"supabase": "^3.5.0"` (CLI devDependency) | Configuration / CLI devDependency | **No** (`@supabase/supabase-js` removed) |
| `supabase/` (`migrations/*`, `functions/*`, `schema.sql`, `README.md`, `fix_inserts.py`, `.temp/*`) | Legacy Supabase SQL migrations, Edge Functions, `.temp/project-ref` (`ktjnzjhypwwtpciikwnf`) | Historical / Legacy Backend Source (needed until migration executes) | **No** |
| `SUPABASE_SETUP.md:1–109` | Setup documentation referencing `supabase.com`, `VITE_SUPABASE_*` | Historical documentation | **No** |
| `.gitignore:31–33` | `# Supabase local secrets`, `supabase/.env` | Configuration | **No** |
| `scripts/migrate-supabase-to-firebase.mjs` | Reads `SUPABASE_URL` & `SUPABASE_SERVICE_ROLE_KEY` | Migration-only script | **No** (one-time CLI script) |
| `test_concurrent_quiz.cjs:2–125`, `scripts/verify-learning-content-persistence.js:1–276`, `scripts/verify-learning-resources-unified.js` | `require('@supabase/supabase-js')`, `https://ktjnzjhypwwtpciikwnf.supabase.co` | Obsolete test scripts (now broken since `@supabase/supabase-js` is uninstalled) | **No** (obsolete scripts) |
| `src/services/dataService.ts` | Legacy method names `sync*FromSupabase` (e.g. lines `1410`, `1777`, `2029`+) & `persistQuizQuestionsToSupabase` | Obsolete naming only (all internals use Firebase SDK) | **No** |
| `src/` UI components (`LiveMeetingManagementCard.tsx:296`, `PythonCodingLab.tsx:462,533,1072`, `StudentAccessRequestModal.tsx:284`, `GlobalQuizLeaderboardView.tsx:175,193,220,295`, `AdminOpportunitiesPage.tsx:160,211`, `AdminQuizManagementPage.tsx:227,318`, `AdminSaturdaySpecialPage.tsx:292,364,921`, `AIContentGeneratorPage.tsx:88,107,156`, `CourseManagementPage.tsx:157,214,238,285,641,1155`, `HomepageManagementPage.tsx:226`, `ResourcePublishingPage.tsx` ~16 lines, `StudentManagementPage.tsx:298,1252`, `SubAdminManagementPage.tsx:65,73,410`, `AdminLoginPage.tsx:44,229`, `StudentDashboardPage.tsx:298`, `StudentInterviewPrepPage.tsx:229`, `StudentPracticePage.tsx:123`, `StudentProfilePage.tsx:402`, `LandingPage.tsx:495`, `mockData.ts:829,831`) | UI copy strings ("Saving to Supabase...", "Synced with Supabase"), comments, and mock post tags | Cosmetic UI text / historical copy | **No** |
| `functions/src/authAdmin.ts`, `functions/src/scheduler.ts` | Comments mentioning Supabase equivalents | Historical comments | **No** |

---

## G. Data Migration Status

- **Migration code implemented:** Yes — `scripts/migrate-supabase-to-firebase.mjs`
- **Migration dry-run completed:** Static plan dry-run executed (`Tables mapped: 51`, `Storage buckets mapped: 8`), without live `SUPABASE_URL`/`SUPABASE_SERVICE_ROLE_KEY` credentials.
- **Data migration executed:** **NO**
- **Data verified in Firebase:** **NO** (`Cloud Firestore API` returned `HTTP 403` disabled on `skillnova-8c019`).

| Dataset | Supabase Live Count (from Readiness Audit) | Firebase Firestore/Auth Count | Migration Status |
|---|---:|---:|---|
| Auth Users (`auth.users`) | 15 (`8` complete students, `1` missing `students` row, `4` orphans, `1` admin, `1` unconfirmed) | **0 (Not Migrated)** | Pending `--execute` + password hash verification |
| Core Identity (`profiles`, `user_roles`, `students`, `sub_admins`) | 10 / 10 / 8 / 0 | **0 (Not Migrated)** | Pending |
| Curriculum (`courses`, `course_enrollments`, `modules`, `topics`, `learning_resources`, `flashcards`) | 1 / 9 / 20 / 7 / 20 / 85 | **0 (Not Migrated)** | Pending |
| Assessments (`quizzes`, `quiz_questions`, `quiz_answer_keys`, `quiz_attempts`) | 2 / 10 / 10 / 2 | **0 (Not Migrated)** | Pending |
| Student Activity & Community (`student_progress`, `student_activities`, `student_saved_codes`, `practical_submissions`, `discussion_posts`, `discussion_likes`, `mentor_requests`, `mentor_request_replies`) | 1 / 636 / 4 / 1 / 2 / 1 / 1 / 4 | **0 (Not Migrated)** | Pending |
| Operations & Content (`saturday_special`, `opportunities`, `homepage_settings`, `audit_logs`, `notifications`) | 1 / 5 / 1 / 527 / 137 | **0 (Not Migrated)** | Pending (`notifications` → `notifications_archive`) |
| Forms Subsystem (`forms`, `form_sections`, `form_questions`, `form_responses`, `form_response_answers`, `form_payment_details`, `form_file_uploads`) | 2 / 3 / 8 / 6 / 30 / 6 / 6 | **0 (Not Migrated)** | Pending |
| Storage Objects (`8` buckets) | Present in Supabase (exact count unverified in this check) | **0 (Not Migrated)** | Pending |

---

## H. Security and Functionality Gaps

1. **Firebase APIs & Billing Not Enabled (`BLOCKER`):** `firestore.googleapis.com` is disabled (`HTTP 403`) on `skillnova-8c019`; Cloud Functions & Cloud Scheduler require the Blaze plan.
2. **Student Global Leaderboard Gap:** `GlobalQuizLeaderboardView.tsx` uses client-side `dataService.getQuizLeaderboard()` instead of the `getQuizLeaderboard` Cloud Function, so students will only see their own attempts on closed quiz leaderboards.
3. **Storage URL Rewriting & Nested Folders:** `scripts/migrate-supabase-to-firebase.mjs` only lists top-level entries per bucket (needs recursive prefix traversal if folders exist) and does not rewrite existing Supabase Storage public URLs inside migrated Firestore documents.
4. **Password Hash Verification:** Supabase Auth uses bcrypt hashes (`$2a$` / `$2b$`), which `fbAuth.importUsers(..., { hash: { algorithm: "BCRYPT" } })` supports, **but** live login with migrated hashes has not yet been tested against Firebase Auth.
5. **Sub-Admin Course Creation Trigger:** No `onDocumentCreated("courses/{courseId}")` trigger exists to auto-assign newly created courses to a sub-admin creator.
6. **Cosmetic Supabase Copy & Obsolete Scripts:** 39+ UI text strings in `src/` still say "Supabase", and 3 obsolete test scripts (`test_concurrent_quiz.cjs`, `scripts/verify-*.js`) still import `@supabase/supabase-js`.

---

## I. Final Pending-Work Checklist (Ordered)

1. **Enable Firebase Services & Billing:** In Firebase Console for `skillnova-8c019`, enable **Cloud Firestore**, **Cloud Storage**, **Firebase Authentication (Email/Password)**, **Cloud Functions**, **Cloud Scheduler**, and upgrade to the **Blaze** plan.
2. **Fix Remaining Code Gaps (Before Cutover):**
   - Wire `GlobalQuizLeaderboardView.tsx` / `dataService.ts` to call the `getQuizLeaderboard` Cloud Function for students.
   - Update `scripts/migrate-supabase-to-firebase.mjs` to recursively copy nested Storage folders and rewrite legacy `ktjnzjhypwwtpciikwnf.supabase.co/storage/v1/object/...` URLs to Firebase Storage URLs.
   - (Optional) Add `onDocumentCreated("courses/{courseId}")` in `functions/src/` for sub-admin auto-assignment, and clean up UI strings mentioning "Supabase" + obsolete test scripts.
3. **Deploy Firebase Backend & Rules:**
   ```powershell
   npx firebase-tools deploy --only firestore:rules,firestore:indexes,storage,functions --project skillnova-8c019
   ```
4. **Execute Data, Auth & Storage Migration:**
   - Run `node scripts/migrate-supabase-to-firebase.mjs` (live dry-run) with `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, and `GOOGLE_APPLICATION_CREDENTIALS` to verify source counts.
   - Run `node scripts/migrate-supabase-to-firebase.mjs --execute` and verify row counts, custom claims, and Storage objects in Firebase Console.
5. **End-to-End Verification Against Live Firebase:**
   - Test student login (migrated password + canonical username), admin/sub-admin login, `createStudent` / `updateStudent` / `deleteStudent`, quiz submission + leaderboard, file upload/download, and `processScheduledReleases`.
6. **Production Frontend Cutover & Supabase Decommission:**
   - Set `VITE_FIREBASE_*` environment variables in Vercel/production and deploy frontend.
   - Remove `supabase/`, `SUPABASE_SETUP.md`, obsolete `verify-*.js` / `test_concurrent_quiz.cjs`, and `"supabase"` devDependency only after live Firebase verification passes.
