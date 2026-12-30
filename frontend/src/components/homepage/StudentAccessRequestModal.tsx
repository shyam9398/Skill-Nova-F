import React, { useState, useEffect } from 'react';
import {
  MessageCircle, QrCode, ArrowRight, CheckCircle2,
  AlertCircle, X, ExternalLink, Upload, Image as ImageIcon, RefreshCw
} from 'lucide-react';
import { dataService } from '../../services/dataService';
import { storageService } from '../../services/firebase/storageService';
import type { HomepageSettings, Course } from '../../types';

interface StudentAccessRequestModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultCourseTitle?: string;
}

const USERNAME_PATTERN = /^[a-z0-9._-]{3,32}$/;

export const StudentAccessRequestModal: React.FC<StudentAccessRequestModalProps> = ({
  isOpen,
  onClose,
  defaultCourseTitle = ''
}) => {
  const [settings, setSettings] = useState<HomepageSettings>(dataService.getHomepageSettings());
  const [publishedCourses, setPublishedCourses] = useState<Course[]>([]);

  const [fullName, setFullName] = useState('');
  const [mobileNumber, setMobileNumber] = useState('');
  const [username, setUsername] = useState('');
  const [usernameError, setUsernameError] = useState<string | null>(null);
  const [usernameAvailable, setUsernameAvailable] = useState<boolean | null>(null);
  const [isCheckingUsername, setIsCheckingUsername] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [paymentUpiId, setPaymentUpiId] = useState('');
  const [transactionId, setTransactionId] = useState('');
  const [selectedCourseId, setSelectedCourseId] = useState('');
  const [targetCourse, setTargetCourse] = useState(defaultCourseTitle);

  const [screenshotFile, setScreenshotFile] = useState<File | null>(null);
  const [screenshotPreview, setScreenshotPreview] = useState<string | null>(null);
  const [screenshotError, setScreenshotError] = useState<string | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submittedSuccess, setSubmittedSuccess] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    void dataService.syncHomepageFromSupabase();
    void dataService.syncCoursesFromSupabase();

    const syncState = () => {
      setSettings(dataService.getHomepageSettings());
      const available = dataService.getCourses().filter((c) => c.is_published);
      setPublishedCourses(available);
      if (available.length > 0) {
        const matched = defaultCourseTitle
          ? available.find((c) => c.title.toLowerCase() === defaultCourseTitle.toLowerCase())
          : undefined;
        const chosen = matched || available[0];
        setSelectedCourseId((prev) => prev || chosen.id);
        setTargetCourse((prev) => prev || chosen.title);
      } else if (defaultCourseTitle) {
        setTargetCourse(defaultCourseTitle);
      }
    };

    syncState();
    return dataService.subscribe(syncState);
  }, [isOpen, defaultCourseTitle]);

  useEffect(() => {
    return () => {
      if (screenshotPreview) {
        URL.revokeObjectURL(screenshotPreview);
      }
    };
  }, [screenshotPreview]);

  if (!isOpen) return null;

  const handleUsernameChange = (raw: string) => {
    setUsernameAvailable(null);
    if (/\s/.test(raw)) {
      setUsernameError('Spaces are not allowed in usernames.');
    } else {
      setUsernameError(null);
    }
    const normalized = raw.toLowerCase().replace(/\s+/g, '');
    setUsername(normalized);
  };

  const verifyUsernameAvailability = async (candidate: string): Promise<boolean> => {
    if (!USERNAME_PATTERN.test(candidate)) {
      setUsernameAvailable(false);
      return false;
    }
    setIsCheckingUsername(true);
    try {
      const res = await dataService.checkUsernameAvailability(candidate);
      setUsernameAvailable(res.available);
      if (!res.available) {
        setUsernameError(res.reason || `Username "${candidate}" is already taken. Please choose another.`);
      } else {
        setUsernameError(null);
      }
      return res.available;
    } catch {
      return true;
    } finally {
      setIsCheckingUsername(false);
    }
  };

  const handleScreenshotSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    setScreenshotError(null);
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setScreenshotError('Please upload a valid image file (PNG, JPG, WEBP).');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setScreenshotError('Screenshot file size must be under 5 MB.');
      return;
    }

    if (screenshotPreview) {
      URL.revokeObjectURL(screenshotPreview);
    }
    setScreenshotFile(file);
    setScreenshotPreview(URL.createObjectURL(file));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedName = fullName.trim();
    const trimmedMobile = mobileNumber.trim();
    const normalizedUsername = username.trim().toLowerCase();
    const trimmedUpi = paymentUpiId.trim();
    const trimmedTxn = transactionId.trim();

    if (!trimmedName) {
      setError('Full Name is required.');
      return;
    }
    if (!trimmedMobile || trimmedMobile.replace(/\D/g, '').length < 10) {
      setError('Please enter a valid 10-digit Mobile Number.');
      return;
    }
    if (!USERNAME_PATTERN.test(normalizedUsername)) {
      setError('Username must be 3–32 lowercase characters with no spaces (letters, numbers, ".", "_", or "-").');
      return;
    }
    if (password.length !== 8) {
      setError('Password must contain exactly 8 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Confirm Password must match Password.');
      return;
    }
    if (!trimmedUpi) {
      setError('Payment UPI ID is required.');
      return;
    }
    if (!trimmedTxn) {
      setError('Transaction ID / UPI Reference ID is required.');
      return;
    }
    if (!targetCourse) {
      setError('Please select a Target Course.');
      return;
    }
    if (!screenshotFile) {
      setError('Please upload your Payment Transaction Screenshot.');
      return;
    }

    setIsSubmitting(true);
    try {
      const isAvail = await verifyUsernameAvailability(normalizedUsername);
      if (!isAvail) {
        setError(`Username "${normalizedUsername}" is already taken. Please choose another.`);
        setIsSubmitting(false);
        return;
      }

      setUploadProgress(0);
      const uploaded = await storageService.uploadPaymentScreenshotFile(screenshotFile, (pct) =>
        setUploadProgress(pct)
      );
      setUploadProgress(null);
      if (!uploaded.success) {
        setError(uploaded.error || 'Failed to upload payment screenshot. Please try again.');
        setIsSubmitting(false);
        return;
      }

      await dataService.createStudentAccessRequest({
        full_name: trimmedName,
        username: normalizedUsername,
        email: `${normalizedUsername}@student.skillnova.edu`,
        password,
        phone: trimmedMobile,
        target_course: targetCourse,
        target_course_id: selectedCourseId || undefined,
        payment_upi_id: trimmedUpi,
        payment_reference: trimmedTxn,
        payment_screenshot_path: uploaded.path,
        payment_screenshot_bucket: uploaded.bucket,
        payment_screenshot_url: uploaded.url || undefined
      });

      setSubmittedSuccess(true);
    } catch (err: any) {
      setError(err?.message || 'Failed to submit request. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 md:p-6 bg-slate-950/70 backdrop-blur-sm overflow-y-auto animate-fadeIn">
      <div className="bg-white dark:bg-[#0D1833] rounded-3xl border border-[#DFE9F6] dark:border-white/10 p-6 sm:p-8 max-w-2xl w-full shadow-2xl space-y-6 relative max-h-[calc(100dvh-2rem)] overflow-y-auto my-auto animate-scaleUp">
        <button
          onClick={onClose}
          className="absolute top-5 right-5 p-2 rounded-xl text-[#73839B] dark:text-[#9BAAC5] hover:text-[#15243B] dark:hover:text-white hover:bg-[#F5F9FF] dark:hover:bg-white/10 transition"
          aria-label="Close Modal"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Header */}
        <div className="space-y-2 text-center sm:text-left pr-8">
          <h2 className="text-xl sm:text-2xl font-black text-[#15243B] dark:text-[#F4F7FF]">
            Request Student Access Credentials
          </h2>
          <p className="text-xs text-[#475569] dark:text-[#9BAAC5] leading-relaxed">
            Complete the three steps below to join the official SkillNova community, complete your course payment, and submit your registration for admin verification.
          </p>
        </div>

        {submittedSuccess ? (
          <div className="p-6 rounded-2xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-500/30 text-center space-y-4">
            <div className="w-14 h-14 rounded-full bg-emerald-100 dark:bg-emerald-900/40 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-8 h-8" />
            </div>
            <div className="space-y-1">
              <h3 className="text-base font-black text-emerald-900 dark:text-emerald-200">Access Request Submitted!</h3>
              <p className="text-xs text-emerald-800 dark:text-emerald-300 leading-relaxed">
                Your registration for <strong>{targetCourse}</strong> (username: <strong className="font-mono">{username}</strong>) is now <strong className="font-mono">PENDING APPROVAL</strong>.
                An administrator will verify your payment screenshot and activate your account.
              </p>
            </div>

            <div className="pt-2 flex flex-col sm:flex-row gap-3">
              <a
                href={settings.whatsapp_group_url}
                target="_blank"
                rel="noopener noreferrer"
                className="flex-1 py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-2 shadow-sm transition"
              >
                <MessageCircle className="w-4 h-4 fill-white" />
                <span>Join Official WhatsApp Group</span>
              </a>
              <button
                onClick={onClose}
                className="py-3 px-5 rounded-xl bg-white dark:bg-[#0B1530] border border-emerald-300 dark:border-emerald-500/30 text-xs font-bold text-emerald-800 dark:text-emerald-300"
              >
                Close
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Step 1: Official WhatsApp Community */}
            <div className="p-4 rounded-2xl bg-[#F5F8FF] dark:bg-[#070D1E] border border-[#DCE5F2] dark:border-white/10 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[#111827] dark:text-[#F4F7FF] flex items-center gap-2">
                  <span className="w-5 h-5 rounded-full bg-emerald-500 text-white flex items-center justify-center text-[10px] font-black">
                    1
                  </span>
                  Step 1: Join Official WhatsApp Community
                </span>
                <span className="text-[10px] font-mono text-emerald-700 dark:text-emerald-400 font-bold bg-emerald-50 dark:bg-emerald-950/40 px-2 py-0.5 rounded-full border border-emerald-200 dark:border-emerald-500/30">
                  Community
                </span>
              </div>

              <div className="flex flex-col sm:flex-row items-center gap-4 pt-1">
                <img
                  src={
                    settings.whatsapp_qr_code_url ||
                    `https://api.qrserver.com/v1/create-qr-code/?size=160x160&data=${encodeURIComponent(
                      settings.whatsapp_group_url || 'https://whatsapp.com'
                    )}`
                  }
                  alt="WhatsApp Community QR"
                  className="w-24 h-24 rounded-xl bg-white p-1.5 border border-[#DCE5F2] shadow-xs object-contain"
                />
                <div className="space-y-2 text-center sm:text-left flex-1">
                  <p className="text-xs text-[#475569] dark:text-[#9BAAC5]">
                    Please join the official SkillNova WhatsApp Community for batch announcements, onboarding updates, and support before completing your registration.
                  </p>
                  <a
                    href={settings.whatsapp_group_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition shadow-xs"
                  >
                    <MessageCircle className="w-3.5 h-3.5 fill-white" />
                    <span>Join WhatsApp Community</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>
            </div>

            {/* Step 2: Payment Information */}
            <div className="p-4 rounded-2xl bg-[#F5F8FF] dark:bg-[#070D1E] border border-[#DCE5F2] dark:border-white/10 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[#111827] dark:text-[#F4F7FF] flex items-center gap-2">
                  <span className="w-5 h-5 rounded-full bg-[#176BFF] text-white flex items-center justify-center text-[10px] font-black">
                    2
                  </span>
                  Step 2: Official Payment Information
                </span>
                {settings.payment_amount && (
                  <span className="text-xs font-black text-[#176BFF] dark:text-[#00E5FF] bg-[#EAF3FF] dark:bg-[#00A8FF]/15 px-3 py-0.5 rounded-full border border-[#176BFF]/20">
                    Fee: {settings.payment_amount}
                  </span>
                )}
              </div>

              <div className="flex flex-col sm:flex-row items-center gap-4 pt-1">
                {settings.payment_qr_code_url ? (
                  <img
                    src={settings.payment_qr_code_url}
                    alt="Official Payment QR"
                    className="w-28 h-28 rounded-xl bg-white p-1.5 border border-[#DCE5F2] shadow-xs object-contain shrink-0"
                  />
                ) : (
                  <div className="w-28 h-28 rounded-xl bg-white dark:bg-[#0B1530] border border-dashed border-[#DCE5F2] dark:border-white/15 flex flex-col items-center justify-center text-[10px] text-[#475569] dark:text-[#9BAAC5] shrink-0 gap-1">
                    <QrCode className="w-6 h-6 opacity-60" />
                    <span>QR Pending</span>
                  </div>
                )}

                <div className="space-y-2 text-center sm:text-left flex-1">
                  {settings.payment_upi_id && (
                    <div className="inline-block px-3 py-1 rounded-lg bg-white dark:bg-[#0B1530] border border-[#DCE5F2] dark:border-white/15 text-xs font-mono font-bold text-[#111827] dark:text-[#F4F7FF]">
                      UPI ID: {settings.payment_upi_id}
                    </div>
                  )}
                  <p className="text-xs text-[#475569] dark:text-[#9BAAC5] leading-relaxed">
                    {settings.payment_instructions ||
                      'Scan the payment QR code above to pay the course fee, then enter your UPI ID, Transaction ID, and upload your payment screenshot below.'}
                  </p>
                </div>
              </div>
            </div>

            {/* Step 3: Student Registration Form */}
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="text-xs font-bold text-[#111827] dark:text-[#F4F7FF] flex items-center gap-2 pt-1">
                <span className="w-5 h-5 rounded-full bg-[#176BFF] text-white flex items-center justify-center text-[10px] font-black">
                  3
                </span>
                Step 3: Student Registration & Payment Verification
              </div>

              {error && (
                <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-500/40 text-xs text-red-700 dark:text-red-300 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 text-red-600 dark:text-red-400" />
                  <span>{error}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-bold text-[#475569] dark:text-[#9BAAC5] block mb-1">Full Name *</label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="e.g. Mohan Charan"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F8FF] dark:bg-[#0B1530] border border-[#DCE5F2] dark:border-white/15 text-xs text-[#111827] dark:text-[#F4F7FF] placeholder-[#64748B] focus:border-[#176BFF]"
                  />
                </div>

                <div>
                  <label className="text-[11px] font-bold text-[#475569] dark:text-[#9BAAC5] block mb-1">Mobile Number *</label>
                  <input
                    type="tel"
                    required
                    value={mobileNumber}
                    onChange={(e) => setMobileNumber(e.target.value)}
                    placeholder="+91 98765 43210"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F8FF] dark:bg-[#0B1530] border border-[#DCE5F2] dark:border-white/15 text-xs text-[#111827] dark:text-[#F4F7FF] placeholder-[#64748B] focus:border-[#176BFF]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-bold text-[#475569] dark:text-[#9BAAC5] block mb-1">Username *</label>
                  <input
                    type="text"
                    required
                    value={username}
                    onChange={(e) => handleUsernameChange(e.target.value)}
                    onBlur={() => {
                      if (username && USERNAME_PATTERN.test(username)) {
                        void verifyUsernameAvailability(username);
                      }
                    }}
                    placeholder="e.g. mohancharan27"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F8FF] dark:bg-[#0B1530] border border-[#DCE5F2] dark:border-white/15 text-xs font-mono text-[#111827] dark:text-[#F4F7FF] placeholder-[#64748B] focus:border-[#176BFF]"
                  />
                  {isCheckingUsername ? (
                    <span className="text-[10px] text-[#176BFF] mt-1 block">Checking username availability...</span>
                  ) : usernameError ? (
                    <span className="text-[10px] text-red-600 dark:text-red-400 mt-1 block">{usernameError}</span>
                  ) : usernameAvailable === true ? (
                    <span className="text-[10px] text-emerald-600 dark:text-emerald-400 mt-1 block">Username "{username}" is available.</span>
                  ) : (
                    <span className="text-[10px] text-[#475569] dark:text-[#9BAAC5] mt-1 block">
                      Lowercase only, no spaces (e.g. mohancharan27).
                    </span>
                  )}
                </div>

                <div>
                  <label className="text-[11px] font-bold text-[#475569] dark:text-[#9BAAC5] block mb-1">Target Course *</label>
                  <select
                    required
                    value={selectedCourseId || targetCourse}
                    onChange={(e) => {
                      const chosen = publishedCourses.find((c) => c.id === e.target.value);
                      if (chosen) {
                        setSelectedCourseId(chosen.id);
                        setTargetCourse(chosen.title);
                      } else {
                        setSelectedCourseId('');
                        setTargetCourse(e.target.value);
                      }
                    }}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F8FF] dark:bg-[#0B1530] border border-[#DCE5F2] dark:border-white/15 text-xs text-[#111827] dark:text-[#F4F7FF] focus:border-[#176BFF]"
                  >
                    {publishedCourses.length === 0 ? (
                      <option value={targetCourse || 'Python'}>{targetCourse || 'Python'}</option>
                    ) : (
                      publishedCourses.map((course) => (
                        <option key={course.id} value={course.id}>
                          {course.title}
                        </option>
                      ))
                    )}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-bold text-[#475569] dark:text-[#9BAAC5] block mb-1">Password (8 characters) *</label>
                  <input
                    type="password"
                    required
                    maxLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Exactly 8 characters"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F8FF] dark:bg-[#0B1530] border border-[#DCE5F2] dark:border-white/15 text-xs text-[#111827] dark:text-[#F4F7FF] placeholder-[#64748B] focus:border-[#176BFF]"
                  />
                </div>

                <div>
                  <label className="text-[11px] font-bold text-[#475569] dark:text-[#9BAAC5] block mb-1">Confirm Password *</label>
                  <input
                    type="password"
                    required
                    maxLength={8}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter 8-char password"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F8FF] dark:bg-[#0B1530] border border-[#DCE5F2] dark:border-white/15 text-xs text-[#111827] dark:text-[#F4F7FF] placeholder-[#64748B] focus:border-[#176BFF]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-bold text-[#475569] dark:text-[#9BAAC5] block mb-1">Payment UPI ID *</label>
                  <input
                    type="text"
                    required
                    value={paymentUpiId}
                    onChange={(e) => setPaymentUpiId(e.target.value)}
                    placeholder="e.g. mohan@okaxis"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F8FF] dark:bg-[#0B1530] border border-[#DCE5F2] dark:border-white/15 text-xs text-[#111827] dark:text-[#F4F7FF] placeholder-[#64748B] focus:border-[#176BFF]"
                  />
                </div>

                <div>
                  <label className="text-[11px] font-bold text-[#475569] dark:text-[#9BAAC5] block mb-1">
                    Transaction ID / UPI Reference ID *
                  </label>
                  <input
                    type="text"
                    required
                    value={transactionId}
                    onChange={(e) => setTransactionId(e.target.value)}
                    placeholder="e.g. 412345678901"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F8FF] dark:bg-[#0B1530] border border-[#DCE5F2] dark:border-white/15 text-xs text-[#111827] dark:text-[#F4F7FF] placeholder-[#64748B] focus:border-[#176BFF]"
                  />
                </div>
              </div>

              {/* Payment Transaction Screenshot Upload */}
              <div>
                <label className="text-[11px] font-bold text-[#475569] dark:text-[#9BAAC5] block mb-1">
                  Payment Transaction Screenshot *
                </label>
                {screenshotPreview ? (
                  <div className="p-3 rounded-2xl bg-[#F5F8FF] dark:bg-[#0B1530] border border-[#DCE5F2] dark:border-white/15 flex items-center gap-4">
                    <img
                      src={screenshotPreview}
                      alt="Payment Screenshot Preview"
                      className="w-20 h-20 rounded-xl object-cover border border-[#DCE5F2] shrink-0"
                    />
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-bold text-[#111827] dark:text-[#F4F7FF] truncate">
                        {screenshotFile?.name}
                      </p>
                      <p className="text-[10px] text-[#475569] dark:text-[#9BAAC5]">
                        {screenshotFile ? `${(screenshotFile.size / 1024).toFixed(1)} KB` : ''}
                      </p>
                      <label className="inline-flex items-center gap-1.5 mt-2 px-3 py-1.5 rounded-xl bg-white dark:bg-[#0D1833] border border-[#176BFF]/40 text-[#176BFF] dark:text-[#00E5FF] text-[11px] font-bold cursor-pointer hover:bg-[#EAF3FF] transition">
                        <RefreshCw className="w-3 h-3" />
                        <span>Replace Screenshot</span>
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={handleScreenshotSelect}
                        />
                      </label>
                    </div>
                  </div>
                ) : (
                  <label className="flex flex-col items-center justify-center p-5 rounded-2xl border-2 border-dashed border-[#DCE5F2] dark:border-white/15 bg-[#F5F8FF] dark:bg-[#0B1530] hover:border-[#176BFF] cursor-pointer transition text-center gap-1.5">
                    <div className="w-10 h-10 rounded-xl bg-[#EAF3FF] dark:bg-[#00A8FF]/15 text-[#176BFF] dark:text-[#00E5FF] flex items-center justify-center">
                      <Upload className="w-5 h-5" />
                    </div>
                    <span className="text-xs font-bold text-[#111827] dark:text-[#F4F7FF]">
                      Upload Payment Screenshot
                    </span>
                    <span className="text-[10px] text-[#475569] dark:text-[#9BAAC5]">
                      PNG, JPG, or WEBP up to 5 MB
                    </span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={handleScreenshotSelect}
                    />
                  </label>
                )}
                {screenshotError && (
                  <span className="text-[10px] text-red-600 dark:text-red-400 mt-1 block">{screenshotError}</span>
                )}
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full py-3.5 px-6 rounded-2xl bg-gradient-to-r from-[#176BFF] to-[#00A3FF] hover:from-[#1358d4] hover:to-[#008fdb] text-white text-xs font-black shadow-lg shadow-[#00A3FF]/25 flex items-center justify-center gap-2 transition disabled:opacity-60"
              >
                {isSubmitting ? (
                  <span>
                    {uploadProgress !== null
                      ? `Uploading Screenshot (${uploadProgress}%)...`
                      : 'Submitting Request...'}
                  </span>
                ) : (
                  <>
                    <span>Submit Access Request</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  );
};

export default StudentAccessRequestModal;
