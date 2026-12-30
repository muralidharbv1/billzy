import { initializeApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  EmailAuthProvider,
  getAuth,
  GoogleAuthProvider,
  reauthenticateWithCredential,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updatePassword,
  updateProfile,
} from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

export const OperationType = {
  CREATE: 'create',
  UPDATE: 'update',
  DELETE: 'delete',
  LIST: 'list',
  GET: 'get',
  WRITE: 'write',
} as const;

export type OperationType = (typeof OperationType)[keyof typeof OperationType];

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: { providerId?: string | null; email?: string | null }[];
  };
}

export function logFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): FirestoreErrorInfo {
  const u = auth.currentUser;
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path,
    authInfo: {
      userId: u?.uid,
      email: u?.email,
      emailVerified: u?.emailVerified,
      isAnonymous: u?.isAnonymous,
      tenantId: u?.tenantId,
      providerInfo:
        u?.providerData?.map((p) => ({
          providerId: p.providerId,
          email: p.email,
        })) || [],
    },
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  return errInfo;
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo = logFirestoreError(error, operationType, path);
  throw new Error(JSON.stringify(errInfo));
}

function mapAuthError(err: unknown): Error {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code: string }).code)
      : '';
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
      return new Error('Incorrect phone number/email or password. Please try again.');
    case 'auth/user-not-found':
      return new Error('No account found with this phone number or email.');
    case 'auth/email-already-in-use':
      return new Error('This phone number or email is already registered. Please sign in instead.');
    case 'auth/weak-password':
      return new Error('Password must be at least 6 characters.');
    case 'auth/invalid-email':
      return new Error('Please enter a valid 10-digit phone number or email address.');
    case 'auth/too-many-requests':
      return new Error('Too many failed attempts. Please wait a moment and try again.');
    case 'auth/popup-blocked':
      return new Error('Popup was blocked by the browser. Please allow popups.');
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return new Error('Sign-in popup was closed before completing.');
    case 'auth/requires-recent-login':
      return new Error('Please sign out and sign back in before changing your password.');
    case 'auth/network-request-failed':
      return new Error('Network error. Please check your internet connection and try again.');
    default:
      return err instanceof Error ? err : new Error('Authentication failed. Please try again.');
  }
}

export async function signUpWithEmail(
  email: string,
  password: string,
  displayName: string
) {
  try {
    const cred = await createUserWithEmailAndPassword(auth, email, password);
    if (displayName.trim()) {
      await updateProfile(cred.user, { displayName: displayName.trim() });
    }
    if (!email.toLowerCase().endsWith('@phone.billzy.app')) {
      try {
        await sendEmailVerification(cred.user);
      } catch {
        // Non-fatal: user can resend verification later
      }
    }
    return cred;
  } catch (err) {
    throw mapAuthError(err);
  }
}

export async function resendVerificationEmail() {
  const u = auth.currentUser;
  if (!u) throw new Error('You must be signed in to verify your email.');
  if (u.email?.toLowerCase().endsWith('@phone.billzy.app')) {
    throw new Error('Phone-only accounts do not require email verification.');
  }
  try {
    await sendEmailVerification(u);
  } catch (err) {
    throw mapAuthError(err);
  }
}

export async function signInWithEmail(email: string, password: string) {
  try {
    return await signInWithEmailAndPassword(auth, email, password);
  } catch (err) {
    throw mapAuthError(err);
  }
}

export async function sendPasswordReset(email: string) {
  if (email.toLowerCase().endsWith('@phone.billzy.app')) {
    throw new Error(
      'Password reset emails are only available for accounts registered with an email address. For phone-only accounts, sign in and use the Password button to update it.'
    );
  }
  try {
    await sendPasswordResetEmail(auth, email);
  } catch (err) {
    throw mapAuthError(err);
  }
}

export async function changeUserPassword(
  currentPassword: string,
  newPassword: string
) {
  const u = auth.currentUser;
  if (!u || !u.email) {
    throw new Error('You must be signed in to change your password.');
  }
  if (currentPassword === newPassword) {
    throw new Error('New password must be different from your current password.');
  }
  try {
    const credential = EmailAuthProvider.credential(u.email, currentPassword);
    await reauthenticateWithCredential(u, credential);
    await updatePassword(u, newPassword);
  } catch (err) {
    throw mapAuthError(err);
  }
}

export async function signInWithGoogle() {
  if (typeof window !== 'undefined' && window.location.hostname === '127.0.0.1') {
    const url = new URL(window.location.href);
    url.hostname = 'localhost';
    window.location.replace(url.toString());
    return null;
  }
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  try {
    return await signInWithPopup(auth, provider);
  } catch (err) {
    throw mapAuthError(err);
  }
}

export async function signOutUser() {
  return signOut(auth);
}
