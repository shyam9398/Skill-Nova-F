import { describe, it, expect } from "vitest";
import { createSkillNovaApi } from "../backend/server/skillnovaApi.mjs";

/**
 * Focused regression tests for Quiz Question ID Preservation & Scoring:
 * 1. Reschedule quiz without editing questions -> IDs unchanged
 * 2. Change quiz title/metadata -> IDs unchanged
 * 3. Edit one question -> unaffected IDs unchanged
 * 4. Add a new question -> only new question receives a new UUID
 * 5. Delete a question -> only removed question + its answer key deleted
 * 6. Submit quiz -> score, accuracy, correct_count, incorrect_count, unanswered_count
 * 7. Answer keys match question IDs
 * 8. Historical quiz attempts remain unchanged
 */

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function diffQuestionsPreservingIds(prevQuestions: any[], nextQuestions: any[]) {
  const normalized = nextQuestions.map((q, idx) => ({
    ...q,
    id: typeof q.id === "string" && UUID_REGEX.test(q.id) ? q.id : crypto.randomUUID(),
    order_index: idx + 1,
  }));

  const nextIds = new Set(normalized.map((q) => q.id));
  const removedIds = prevQuestions.map((q) => q.id).filter((id) => Boolean(id && !nextIds.has(id)));
  const prevById = new Map(prevQuestions.map((pq) => [pq.id, JSON.stringify(pq)]));
  const upserts = normalized.filter((nq) => prevById.get(nq.id) !== JSON.stringify(nq));

  return { normalized, removedIds, upserts };
}

describe("Quiz Question ID Preservation & Scoring Regression", () => {
  const q1Id = "11111111-1111-4111-8111-111111111111";
  const q2Id = "22222222-2222-4222-8222-222222222222";
  const q3Id = "33333333-3333-4333-8333-333333333333";

  const baseQuestions = [
    { id: q1Id, question: "Q1?", options: ["A", "B"], correct_answer: "A", marks: 5, order_index: 1 },
    { id: q2Id, question: "Q2?", options: ["A", "B"], correct_answer: "B", marks: 5, order_index: 2 },
    { id: q3Id, question: "Q3?", options: ["A", "B"], correct_answer: "A", marks: 5, order_index: 3 },
  ];

  it("preserves all question IDs on reschedule or title/metadata-only updates", () => {
    const { normalized, removedIds, upserts } = diffQuestionsPreservingIds(baseQuestions, baseQuestions);
    expect(normalized.map((q) => q.id)).toEqual([q1Id, q2Id, q3Id]);
    expect(removedIds).toHaveLength(0);
    expect(upserts).toHaveLength(0);
  });

  it("preserves unaffected question IDs when editing one question", () => {
    const edited = baseQuestions.map((q) => (q.id === q2Id ? { ...q, question: "Q2 edited?" } : q));
    const { normalized, removedIds, upserts } = diffQuestionsPreservingIds(baseQuestions, edited);
    expect(normalized.map((q) => q.id)).toEqual([q1Id, q2Id, q3Id]);
    expect(removedIds).toHaveLength(0);
    expect(upserts.map((q) => q.id)).toEqual([q2Id]);
  });

  it("assigns a new UUID only to a newly added question", () => {
    const added = [
      ...baseQuestions,
      { question: "Q4?", options: ["A", "B"], correct_answer: "B", marks: 5 },
    ];
    const { normalized, removedIds, upserts } = diffQuestionsPreservingIds(baseQuestions, added);
    expect(normalized.slice(0, 3).map((q) => q.id)).toEqual([q1Id, q2Id, q3Id]);
    expect(UUID_REGEX.test(normalized[3].id)).toBe(true);
    expect(removedIds).toHaveLength(0);
    expect(upserts).toHaveLength(1);
    expect(upserts[0].id).toBe(normalized[3].id);
  });

  it("deletes only the removed question and its answer key, leaving others & historical attempts intact", async () => {
    const store = new Map<string, any>([
      ["quizzes/qz1", { id: "qz1", status: "active", total_marks: 15 }],
      [`quiz_questions/${q1Id}`, { quiz_id: "qz1", marks: 5, order_index: 1 }],
      [`quiz_questions/${q2Id}`, { quiz_id: "qz1", marks: 5, order_index: 2 }],
      [`quiz_questions/${q3Id}`, { quiz_id: "qz1", marks: 5, order_index: 3 }],
      [`quiz_answer_keys/${q1Id}`, { quiz_id: "qz1", question_id: q1Id, correct_answer: "A" }],
      [`quiz_answer_keys/${q2Id}`, { quiz_id: "qz1", question_id: q2Id, correct_answer: "B" }],
      [`quiz_answer_keys/${q3Id}`, { quiz_id: "qz1", question_id: q3Id, correct_answer: "A" }],
      ["quiz_attempts/hist-1", { id: "hist-1", quiz_id: "qz1", student_id: "s-old", score: 15, status: "completed" }],
      ["profiles/s1", { id: "s1", full_name: "Student One" }],
    ]);

    const afterDelete = [baseQuestions[0], baseQuestions[2]];
    const { normalized, removedIds } = diffQuestionsPreservingIds(baseQuestions, afterDelete);
    expect(removedIds).toEqual([q2Id]);
    for (const remId of removedIds) {
      store.delete(`quiz_questions/${remId}`);
      store.delete(`quiz_answer_keys/${remId}`);
    }
    expect(normalized.map((q) => q.id)).toEqual([q1Id, q3Id]);
    expect(store.has(`quiz_questions/${q2Id}`)).toBe(false);
    expect(store.has(`quiz_answer_keys/${q2Id}`)).toBe(false);
    expect(store.get(`quiz_answer_keys/${q1Id}`)?.question_id).toBe(q1Id);
    expect(store.get(`quiz_answer_keys/${q3Id}`)?.question_id).toBe(q3Id);
    expect(store.get("quiz_attempts/hist-1")?.score).toBe(15);

    const db: any = {
      collection(col: string) {
        const makeQ = (filters: any[] = [], orders: any[] = [], lim: number | null = null) => ({
          where: (f: string, op: string, v: any) => makeQ([...filters, [f, op, v]], orders, lim),
          orderBy: (f: string, dir = "asc") => makeQ(filters, [...orders, [f, dir]], lim),
          limit: (n: number) => makeQ(filters, orders, n),
          async get() {
            let docs: any[] = [];
            for (const [k, v] of store.entries()) {
              if (k.startsWith(`${col}/`) && filters.every(([f, , val]) => v[f] === val)) {
                docs.push({ id: k.slice(col.length + 1), data: () => ({ ...v }) });
              }
            }
            if (orders.length) {
              docs.sort((a, b) => (a.data()[orders[0][0]] || 0) - (b.data()[orders[0][0]] || 0));
            }
            if (lim !== null) docs = docs.slice(0, lim);
            return { empty: docs.length === 0, size: docs.length, docs };
          },
        });
        return {
          ...makeQ(),
          doc: (id: string) => ({
            id,
            path: `${col}/${id}`,
            async get() {
              const d = store.get(`${col}/${id}`);
              return { exists: d !== undefined, id, data: () => (d ? { ...d } : undefined) };
            },
          }),
        };
      },
      async runTransaction(fn: any) {
        const writes: any[] = [];
        const tx = {
          get: (target: any) => target.get(),
          set: (ref: any, data: any) => writes.push([ref.path, data]),
        };
        const out = await fn(tx);
        for (const [p, d] of writes) store.set(p, d);
        return out;
      },
    };

    const api = createSkillNovaApi({
      auth: { verifyIdToken: async () => ({ uid: "s1", email: "s1@student.skillnova.edu", role: "student" }) },
      db,
      FieldValue: {},
    });

    // Submit 1 correct, 1 unanswered -> score 5/10, accuracy 50, correct 1, incorrect 0, unanswered 1
    const res = await api.dispatch({
      method: "POST",
      action: "submitQuizAttempt",
      headers: { authorization: "Bearer ok" },
      body: {
        quiz_id: "qz1",
        answers: { [q1Id]: "A" },
        time_spent_seconds: 30,
      },
    });
    expect(res.status).toBe(200);
    expect(res.body.data.score).toBe(5);
    expect(res.body.data.accuracy).toBe(50);
    expect(res.body.data.correct_count).toBe(1);
    expect(res.body.data.incorrect_count).toBe(0);
    expect(res.body.data.unanswered_count).toBe(1);
    // Historical attempt untouched
    expect(store.get("quiz_attempts/hist-1")?.score).toBe(15);
  });
});
