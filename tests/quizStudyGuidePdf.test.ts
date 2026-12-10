import { describe, expect, it } from "vitest";
import type { Quiz } from "../frontend/src/types";
import {
  generateQuizPdf,
  resolveCorrectAnswerDisplay,
} from "../frontend/src/utils/quizPdfGenerator";
import { mergeStudyGuideSolutions } from "../frontend/src/components/quizzes/QuizPdfPreviewModal";

function makeSampleQuiz(overrides?: Partial<Quiz>): Quiz {
  return {
    id: "quiz-1",
    title: "Data Structures Study Guide",
    description: "Review quiz",
    course_id: "course-1",
    module_id: "mod-1",
    duration_minutes: 30,
    status: "closed",
    total_marks: 10,
    scheduled_at: "2026-12-10T10:00:00Z",
    questions: [
      {
        id: "q-uuid-1",
        question: "Which data structure uses FIFO order?",
        options: [
          { key: "A", text: "Stack" },
          { key: "B", text: "Queue" },
          { key: "C", text: "Tree" },
          { key: "D", text: "Graph" },
        ],
        correct_answer: "",
        explanation: "",
        marks: 5,
        order_index: 1,
      },
      {
        id: "q-uuid-2",
        question: "Which traversal visits root before children?",
        options: [
          { key: "A", text: "Inorder" },
          { key: "B", text: "Postorder" },
          { key: "C", text: "Preorder" },
          { key: "D", text: "Level order" },
        ],
        correct_answer: "",
        explanation: "",
        marks: 5,
        order_index: 2,
      },
    ],
    ...overrides,
  };
}

describe("Student Quiz Study Guide PDF", () => {
  it("mergeStudyGuideSolutions matches by question_id regardless of array order without mutating input", () => {
    const originalQuiz = makeSampleQuiz();
    const merged = mergeStudyGuideSolutions(originalQuiz, [
      {
        question_id: "q-uuid-2",
        correct_answer: "C",
        explanation: "Preorder visits root, then left, then right.",
      },
      {
        question_id: "q-uuid-1",
        correct_answer: "B",
        explanation: "Queue processes elements First-In, First-Out.",
      },
    ]);

    expect(merged.questions[0].correct_answer).toBe("B");
    expect(merged.questions[0].explanation).toBe(
      "Queue processes elements First-In, First-Out.",
    );
    expect(merged.questions[1].correct_answer).toBe("C");
    expect(merged.questions[1].explanation).toBe(
      "Preorder visits root, then left, then right.",
    );
    // Original quiz remains untouched
    expect(originalQuiz.questions[0].correct_answer).toBe("");
    expect(originalQuiz.questions[1].correct_answer).toBe("");
  });

  it("resolveCorrectAnswerDisplay formats Letter + Option Text and returns null when missing", () => {
    const q = makeSampleQuiz().questions[0];
    expect(resolveCorrectAnswerDisplay({ ...q, correct_answer: "B" })).toBe("B. Queue");
    expect(resolveCorrectAnswerDisplay({ ...q, correct_answer: "" })).toBeNull();
  });

  it("generateQuizPdf renders Correct Answer and Explanation into PDF output and handles missing or long explanations", () => {
    const quiz = makeSampleQuiz({
      questions: [
        {
          ...makeSampleQuiz().questions[0],
          correct_answer: "B",
          explanation: "Queue follows FIFO order.",
        },
        {
          ...makeSampleQuiz().questions[1],
          correct_answer: "C",
          explanation: "", // missing explanation must not invent content
        },
        {
          id: "q-uuid-3",
          question: "Long explanation stress test",
          options: [
            { key: "A", text: "Option Alpha" },
            { key: "B", text: "Option Beta" },
            { key: "C", text: "Option Gamma" },
            { key: "D", text: "Option Delta" },
          ],
          correct_answer: "A",
          explanation: Array.from({ length: 80 }, (_, i) => `Sentence ${i + 1}: detailed reasoning about complexity and edge cases.`).join(" "),
          marks: 5,
          order_index: 3,
        },
      ],
    });

    const result = generateQuizPdf(quiz);
    expect(result.totalPages).toBeGreaterThanOrEqual(2);
    expect(result.blob.size).toBeGreaterThan(0);

    const rawPdf = Buffer.from(result.doc.output("arraybuffer")).toString("latin1");
    expect(rawPdf).toContain("Correct Answer: B. Queue");
    expect(rawPdf).toContain("Explanation: Queue follows FIFO order.");
    expect(rawPdf).toContain("Correct Answer: C. Preorder");
    expect(rawPdf).toContain("Correct Answer: A. Option Alpha");
  });
});
