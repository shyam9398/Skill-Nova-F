# FIREBASE SECURITY RULES REPORT

**Project:** SkillNova (`skillnova-8c019`)  
**Scope:** Complete security audit, hardened Firestore & Storage rules, and Firebase Emulator verification (no automatic production deployment executed).

---

## 1. Firebase Database Architecture Determination

Inspection of `firebase.json`, `src/services/firebase/firebaseClient.ts`, `src/`, and `functions/` confirms:
- **Cloud Firestore (`getFirestore`)**: **USED** as the primary database across all application collections (preserving all 51 Supabase-migrated tables plus `usernames` and `utr_registry`, including the unified `learning_resources` collection).
- **Firebase Authentication (`getAuth`)**: **USED** for user identity (`request.auth.uid`) and Admin-SDK-managed custom claims (`request.auth.token.role`, `request.auth.token.assignedCourses`).
- **Firebase Cloud Storage (`getStorage`)**: **USED** across all 8 buckets (`course-materials`, `course-roadmaps`, `saturday-special-materials`, `project-showcase`, `user-avatars`, `ai-docs`, `skillnova-form-submissions`, `skillnova-forms-assets`).
- **Firebase Cloud Functions (`getFunctions`)**: **USED** for privileged operations (`createStudent`, `updateStudent`, `deleteStudent`, `createSubAdmin`, `submitQuizAttempt`, `getQuizLeaderboard`, `toggleDiscussionLike`, `submitFormResponse`, notification triggers, and `processScheduledReleases`).
- **Firebase Realtime Database (`firebase/database` / `getDatabase`)**: **NOT USED**. Although `databaseURL` is present in `firebaseConfig`, no client or Cloud Function imports or calls Realtime Database APIs, and `firebase.json` does not configure a `database` block. Accordingly, **`database.rules.json` is not required or generated**.

---

## 2. Authentication, Identity & Role Enforcement

- **No frontend role trust:** Roles are derived exclusively from Firebase Auth custom claims (`request.auth.token.role`) with a read-only server-managed fallback to `user_roles/{request.auth.uid}` (`allow write: if false;`).
- **Self-elevation blocked:**
  - `user_roles/{userId}` and `usernames/{lowerUsername}` deny all client writes (`allow write: if false;`).
  - `profiles/{userId}` blocks students from modifying `id`, `email`, `username`, or `role`.
  - `students/{userId}` blocks students from modifying `user_id`, `status`, `batch_id`, or `enrollment_no`.
  - `sub_admins/{userId}` is writable only by `admin`.
- **Course-scoped Sub-Admins:** `canManageCourse(courseId)` permits `admin` or a `sub_admin` whose `request.auth.token.assignedCourses` or `sub_admins/{uid}.assigned_courses` contains `courseId`.

---

## 3. Hardened Rules Files & Key Security Fixes Applied

### A. Cloud Firestore ([firestore.rules](file:///c:/Users/burla/Downloads/Skill-Nova/firestore.rules))

1. **Closed cross-student `quiz_attempts` read leak:**
   - **Before:** `allow read` permitted students to read any attempt where `resource.data.is_first_attempt == true`.
   - **After:** Students can read **only** their own `quiz_attempts` (`resource.data.student_id == request.auth.uid`); global leaderboard reads go exclusively through the `getQuizLeaderboard` Cloud Function (which strips private fields). Client `create`/`update` remain `false` (server-side scoring only via `submitQuizAttempt`).
2. **Protected `practical_submissions` from student grade/status tampering:**
   - Students can create/update only their own submissions (`student_id == request.auth.uid`) with required string fields (`course_id`, `practical_id`), `status in ['draft', 'submitted']`, and cannot touch `student_id`, `grade`, `score`, `marks`, `feedback`, `reviewed_by`, or `reviewed_at`.
3. **Preserved unified `learning_resources` collection & release gating:**
   - `topics`, `learning_resources`, `presentations`, `presentation_slide_allocations`, `pdf_page_allocations`, `flashcards`, `interview_questions`, `saturday_special`, `saturday_special_resources`: readable by signed-in students only when `isReleasedStatus(resource.data)` (`release_status in ['released', 'published', 'active']` and `is_published != false`); writable only by `admin` / course-authorized `sub_admin` (`canManageCourse`).
4. **Validated student-owned & community writes:**
   - `student_saved_codes`: owner read/write/delete only, `code is string`.
   - `student_progress` & `student_activities`: owner-scoped (`student_id == request.auth.uid`) with required `course_id` / `activity_type` string checks; `delete` restricted to `admin`.
   - `discussion_posts`: owner updates cannot alter `author_id`, `likes_count`, or `replies_count` (counter integrity preserved via Cloud Functions / triggers).
   - `discussion_likes`: client writes disabled (`allow write: if false;`), managed via `toggleDiscussionLike`.
   - `mentor_requests`: owner read/create (`student_id == request.auth.uid`), staff update, admin delete. `mentor_request_replies`: readable by signed-in users (matching `syncMentorRequestRepliesFromSupabase`), create requires `author_id == request.auth.uid` and `request_id is string`.
5. **Notifications & Access Requests:**
   - `notifications`: readable by `isStaff()` or owner (`user_id == request.auth.uid || user_id == 'all'`); `create` allowed for `isStaff()` or self-notifications (`user_id == request.auth.uid` with `title` & `message` strings); owner `update` restricted to `['read', 'is_read', 'clicked_at', 'expires_at']`; `delete` restricted to `admin`.
   - `student_access_requests`: public `create` requires non-empty `full_name`, `email`, and `status == null || status == 'pending'` (prevents self-approval).
6. **Forms & Payments Subsystem (8 collections + `utr_registry`):**
   - `form_responses`, `form_response_answers`, `form_payment_details`, `form_file_uploads`: client `create: if false` (submitted via `submitFormResponse` Cloud Function); `read/update/delete` restricted to `isFormsAdmin()`. `utr_registry` denies all client reads/writes.
7. **Quiz Answer Keys & Audit Logs:**
   - `quiz_answer_keys`: `read, write: if isStaff();` (never readable by students or anonymous users).
   - `audit_logs`: `read, create: if isStaff();`, `update, delete: if false;` (append-only).

### B. Firebase Cloud Storage ([storage.rules](file:///c:/Users/burla/Downloads/Skill-Nova/storage.rules))

- **Fixed `delete` rule evaluation bug:** Separated `allow create, update` (where `request.resource != null` size and MIME-type validations apply) from `allow delete` (where `request.resource` is `null` in Firebase Storage).
- **Bucket Access Matrix:**
  - `course-materials`, `saturday-special-materials`: signed-in read; staff create/update (`<= 100 MB`) and delete.
  - `course-roadmaps`, `project-showcase`: public read; staff image create/update (`<= 20 MB` / `<= 10 MB`, `image/*`) and delete.
  - `user-avatars/{fileName}`: public read; owner (`fileName.matches(request.auth.uid + '\\..*')`) or staff image create/update (`<= 5 MB`) and delete.
  - `ai-docs`: staff-only read, create/update (`<= 50 MB`), and delete.
  - `skillnova-form-submissions`: public `create` (`<= 20 MB`) for form applicants; staff-only `read`, `update`, `delete`.
  - `skillnova-forms-assets`: public read; staff create/update (`<= 20 MB`) and delete.

---

## 4. Firebase Emulator Security Test Results

Command executed:
```powershell
npx --yes firebase-tools emulators:exec --only firestore,storage "npx vitest run tests/firebase.rules.test.ts"
```
Result: **Exit Code `0` — `Test Files 1 passed (1)`, `Tests 5 passed (5)`** ([tests/firebase.rules.test.ts](file:///c:/Users/burla/Downloads/Skill-Nova/tests/firebase.rules.test.ts)).

Verified assertions:
1. **Unauthenticated (`anon`)**: Can read published `courses` and submit valid `pending` `student_access_requests`; **denied** `quiz_answer_keys`, `profiles`, `quiz_attempts`, `audit_logs`, `learning_resources`, `status: 'approved'` access requests, and `course-materials` uploads.
2. **Student (`student-1`)**: Can read own `profiles`, write own `student_progress`, read released `learning_resources`, update `practical_submissions` (`code`, `status: 'submitted'`), read/update own `notifications`, create self-notification, upload/read own `user-avatars/{uid}.png`, and read `course-materials`; **denied** draft `learning_resources`, tampering with `practical_submissions.grade`/`status: 'graded'`, modifying `profiles.role`, reading `quiz_answer_keys`, reading other students' `profiles`/`quiz_attempts`/`notifications`, writing `courses`, deleting `course-materials`, or uploading to `ai-docs`.
3. **Sub-Admin (`subadmin-1`)**: Can read `quiz_answer_keys` and manage `learning_resources` for assigned `course-1` and create `courses`; **denied** managing `learning_resources` for unassigned `course-999`, deleting `courses`, or writing `user_roles`.
4. **Admin (`admin-1`)**: Can read `audit_logs`, `quiz_answer_keys`, manage `courses`, and upload/delete `course-materials`.

---

## 5. Production Deployment Status

**Not deployed automatically** (as instructed). When `skillnova-8c019` APIs/Blaze are enabled and you are ready to deploy rules:
```powershell
npx firebase-tools deploy --only firestore:rules,storage --project skillnova-8c019
```
