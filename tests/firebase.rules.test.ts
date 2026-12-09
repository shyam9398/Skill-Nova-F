import { readFileSync } from "node:fs";
import path from "node:path";
import {
  initializeTestEnvironment,
  assertFails,
  assertSucceeds,
  type RulesTestEnvironment,
} from "@firebase/rules-unit-testing";
import {
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  collection,
  addDoc,
  query,
  where,
} from "firebase/firestore";
import { ref, uploadString, getBytes, deleteObject } from "firebase/storage";
import { beforeAll, afterAll, beforeEach, describe, it } from "vitest";

const PROJECT_ID = "skillnova-8c019";

let testEnv: RulesTestEnvironment;

beforeAll(async () => {
  const firestoreRules = readFileSync(path.resolve("database/firestore.rules"), "utf8");
  const storageRules = readFileSync(path.resolve("database/storage.rules"), "utf8");

  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      rules: firestoreRules,
      host: "127.0.0.1",
      port: 8080,
    },
    storage: {
      rules: storageRules,
      host: "127.0.0.1",
      port: 9199,
    },
  });
});

afterAll(async () => {
  if (testEnv) {
    await testEnv.cleanup();
  }
});

beforeEach(async () => {
  await testEnv.clearFirestore();
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();

    // Roles & Admins
    await setDoc(doc(db, "roles", "superadmin-conflict"), { role: "super_admin" });
    await setDoc(doc(db, "user_roles", "superadmin-conflict"), { role: "student" });
    await setDoc(doc(db, "admins", "admin-trusted"), {
      uid: "admin-trusted",
      active: true,
      status: "active",
      role: "admin",
    });
    await setDoc(doc(db, "admins", "admin-disabled"), {
      uid: "admin-disabled",
      active: false,
      status: "disabled",
      role: "admin",
    });
    await setDoc(doc(db, "sub_admins", "subadmin-1"), {
      user_id: "subadmin-1",
      assigned_courses: ["course-1"],
    });
    await setDoc(doc(db, "form_admins", "formadmin-1"), { user_id: "formadmin-1" });

    // Profiles & Students
    await setDoc(doc(db, "profiles", "student-1"), {
      id: "student-1",
      full_name: "Student One",
      username: "student1",
      email: "student1@student.skillnova.edu",
    });
    await setDoc(doc(db, "profiles", "student-2"), {
      id: "student-2",
      full_name: "Student Two",
      username: "student2",
      email: "student2@student.skillnova.edu",
    });
    await setDoc(doc(db, "students", "student-1"), {
      user_id: "student-1",
      status: "active",
      batch_id: "batch-1",
      enrollment_no: "SN-001",
    });
    await setDoc(doc(db, "students", "student-2"), {
      user_id: "student-2",
      status: "active",
      batch_id: "batch-1",
      enrollment_no: "SN-002",
    });

    // Courses, Enrollments & Learning Resources
    await setDoc(doc(db, "courses", "course-1"), {
      title: "Full Stack Web",
      is_published: true,
      created_by: "admin-trusted",
    });
    await setDoc(doc(db, "courses", "course-999"), {
      title: "Unassigned Draft Course",
      is_published: false,
      created_by: "admin-trusted",
    });
    await setDoc(doc(db, "course_enrollments", "enr-1"), {
      student_id: "student-1",
      course_id: "course-1",
      status: "enrolled",
    });
    await setDoc(doc(db, "course_enrollments", "enr-2"), {
      student_id: "student-2",
      course_id: "course-999",
      status: "enrolled",
    });
    await setDoc(doc(db, "learning_resources", "res-released"), {
      course_id: "course-1",
      title: "Released Notes",
      release_status: "released",
      is_published: true,
    });
    await setDoc(doc(db, "learning_resources", "res-draft"), {
      course_id: "course-1",
      title: "Draft Notes",
      release_status: "draft",
      is_published: false,
    });
    await setDoc(doc(db, "learning_resources", "res-other-course"), {
      course_id: "course-999",
      title: "Other Course Notes",
      release_status: "released",
      is_published: true,
    });

    // Quizzes, Answer Keys & Attempts
    await setDoc(doc(db, "quizzes", "quiz-1"), {
      course_id: "course-1",
      title: "Midterm Quiz",
      status: "active",
    });
    await setDoc(doc(db, "quiz_questions", "qq-safe"), {
      quiz_id: "quiz-1",
      question: "What is 2+2?",
      options: ["3", "4"],
      marks: 5,
      order_index: 1,
    });
    await setDoc(doc(db, "quiz_questions", "qq-legacy-leak"), {
      quiz_id: "quiz-1",
      question: "Legacy question",
      options: ["A", "B"],
      correct_answer: "A",
    });
    await setDoc(doc(db, "quiz_answer_keys", "q-1"), {
      question_id: "q-1",
      quiz_id: "quiz-1",
      correct_answer: "A",
      explanation: "Because A is correct.",
    });
    await setDoc(doc(db, "quiz_attempts", "att-1"), {
      quiz_id: "quiz-1",
      student_id: "student-1",
      score: 85,
      is_first_attempt: true,
    });
    await setDoc(doc(db, "quiz_attempts", "att-2"), {
      quiz_id: "quiz-1",
      student_id: "student-2",
      score: 90,
      is_first_attempt: true,
    });

    // Practicals, Progress, Saved Codes & Activities
    await setDoc(doc(db, "practical_submissions", "prac-1"), {
      student_id: "student-1",
      course_id: "course-1",
      practical_id: "p-1",
      code: "print(1)",
      status: "draft",
    });
    await setDoc(doc(db, "practical_submissions", "prac-2"), {
      student_id: "student-2",
      course_id: "course-999",
      practical_id: "p-2",
      code: "print(2)",
      status: "submitted",
    });
    await setDoc(doc(db, "student_saved_codes", "code-2"), {
      student_id: "student-2",
      code: "secret()",
    });
    await setDoc(doc(db, "student_progress", "student-2_course-1"), {
      student_id: "student-2",
      course_id: "course-1",
      progress_percentage: 50,
    });
    await setDoc(doc(db, "student_activities", "act-2"), {
      student_id: "student-2",
      activity_type: "quiz_completed",
    });

    // Mentorship & Notifications & Audit Logs
    await setDoc(doc(db, "mentor_requests", "mr-1"), {
      student_id: "student-1",
      doubt_title: "Need help with recursion",
      status: "pending",
    });
    await setDoc(doc(db, "mentor_requests", "mr-2"), {
      student_id: "student-2",
      doubt_title: "Private doubt",
      status: "pending",
    });
    await setDoc(doc(db, "mentor_request_replies", "mrep-1"), {
      request_id: "mr-1",
      student_id: "student-1",
      author_id: "subadmin-1",
      content: "Check base case",
    });
    await setDoc(doc(db, "mentor_request_replies", "mrep-2"), {
      request_id: "mr-2",
      student_id: "student-2",
      author_id: "subadmin-1",
      content: "Private reply for student 2",
    });
    await setDoc(doc(db, "notifications", "notif-1"), {
      user_id: "student-1",
      title: "New Notes",
      message: "Available now",
      read: false,
      is_read: false,
    });
    await setDoc(doc(db, "notifications", "notif-2"), {
      user_id: "student-2",
      title: "Private",
      message: "For student 2",
      read: false,
    });
    await setDoc(doc(db, "audit_logs", "log-1"), {
      action: "LOGIN_SUCCESS",
      actor_email: "admin@skillnova.edu",
    });

    // Forms (Published vs Draft vs Closed vs Private)
    await setDoc(doc(db, "forms", "form-pub"), {
      title: "Public Registration",
      status: "published",
      is_published: true,
      is_public: true,
    });
    await setDoc(doc(db, "forms", "form-draft"), {
      title: "Internal Draft Form",
      status: "draft",
      is_published: false,
      is_public: true,
    });
    await setDoc(doc(db, "forms", "form-closed"), {
      title: "Closed Form",
      status: "closed",
      is_published: true,
      is_public: true,
    });
    await setDoc(doc(db, "forms", "form-private"), {
      title: "Private Form",
      status: "published",
      is_published: true,
      is_public: false,
    });
    await setDoc(doc(db, "form_sections", "sec-pub"), { form_id: "form-pub", title: "Basic Info" });
    await setDoc(doc(db, "form_sections", "sec-draft"), { form_id: "form-draft", title: "Draft Sec" });
    await setDoc(doc(db, "form_questions", "fq-pub"), { form_id: "form-pub", label: "Full Name" });
    await setDoc(doc(db, "form_questions", "fq-closed"), { form_id: "form-closed", label: "Secret Q" });
    await setDoc(doc(db, "form_questions", "fq-private"), { form_id: "form-private", label: "Private Q" });
    await setDoc(doc(db, "form_responses", "resp-1"), { form_id: "form-pub", email: "a@b.com" });
    await setDoc(doc(db, "utr_registry", "UTR123"), { response_id: "resp-1" });
  });
});

describe("Firestore Security Rules", () => {
  it("unauthenticated users: allowed published public reads and pending access requests; denied private, draft, closed, and form responses", async () => {
    const anonDb = testEnv.unauthenticatedContext().firestore();

    await assertSucceeds(getDoc(doc(anonDb, "courses", "course-1")));
    await assertSucceeds(getDoc(doc(anonDb, "forms", "form-pub")));
    await assertSucceeds(getDoc(doc(anonDb, "form_sections", "sec-pub")));
    await assertSucceeds(getDoc(doc(anonDb, "form_questions", "fq-pub")));
    await assertSucceeds(
      addDoc(collection(anonDb, "student_access_requests"), {
        full_name: "Applicant",
        email: "applicant@example.com",
        status: "pending",
      }),
    );

    await assertFails(getDoc(doc(anonDb, "courses", "course-999")));
    await assertFails(getDoc(doc(anonDb, "forms", "form-draft")));
    await assertFails(getDoc(doc(anonDb, "forms", "form-closed")));
    await assertFails(getDoc(doc(anonDb, "forms", "form-private")));
    await assertFails(getDoc(doc(anonDb, "form_sections", "sec-draft")));
    await assertFails(getDoc(doc(anonDb, "form_questions", "fq-closed")));
    await assertFails(getDoc(doc(anonDb, "form_questions", "fq-private")));
    await assertFails(getDoc(doc(anonDb, "form_responses", "resp-1")));
    await assertFails(getDoc(doc(anonDb, "utr_registry", "UTR123")));
    await assertFails(getDoc(doc(anonDb, "quiz_answer_keys", "q-1")));
    await assertFails(getDoc(doc(anonDb, "profiles", "student-1")));
    await assertFails(getDoc(doc(anonDb, "audit_logs", "log-1")));
    await assertFails(
      addDoc(collection(anonDb, "student_access_requests"), {
        full_name: "Applicant",
        email: "applicant@example.com",
        status: "approved",
      }),
    );
  });

  it("students: strict ownership, blocked from roles, answer keys, other students, grades/scores, private mentor replies, and audit_logs", async () => {
    const studentDb = testEnv
      .authenticatedContext("student-1", { role: "student" })
      .firestore();

    // Own reads & valid writes
    await assertSucceeds(getDoc(doc(studentDb, "profiles", "student-1")));
    await assertSucceeds(getDoc(doc(studentDb, "students", "student-1")));
    await assertSucceeds(getDoc(doc(studentDb, "course_enrollments", "enr-1")));
    await assertSucceeds(getDoc(doc(studentDb, "learning_resources", "res-released")));
    await assertSucceeds(getDoc(doc(studentDb, "quiz_questions", "qq-safe")));
    await assertSucceeds(getDoc(doc(studentDb, "quiz_attempts", "att-1")));
    await assertSucceeds(
      setDoc(doc(studentDb, "student_progress", "student-1_course-1"), {
        student_id: "student-1",
        course_id: "course-1",
        progress_percentage: 25,
      }),
    );
    await assertSucceeds(
      updateDoc(doc(studentDb, "practical_submissions", "prac-1"), {
        code: "print(2)",
        status: "submitted",
      }),
    );
    await assertSucceeds(getDoc(doc(studentDb, "mentor_request_replies", "mrep-1")));
    await assertSucceeds(
      getDocs(query(collection(studentDb, "mentor_request_replies"), where("request_id", "in", ["mr-1"]))),
    );
    await assertSucceeds(
      setDoc(doc(studentDb, "mentor_request_replies", "mrep-own"), {
        request_id: "mr-1",
        student_id: "student-1",
        author_id: "student-1",
        content: "Follow up question",
      }),
    );
    await assertSucceeds(getDoc(doc(studentDb, "notifications", "notif-1")));
    await assertSucceeds(
      setDoc(
        doc(studentDb, "notifications", "notif-1"),
        { read: true, is_read: true },
        { merge: true },
      ),
    );

    // Role escalation blocks
    await assertFails(setDoc(doc(studentDb, "roles", "student-1"), { role: "super_admin" }));
    await assertFails(setDoc(doc(studentDb, "user_roles", "student-1"), { role: "admin" }));
    await assertFails(setDoc(doc(studentDb, "admins", "student-1"), { active: true, uid: "student-1" }));
    await assertFails(updateDoc(doc(studentDb, "profiles", "student-1"), { role: "admin" }));
    await assertFails(updateDoc(doc(studentDb, "students", "student-1"), { status: "inactive" }));

    // Cross-student privacy blocks
    await assertFails(getDoc(doc(studentDb, "profiles", "student-2")));
    await assertFails(getDoc(doc(studentDb, "students", "student-2")));
    await assertFails(getDoc(doc(studentDb, "course_enrollments", "enr-2")));
    await assertFails(getDoc(doc(studentDb, "quiz_attempts", "att-2")));
    await assertFails(getDoc(doc(studentDb, "practical_submissions", "prac-2")));
    await assertFails(getDoc(doc(studentDb, "student_saved_codes", "code-2")));
    await assertFails(getDoc(doc(studentDb, "student_progress", "student-2_course-1")));
    await assertFails(getDoc(doc(studentDb, "student_activities", "act-2")));
    await assertFails(getDoc(doc(studentDb, "notifications", "notif-2")));
    await assertFails(getDoc(doc(studentDb, "mentor_requests", "mr-2")));
    await assertFails(getDoc(doc(studentDb, "mentor_request_replies", "mrep-2")));
    await assertFails(
      setDoc(doc(studentDb, "mentor_request_replies", "mrep-hijack"), {
        request_id: "mr-2",
        author_id: "student-1",
        content: "Hijacked",
      }),
    );

    // Answer key, grade/score tampering, draft resource & audit log blocks
    await assertFails(getDoc(doc(studentDb, "quiz_answer_keys", "q-1")));
    await assertFails(getDoc(doc(studentDb, "quiz_questions", "qq-legacy-leak")));
    await assertFails(getDoc(doc(studentDb, "learning_resources", "res-draft")));
    await assertFails(
      updateDoc(doc(studentDb, "practical_submissions", "prac-1"), { status: "graded", grade: 100 }),
    );
    await assertFails(
      setDoc(doc(studentDb, "practical_submissions", "prac-cheat"), {
        student_id: "student-1",
        course_id: "course-1",
        practical_id: "p-3",
        grade: 100,
      }),
    );
    await assertFails(
      setDoc(doc(studentDb, "student_progress", "student-1_cheat"), {
        student_id: "student-1",
        course_id: "course-1",
        progress_percentage: 999,
      }),
    );
    await assertFails(getDoc(doc(studentDb, "audit_logs", "log-1")));
    await assertFails(addDoc(collection(studentDb, "audit_logs"), { action: "FAKE" }));
  });

  it("sub_admin: assigned-course CRUD only; cannot reassign course_id, delete courses, modify roles, or forge audit_logs", async () => {
    const subAdminDb = testEnv
      .authenticatedContext("subadmin-1", { role: "sub_admin", assignedCourses: ["course-1"] })
      .firestore();

    await assertSucceeds(getDoc(doc(subAdminDb, "quiz_answer_keys", "q-1")));
    await assertSucceeds(
      setDoc(doc(subAdminDb, "learning_resources", "res-2"), {
        course_id: "course-1",
        title: "SubAdmin Resource",
        release_status: "released",
      }),
    );
    await assertSucceeds(
      updateDoc(doc(subAdminDb, "learning_resources", "res-released"), {
        title: "Updated Notes Title",
      }),
    );
    await assertSucceeds(
      updateDoc(doc(subAdminDb, "practical_submissions", "prac-1"), {
        status: "graded",
        grade: 95,
        feedback: "Well done",
      }),
    );

    // Cannot tamper with student-authored code during grading
    await assertFails(
      updateDoc(doc(subAdminDb, "practical_submissions", "prac-1"), {
        code: "tampered()",
      }),
    );
    // Cannot grade unassigned course submission
    await assertFails(
      updateDoc(doc(subAdminDb, "practical_submissions", "prac-2"), {
        status: "graded",
      }),
    );
    // Cannot create or move content to/from unassigned course
    await assertFails(
      setDoc(doc(subAdminDb, "learning_resources", "res-unassigned"), {
        course_id: "course-999",
        title: "Unauthorized",
      }),
    );
    await assertFails(
      updateDoc(doc(subAdminDb, "learning_resources", "res-released"), {
        course_id: "course-999",
      }),
    );
    await assertFails(
      updateDoc(doc(subAdminDb, "learning_resources", "res-other-course"), {
        course_id: "course-1",
      }),
    );
    await assertFails(deleteDoc(doc(subAdminDb, "courses", "course-1")));
    await assertFails(setDoc(doc(subAdminDb, "user_roles", "student-1"), { role: "admin" }));
    await assertFails(addDoc(collection(subAdminDb, "audit_logs"), { action: "FORGED_LOG" }));
  });

  it("super_admin (conflicting lower claims/user_roles), trusted admins/{uid}, disabled admins/{uid}, and form_admin", async () => {
    // Conflicting lower token claim ('student') + lower user_roles ('student'), while roles/{uid} == 'super_admin'
    const superAdminConflictDb = testEnv
      .authenticatedContext("superadmin-conflict", { role: "student" })
      .firestore();
    const trustedAdminDb = testEnv.authenticatedContext("admin-trusted").firestore();
    const disabledAdminDb = testEnv.authenticatedContext("admin-disabled").firestore();
    const formAdminDb = testEnv.authenticatedContext("formadmin-1").firestore();

    // super_admin retains full permissions despite conflicting lower claim/doc
    await assertSucceeds(getDoc(doc(superAdminConflictDb, "audit_logs", "log-1")));
    await assertSucceeds(getDoc(doc(superAdminConflictDb, "form_responses", "resp-1")));
    await assertSucceeds(deleteDoc(doc(superAdminConflictDb, "courses", "course-999")));
    // Even super_admin cannot bypass server-side audit_logs immutability via client writes
    await assertFails(addDoc(collection(superAdminConflictDb, "audit_logs"), { action: "CLIENT_AUDIT" }));

    // Trusted active admins/{uid} doc grants admin; disabled admins/{uid} doc does NOT
    await assertSucceeds(getDoc(doc(trustedAdminDb, "audit_logs", "log-1")));
    await assertFails(getDoc(doc(disabledAdminDb, "audit_logs", "log-1")));

    // form_admin can manage forms and read form_responses, but cannot access audit_logs or answer keys
    await assertSucceeds(getDoc(doc(formAdminDb, "forms", "form-draft")));
    await assertSucceeds(getDoc(doc(formAdminDb, "form_sections", "sec-draft")));
    await assertSucceeds(getDoc(doc(formAdminDb, "form_responses", "resp-1")));
    await assertFails(getDoc(doc(formAdminDb, "audit_logs", "log-1")));
    await assertFails(getDoc(doc(formAdminDb, "quiz_answer_keys", "q-1")));
  });
});

describe("Storage Security Rules", () => {
  it("prevents unauthenticated uploads and cross-user avatar overwrites, while allowing owner avatar and staff course materials", async () => {
    const anonStorage = testEnv.unauthenticatedContext().storage();
    const student1Storage = testEnv
      .authenticatedContext("student-1", { role: "student" })
      .storage();
    const adminStorage = testEnv
      .authenticatedContext("admin-1", { role: "admin" })
      .storage();

    await assertFails(
      uploadString(ref(anonStorage, "course-materials/hack.txt"), "bad", "raw", {
        contentType: "text/plain",
      }),
    );
    await assertFails(
      uploadString(
        ref(student1Storage, "user-avatars/student-2.png"),
        "fakeimg",
        "raw",
        { contentType: "image/png" },
      ),
    );
    await assertSucceeds(
      uploadString(
        ref(student1Storage, "user-avatars/student-1.png"),
        "fakeimg",
        "raw",
        { contentType: "image/png" },
      ),
    );
    await assertSucceeds(
      uploadString(
        ref(adminStorage, "course-materials/notes.pdf"),
        "pdfbytes",
        "raw",
        { contentType: "application/pdf" },
      ),
    );
    await assertSucceeds(getBytes(ref(student1Storage, "course-materials/notes.pdf")));
    await assertFails(deleteObject(ref(student1Storage, "course-materials/notes.pdf")));
    await assertSucceeds(deleteObject(ref(adminStorage, "course-materials/notes.pdf")));
    await assertFails(
      uploadString(ref(student1Storage, "ai-docs/secret.pdf"), "secret", "raw", {
        contentType: "application/pdf",
      }),
    );
  });
});
