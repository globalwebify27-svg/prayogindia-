import { initializeApp, getApps, getApp, FirebaseApp } from "firebase/app";
import {
  getAuth,
  Auth,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  UserCredential,
  RecaptchaVerifier,
  signInWithPhoneNumber,
  ConfirmationResult,
} from "firebase/auth";
import { getFirestore, Firestore } from "firebase/firestore";
import { getStorage, FirebaseStorage } from "firebase/storage";
import { getAnalytics, Analytics, isSupported } from "firebase/analytics";

export const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY || "",
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN || "",
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || "",
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET || "",
  messagingSenderId:
    process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID || "",
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID || "",
  measurementId: process.env.NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID || "",
};

export function isFirebaseConfigured(): boolean {
  return Boolean(
    firebaseConfig.apiKey &&
      firebaseConfig.authDomain &&
      firebaseConfig.projectId &&
      firebaseConfig.appId,
  );
}

declare global {
  interface Window {
    recaptchaVerifier?: RecaptchaVerifier;
  }
}

// Initialize Firebase safely only when environment configuration is provided
let app: FirebaseApp | undefined;
let auth: Auth | undefined;
let db: Firestore | undefined;
let storage: FirebaseStorage | undefined;
let analytics: Analytics | undefined;

if (typeof window !== "undefined" && isFirebaseConfigured()) {
  app = getApps().length ? getApp() : initializeApp(firebaseConfig);
  auth = getAuth(app);
  db = getFirestore(app);
  storage = getStorage(app);

  // Initialize analytics only if supported by browser environment
  isSupported().then((supported) => {
    if (supported && app) {
      analytics = getAnalytics(app);
    }
  });
}

export { app, auth, db, storage, analytics };

// Google Auth Provider
export const googleProvider = new GoogleAuthProvider();

export async function signInWithGoogle(): Promise<UserCredential | null> {
  if (!auth) {
    throw new Error(
      "Firebase Auth is not configured or only available on client side.",
    );
  }
  try {
    return await signInWithPopup(auth, googleProvider);
  } catch (err: unknown) {
    const code =
      typeof err === "object" && err !== null && "code" in err
        ? (err as { code?: string }).code
        : undefined;
    if (code === "auth/popup-blocked" || code === "auth/cancelled-popup-request") {
      await signInWithRedirect(auth, googleProvider);
      return null;
    }
    throw err;
  }
}

export async function getGoogleRedirectResult(): Promise<UserCredential | null> {
  if (!auth) return null;
  return getRedirectResult(auth);
}

// Setup invisible reCAPTCHA for Phone OTP
export function setupRecaptcha(
  containerId: string,
  onSuccess?: () => void,
): RecaptchaVerifier {
  if (!auth) {
    throw new Error(
      "Firebase Auth is not configured or only available on client side.",
    );
  }

  // Clear existing verifier if any
  if (typeof window !== "undefined" && window.recaptchaVerifier) {
    try {
      window.recaptchaVerifier.clear();
    } catch {
      // ignore
    }
  }

  const verifier = new RecaptchaVerifier(auth, containerId, {
    size: "invisible",
    callback: () => {
      if (onSuccess) onSuccess();
    },
  });

  if (typeof window !== "undefined") {
    window.recaptchaVerifier = verifier;
  }

  return verifier;
}

// Send Phone OTP via Firebase
export async function sendFirebasePhoneOtp(
  phoneNumberWithCountryCode: string,
  verifier: RecaptchaVerifier,
): Promise<ConfirmationResult> {
  if (!auth) throw new Error("Firebase Auth is only available on client side.");
  return signInWithPhoneNumber(auth, phoneNumberWithCountryCode, verifier);
}
