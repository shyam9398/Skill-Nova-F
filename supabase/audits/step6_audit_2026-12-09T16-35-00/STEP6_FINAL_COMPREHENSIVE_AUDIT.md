# SKILL NOVA — STEP 6 FINAL COMPREHENSIVE DATA EXISTENCE, BACKUP & MIGRATION READINESS AUDIT

- **Generated At**: 2026-12-09T16:37:00+05:30
- **Workspace**: `C:\Users\burla\Downloads\Skill-Nova`
- **Source Supabase Project**: `ktjnzjhypwwtpciikwnf`
- **Target Firebase Project**: `skillnova-8c019` (FREE Spark plan preserved; zero Blaze billing)
- **Verified Backup Inspected**: `supabase/backups/full_export_2026-12-09T10-21-14-684Z`
- **Machine-Readable Artifacts**:
  - `step6_audit_report.json`
  - `step6_tables_audit.csv`
  - `step6_storage_audit.csv`

---

## 1. Overall Data Preservation Status

- **Backup Integrity**: **VERIFIED PRESENT** — All **51** mapped table JSON files exist, parse as valid JSON arrays, and match `backup_report.json` (`51/51` tables succeeded, `0` failed).
- **Live Source Cross-Check**: **REQUIRES MANUAL REVIEW** — `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are not present in `.env` or environment, and `supabase-full-backup/verify-source-row-counts.sql` output has not yet been saved locally. Therefore live Supabase row counts could not be independently re-queried in this session.
- **Included Migration Scope**: **43** non-form tables (`1,515` total records) and **6** non-form Storage buckets (`2` files in `user-avatars`, `0` in the other 5).
- **Excluded Scope**: **8** form-system tables and **2** form-system Storage buckets (`skillnova-form-submissions`, `skillnova-forms-assets`), preserved in the local backup but excluded from Firebase migration.

---

## 2. All 51 Database Table Verification Results

Every table JSON in `supabase/backups/full_export_2026-12-09T10-21-14-684Z/tables/` exists, is valid JSON, has `0` duplicate deterministic document IDs, and matches `backup_report.json`.

### 2A. 43 Included Non-Form Tables (1,515 Records)

| # | Table → Firestore Collection | Live Source | Backup Count | JSON Valid | Dup IDs | Max Bytes | Status |
|---:|---|---:|---:|:---:|---:|---:|---|
| 1 | `profiles` | *Unverified (no live creds)* | 10 | Yes | 0 | 409 | VERIFIED PRESENT |
| 2 | `user_roles` | *Unverified* | 10 | Yes | 0 | 212 | VERIFIED PRESENT |
| 3 | `students` | *Unverified* | 8 | Yes | 0 | 263 | REQUIRES MANUAL REVIEW (1 student missing row) |
| 4 | `sub_admins` | *Unverified* | 0 | Yes | 0 | 0 | VERIFIED PRESENT (empty) |
| 5 | `courses` | *Unverified* | 1 | Yes | 0 | 3,715 | VERIFIED PRESENT |
| 6 | `course_enrollments` | *Unverified* | 9 | Yes | 0 | 217 | REQUIRES MANUAL REVIEW (1 missing `students` FK) |
| 7 | `modules` | *Unverified* | 20 | Yes | 0 | 240 | VERIFIED PRESENT |
| 8 | `sub_modules` | *Unverified* | 0 | Yes | 0 | 0 | VERIFIED PRESENT (empty) |
| 9 | `topics` | *Unverified* | 7 | Yes | 0 | 867 | VERIFIED PRESENT |
| 10 | `learning_resources` | *Unverified* | 20 | Yes | 0 | 7,458 | VERIFIED PRESENT |
| 11 | `presentations` | *Unverified* | 0 | Yes | 0 | 0 | VERIFIED PRESENT (empty; PPTs stored in `learning_resources`) |
| 12 | `presentation_slide_allocations` | *Unverified* | 0 | Yes | 0 | 0 | VERIFIED PRESENT (empty) |
| 13 | `pdf_page_allocations` | *Unverified* | 0 | Yes | 0 | 0 | VERIFIED PRESENT (empty) |
| 14 | `flashcards` | *Unverified* | 85 | Yes | 0 | 957 | VERIFIED PRESENT |
| 15 | `interview_questions` | *Unverified* | 0 | Yes | 0 | 0 | VERIFIED PRESENT (empty; stored in `learning_resources`) |
| 16 | `quizzes` | *Unverified* | 2 | Yes | 0 | 483 | VERIFIED PRESENT |
| 17 | `quiz_questions` | *Unverified* | 10 | Yes | 0 | 581 | VERIFIED PRESENT |
| 18 | `quiz_answer_keys` | *Unverified* | 10 | Yes | 0 | 346 | VERIFIED PRESENT |
| 19 | `quiz_attempts` | *Unverified* | 2 | Yes | 0 | 987 | VERIFIED PRESENT |
| 20 | `student_progress` | *Unverified* | 1 | Yes | 0 | 408 | VERIFIED PRESENT |
| 21 | `student_activities` | *Unverified* | 636 | Yes | 0 | 554 | VERIFIED PRESENT (7 legacy malformed telemetry URLs) |
| 22 | `student_saved_codes` | *Unverified* | 4 | Yes | 0 | 386 | VERIFIED PRESENT |
| 23 | `practical_submissions` | *Unverified* | 1 | Yes | 0 | 483 | VERIFIED PRESENT |
| 24 | `discussion_posts` | *Unverified* | 2 | Yes | 0 | 521 | VERIFIED PRESENT |
| 25 | `discussion_replies` | *Unverified* | 0 | Yes | 0 | 0 | VERIFIED PRESENT (empty) |
| 26 | `discussion_likes` | *Unverified* | 1 | Yes | 0 | 191 | VERIFIED PRESENT |
| 27 | `mentor_requests` | *Unverified* | 1 | Yes | 0 | 401 | VERIFIED PRESENT |
| 28 | `mentor_request_replies` | *Unverified* | 4 | Yes | 0 | 216 | VERIFIED PRESENT |
| 29 | `saturday_special` | *Unverified* | 1 | Yes | 0 | 791 | VERIFIED PRESENT |
| 30 | `saturday_special_resources` | *Unverified* | 0 | Yes | 0 | 0 | VERIFIED PRESENT (empty) |
| 31 | `opportunities` | *Unverified* | 5 | Yes | 0 | 680 | VERIFIED PRESENT (2 placeholder URLs) |
| 32 | `announcements` | *Unverified* | 0 | Yes | 0 | 0 | VERIFIED PRESENT (empty) |
| 33 | `notifications` | *Unverified* | 137 | Yes | 0 | 660 | VERIFIED PRESENT |
| 34 | `homepage_settings` | *Unverified* | 1 | Yes | 0 | 1,388 | VERIFIED PRESENT |
| 35 | `homepage_courses` | *Unverified* | 0 | Yes | 0 | 0 | VERIFIED PRESENT (empty) |
| 36 | `projects` | *Unverified* | 0 | Yes | 0 | 0 | VERIFIED PRESENT (empty) |
| 37 | `student_access_requests` | *Unverified* | 0 | Yes | 0 | 0 | VERIFIED PRESENT (empty) |
| 38 | `audit_logs` | *Unverified* | 527 | Yes | 0 | 509 | VERIFIED PRESENT |
| 39 | `batches` | *Unverified* | 0 | Yes | 0 | 0 | VERIFIED PRESENT (empty) |
| 40 | `resource_views` | *Unverified* | 0 | Yes | 0 | 0 | VERIFIED PRESENT (empty) |
| 41 | `student_access_request_events` | *Unverified* | 0 | Yes | 0 | 0 | VERIFIED PRESENT (empty) |
| 42 | `ai_generation_jobs` | *Unverified* | 0 | Yes | 0 | 0 | VERIFIED PRESENT (empty) |
| 43 | `generated_summaries` | *Unverified* | 0 | Yes | 0 | 0 | VERIFIED PRESENT (empty) |

### 2B. 8 Excluded Form Tables (Preserved in Backup Only)

| # | Table | Migration Scope | Backup Count | JSON Valid | Status |
|---:|---|---|---:|:---:|---|
| 44 | `forms` | EXCLUDED_FORM_TABLE | 4 | Yes | NOT APPLICABLE (excluded) |
| 45 | `form_admins` | EXCLUDED_FORM_TABLE | 2 | Yes | NOT APPLICABLE (excluded) |
| 46 | `form_sections` | EXCLUDED_FORM_TABLE | 1 | Yes | NOT APPLICABLE (excluded) |
| 47 | `form_questions` | EXCLUDED_FORM_TABLE | 35 | Yes | NOT APPLICABLE (excluded) |
| 48 | `form_responses` | EXCLUDED_FORM_TABLE | 12 | Yes | NOT APPLICABLE (excluded) |
| 49 | `form_response_answers` | EXCLUDED_FORM_TABLE | 0 | Yes | NOT APPLICABLE (excluded) |
| 50 | `form_payment_details` | EXCLUDED_FORM_TABLE | 7 | Yes | NOT APPLICABLE (excluded) |
| 51 | `form_file_uploads` | EXCLUDED_FORM_TABLE | 0 | Yes | NOT APPLICABLE (excluded) |

---

## 3. All 8 Storage Bucket Verification Results

| Bucket | Visibility | Scope | Inventory | Downloaded | Missing | File Details / Integrity | Status |
|---|---|---|---:|---:|---:|---|---|
| `course-materials` | Private | INCLUDED | 0 | 0 | 0 | Empty bucket | VERIFIED PRESENT (empty) |
| `course-roadmaps` | Public | INCLUDED | 0 | 0 | 0 | Empty bucket | VERIFIED PRESENT (empty) |
| `saturday-special-materials` | Private | INCLUDED | 0 | 0 | 0 | Empty bucket | VERIFIED PRESENT (empty) |
| `project-showcase` | Public | INCLUDED | 0 | 0 | 0 | Empty bucket | VERIFIED PRESENT (empty) |
| `user-avatars` | Public | INCLUDED | 2 | 2 | 0 | `.jpeg` (`182,103` B, `VALID_JPEG_HEADER`, DB-referenced) & `.png` (`64,690` B, `VALID_PNG_HEADER`, unreferenced) | VERIFIED PRESENT |
| `ai-docs` | Private | INCLUDED | 0 | 0 | 0 | Empty bucket | VERIFIED PRESENT (empty) |
| `skillnova-form-submissions` | Private | EXCLUDED | 24 | 0 | 24 | Private forms bucket (HTTP 400 in earlier download) | NOT APPLICABLE (excluded form bucket) |
| `skillnova-forms-assets` | Public | EXCLUDED | 8 | 8 | 0 | `.png` / `.jpeg` | NOT APPLICABLE (excluded form bucket) |

---

## 4. PPT and Presentation Verification
- **`presentations` table**: `0` rows; **`presentation_slide_allocations`**: `0` rows.
- **`learning_resources` (`resource_type = "presentation"`)**: **5 PPT presentations** exist (**VERIFIED PRESENT**):
  - `3` released + `2` scheduled.
  - All `5` are external Google Slides URLs (`docs.google.com/presentation/d/...`), all verified **HTTP `200` OK** via safe read-only HTTP checks.
  - Because they are hosted on Google Slides rather than Supabase Storage, there are no `.ppt`/`.pptx` binary files in the Storage buckets (`course-materials` has `0` files).

## 5. Notes and PDF Verification
- **`pdf_page_allocations` table**: `0` rows; **`topics.pdf_url` / `topics.drive_notes_link`**: `0` non-empty.
- **`learning_resources` (`resource_type = "notes"`)**: **5 Course Notes** exist (**VERIFIED PRESENT**):
  - `3` released + `2` scheduled.
  - All `5` are external Google Docs URLs (`docs.google.com/document/d/...`), all verified **HTTP `200` OK**.
- **`topics`**: `7` topics (`2` with `recording_link` on `youtu.be`, verified HTTP `204` reachable).

## 6. Saturday Special Verification
- **`saturday_special`**: **1 record** (**VERIFIED PRESENT**), with `cover_image` (Unsplash JPEG, HTTP `200`), `recording_url`, `release_status`, `is_published`, and `is_upcoming`.
- **`saturday_special_resources`**: `0` rows; **`saturday-special-materials` bucket**: `0` files; `ppt_url`/`slides_url`/`notes_url`/`doc_url` on the 1 `saturday_special` row are empty.

## 7. Interview Question Verification
- **`interview_questions` table**: `0` rows.
- **`learning_resources` (`resource_type = "document"`, titled `[Interview Doc] ...`)**: **5 Interview Question documents** exist (**VERIFIED PRESENT**):
  - `3` released + `2` scheduled.
  - All `5` are external Google Docs URLs (`docs.google.com/document/d/...`), all verified **HTTP `200` OK**.

## 8. Flashcard Verification
- **`flashcards` table**: **85 cards** (**VERIFIED PRESENT**), all `85/85` have non-empty front (`question`) and back (`answer`) content, `0` image/attachment references.
- **`learning_resources` (`[Flashcards] Deck (... Cards)`)**: **5 unified deck entries** (`15 + 15 + 25 + 15 + 15 = 85` cards; `3` released + `2` scheduled).

## 9. Quiz and Question Verification
- **`quizzes`**: **2** quizzes (both `status: "closed"`) — **VERIFIED PRESENT**.
- **`quiz_questions`**: **10** questions (`10/10` linked to valid `quizzes.id`) — **VERIFIED PRESENT**.
- **`quiz_answer_keys`**: **10** answer keys (`10/10` linked to valid `quiz_questions.id`; values redacted) — **VERIFIED PRESENT**.
- **`quiz_attempts`**: **2** attempts (`2/2` linked to valid `quizzes.id` and `profiles.id`, `2/2` have `is_first_attempt: true`, `2/2` have numeric `score` and `answers` object, `0` duplicate `(quiz_id, student_id)` pairs) — **VERIFIED PRESENT** and **100% compatible** with `quiz_attempt_locks/${quizId}_${uid}` and the pre-transaction fallback check in [skillnovaApi.mjs](file:///c:/Users/burla/Downloads/Skill-Nova/server/skillnovaApi.mjs).

## 10. Student, Profile and Authentication Verification (Redacted)
- **Supabase Auth Backup (`auth/auth_users.json`)**: **15** users (`14` confirmed, `1` unconfirmed). Password hashes are **not** included in the sanitized export (`passwordHashAvailableInSanitizedExport: false`).
- **Database Identity Tables**: `10` `profiles`, `10` `user_roles` (`9` `student`, `1` `admin`), `8` `students`, `0` `sub_admins`, `9` `course_enrollments`.
- **Inconsistent Records (`REQUIRES MANUAL REVIEW`)**:
  1. **5 Orphan Auth Accounts**: `5` Auth users have no `profiles`, `user_roles`, or `students` rows.
  2. **1 Student-Role Account Missing `students` Row**: `1` user has `profiles`, `user_roles` (`student`), and `1` `course_enrollments` row, but no `students` record (`course_enrollments.student_id -> students.user_id` has `1` missing reference).
- **Super Admin Preservation**: Protected Super Admin (`WrCuFWu6TDSRCzyBu7Hcw3htWwj1`) is explicitly guarded in [migrate-supabase-to-firebase.mjs](file:///c:/Users/burla/Downloads/Skill-Nova/scripts/migrate-supabase-to-firebase.mjs).

## 11. Images, Attachments and External Links Verification
- **49 unique external/storage URLs** checked across all 43 tables:
  - **46/49 OK**: Unsplash avatars/covers (`200`), Google Docs & Slides (`200`), Google Drive demo video (`200`), Google Meet (`200`), WhatsApp group & QR API (`200`), YouTube (`204`), DRC Systems thumbnail (`200`), Google/Atlassian/Microsoft careers (`200`), Supabase public avatar (`200`).
  - **3/49 Failed**:
    1. `student_activities.item_id` (7 historical telemetry rows): malformed string `https://docs.google.com/presenthttps://docs.google.com...` (**HTTP `404`**, telemetry log only; live `learning_resources` URL is valid).
    2. `opportunities.apply_url`: `careers.example.com` (**DNS/TypeError**, placeholder seed).
    3. `opportunities.apply_url`: `hackathon.skillnova.edu` (**DNS/TypeError**, placeholder seed).

## 12. Missing Records, Files and Broken References
- **Foreign Keys (24/25 clean)**: `course_enrollments.student_id -> students.user_id` has **1** missing reference (`9` total, `1` missing). All other 24 FK checks have `0` missing references.
- **Unreferenced Local File**: `1` `.png` file in `user-avatars` is backed up locally with a valid PNG header (`64,690` B) but is not currently referenced by any `profiles.avatar_url` row.
- **Form Bucket**: `skillnova-form-submissions` has `0/24` downloaded files (excluded from Skill Nova migration).

## 13. Firebase Migration Dry-Run Results
- `node scripts/migrate-supabase-to-firebase.mjs --dry-run`: **Passed** (`exit 0`, static mode, `43` tables, `6` buckets, `skillnova-8c019`).
- Backup dry-run validation: `0` duplicate doc IDs, max doc size `7,458` bytes (vs `1,048,576`-byte Firestore limit), `1:1` collection mappings verified, `33/33` automated tests passing (`firebase.rules.test.ts` `5/5`, `stage2.emulator.e2e.test.ts` `4/4`, unit/backup/migration tests `24/24`).

## 14. Items Ready for Migration
- All **43** non-form table backups (`1,515` records) and `user-avatars` (`2` files, `246,793` bytes).
- Unified `learning_resources` (`20` items: 5 PPTs, 5 Notes, 5 Interview Docs, 5 Flashcard Decks), `flashcards` (`85`), `quizzes` (`2`), `quiz_questions` (`10`), `quiz_answer_keys` (`10`), `quiz_attempts` (`2`), `modules` (`20`), `topics` (`7`), `courses` (`1`), `saturday_special` (`1`), `notifications` (`137`), `audit_logs` (`527`), `student_activities` (`636`).

## 15. Items Requiring Correction / Confirmation Before Migration
1. **Live Source Count Comparison**: Run `supabase-full-backup/verify-source-row-counts.sql` in Supabase SQL Editor (or run dry-run with `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY`) to confirm live row counts match the `2026-12-09T10-21-14-684Z` backup.
2. **Account Reconciliation**: Admin confirmation for the **1** student-role account missing its `students` row and disposition of the **5** orphan Auth accounts, plus deciding the Auth password migration strategy (bcrypt export from `auth.users` vs password resets).
3. **External Backend & Storage Hosting**: Configure Cloudflare R2 (`STORAGE_PROVIDER=r2`) to host the `2` `user-avatars` files (rewriting the `1` legacy Supabase `avatar_url`), deploy `server/skillnovaApi.mjs` / `api/[action].mjs` (`VITE_BACKEND_API_URL`), and add an external fan-out endpoint for the 11 Spark-incompatible Firestore notification triggers.

---

## 16. Final Step 6 Completion Decision

**C. STEP 6 PARTIALLY COMPLETE — Some source information could not be independently verified.**

**Reason**: All local backups (`51/51` tables, `6/6` included Storage buckets, `2/2` avatar binaries, `49/49` external/storage URLs checked, `33/33` regression/rules/E2E tests) are verified, **however**:
1. Live Supabase (`ktjnzjhypwwtpciikwnf`) source row counts could not be independently queried in this session because `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are not configured locally and `verify-source-row-counts.sql` results were not yet supplied.
2. `1` student-role account is missing its `students` record (`1` missing FK in `course_enrollments`), `5` Auth accounts are orphans, and sanitized `auth_users.json` does not contain password hashes.

**Awaiting your explicit approval before Step 7 (production data import).**
