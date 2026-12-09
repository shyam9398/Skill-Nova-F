"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.deleteQuestionSafely = exports.duplicateForm = exports.submitFormResponse = exports.getPublicFormBySlug = exports.checkUtrAvailable = void 0;
const crypto = __importStar(require("node:crypto"));
const https_1 = require("firebase-functions/v2/https");
const firebaseAdmin_1 = require("./firebaseAdmin");
/**
 * Replaces `check_utr_available(p_utr text)`.
 */
exports.checkUtrAvailable = (0, https_1.onCall)(async (request) => {
    const body = (request.data || {});
    const rawUtr = String(body.p_utr ?? body.utr ?? "").trim().toUpperCase();
    if (!rawUtr)
        return true;
    const utrSnap = await firebaseAdmin_1.db.collection("utr_registry").doc(rawUtr).get();
    return !utrSnap.exists;
});
/**
 * Replaces `get_public_form_by_slug(p_slug text)`.
 */
exports.getPublicFormBySlug = (0, https_1.onCall)(async (request) => {
    const body = (request.data || {});
    const slug = String(body.p_slug ?? body.slug ?? "").trim();
    if (!slug) {
        throw new https_1.HttpsError("invalid-argument", "slug is required.");
    }
    const formSnap = await firebaseAdmin_1.db.collection("forms").where("slug", "==", slug).limit(1).get();
    if (formSnap.empty) {
        return { status: "not_found" };
    }
    const formDoc = formSnap.docs[0];
    const form = formDoc.data();
    if (form.status === "draft") {
        return { status: "not_found" };
    }
    const [sectionsSnap, questionsSnap] = await Promise.all([
        firebaseAdmin_1.db.collection("form_sections").where("form_id", "==", formDoc.id).orderBy("order_index", "asc").get(),
        firebaseAdmin_1.db
            .collection("form_questions")
            .where("form_id", "==", formDoc.id)
            .where("is_archived", "==", false)
            .orderBy("order_index", "asc")
            .get(),
    ]);
    return {
        status: form.status,
        form: { id: formDoc.id, ...form },
        sections: sectionsSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
        questions: questionsSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
    };
});
/**
 * Replaces `submit_form_response(p_payload jsonb)` with transactional UTR uniqueness.
 */
exports.submitFormResponse = (0, https_1.onCall)(async (request) => {
    const payload = (request.data?.p_payload ?? request.data ?? {});
    const formId = String(payload.form_id ?? "").trim();
    if (!formId) {
        throw new https_1.HttpsError("invalid-argument", "form_id is required.");
    }
    const respondentName = typeof payload.respondent_name === "string" ? payload.respondent_name.trim() || null : null;
    const respondentEmail = typeof payload.respondent_email === "string" ? payload.respondent_email.trim().toLowerCase() || null : null;
    const submissionToken = typeof payload.submission_token === "string" ? payload.submission_token.trim() || null : null;
    const payment = (payload.payment ?? {});
    const utr = typeof payment.utr_number === "string" ? payment.utr_number.trim().toUpperCase() || null : null;
    const screenshotPath = typeof payment.screenshot_path === "string" ? payment.screenshot_path.trim() || null : null;
    const answers = Array.isArray(payload.answers) ? payload.answers : [];
    const files = Array.isArray(payload.files) ? payload.files : [];
    const formSnap = await firebaseAdmin_1.db.collection("forms").doc(formId).get();
    if (!formSnap.exists) {
        throw new https_1.HttpsError("not-found", "Form not found.");
    }
    const form = formSnap.data();
    if (form.status !== "published" || form.is_accepting_responses === false) {
        throw new https_1.HttpsError("failed-precondition", "Form is not accepting responses.");
    }
    const questionsSnap = await firebaseAdmin_1.db.collection("form_questions").where("form_id", "==", formId).get();
    const questionMap = new Map(questionsSnap.docs.map((d) => [d.id, d.data()]));
    const now = new Date();
    const datePart = now.toISOString().slice(0, 10).replace(/-/g, "");
    const randPart = crypto.randomBytes(3).toString("hex").toUpperCase();
    const responseCode = `SNF-${datePart}-${randPart}`;
    const responseId = crypto.randomUUID();
    const nowIso = now.toISOString();
    return firebaseAdmin_1.db.runTransaction(async (tx) => {
        if (utr) {
            const utrRef = firebaseAdmin_1.db.collection("utr_registry").doc(utr);
            const utrSnap = await tx.get(utrRef);
            if (utrSnap.exists) {
                throw new https_1.HttpsError("already-exists", "This UTR number has already been used. Please enter a valid UTR number.");
            }
            tx.set(utrRef, {
                utr_number: utr,
                form_id: formId,
                response_id: responseId,
                created_at: nowIso,
            });
        }
        tx.set(firebaseAdmin_1.db.collection("form_responses").doc(responseId), {
            id: responseId,
            response_code: responseCode,
            form_id: formId,
            respondent_name: respondentName,
            respondent_email: respondentEmail,
            submission_token: submissionToken,
            status: "submitted",
            submitted_at: nowIso,
        });
        for (const ans of answers) {
            const qId = String(ans.question_id ?? "");
            const q = questionMap.get(qId);
            if (!q)
                continue;
            const ansId = crypto.randomUUID();
            tx.set(firebaseAdmin_1.db.collection("form_response_answers").doc(ansId), {
                id: ansId,
                response_id: responseId,
                form_id: formId,
                question_id: qId,
                question_title_snapshot: q.title ?? "",
                question_type_snapshot: q.type ?? "text",
                answer_text: typeof ans.answer_text === "string" && ans.answer_text !== "" ? ans.answer_text : null,
                answer_json: ans.answer_json ?? null,
            });
        }
        for (const f of files) {
            const fId = crypto.randomUUID();
            tx.set(firebaseAdmin_1.db.collection("form_file_uploads").doc(fId), {
                id: fId,
                form_id: formId,
                response_id: responseId,
                question_id: typeof f.question_id === "string" && f.question_id ? f.question_id : null,
                upload_kind: f.upload_kind || "response_file",
                storage_bucket: f.storage_bucket || "skillnova-form-submissions",
                storage_path: f.storage_path,
                public_or_signed_url: f.public_or_signed_url || null,
                file_name: f.file_name,
                mime_type: f.mime_type || null,
                file_size_bytes: typeof f.file_size_bytes === "number" ? f.file_size_bytes : null,
                created_at: nowIso,
            });
        }
        if (utr || screenshotPath) {
            const payId = crypto.randomUUID();
            tx.set(firebaseAdmin_1.db.collection("form_payment_details").doc(payId), {
                id: payId,
                response_id: responseId,
                form_id: formId,
                upi_id: form.payment_upi_id || null,
                payee_name: form.payment_payee_name || null,
                transaction_note: form.payment_transaction_note || null,
                upi_deep_link: typeof payment.upi_deep_link === "string" ? payment.upi_deep_link : null,
                utr_number: utr,
                screenshot_path: screenshotPath,
                screenshot_url: typeof payment.screenshot_url === "string" ? payment.screenshot_url : null,
                verification_status: "pending",
                created_at: nowIso,
            });
        }
        return {
            response_id: responseId,
            response_code: responseCode,
            submitted_at: nowIso,
            confirmation_message: form.confirmation_message || null,
            duplicate_prevented: false,
        };
    });
});
/**
 * Replaces `duplicate_form(p_form_id uuid)`.
 */
exports.duplicateForm = (0, https_1.onCall)(async (request) => {
    const uid = await (0, firebaseAdmin_1.requireFormsAdmin)(request);
    const body = (request.data || {});
    const sourceFormId = String(body.p_form_id ?? body.form_id ?? "").trim();
    if (!sourceFormId) {
        throw new https_1.HttpsError("invalid-argument", "form_id is required.");
    }
    const srcSnap = await firebaseAdmin_1.db.collection("forms").doc(sourceFormId).get();
    if (!srcSnap.exists) {
        throw new https_1.HttpsError("not-found", "Source form not found.");
    }
    const src = srcSnap.data();
    const newFormId = crypto.randomUUID();
    const suffix = crypto.randomBytes(2).toString("hex");
    const nowIso = new Date().toISOString();
    const [sectionsSnap, questionsSnap] = await Promise.all([
        firebaseAdmin_1.db.collection("form_sections").where("form_id", "==", sourceFormId).orderBy("order_index", "asc").get(),
        firebaseAdmin_1.db
            .collection("form_questions")
            .where("form_id", "==", sourceFormId)
            .where("is_archived", "==", false)
            .orderBy("order_index", "asc")
            .get(),
    ]);
    const batch = firebaseAdmin_1.db.batch();
    batch.set(firebaseAdmin_1.db.collection("forms").doc(newFormId), {
        ...src,
        id: newFormId,
        slug: `${src.slug}-copy-${suffix}`,
        title: `${src.title} (Copy)`,
        status: "draft",
        is_accepting_responses: true,
        created_by: uid,
        created_at: nowIso,
        updated_at: nowIso,
    });
    const secMap = new Map();
    for (const sDoc of sectionsSnap.docs) {
        const newSecId = crypto.randomUUID();
        secMap.set(sDoc.id, newSecId);
        batch.set(firebaseAdmin_1.db.collection("form_sections").doc(newSecId), {
            ...sDoc.data(),
            id: newSecId,
            form_id: newFormId,
        });
    }
    for (const qDoc of questionsSnap.docs) {
        const q = qDoc.data();
        const newQId = crypto.randomUUID();
        batch.set(firebaseAdmin_1.db.collection("form_questions").doc(newQId), {
            ...q,
            id: newQId,
            form_id: newFormId,
            section_id: q.section_id ? secMap.get(String(q.section_id)) ?? null : null,
            is_archived: false,
        });
    }
    await batch.commit();
    return newFormId;
});
/**
 * Replaces `delete_question_safely(p_question_id uuid)`.
 */
exports.deleteQuestionSafely = (0, https_1.onCall)(async (request) => {
    await (0, firebaseAdmin_1.requireFormsAdmin)(request);
    const body = (request.data || {});
    const questionId = String(body.p_question_id ?? body.question_id ?? "").trim();
    if (!questionId) {
        throw new https_1.HttpsError("invalid-argument", "question_id is required.");
    }
    const ansSnap = await firebaseAdmin_1.db
        .collection("form_response_answers")
        .where("question_id", "==", questionId)
        .limit(1)
        .get();
    const qRef = firebaseAdmin_1.db.collection("form_questions").doc(questionId);
    if (!ansSnap.empty) {
        await qRef.update({ is_archived: true });
        return "archived";
    }
    await qRef.delete();
    return "deleted";
});
//# sourceMappingURL=forms.js.map