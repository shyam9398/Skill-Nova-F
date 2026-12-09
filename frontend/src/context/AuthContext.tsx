
import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useRef,
  useCallback,
} from 'react';

import type { User, UserRole } from '../types';
import { dataService } from '../services/dataService';
import {
  auth,
  db,
  isFirebaseConfigured,
} from '../services/firebase/firebaseClient';
import {
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  getIdTokenResult,
  type User as FirebaseUser,
} from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';

interface AuthContextType {
  currentUser: User | null;
  role: UserRole | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  login: (
    email: string,
    password?: string,
    expectedRole?: UserRole
  ) => Promise<{ success: boolean; error?: string }>;
  logout: () => Promise<void>;
  switchRole: (role: UserRole) => void;
  refreshUser: () => void;
  showLogoutModal: boolean;
  setShowLogoutModal: (show: boolean) => void;
  confirmLogout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(
  undefined
);

const AUTH_STORAGE_KEY = 'skillnova_active_session_user';
const LOGOUT_FLAG_KEY = 'skillnova_explicit_logout';

class AuthFlowError extends Error {
  code: string;
  userMessage: string;
  preserveSession: boolean;

  constructor(code: string, userMessage: string, preserveSession = false) {
    super(userMessage);
    this.code = code;
    this.userMessage = userMessage;
    this.preserveSession = preserveSession;
  }
}

const getSafeErrorMessage = (err: unknown): string => {
  if (typeof err === 'string') return err.toLowerCase();
  if (err && typeof err === 'object' && 'message' in err) {
    const msg = (err as { message?: unknown }).message;
    return typeof msg === 'string' ? msg.toLowerCase() : '';
  }
  return '';
};

const isTimeoutError = (err: unknown): boolean => {
  if (err && typeof err === 'object' && (err as { code?: unknown }).code === 'REQUEST_TIMEOUT') {
    return true;
  }
  const msg = getSafeErrorMessage(err);
  return msg.includes('timed out') || msg.includes('timeout');
};

const isNetworkError = (err: unknown): boolean => {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return true;
  }
  const msg = getSafeErrorMessage(err);
  return (
    msg.includes('failed to fetch') ||
    msg.includes('fetch failed') ||
    msg.includes('networkerror') ||
    msg.includes('network error') ||
    msg.includes('network request failed') ||
    msg.includes('load failed') ||
    msg.includes('err_internet_disconnected') ||
    msg.includes('err_network') ||
    msg.includes('err_connection') ||
    msg.includes('econnrefused')
  );
};

const isRateLimitError = (err: unknown): boolean => {
  const code = err && typeof err === 'object' ? (err as { code?: unknown }).code : undefined;
  const status = err && typeof err === 'object' ? (err as { status?: unknown }).status : undefined;
  const msg = getSafeErrorMessage(err);
  return code === 'auth/too-many-requests' || status === 429 || msg.includes('rate limit') || msg.includes('too many requests');
};

const isInvalidCredentialError = (err: unknown): boolean => {
  const code = err && typeof err === 'object' ? String((err as { code?: unknown }).code || '') : '';
  const msg = getSafeErrorMessage(err);
  return (
    code === 'auth/invalid-credential' ||
    code === 'auth/wrong-password' ||
    code === 'auth/user-not-found' ||
    code === 'auth/invalid-email' ||
    msg.includes('invalid-credential') ||
    msg.includes('invalid login credentials') ||
    msg.includes('wrong-password') ||
    msg.includes('user-not-found')
  );
};

export const AuthProvider: React.FC<{
  children: React.ReactNode;
}> = ({ children }) => {

  const [currentUser, setCurrentUser] = useState<User | null>(() => {
    try {
      if (localStorage.getItem(LOGOUT_FLAG_KEY) === 'true') {
        return null;
      }

      const stored = localStorage.getItem(AUTH_STORAGE_KEY);

      if (stored) {
        return JSON.parse(stored);
      }

      return dataService.getCurrentUser() || null;
    } catch {
      return null;
    }
  });

  const [isLoading, setIsLoading] = useState(() => {
    try {
      if (localStorage.getItem(LOGOUT_FLAG_KEY) === 'true') {
        return false;
      }
      return !localStorage.getItem(AUTH_STORAGE_KEY);
    } catch {
      return true;
    }
  });
  const [showLogoutModal, setShowLogoutModal] = useState(false);

  const isInitializedRef = useRef(false);
  const loginInProgressRef = useRef(false);
  const isLoggingOutRef = useRef(false);
  const authActionSeqRef = useRef(0);
  const sessionLoadInFlightRef = useRef<Promise<void> | null>(null);
  const lastSessionLoadRef = useRef<{ userId: string; at: number } | null>(null);

  const withTimeout = async <T,>(promise: Promise<T>, ms: number, timeoutMessage: string): Promise<T> => {
    let timerId: number | undefined;
    try {
      return await Promise.race([
        promise,
        new Promise<never>((_, reject) => {
          timerId = window.setTimeout(() => {
            const timeoutErr = new Error(timeoutMessage);
            (timeoutErr as any).code = 'REQUEST_TIMEOUT';
            reject(timeoutErr);
          }, ms);
        }),
      ]);
    } finally {
      if (timerId !== undefined) {
        window.clearTimeout(timerId);
      }
    }
  };

  // --------------------------------------------------
  // Persist user state
  // --------------------------------------------------

  const setPersistedUser = useCallback(
    (user: User | null, options?: { deferSync?: boolean }) => {
      setCurrentUser(user);

      if (user) {
        localStorage.setItem(
          AUTH_STORAGE_KEY,
          JSON.stringify(user)
        );

        localStorage.removeItem(LOGOUT_FLAG_KEY);

        dataService.setCurrentUser(user, options);
      } else {
        localStorage.removeItem(AUTH_STORAGE_KEY);
        dataService.logout();
      }
    },
    []
  );

  // --------------------------------------------------
  // Fetch profile and role from Firebase
  // --------------------------------------------------

  const fetchFirebaseUserProfile = async (
    authUserId: string,
    authEmail: string,
    firebaseUser?: FirebaseUser | null
  ): Promise<User> => {
    let profile: any = null;
    let roleRow: any = null;
    let claimRole: UserRole | null = null;

    try {
      const [profileSnap, roleSnap, tokenResult] = await withTimeout(
        Promise.all([
          getDoc(doc(db, 'profiles', authUserId)),
          getDoc(doc(db, 'user_roles', authUserId)),
          firebaseUser ? getIdTokenResult(firebaseUser).catch(() => null) : Promise.resolve(null),
        ]),
        10000,
        'Profile verification timed out. Please try again.'
      );
      profile = profileSnap.exists() ? { id: profileSnap.id, ...profileSnap.data() } : null;
      roleRow = roleSnap.exists() ? roleSnap.data() : null;
      const tokenClaimRole = tokenResult?.claims?.role;
      if (tokenClaimRole === 'admin' || tokenClaimRole === 'sub_admin' || tokenClaimRole === 'student') {
        claimRole = tokenClaimRole;
      }
    } catch (err: any) {
      if (isTimeoutError(err)) {
        throw new AuthFlowError(
          'PROFILE_TIMEOUT',
          'Authentication succeeded, but loading your profile timed out. Please refresh or try again.',
          true
        );
      }
      if (isNetworkError(err)) {
        throw new AuthFlowError(
          'PROFILE_NETWORK_ERROR',
          'Network connection unavailable while loading your profile. Please check your connection and try again.',
          true
        );
      }
      throw new AuthFlowError(
        'PROFILE_FETCH_FAILED',
        'Authentication succeeded, but your profile could not be loaded right now. Please try again.',
        true
      );
    }

    if (!profile) {
      throw new AuthFlowError('ACCOUNT_DELETED', 'Invalid username or password.', false);
    }

    // Authoritative role from Firestore user_roles or signed Firebase Custom Claims
    const resolvedRole: UserRole =
      (roleRow?.role as UserRole) || claimRole || 'student';

    const cleanEmail =
      (typeof authEmail === 'string' && authEmail) ||
      (typeof profile?.email === 'string' && profile.email) ||
      '';

    let assignedCourses: string[] = [];
    let studentStatus: 'active' | 'inactive' | 'suspended' = 'active';
    let studentPhone = (profile as any)?.phone_number || (profile as any)?.phone || '';
    let studentCollege = '';
    let studentBranch = '';
    let studentYear = '';

    if (resolvedRole === 'student') {
      let studentRow: any = null;

      try {
        const studentSnap = await withTimeout(
          getDoc(doc(db, 'students', authUserId)),
          10000,
          'Student record verification timed out. Please try again.'
        );
        studentRow = studentSnap.exists() ? studentSnap.data() : null;
      } catch (err: any) {
        if (isTimeoutError(err)) {
          throw new AuthFlowError(
            'STUDENT_PROFILE_TIMEOUT',
            'Authentication succeeded, but student verification timed out. Please refresh or try again.',
            true
          );
        }
        if (isNetworkError(err)) {
          throw new AuthFlowError(
            'PROFILE_NETWORK_ERROR',
            'Network connection unavailable while verifying your student account. Please try again.',
            true
          );
        }
        throw new AuthFlowError(
          'STUDENT_PROFILE_FAILED',
          'Authentication succeeded, but your student profile could not be loaded right now. Please try again.',
          true
        );
      }

      if (!studentRow) {
        throw new AuthFlowError('ACCOUNT_DELETED', 'Invalid username or password.', false);
      }

      studentStatus = (studentRow.status as 'active' | 'inactive' | 'suspended') || 'active';
      studentPhone = studentRow.phone || studentPhone;
      studentCollege = studentRow.college || '';
      studentBranch = studentRow.branch || '';
      studentYear = studentRow.year_of_study || '';

      if (studentStatus !== 'active') {
        throw new AuthFlowError(
          'ACCOUNT_DEACTIVATED',
          'Your account has been deactivated. Please contact the administrator.',
          false
        );
      }
    } else if (resolvedRole === 'sub_admin') {
      try {
        const subAdminSnap = await withTimeout(
          getDoc(doc(db, 'sub_admins', authUserId)),
          6000,
          'Sub-admin course assignments timed out.'
        );
        const subAdmin = subAdminSnap.exists() ? subAdminSnap.data() : null;
        if (Array.isArray(subAdmin?.assigned_courses)) {
          assignedCourses = subAdmin.assigned_courses;
        }
      } catch (subAdminTimeoutOrErr: any) {
        console.warn(
          '[SkillNova Auth] Optional sub-admin course fetch deferred:',
          subAdminTimeoutOrErr?.message || subAdminTimeoutOrErr
        );
      }
    }

    const emailPrefix = cleanEmail.includes('@') ? cleanEmail.split('@')[0] : cleanEmail;

    const user: User = {
      id: authUserId,
      email: cleanEmail,
      username: (typeof profile?.username === 'string' && profile.username) || emailPrefix,
      full_name:
        (typeof profile?.full_name === 'string' && profile.full_name) ||
        emailPrefix ||
        'SkillNova User',
      role: resolvedRole,
      status: studentStatus,
      phone_number: studentPhone,
      phone: studentPhone,
      college: studentCollege,
      branch: studentBranch,
      year_of_study: studentYear,
      theme_preference:
        (profile?.theme_preference as 'light' | 'dark') ||
        'light',
      created_at:
        profile?.created_at ||
        new Date().toISOString(),
      assigned_courses: assignedCourses,
    };

    return user;
  };

  const hydrateStudentEnrollments = useCallback(
    async (user: User, actionSeq: number) => {
      if (!isFirebaseConfigured || user.role !== 'student') return;
      try {
        const assignedCourses = await withTimeout(
          dataService.ensureStudentEnrollments(user.id),
          8000,
          'Student enrollment enrichment timed out.'
        );

        if (
          isLoggingOutRef.current ||
          authActionSeqRef.current !== actionSeq ||
          localStorage.getItem(LOGOUT_FLAG_KEY) === 'true'
        ) {
          return;
        }

        if (assignedCourses.length > 0) {
          setPersistedUser({
            ...user,
            assigned_courses: assignedCourses,
          });
        }
      } catch (err: any) {
        console.warn(
          '[SkillNova Auth] Optional enrollment enrichment skipped:',
          err?.message || err
        );
      }
    },
    [setPersistedUser]
  );

  // --------------------------------------------------
  // Initialize Firebase authentication
  // --------------------------------------------------

  useEffect(() => {
    if (isInitializedRef.current) return;

    isInitializedRef.current = true;

    let isMounted = true;

    if (!isFirebaseConfigured) {
      setIsLoading(false);
      return;
    }

    const loadUser = async (firebaseUser: FirebaseUser | null) => {
      if (!isMounted) return;

      if (isLoggingOutRef.current || localStorage.getItem(LOGOUT_FLAG_KEY) === 'true') {
        lastSessionLoadRef.current = null;
        setPersistedUser(null);
        setIsLoading(false);
        return;
      }

      if (!firebaseUser) {
        lastSessionLoadRef.current = null;
        setPersistedUser(null);
        setIsLoading(false);
        return;
      }

      const lastLoaded = lastSessionLoadRef.current;
      if (
        lastLoaded &&
        lastLoaded.userId === firebaseUser.uid &&
        Date.now() - lastLoaded.at < 3000
      ) {
        if (isMounted) setIsLoading(false);
        return;
      }

      if (sessionLoadInFlightRef.current) {
        return sessionLoadInFlightRef.current;
      }

      const loadSeq = authActionSeqRef.current;

      sessionLoadInFlightRef.current = (async () => {
        try {
          const user = await fetchFirebaseUserProfile(
            firebaseUser.uid,
            firebaseUser.email || '',
            firebaseUser
          );

          if (
            !isMounted ||
            isLoggingOutRef.current ||
            authActionSeqRef.current !== loadSeq ||
            localStorage.getItem(LOGOUT_FLAG_KEY) === 'true'
          ) {
            return;
          }

          lastSessionLoadRef.current = { userId: user.id, at: Date.now() };
          setPersistedUser(user);
          if (user.role === 'student') {
            void hydrateStudentEnrollments(user, loadSeq);
          }

        } catch (error: any) {
          console.error(
            '[SkillNova Auth] User initialization failed:',
            error
          );

          const isStaleOrActiveLogin =
            !isMounted ||
            authActionSeqRef.current !== loadSeq ||
            loginInProgressRef.current;

          if (!isStaleOrActiveLogin) {
            const errCode = error?.code || error?.message;
            if (errCode === 'ACCOUNT_DEACTIVATED' || errCode === 'ACCOUNT_DELETED') {
              await signOut(auth).catch(() => { });
              setPersistedUser(null);
            } else if (!(error instanceof AuthFlowError && error.preserveSession)) {
              setPersistedUser(null);
            }
          }

        } finally {
          sessionLoadInFlightRef.current = null;
          if (isMounted && authActionSeqRef.current === loadSeq) {
            setIsLoading(false);
          }
        }
      })();

      return sessionLoadInFlightRef.current;
    };

    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      if (!isMounted) return;

      if (localStorage.getItem(LOGOUT_FLAG_KEY) === 'true') {
        lastSessionLoadRef.current = null;
        setPersistedUser(null);
        setIsLoading(false);
        return;
      }

      if (!firebaseUser) {
        if (loginInProgressRef.current) return;
        lastSessionLoadRef.current = null;
        try {
          const stored = localStorage.getItem(AUTH_STORAGE_KEY);
          if (!stored) {
            setPersistedUser(null);
          } else {
            setPersistedUser(null);
          }
        } catch {
          setPersistedUser(null);
        }
        setIsLoading(false);
        return;
      }

      isLoggingOutRef.current = false;
      localStorage.removeItem(LOGOUT_FLAG_KEY);

      if (loginInProgressRef.current) {
        return;
      }

      const scheduledSeq = authActionSeqRef.current;
      setTimeout(() => {
        if (
          isMounted &&
          !isLoggingOutRef.current &&
          !loginInProgressRef.current &&
          authActionSeqRef.current === scheduledSeq
        ) {
          void loadUser(firebaseUser);
        }
      }, 0);
    });

    return () => {
      isMounted = false;
      unsubscribe();
    };
  }, [setPersistedUser, hydrateStudentEnrollments]);

  // --------------------------------------------------
  // Login
  // --------------------------------------------------

  const login = async (
    identifier: string,
    password = '',
    expectedRole?: UserRole
  ): Promise<{ success: boolean; error?: string }> => {
    if (loginInProgressRef.current) {
      return {
        success: false,
        error: 'Authentication request is already in progress.',
      };
    }

    loginInProgressRef.current = true;
    isLoggingOutRef.current = false;
    lastSessionLoadRef.current = null;
    authActionSeqRef.current += 1;
    const loginSeq = authActionSeqRef.current;

    try {
      const safeIdentifier = typeof identifier === 'string' ? identifier : '';
      const safePassword = typeof password === 'string' ? password : '';
      const trimmedIdentifier = safeIdentifier.trim();

      if (!trimmedIdentifier && !safePassword) {
        return {
          success: false,
          error: 'Please enter your username or email and password.',
        };
      }

      if (!trimmedIdentifier) {
        return {
          success: false,
          error:
            expectedRole === 'student'
              ? 'Please enter your registered student username.'
              : 'Please enter your username or email.',
        };
      }

      if (!safePassword) {
        return {
          success: false,
          error: 'Please enter your password.',
        };
      }

      if (
        isFirebaseConfigured &&
        typeof navigator !== 'undefined' &&
        navigator.onLine === false
      ) {
        return {
          success: false,
          error: 'Network connection unavailable. Please check your internet connection and try again.',
        };
      }

      // Build candidate emails with canonical lowercase email-first authentication + legacy fallbacks.
      let candidateEmails: string[] = [];

      if (trimmedIdentifier.includes('@')) {
        const lowerEmail = trimmedIdentifier.toLowerCase();
        candidateEmails = [lowerEmail];
        if (lowerEmail !== trimmedIdentifier) {
          candidateEmails.push(trimmedIdentifier);
        }
      } else {
        const lowerId = trimmedIdentifier.toLowerCase();
        if (expectedRole === 'student') {
          // Canonical student email mapping only (0 legacy @skillnova.edu student accounts exist).
          candidateEmails.push(`${lowerId}@student.skillnova.edu`);
        } else {
          candidateEmails.push(`${lowerId}@skillnova.edu`);
          candidateEmails.push(`${lowerId}@student.skillnova.edu`);

          const localMatch = dataService.getUserByEmail(trimmedIdentifier);
          if (typeof localMatch?.email === 'string' && localMatch.email.trim()) {
            candidateEmails.push(localMatch.email.trim().toLowerCase());
          }
        }

        candidateEmails = Array.from(new Set(candidateEmails.filter(Boolean)));
      }

      let lastAuthError: any = null;

      // REAL FIREBASE AUTHENTICATION
      if (isFirebaseConfigured) {
        let authSuccessUser: FirebaseUser | null = null;
        let authenticatedEmail = '';
        let authAttempts = 0;
        const authStartMs = typeof performance !== 'undefined' ? performance.now() : Date.now();

        for (const candidate of candidateEmails) {
          authAttempts += 1;
          try {
            const cred = await withTimeout(
              signInWithEmailAndPassword(auth, candidate, safePassword),
              12000,
              'Authentication request timed out. Please try again.'
            );
            if (cred?.user) {
              authSuccessUser = cred.user;
              authenticatedEmail = candidate;
              break;
            }
          } catch (signInErr: any) {
            lastAuthError = signInErr;
            if (
              isRateLimitError(signInErr) ||
              isNetworkError(signInErr) ||
              isTimeoutError(signInErr) ||
              !isInvalidCredentialError(signInErr)
            ) {
              break;
            }
          }
        }

        const authDurationMs = Math.round(
          (typeof performance !== 'undefined' ? performance.now() : Date.now()) - authStartMs
        );

        if (authSuccessUser) {
          localStorage.removeItem(LOGOUT_FLAG_KEY);
          const profileStartMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
          let user: User;
          try {
            user = await fetchFirebaseUserProfile(
              authSuccessUser.uid,
              authSuccessUser.email || authenticatedEmail,
              authSuccessUser
            );
          } catch (profileErr: any) {
            if (profileErr instanceof AuthFlowError && profileErr.preserveSession) {
              return {
                success: false,
                error: profileErr.userMessage,
              };
            }

            await signOut(auth).catch(() => { });
            const errCode = profileErr?.code || profileErr?.message;
            if (errCode === 'ACCOUNT_DEACTIVATED') {
              void dataService.recordAuditEvent({
                action: 'LOGIN_FAILED',
                entity_type: 'auth',
                details: `Deactivated student account attempted login: "${safeIdentifier}"`,
                actor_email: authenticatedEmail || candidateEmails[0],
                user_role: 'student',
                status: 'failed'
              });
              return {
                success: false,
                error: 'Your account has been deactivated. Please contact the administrator.'
              };
            }
            if (errCode === 'ACCOUNT_DELETED') {
              void dataService.recordAuditEvent({
                action: 'LOGIN_FAILED',
                entity_type: 'auth',
                details: `Non-existent or deleted student account attempted login: "${safeIdentifier}"`,
                actor_email: authenticatedEmail || candidateEmails[0],
                user_role: 'student',
                status: 'failed'
              });
              return {
                success: false,
                error: 'Invalid username or password.'
              };
            }

            return {
              success: false,
              error: 'Authentication succeeded, but your profile could not be loaded right now. Please try again.'
            };
          }

          // EXACT case-sensitive username check for students
          if (expectedRole === 'student' && !safeIdentifier.includes('@')) {
            const registeredUser = typeof user.username === 'string' ? user.username : '';
            if (registeredUser !== safeIdentifier) {
              await signOut(auth).catch(() => { });
              void dataService.recordAuditEvent({
                action: 'LOGIN_FAILED',
                entity_type: 'auth',
                details: `Case sensitivity mismatch: Entered "${safeIdentifier}" vs Registered "${registeredUser}"`,
                actor_email: user.email,
                username: safeIdentifier,
                user_role: 'student',
                status: 'failed'
              });
              return {
                success: false,
                error: 'Invalid username or password.'
              };
            }
          }

          // Check if student is deactivated
          if (user.status && user.status !== 'active') {
            await signOut(auth).catch(() => { });
            void dataService.recordAuditEvent({
              action: 'LOGIN_FAILED',
              entity_type: 'auth',
              details: `Deactivated account attempted login: @${user.username || user.email}`,
              actor_email: user.email,
              username: user.username,
              user_role: user.role,
              status: 'failed'
            });
            return {
              success: false,
              error: 'Your account has been deactivated. Please contact the administrator.'
            };
          }

          // Role enforcement: Admin credentials CANNOT access student portal
          if (
            expectedRole === 'student' &&
            (user.role === 'admin' || user.role === 'sub_admin')
          ) {
            await signOut(auth).catch(() => { });
            void dataService.recordAuditEvent({
              action: 'LOGIN_FAILED',
              entity_type: 'auth',
              details: `Admin ${user.email} attempted to log into Student Portal`,
              actor_email: user.email,
              user_role: user.role,
              status: 'failed'
            });
            return {
              success: false,
              error: 'Unauthorized: Admin accounts cannot access the student portal. Please sign in via the Admin Portal.',
            };
          }

          // Student credentials CANNOT access admin portal
          if (
            expectedRole === 'admin' &&
            user.role !== 'admin' &&
            user.role !== 'sub_admin'
          ) {
            await signOut(auth).catch(() => { });
            void dataService.recordAuditEvent({
              action: 'LOGIN_FAILED',
              entity_type: 'auth',
              details: `Student @${user.username || user.email} attempted to log into Admin Portal`,
              actor_email: user.email,
              user_role: user.role,
              status: 'failed'
            });
            return {
              success: false,
              error:
                'Unauthorized: Administrative privileges required.',
            };
          }

          if (
            expectedRole === 'sub_admin' &&
            user.role !== 'sub_admin' &&
            user.role !== 'admin'
          ) {
            await signOut(auth).catch(() => { });
            void dataService.recordAuditEvent({
              action: 'LOGIN_FAILED',
              entity_type: 'auth',
              details: `Unauthorized sub-admin access attempt: ${user.email}`,
              actor_email: user.email,
              user_role: user.role,
              status: 'failed'
            });
            return {
              success: false,
              error:
                'Unauthorized: Sub-admin privileges required.',
            };
          }

          if (isLoggingOutRef.current || authActionSeqRef.current !== loginSeq) {
            return {
              success: false,
              error: 'Sign in was interrupted. Please try again.',
            };
          }

          const profileFetchDurationMs = Math.round(
            (typeof performance !== 'undefined' ? performance.now() : Date.now()) - profileStartMs
          );
          console.info('[SkillNova Perf] login', {
            role: user.role,
            authAttempts,
            authDurationMs,
            profileFetchDurationMs,
          });

          lastSessionLoadRef.current = { userId: user.id, at: Date.now() };
          // Defer dashboard/Realtime/enrollment sync until post-login navigation mounts the layout/dashboard.
          setPersistedUser(user, { deferSync: true });

          // Record successful login in audit logs (staff only; students skip audit_logs)
          void dataService.recordAuditEvent({
            action: 'LOGIN_SUCCESS',
            entity_type: 'auth',
            entity_id: user.id,
            details: `User @${user.username || user.email.split('@')[0]} logged in successfully as ${user.role}`,
            actor_email: user.email,
            username: user.username || user.email.split('@')[0],
            user_role: user.role,
            status: 'active',
            login_time: new Date().toISOString(),
            metadata: {
              role: user.role,
              username: user.username,
            }
          });

          return { success: true };
        }

        const errMsg = getSafeErrorMessage(lastAuthError);
        const errStatus = (lastAuthError as any)?.status;
        if (isRateLimitError(lastAuthError)) {
          return {
            success: false,
            error: 'Too many login requests from this network. Please wait a moment and try again.',
          };
        }
        if (isTimeoutError(lastAuthError)) {
          return {
            success: false,
            error: 'Authentication request timed out. Please check your connection and try again.',
          };
        }
        if (isNetworkError(lastAuthError)) {
          return {
            success: false,
            error: 'Network connection unavailable. Please check your internet connection and try again.',
          };
        }
        if ((typeof errStatus === 'number' && errStatus >= 500) || errMsg.includes('service unavailable') || errMsg.includes('bad gateway')) {
          return {
            success: false,
            error: 'Authentication service is temporarily unavailable. Please try again in a few moments.',
          };
        }

        // Supabase Auth failed (invalid username or password) — never bypass password verification
        void dataService.recordAuditEvent({
          action: 'LOGIN_FAILED',
          entity_type: 'auth',
          details: `Failed login attempt for identifier "${safeIdentifier}"`,
          actor_email: candidateEmails[0] || safeIdentifier,
          username: safeIdentifier,
          user_role: expectedRole || 'student',
          status: 'failed'
        });

        return {
          success: false,
          error: 'Invalid username or password.'
        };
      }

      // If Supabase is not configured at all (fallback only for empty env configs)
      return {
        success: false,
        error: 'Authentication service is unavailable. Please try again later.',
      };

    } catch (error: any) {
      console.error(
        '[SkillNova Auth] Login exception:',
        error
      );

      if (isRateLimitError(error)) {
        return {
          success: false,
          error: 'Too many login requests from this network. Please wait a moment and try again.',
        };
      }
      if (isTimeoutError(error)) {
        return {
          success: false,
          error: 'Authentication request timed out. Please check your connection and try again.',
        };
      }
      if (isNetworkError(error)) {
        return {
          success: false,
          error: 'Network connection unavailable. Please check your internet connection and try again.',
        };
      }

      return {
        success: false,
        error: 'Authentication service is temporarily unavailable. Please try again.',
      };

    } finally {
      loginInProgressRef.current = false;
      setIsLoading(false);
    }
  };

  // --------------------------------------------------
  // Logout
  // --------------------------------------------------

  const confirmLogout = async () => {
    isLoggingOutRef.current = true;
    authActionSeqRef.current += 1;
    const logoutSeq = authActionSeqRef.current;

    const userSnapshot = currentUser;
    setShowLogoutModal(false);

    localStorage.setItem(LOGOUT_FLAG_KEY, 'true');
    sessionStorage.setItem(
      'skillnova_logout_toast',
      'You have been successfully logged out.'
    );

    if (userSnapshot) {
      void dataService.recordAuditEvent({
        action: 'LOGOUT',
        entity_type: 'auth',
        entity_id: userSnapshot.id,
        details: `User @${userSnapshot.username || userSnapshot.email} signed out`,
        actor_email: userSnapshot.email,
        username: userSnapshot.username || userSnapshot.email.split('@')[0],
        user_role: userSnapshot.role,
        status: 'logged_out',
        logout_time: new Date().toISOString()
      });
    }

    lastSessionLoadRef.current = null;
    setPersistedUser(null);
    setIsLoading(false);

    try {
      if (isFirebaseConfigured) {
        await withTimeout(
          signOut(auth),
          2500,
          'Sign out request timed out.'
        );
      }
    } catch (error) {
      console.error(
        '[SkillNova Auth] Logout exception:',
        error
      );
    } finally {
      isLoggingOutRef.current = false;
    }
  };

  const logout = async () => {
    setShowLogoutModal(true);
  };

  // --------------------------------------------------
  // Role switching
  // --------------------------------------------------

  const switchRole = (newRole: UserRole) => {
    if (isFirebaseConfigured) {
      console.warn(
        '[SkillNova Auth] Role switching is disabled in live mode. Roles must be assigned through the database.'
      );

      return;
    }

    // Allowed only in local demo mode.
    dataService.switchRole(newRole);

    const updated = dataService.getCurrentUser();

    if (updated) {
      setPersistedUser(updated);
      void dataService.syncAllFromSupabase();
    }
  };

  // --------------------------------------------------
  // Refresh current user
  // --------------------------------------------------

  const refreshUser = () => {
    if (!isFirebaseConfigured) {
      if (currentUser) {
        const updated = dataService.getUserById(
          currentUser.id
        );

        if (updated) {
          setPersistedUser(updated);
        }
      }

      return;
    }

    const refreshSeq = authActionSeqRef.current;
    void (async () => {
      try {
        const fbUser = auth.currentUser;

        if (isLoggingOutRef.current || authActionSeqRef.current !== refreshSeq) {
          return;
        }

        if (!fbUser) {
          setPersistedUser(null);
          return;
        }

        const user = await fetchFirebaseUserProfile(
          fbUser.uid,
          fbUser.email || '',
          fbUser
        );

        if (isLoggingOutRef.current || authActionSeqRef.current !== refreshSeq) {
          return;
        }

        lastSessionLoadRef.current = { userId: user.id, at: Date.now() };
        setPersistedUser(user);
        if (user.role === 'student') {
          void hydrateStudentEnrollments(user, refreshSeq);
        }

      } catch (error: any) {
        console.error(
          '[SkillNova Auth] Refresh failed:',
          error
        );

        if (authActionSeqRef.current === refreshSeq && !(error instanceof AuthFlowError && error.preserveSession)) {
          setPersistedUser(null);
        }
      }
    })();
  };

  // --------------------------------------------------
  // Context provider
  // --------------------------------------------------

  return (
    <AuthContext.Provider
      value={{
        currentUser,
        role: currentUser?.role || null,
        isAuthenticated: Boolean(currentUser),
        isLoading,
        login,
        logout,
        switchRole,
        refreshUser,
        showLogoutModal,
        setShowLogoutModal,
        confirmLogout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

// --------------------------------------------------
// Custom authentication hook
// --------------------------------------------------

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error(
      'useAuth must be used within an AuthProvider'
    );
  }

  return context;
};

export default AuthContext;
