import React, { useState, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  X, Download, FileText, Sparkles, AlertCircle,
  ShieldCheck, RotateCcw
} from 'lucide-react';
import type { Quiz } from '../../types';
import { generateQuizPdf, type GeneratedPdfResult } from '../../utils/quizPdfGenerator';
import { callCloudFunction } from '../../services/firebase/firestoreHelpers';
import { SkillNovaPdfViewer } from '../resource/SkillNovaPdfViewer';

export interface StudyGuideSolution {
  question_id: string;
  correct_answer: string;
  explanation: string;
}

export function mergeStudyGuideSolutions(quiz: Quiz, solutions: StudyGuideSolution[]): Quiz {
  const solutionById = new Map<string, StudyGuideSolution>();
  for (const sol of solutions) {
    if (sol?.question_id) {
      solutionById.set(String(sol.question_id), sol);
    }
  }
  return {
    ...quiz,
    questions: (quiz.questions || []).map((q) => {
      const sol = solutionById.get(String(q.id));
      if (!sol) return { ...q };
      return {
        ...q,
        correct_answer: q.correct_answer?.trim() ? q.correct_answer : (sol.correct_answer ?? ''),
        explanation: q.explanation?.trim() ? q.explanation : (sol.explanation ?? ''),
      };
    }),
  };
}

interface QuizPdfPreviewModalProps {
  quiz: Quiz;
  isOpen: boolean;
  onClose: () => void;
}

export const QuizPdfPreviewModal: React.FC<QuizPdfPreviewModalProps> = ({
  quiz,
  isOpen,
  onClose,
}) => {
  const [pdfResult, setPdfResult] = useState<GeneratedPdfResult | null>(null);
  const [isGenerating, setIsGenerating] = useState<boolean>(true);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [isLockedError, setIsLockedError] = useState<boolean>(false);
  const inFlightRef = useRef<boolean>(false);
  const isMountedRef = useRef<boolean>(true);
  const requestSeqRef = useRef<number>(0);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const createPdf = useCallback(async (isCancelled?: () => boolean) => {
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    const seq = ++requestSeqRef.current;

    setIsGenerating(true);
    setPdfError(null);
    setIsLockedError(false);
    setPdfResult(null);
    try {
      let targetQuiz = quiz;
      const needsStudyGuideSolutions = (quiz.questions || []).some(
        (q) => !q.correct_answer || !q.correct_answer.trim(),
      );
      if (needsStudyGuideSolutions && quiz.id) {
        const res = await callCloudFunction<
          { quiz_id: string },
          { quiz_id: string; solutions?: StudyGuideSolution[] }
        >('getQuizStudyGuide', { quiz_id: quiz.id });
        if (isCancelled?.() || !isMountedRef.current || requestSeqRef.current !== seq) return;
        targetQuiz = mergeStudyGuideSolutions(quiz, res?.solutions || []);
      }
      if (isCancelled?.() || !isMountedRef.current || requestSeqRef.current !== seq) return;
      const result = generateQuizPdf(targetQuiz);
      if (isCancelled?.() || !isMountedRef.current || requestSeqRef.current !== seq) {
        if (result?.blobUrl) URL.revokeObjectURL(result.blobUrl);
        return;
      }
      setPdfResult(result);
    } catch (err: any) {
      if (isCancelled?.() || !isMountedRef.current || requestSeqRef.current !== seq) return;
      console.error('Failed to generate Quiz PDF:', err);
      const code = String(err?.code || '');
      const msg = String(err?.message || '');
      const locked =
        code.includes('permission-denied') ||
        msg.toLowerCase().includes('only available after submitting') ||
        msg.toLowerCase().includes('not available for upcoming');
      setIsLockedError(locked);
      setPdfError(
        locked
          ? 'Study guide answers become available only after you submit the quiz or once the quiz closes.'
          : msg || 'Failed to render PDF document. Please try again.',
      );
    } finally {
      inFlightRef.current = false;
      if (!isCancelled?.() && isMountedRef.current && requestSeqRef.current === seq) {
        setIsGenerating(false);
      }
    }
  }, [quiz]);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    void createPdf(() => cancelled);

    // Lock background scroll
    document.body.style.overflow = 'hidden';
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      cancelled = true;
      inFlightRef.current = false;
      document.body.style.overflow = 'unset';
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, createPdf, onClose]);

  // Clean up blob URL on unmount or re-render
  useEffect(() => {
    return () => {
      if (pdfResult?.blobUrl) {
        URL.revokeObjectURL(pdfResult.blobUrl);
      }
    };
  }, [pdfResult]);

  if (!isOpen) return null;

  const handleDownload = () => {
    if (!pdfResult) return;
    pdfResult.doc.save(pdfResult.filename);
  };

  return createPortal(
    <div
      className="quiz-modal-overlay modal-overlay skillnova-modal-overlay fixed inset-0 z-[9999] bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-2 sm:p-4 md:p-6 overflow-hidden"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="pdf-modal-content quiz-modal-content modal-content skillnova-modal-content w-[min(96vw,1100px)] sm:w-[min(92vw,1100px)] max-w-5xl h-[calc(100dvh-16px)] sm:h-[calc(100dvh-40px)] max-h-[calc(100dvh-16px)] sm:max-h-[calc(100dvh-40px)] flex flex-col bg-white dark:bg-[#0A1224] rounded-2xl sm:rounded-3xl border border-slate-200 dark:border-white/10 shadow-2xl overflow-hidden relative">
        {/* Top Header Bar */}
        <div className="px-3 py-2.5 sm:px-5 sm:py-3.5 border-b border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#070D1B] flex flex-wrap items-center justify-between gap-2 sm:gap-3 shrink-0">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
            <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-[#176BFF]/15 text-[#176BFF] dark:text-[#00E5FF] flex items-center justify-center shrink-0">
              <FileText className="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-mono font-bold tracking-wider uppercase text-[#176BFF] dark:text-[#00E5FF]">
                  SKILLNOVA OFFICIAL STUDY PDF
                </span>
                {pdfResult && (
                  <span className="text-[10px] text-slate-500 font-mono hidden sm:inline">
                    • {pdfResult.totalPages} Page{pdfResult.totalPages > 1 ? 's' : ''}
                  </span>
                )}
              </div>
              <h2 className="text-xs sm:text-base font-extrabold text-slate-900 dark:text-white truncate">
                {quiz.title} • Questions & Detailed Explanations
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Single, Primary Download PDF Button */}
            <button
              type="button"
              onClick={handleDownload}
              disabled={isGenerating || !pdfResult}
              className="px-3 py-1.5 sm:px-4 sm:py-2 rounded-xl bg-gradient-to-r from-[#176BFF] to-[#00A3FF] hover:opacity-95 text-white text-xs font-black shadow-md shadow-[#176BFF]/25 flex items-center gap-1.5 transition disabled:opacity-50 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download PDF</span>
            </button>

            {/* Accessible Close Button */}
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-xl bg-slate-200 dark:bg-white/10 hover:bg-slate-300 dark:hover:bg-white/20 text-slate-700 dark:text-white flex items-center justify-center transition cursor-pointer"
              title="Close Preview (Esc)"
              aria-label="Close Preview"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Modal Body: Direct Genuine PDF Preview Area */}
        <div className="modal-body skillnova-modal-body flex-1 min-h-0 bg-slate-100 dark:bg-[#060B18] p-2 sm:p-4 flex flex-col items-center justify-center overflow-hidden">
          {isGenerating ? (
            <div className="my-auto flex flex-col items-center gap-3 text-slate-600 dark:text-[#9BAAC2]">
              <Sparkles className="w-8 h-8 text-[#00A3FF] animate-spin-slow" />
              <span className="text-xs font-mono font-bold">Rendering SkillNova Watermarked PDF...</span>
            </div>
          ) : pdfError ? (
            <div className="my-auto max-w-md mx-2 p-5 sm:p-6 rounded-2xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-center space-y-3">
              <AlertCircle className="w-8 h-8 text-rose-600 dark:text-rose-400 mx-auto" />
              <h3 className="text-sm font-bold text-rose-900 dark:text-rose-200">
                {isLockedError ? 'Study Guide Not Yet Available' : 'PDF Generation Failed'}
              </h3>
              <p className="text-xs text-rose-700 dark:text-rose-300 leading-relaxed">{pdfError}</p>
              {!isLockedError && (
                <button
                  type="button"
                  disabled={isGenerating}
                  onClick={() => void createPdf()}
                  className="px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold hover:bg-rose-700 disabled:opacity-50 inline-flex items-center gap-1.5 transition cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" /> Retry PDF Generation
                </button>
              )}
            </div>
          ) : pdfResult ? (
            /* Reliable Multi-Platform Canvas PDF Viewer (supports Android Chrome, Edge, Safari, Desktop) */
            <div className="w-full h-full rounded-2xl overflow-hidden border border-slate-300 dark:border-white/10 shadow-lg bg-slate-900 flex flex-col">
              <SkillNovaPdfViewer
                source={pdfResult.blob}
                title={`${quiz.title} • Questions & Detailed Explanations`}
                subTitle="Official SkillNova Study Document • Vector PDF with Watermark & Solutions"
                onDownload={handleDownload}
                showToolbar={true}
                className="w-full h-full"
              />
            </div>
          ) : null}
        </div>

        {/* Footer Actions */}
        <div className="px-3 py-2 sm:px-5 sm:py-3 border-t border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#070D1B] flex flex-wrap items-center justify-between gap-2 sm:gap-3 shrink-0">
          <div className="flex items-center gap-2 text-[11px] sm:text-xs text-slate-600 dark:text-[#9BAAC2] min-w-0">
            <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0" />
            <span className="truncate">Official SkillNova Study Document • Vector PDF with Solutions</span>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-200 dark:bg-white/10 hover:bg-slate-300 dark:hover:bg-white/20 text-slate-700 dark:text-white text-xs font-bold transition cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};
