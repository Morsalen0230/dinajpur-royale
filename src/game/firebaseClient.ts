import { initializeApp, getApps, FirebaseApp } from 'firebase/app';
import {
  getAuth,
  Auth,
  GoogleAuthProvider,
  signInAnonymously,
  signInWithPopup,
  signOut,
  User,
} from 'firebase/auth';
import {
  getFirestore,
  Firestore,
  doc,
  getDocFromServer,
} from 'firebase/firestore';

export const ADMIN_EMAILS: readonly string[] = [
  'williamjohn76383@gmail.com',
  'mdmorsalenislam39@gmail.com',
];

export const FIRESTORE_RULES_SNIPPET = `rules_version = '2';

service cloud.firestore {
  match /databases/{database}/documents {
    function isSignedIn() {
      return request.auth != null;
    }

    function isAdmin() {
      return isSignedIn()
        && request.auth.token.email_verified == true
        && request.auth.token.email in [
          'williamjohn76383@gmail.com',
          'mdmorsalenislam39@gmail.com'
        ];
    }

    function isValidPlayerCreate(data) {
      return data.keys().hasAll([
          'accountId',
          'displayName',
          'normalizedName',
          'pinHash',
          'ownerUid',
          'totalMatches',
          'totalKills',
          'totalWins',
          'totalDamage',
          'createdAt',
          'lastLoginAt'
        ])
        && data.accountId is string && data.accountId.size() >= 6 && data.accountId.size() <= 80
        && data.displayName is string && data.displayName.size() >= 1 && data.displayName.size() <= 32
        && data.normalizedName is string && data.normalizedName.size() >= 1 && data.normalizedName.size() <= 32
        && data.pinHash is string && data.pinHash.size() == 64
        && data.ownerUid == request.auth.uid
        && data.totalMatches is int && data.totalMatches >= 0 && data.totalMatches <= 100000
        && data.totalKills is int && data.totalKills >= 0 && data.totalKills <= 1000000
        && data.totalWins is int && data.totalWins >= 0 && data.totalWins <= 100000
        && data.totalDamage is int && data.totalDamage >= 0 && data.totalDamage <= 100000000;
    }

    function isValidPlayerUpdate(data, existing) {
      return data.accountId == existing.accountId
        && data.pinHash == existing.pinHash
        && data.createdAt == existing.createdAt
        && data.displayName is string && data.displayName.size() >= 1 && data.displayName.size() <= 32
        && data.normalizedName is string && data.normalizedName.size() >= 1 && data.normalizedName.size() <= 32
        && data.totalMatches is int && data.totalMatches >= existing.totalMatches && data.totalMatches <= 100000
        && data.totalKills is int && data.totalKills >= existing.totalKills && data.totalKills <= 1000000
        && data.totalWins is int && data.totalWins >= existing.totalWins && data.totalWins <= 100000
        && data.totalDamage is int && data.totalDamage >= existing.totalDamage && data.totalDamage <= 100000000
        && (!('recentMatches' in data) || (data.recentMatches is list && data.recentMatches.size() <= 25));
    }

    match /players/{accountId} {
      allow get: if isSignedIn();
      allow list: if isAdmin()
        || (isSignedIn() && request.query.limit <= 35);
      allow create: if isSignedIn()
        && request.resource.data.accountId == accountId
        && isValidPlayerCreate(request.resource.data);
      allow update: if isAdmin()
        || (
          isSignedIn()
          && isValidPlayerUpdate(request.resource.data, resource.data)
          && (
            resource.data.ownerUid == request.auth.uid
            || request.resource.data.ownerUid == request.auth.uid
          )
        );
      allow delete: if isAdmin();
    }

    match /test/connection {
      allow read: if true;
      allow write: if false;
    }

    match /{document=**} {
      allow read, write: if false;
    }
  }
}`;

const env =
  (typeof import.meta !== 'undefined'
    ? (import.meta as unknown as { env?: Record<string, string | undefined> }).env
    : undefined) || {};

const firebaseConfig = {
  apiKey: env.VITE_FIREBASE_API_KEY || 'AIzaSyA_Uo9nJeA-oISGRFSB34iIP-O76wXrZRo',
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN || 'begal-battle.firebaseapp.com',
  projectId: env.VITE_FIREBASE_PROJECT_ID || 'begal-battle',
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET || 'begal-battle.firebasestorage.app',
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID || '689578694277',
  appId: env.VITE_FIREBASE_APP_ID || '1:689578694277:web:5c78e87131250aebe3bbec',
};

export const firebaseApp: FirebaseApp =
  getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);
export const auth: Auth = getAuth(firebaseApp);
export const db: Firestore = getFirestore(firebaseApp);

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId: string | undefined;
    email: string | null | undefined;
    emailVerified: boolean | undefined;
    isAnonymous: boolean | undefined;
    tenantId: string | null | undefined;
    providerInfo: {
      providerId: string;
      displayName: string | null;
      email: string | null;
      photoUrl: string | null;
    }[];
  };
}

export function buildFirestoreErrorInfo(
  error: unknown,
  operationType: OperationType,
  path: string | null
): FirestoreErrorInfo {
  return {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData.map((provider) => ({
          providerId: provider.providerId,
          displayName: provider.displayName,
          email: provider.email,
          photoUrl: provider.photoURL,
        })) || [],
    },
    operationType,
    path,
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo = buildFirestoreErrorInfo(error, operationType, path);
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function isAdminUser(user: User | null | undefined): boolean {
  if (!user || !user.email || !user.emailVerified) return false;
  return ADMIN_EMAILS.includes(user.email.toLowerCase());
}

/**
 * Ensures an authenticated Firebase session exists for player Firestore queries.
 * Preserves an active Google Admin session if already signed in.
 */
export async function ensurePlayerAuth(): Promise<User> {
  if (auth.currentUser) {
    return auth.currentUser;
  }
  const cred = await signInAnonymously(auth);
  return cred.user;
}

export async function signInAdminWithGoogle(): Promise<User> {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const cred = await signInWithPopup(auth, provider);
  if (!isAdminUser(cred.user)) {
    const attempted = cred.user.email || 'অজানা ইমেইল';
    await signOut(auth).catch(() => {});
    throw new Error(
      `এই ইমেইল (${attempted}) অ্যাডমিন হিসেবে অনুমোদিত নয়। শুধুমাত্র ${ADMIN_EMAILS[0]} দিয়ে লগইন করুন।`
    );
  }
  return cred.user;
}

export async function signOutAdmin(): Promise<void> {
  await signOut(auth);
}

let connectionTested = false;
export async function testFirestoreConnection(): Promise<boolean> {
  if (connectionTested) return true;
  connectionTested = true;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration (Firestore client offline).');
      return false;
    }
    return true;
  }
}
