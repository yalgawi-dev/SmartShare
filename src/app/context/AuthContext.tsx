'use client';

import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';
import { auth, db, googleProvider } from '@/lib/firebase';
import { setupForegroundFCM, requestNotificationPermission } from '@/utils/notifications';
import { signInWithPhoneNumber,  GoogleAuthProvider  } from 'firebase/auth';
import { signInWithRedirect, linkWithRedirect, getRedirectResult, onAuthStateChanged, signInWithPopup, linkWithPopup, FacebookAuthProvider, OAuthProvider, signOut, signInWithCredential, signInWithCustomToken, signInWithEmailAndPassword, createUserWithEmailAndPassword, sendPasswordResetEmail, EmailAuthProvider, updateProfile as updateFirebaseProfile, linkWithCredential, deleteUser } from 'firebase/auth';
import { doc, getDoc, setDoc, updateDoc, collection, getDocs, deleteDoc, onSnapshot, query, where, limit } from 'firebase/firestore';
import { flushTelemetryDeltaToFirestore, UserTelemetryPayload } from '@/utils/telemetryTracker';

export interface UserContact {
  id: string;
  name: string;
  avatarUrl?: string;
  phone?: string;
  dismissedAlerts?: string[];
  fcmTokens?: string[];
  addedAt: string;
}

export interface UserProfile {
  fcmTokens?: string[];
  id: string;
  realName: string;
  nickname?: string;
  avatarUrl?: string;
  phone?: string;
  phoneVerified?: boolean;
  dismissedAlerts?: string[];
  email?: string;
  status?: 'single' | 'married' | 'relationship' | 'complicated' | 'hidden' | 'divorced' | 'widowed' | 'other';
  customStatus?: string;
  birthDate?: string;
  zodiacSign?: string;
  gender?: 'male' | 'female' | 'other';
  contacts: UserContact[];
  isAdmin: boolean;
  isBlocked?: boolean;
  createdAt: string;
  hideRealName?: boolean;
  spaceKeys?: Record<string, { role: "creator" | "partner", token: string }>;
  pwaInstalled?: boolean;
  pwaLastSeenAt?: string;
  lastActiveAt?: string;
  lastActiveMode?: 'app' | 'browser';
  ocrCount?: number;
  ocrQuota?: number; // Maximum allocated OCR scans (default: 50, undefined = 50)
  storageBytesUsed?: number;
  storageQuotaMB?: number; // Maximum allocated Cloud Storage in MB (default: 500, undefined = 500)
  quotaMode?: 'storage' | 'pages'; // Mode of quota: by storage volume (KB/MB/GB) or by document pages count
  pagesQuota?: number; // Maximum allowed document pages (e.g. 50, 100, 500 pages)
  isQuotaActive?: boolean; // If false/undefined (when no limit enforced), user is Unlimited!
  hasCustomQuota?: boolean; // True if this user has VIP/custom limit override protected from global bulk overwrites
  telemetry?: UserTelemetryPayload;
  storageConfig?: {
    defaultTarget: 'cloud' | 'local' | 'gdrive';
    spaceOverrides?: Record<string, 'cloud' | 'local' | 'gdrive'>;
  };
}

interface AuthContextType {
  user: UserProfile | null;
  allUsers: UserProfile[]; // For Admin CRM simulation
  login: (phone: string, realName: string) => void;
  loginWithGoogle: () => Promise<any>;
  loginWithFacebook: () => Promise<any>;
  loginWithEmail: (email: string, pass: string) => Promise<any>;
  registerWithEmail: (email: string, pass: string, name: string) => Promise<any>;
  resetPassword: (email: string) => Promise<void>;
  loginWithApple: () => Promise<any>;
  logout: () => void;
  updateProfile: (updates: Partial<UserProfile>) => void;
  addContact: (contact: Omit<UserContact, 'addedAt'>) => void;
  blockUser: (userId: string, block: boolean) => void; // Admin action
  toggleAdmin: (userId: string, makeAdmin: boolean) => void;
  updateUserByAdmin: (userId: string, updates: Partial<UserProfile>) => Promise<void>;
  updateAllUsersQuotasByAdmin: (updates: { 
    isQuotaActive: boolean; 
    storageQuotaMB?: number; 
    ocrQuota?: number; 
    quotaMode?: 'storage' | 'pages'; 
    pagesQuota?: number; 
    overrideCustom?: boolean; 
  }) => Promise<void>;
  deleteUserDoc: (userId: string) => void;
  deleteMyAccount: () => Promise<void>; // Admin action
  isLoaded: boolean;
  loginWithPhone: (phone: string, appVerifier: any) => Promise<any>;
    linkPhoneNumberMock: (phone: string) => Promise<void>;
  findUserByPhone: (phone: string) => Promise<UserProfile | null>;
  findUserById: (id: string) => Promise<UserProfile | null>;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  allUsers: [],
  login: () => {},
  loginWithGoogle: async () => {},
  loginWithFacebook: async () => {},
  loginWithEmail: async () => {},
  registerWithEmail: async () => {},
  resetPassword: async () => {},
  loginWithApple: async () => {},
  logout: () => {},
  updateProfile: () => {},
  addContact: () => {},
  blockUser: () => {},
  toggleAdmin: () => {},
  updateUserByAdmin: async () => {},
  updateAllUsersQuotasByAdmin: async () => {},
  deleteUserDoc: () => {},
    deleteMyAccount: async () => {},
  isLoaded: false,
  loginWithPhone: async () => {}, 
    linkPhoneNumberMock: async () => {},
  findUserByPhone: async () => null,
  findUserById: async () => null,
});

// Super Admin Verification Helper (Central Source of Truth)
export const checkIsSuperAdmin = (email?: string | null, phone?: string | null): boolean => {
  const cleanEmail = (email || '').trim().toLowerCase();
  const cleanPhone = (phone || '').replace(/\D/g, '');

  const adminEmails = [
    'yalgawi@gmail.com',
    'yehuda.algawi@gmail.com'
  ];
  
  const adminPhones = [
    '0509666008',
    '509666008',
    '972509666008',
    '0500000000',
    '500000000',
    '972500000000'
  ];

  return adminEmails.includes(cleanEmail) || adminPhones.includes(cleanPhone);
};

export const useAuth = () => useContext(AuthContext);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [user, setUser] = useState<UserProfile | null>(null);
  const [allUsers, setAllUsers] = useState<UserProfile[]>([]);
  const [isLoaded, setIsLoaded] = useState<boolean>(false);
  const loadedUsersOnceRef = useRef(false);

  // Performance-Optimized Admin Users Sync:
  // ONLY fetch the global `users` collection on `/admin/*` routes — never waste mobile cellular
  // bandwidth & main-thread renders downloading all users during Home, Share, Space, or Calendar boots!
  useEffect(() => {
    if (!user?.isAdmin) return;
    if (!pathname?.startsWith('/admin')) return;

    if (pathname.startsWith('/admin/users')) {
      const unsubscribeUsers = onSnapshot(
        query(collection(db, 'users'), limit(300)),
        (usersSnap) => {
          loadedUsersOnceRef.current = true;
          setAllUsers(usersSnap.docs.map((d) => ({ id: d.id, ...d.data() }) as UserProfile));
        },
        (e) => {
          console.error("Failed to fetch CRM users real-time", e);
        }
      );
      return () => unsubscribeUsers();
    }

    if (loadedUsersOnceRef.current) return;
    const timer = setTimeout(() => {
      getDocs(query(collection(db, 'users'), limit(300)))
        .then((usersSnap) => {
          loadedUsersOnceRef.current = true;
          setAllUsers(usersSnap.docs.map((d) => ({ id: d.id, ...d.data() }) as UserProfile));
        })
        .catch(() => {});
    }, 600);
    return () => clearTimeout(timer);
  }, [user?.isAdmin, pathname]);

  useEffect(() => {
    // Sync local keys from localStorage to Firestore whenever they change
    const handleNewKey = async (e: Event) => {
      if (!auth.currentUser) return;
      const detail = (e as CustomEvent).detail;
      if (!detail) return;
      
      const { spaceId, role, token } = detail;
      const userRef = doc(db, 'users', auth.currentUser.uid);
      const userSnap = await getDoc(userRef);
      if (userSnap.exists()) {
        const userData = userSnap.data() as UserProfile;
        const currentKeys = userData.spaceKeys || {};
        currentKeys[spaceId] = { role, token };
        await updateDoc(userRef, { spaceKeys: currentKeys });
        
        setUser(prev => prev ? { ...prev, spaceKeys: currentKeys } : prev);
      }
    };
    if (typeof window !== 'undefined') window.addEventListener('smartshare_new_key', handleNewKey);

    // Seamless Cross-Domain SSO Handoff (MySpace -> myspace-calendar.vercel.app) — Zero re-verification!
    let ssoRedeemInFlight = false;
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      const ssoCode = url.searchParams.get('sso');
      if (ssoCode && ssoCode.startsWith('ho_')) {
        ssoRedeemInFlight = true;
        // Immediately strip single-use code from URL bar & browser history
        url.searchParams.delete('sso');
        window.history.replaceState({}, '', url.pathname + url.search + url.hash);
        fetch(`/api/auth/handoff?code=${encodeURIComponent(ssoCode)}`, { cache: 'no-store' })
          .then((res) => (res.ok ? res.json() : null))
          .then(async (data) => {
            if (data?.customToken) {
              await signInWithCustomToken(auth, data.customToken);
            }
          })
          .catch((err) => console.warn('[AuthContext SSO handoff] failed:', err))
          .finally(() => {
            ssoRedeemInFlight = false;
            if (!auth.currentUser) {
              setIsLoaded(true);
            }
          });
      }
    }

    setupForegroundFCM();
    getRedirectResult(auth).then(res => { if (res && res.user) { console.log('Redirect result:', res.user); syncProviderData(res.user); } }).catch(err => console.error('Redirect Error:', err));

    // Anti-hang boot watchdog: if Firestore stalls on PWA cold-resume/refresh, never freeze on infinite spinner!
    let authSettled = false;
    const bootWatchdog = setTimeout(() => {
      if (authSettled) return;
      console.warn('[AuthContext] Boot watchdog fired after 6s — unlocking UI with cached profile fallback');
      try {
        const cachedRaw = typeof window !== 'undefined' ? window.localStorage.getItem('smartshare_cached_user_profile') : null;
        if (cachedRaw) {
          const cached = JSON.parse(cachedRaw) as UserProfile;
          if (cached?.id) setUser((prev) => prev || cached);
        }
      } catch {
        // ignore
      }
      setIsLoaded(true);
    }, 6000);

    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      if (!firebaseUser) {
        if (ssoRedeemInFlight) return;
        authSettled = true;
        clearTimeout(bootWatchdog);
        try {
          if (typeof window !== 'undefined') window.localStorage.removeItem('smartshare_cached_user_profile');
        } catch {}
        setUser(null);
        setIsLoaded(true);
        return;
      }

      // Firebase Auth is NOW 100% authenticated (auth.currentUser is ready!).
      // Immediately unlock UI from matching local profile cache BEFORE awaiting cold Firestore getDoc(users/{uid}),
      // saving 1.0-2.5s on mobile cold boot with ZERO unauthenticated Firestore stream resets!
      let hydratedCachedSig = '';
      if (typeof window !== 'undefined') {
        try {
          const cachedRaw = window.localStorage.getItem('smartshare_cached_user_profile');
          if (cachedRaw) {
            const cached = JSON.parse(cachedRaw) as UserProfile & { _cachedAuthUid?: string };
            const uidMatches = cached?.id === firebaseUser.uid || cached?._cachedAuthUid === firebaseUser.uid;
            if (uidMatches && cached.realName && (cached.phone || cached.email) && !cached.isBlocked) {
              const { _cachedAuthUid: _ignored, ...cleanCached } = cached;
              hydratedCachedSig = JSON.stringify(cleanCached);
              authSettled = true;
              clearTimeout(bootWatchdog);
              setUser(cleanCached as UserProfile);
              setIsLoaded(true);
            }
          }
        } catch {}
      }

      // Refresh authoritative profile from Firestore in background.
      // Safety net: if cold Firestore WebChannel stalls (>4s) or throws after SMS verification on a new origin
      // (e.g. myspace-calendar.vercel.app), NEVER leave the user frozen on AuthWall ("הקוד אומת! נכנסים...")!
      const buildProvisionalUser = (): UserProfile => ({
        id: firebaseUser.uid,
        realName: firebaseUser.displayName || firebaseUser.providerData?.[0]?.displayName || '',
        nickname: (firebaseUser.displayName || '').split(' ')[0] || 'משתמש',
        phone: firebaseUser.phoneNumber || undefined,
        email: firebaseUser.email || firebaseUser.providerData?.[0]?.email || undefined,
        avatarUrl: firebaseUser.photoURL || firebaseUser.providerData?.[0]?.photoURL || undefined,
        isAdmin: checkIsSuperAdmin(firebaseUser.email, firebaseUser.phoneNumber),
        spaceKeys: {},
        contacts: [],
        createdAt: new Date().toISOString(),
      });

      let firestoreProfileResolved = false;
      const firestoreAuthFallbackTimer = !hydratedCachedSig
        ? setTimeout(() => {
            if (firestoreProfileResolved) return;
            if (firebaseUser.phoneNumber || firebaseUser.email) {
              console.warn('[AuthContext] Cold Firestore getDoc stalled >4s after sign-in — unlocking UI with provisional Firebase Auth profile');
              authSettled = true;
              clearTimeout(bootWatchdog);
              setUser((prev) => prev || buildProvisionalUser());
              setIsLoaded(true);
            }
          }, 4000)
        : null;

      try {
        const userRef = doc(db, 'users', firebaseUser.uid);
        const userSnap = await getDoc(userRef);
        firestoreProfileResolved = true;
        if (firestoreAuthFallbackTimer) clearTimeout(firestoreAuthFallbackTimer);
        
        let activeUser: UserProfile;
        let canonicalUserId = firebaseUser.uid;
        
        if (userSnap.exists()) {
          activeUser = userSnap.data() as UserProfile;
          if ((activeUser as any).linkedCanonicalId) {
            canonicalUserId = (activeUser as any).linkedCanonicalId;
            const canonSnap = await getDoc(doc(db, 'users', canonicalUserId));
            if (canonSnap.exists()) {
              activeUser = canonSnap.data() as UserProfile;
            }
          }
          let needsUpdate = false;
          
          const bestName = firebaseUser.displayName || firebaseUser.providerData?.[0]?.displayName || (firebaseUser.email ? firebaseUser.email.split('@')[0] : null);
          const bestPhoto = firebaseUser.photoURL || firebaseUser.providerData?.[0]?.photoURL;
          const bestEmail = firebaseUser.email || firebaseUser.providerData?.[0]?.email || activeUser.email;
          const userPhone = firebaseUser.phoneNumber || activeUser.phone;

          // If this doc was created as a fresh Google account before, check if there is an older phone account with this same verified email!
          // O(1) indexed lookup (NEVER scans the entire `users` collection!)
          if (!userPhone && bestEmail) {
            try {
              const trimmedEmail = bestEmail.trim();
              const cleanTargetEmail = trimmedEmail.toLowerCase();
              const emailCandidates = Array.from(new Set([trimmedEmail, cleanTargetEmail])).filter(Boolean);
              const matchedEmailSnap = await getDocs(
                query(collection(db, 'users'), where('email', 'in', emailCandidates), limit(10))
              );
              let matchedPhoneProfile: { id: string; data: UserProfile } | null = null;
              matchedEmailSnap.forEach(dSnap => {
                if (dSnap.id === firebaseUser.uid) return;
                const dData = dSnap.data() as UserProfile;
                const dbEmail = (dData.email || '').trim().toLowerCase();
                if (dbEmail && dbEmail === cleanTargetEmail && dData.phone) {
                  matchedPhoneProfile = { id: dSnap.id, data: dData };
                }
              });
              if (matchedPhoneProfile) {
                const matched = matchedPhoneProfile as { id: string; data: UserProfile };
                canonicalUserId = matched.id;
                activeUser = {
                  ...matched.data,
                  spaceKeys: { ...(activeUser.spaceKeys || {}), ...(matched.data.spaceKeys || {}) },
                  avatarUrl: matched.data.avatarUrl || bestPhoto || activeUser.avatarUrl,
                  email: bestEmail
                };
                await updateDoc(doc(db, 'users', canonicalUserId), {
                  spaceKeys: activeUser.spaceKeys || {},
                  email: bestEmail,
                  ...(activeUser.avatarUrl ? { avatarUrl: activeUser.avatarUrl } : {})
                });
                await updateDoc(userRef, { linkedCanonicalId: canonicalUserId, phone: activeUser.phone });
              }
            } catch (mergeErr) {
              console.warn('Auto-merge lookup warning:', mergeErr);
            }
          }

          const isOwnerAdmin = checkIsSuperAdmin(bestEmail, userPhone) || checkIsSuperAdmin(firebaseUser.email, firebaseUser.phoneNumber);
          if (isOwnerAdmin && !activeUser.isAdmin) {
            activeUser.isAdmin = true;
            needsUpdate = true;
          }

          if ((activeUser.realName === 'אורח' || activeUser.realName === 'אורח ללא הזדהות' || !activeUser.realName) && bestName) {
            activeUser.realName = bestName;
            activeUser.nickname = bestName.split(' ')[0];
            needsUpdate = true;
          }
          let localAvatarFallback: string | null = null;
          if (typeof window !== 'undefined') {
            try {
              localAvatarFallback = localStorage.getItem('user_avatar') || localStorage.getItem('smartshare_avatar');
            } catch(e) {}
          }

          if (!activeUser.avatarUrl && (bestPhoto || localAvatarFallback)) {
            activeUser.avatarUrl = bestPhoto || localAvatarFallback || undefined;
            needsUpdate = true;
          } else if (activeUser.avatarUrl && typeof window !== 'undefined') {
            try {
              localStorage.setItem('user_avatar', activeUser.avatarUrl);
            } catch(e) {}
          }
          if (!activeUser.email && bestEmail) {
            activeUser.email = bestEmail;
            needsUpdate = true;
          }

          if (needsUpdate) {
            // Non-blocking background sync so login & cold boot are never delayed!
            updateDoc(doc(db, 'users', canonicalUserId), { 
              isAdmin: activeUser.isAdmin ?? false,
              realName: activeUser.realName || '',
              nickname: activeUser.nickname || '',
              avatarUrl: activeUser.avatarUrl || null,
              email: activeUser.email || ''
            }).catch(() => {});
          }
        } else {
          const bestName = firebaseUser.displayName || firebaseUser.providerData?.[0]?.displayName || (firebaseUser.email ? firebaseUser.email.split('@')[0] : null);
          const bestPhoto = firebaseUser.photoURL || firebaseUser.providerData?.[0]?.photoURL;
          const bestEmail = firebaseUser.email || firebaseUser.providerData?.[0]?.email;
          const isAdminUser = checkIsSuperAdmin(bestEmail, firebaseUser.phoneNumber);

          // Check if an existing user profile already registered this backup email!
          // O(1) indexed lookup (NEVER scans the entire `users` collection!)
          let existingMatchedProfile: { id: string; data: UserProfile } | null = null;
          if (bestEmail) {
            try {
              const trimmedEmail = bestEmail.trim();
              const cleanTargetEmail = trimmedEmail.toLowerCase();
              const emailCandidates = Array.from(new Set([trimmedEmail, cleanTargetEmail])).filter(Boolean);
              const matchedSnap = await getDocs(
                query(collection(db, 'users'), where('email', 'in', emailCandidates), limit(10))
              );
              matchedSnap.forEach(dSnap => {
                const dData = dSnap.data() as UserProfile;
                const dbEmail = (dData.email || '').trim().toLowerCase();
                if (dbEmail && dbEmail === cleanTargetEmail) {
                  existingMatchedProfile = { id: dSnap.id, data: dData };
                }
              });
            } catch (lookupErr) {
              console.warn('Backup email profile lookup error:', lookupErr);
            }
          }

          if (existingMatchedProfile) {
            const matched = existingMatchedProfile as { id: string; data: UserProfile };
            canonicalUserId = matched.id;
            activeUser = {
              ...matched.data,
              email: bestEmail || matched.data.email || '',
              avatarUrl: matched.data.avatarUrl || bestPhoto || undefined,
              isAdmin: matched.data.isAdmin || isAdminUser
            };
            await updateDoc(doc(db, 'users', canonicalUserId), {
              email: activeUser.email,
              isAdmin: activeUser.isAdmin,
              ...(activeUser.avatarUrl ? { avatarUrl: activeUser.avatarUrl } : {})
            });
            // Also save a pointer doc on the new Firebase UID so subsequent loads are instant
            await setDoc(userRef, {
              ...activeUser,
              id: canonicalUserId,
              linkedCanonicalId: canonicalUserId
            });
          } else {
            // Check global policy settings if configured by admin for newly registering users
            let initialQuotaConfig: any = {
              isQuotaActive: false, // Default: Unlimited unless admin activated global quota!
              storageQuotaMB: 500,
              pagesQuota: 100,
              quotaMode: 'storage',
              ocrQuota: 50,
              hasCustomQuota: false
            };

            try {
              const systemSettingsSnap = await getDoc(doc(db, 'system_settings', 'global_quotas'));
              if (systemSettingsSnap.exists()) {
                const sysData = systemSettingsSnap.data();
                initialQuotaConfig = {
                  isQuotaActive: sysData.isQuotaActive ?? false,
                  storageQuotaMB: sysData.storageQuotaMB ?? 500,
                  pagesQuota: sysData.pagesQuota ?? 100,
                  quotaMode: sysData.quotaMode ?? 'storage',
                  ocrQuota: sysData.ocrQuota ?? 50,
                  hasCustomQuota: false
                };
              }
            } catch (sysErr) {
              console.warn("Could not load global_quotas system settings, using safe defaults", sysErr);
            }

            activeUser = {
              id: firebaseUser.uid,
              realName: bestName || '',
              phone: firebaseUser.phoneNumber || '',
              email: bestEmail || '',
              nickname: (bestName ? bestName.split(' ')[0] : ''),
              avatarUrl: bestPhoto || null,
              status: 'hidden',
              contacts: [],
              isAdmin: isAdminUser,
              createdAt: new Date().toISOString(),
              ...initialQuotaConfig
            };
            await setDoc(userRef, activeUser);
          }
        }

        if (!activeUser.isBlocked) {
          authSettled = true;
          clearTimeout(bootWatchdog);
          const resolvedUser = { ...activeUser, id: canonicalUserId } as UserProfile;
          const resolvedSig = JSON.stringify(resolvedUser);
          if (!hydratedCachedSig || resolvedSig !== hydratedCachedSig) {
            setUser(resolvedUser);
          }
          setIsLoaded(true);
          try {
            if (typeof window !== 'undefined') {
              window.localStorage.setItem(
                'smartshare_cached_user_profile',
                JSON.stringify({ ...resolvedUser, _cachedAuthUid: firebaseUser.uid })
              );
            }
          } catch {}

          if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
            requestNotificationPermission(canonicalUserId).catch(console.error);
          }
          // Non-blocking background presence sync (never blocks app startup!)
          try {
            const isPwa = typeof window !== 'undefined' && (
              window.matchMedia('(display-mode: standalone)').matches ||
              (window.navigator as any).standalone === true
            );
            const presenceUpdates: any = { 
              lastActiveAt: new Date().toISOString(),
              lastActiveMode: isPwa ? 'app' : 'browser'
            };
            if (isPwa) {
              presenceUpdates.pwaInstalled = true;
              presenceUpdates.pwaLastSeenAt = new Date().toISOString();
            }
            updateDoc(doc(db, 'users', canonicalUserId), presenceUpdates).catch(() => {});
            // Safe additive delta sync (NEVER overwrites cloud telemetry with another device's smaller localStorage!)
            flushTelemetryDeltaToFirestore(canonicalUserId).catch(() => {});
          } catch(e) {}
        } else {
          authSettled = true;
          clearTimeout(bootWatchdog);
          try {
            if (typeof window !== 'undefined') window.localStorage.removeItem('smartshare_cached_user_profile');
          } catch {}
          setUser(null);
          setIsLoaded(true);
        }
      } catch (error) {
        firestoreProfileResolved = true;
        if (firestoreAuthFallbackTimer) clearTimeout(firestoreAuthFallbackTimer);
        console.error("Auth context error:", error);
        authSettled = true;
        clearTimeout(bootWatchdog);
        if (firebaseUser.phoneNumber || firebaseUser.email) {
          setUser((prev) => prev || buildProvisionalUser());
        }
        setIsLoaded(true);
      }
    });
    return () => {
      clearTimeout(bootWatchdog);
      unsubscribe();
      if (typeof window !== 'undefined') window.removeEventListener('smartshare_new_key', handleNewKey);
    };
  }, []);

  const syncProviderData = async (firebaseUser: any, forcedName?: string) => {
    if (!firebaseUser) return;
    try {
      const userRef = doc(db, 'users', firebaseUser.uid);
      const userSnap = await getDoc(userRef);
      if (userSnap.exists()) {
        let activeUser = userSnap.data() as UserProfile;
        let canonicalUserId = firebaseUser.uid;
        if ((activeUser as any).linkedCanonicalId) {
          canonicalUserId = (activeUser as any).linkedCanonicalId;
          const canonSnap = await getDoc(doc(db, 'users', canonicalUserId));
          if (canonSnap.exists()) {
            activeUser = canonSnap.data() as UserProfile;
          }
        }
        let needsUpdate = false;
        
        const bestName = forcedName || firebaseUser.displayName || firebaseUser.providerData?.[0]?.displayName || (firebaseUser.email ? firebaseUser.email.split('@')[0] : null);
        const bestPhoto = firebaseUser.photoURL || firebaseUser.providerData?.[0]?.photoURL;
        const bestEmail = firebaseUser.email || firebaseUser.providerData?.[0]?.email;

        if ((activeUser.realName === 'אורח' || !activeUser.realName) && bestName) {
          activeUser.realName = bestName;
          activeUser.nickname = bestName.split(' ')[0];
          needsUpdate = true;
        }
        if (!activeUser.avatarUrl && bestPhoto) {
          activeUser.avatarUrl = bestPhoto;
          needsUpdate = true;
        }
        if (!activeUser.email && bestEmail) {
          activeUser.email = bestEmail;
          needsUpdate = true;
        }

        const isOwnerAdmin = checkIsSuperAdmin(bestEmail, firebaseUser.phoneNumber || activeUser.phone);
        if (isOwnerAdmin && !activeUser.isAdmin) {
          activeUser.isAdmin = true;
          needsUpdate = true;
        }

        if (needsUpdate) {
          await updateDoc(doc(db, 'users', canonicalUserId), { 
            realName: activeUser.realName,
            nickname: activeUser.nickname,
            avatarUrl: activeUser.avatarUrl,
            email: activeUser.email,
            ...(isOwnerAdmin ? { isAdmin: true } : {})
          });
        }
        setUser(prev => prev ? { ...prev, ...activeUser, id: canonicalUserId } as any : { ...activeUser, id: canonicalUserId } as any);
      }
    } catch (err) {
      console.error("Failed to sync provider data", err);
    }
  };

  const loginWithEmail = async (email: string, pass: string) => {
    // LOGIN should strictly authenticate against an existing account.
    // It should NEVER use linkWithCredential with a new email/password, as that creates an account.
    const result = await signInWithEmailAndPassword(auth, email, pass);
    await syncProviderData(result.user);
    return result.user;
  };

  const registerWithEmail = async (email: string, pass: string, name: string) => {
    let result;
    if (auth.currentUser && auth.currentUser.isAnonymous) {
      const credential = EmailAuthProvider.credential(email, pass);
      try {
        result = await linkWithCredential(auth.currentUser, credential);
      } catch (linkError: any) {
        if (linkError.code === 'auth/credential-already-in-use' || linkError.code === 'auth/email-already-in-use') {
          throw new Error('האימייל הזה כבר קיים במערכת, אנא התחבר.');
        } else {
          throw linkError;
        }
      }
    } else {
      result = await createUserWithEmailAndPassword(auth, email, pass);
    }
    
    await updateFirebaseProfile(result.user, { displayName: name });
    await syncProviderData(result.user, name);
    return result.user;
  };

  const resetPassword = async (email: string) => {
    await sendPasswordResetEmail(auth, email);
  };

  const loginWithGoogle = async () => {
    try {
      let result;
      // Always use popup - signInWithRedirect is broken in modern browsers
      // due to storage partitioning (Chrome 115+, Samsung Internet, etc.)
      if (auth.currentUser && auth.currentUser.isAnonymous) {
        try {
          result = await linkWithPopup(auth.currentUser, googleProvider);
        } catch (linkError: any) {
          if (linkError.code === 'auth/credential-already-in-use') {
            result = await signInWithPopup(auth, googleProvider);
          } else {
            throw linkError;
          }
        }
      } else {
        result = await signInWithPopup(auth, googleProvider);
      }
      console.log('Google login success', result.user);
      await syncProviderData(result.user);
      return result.user;
    } catch (e: any) {
      console.error('Google login failed', e);
      if (e.code === 'auth/popup-blocked') {
          
        } else if (e.code !== 'auth/popup-closed-by-user' && e.code !== 'auth/cancelled-popup-request') {
        alert('שגיאה בהתחברות: ' + (e.message || 'נסה שוב'));
      }
      throw e;
    }
  };

  const loginWithFacebook = async () => {
    try {
      const provider = new FacebookAuthProvider();
      provider.addScope('email');
      provider.addScope('public_profile');
      
      let result;
      if (auth.currentUser && auth.currentUser.isAnonymous) {
        try {
          result = await linkWithPopup(auth.currentUser, provider);
        } catch (linkError: any) {
          if (linkError.code === 'auth/credential-already-in-use') {
            result = await signInWithPopup(auth, provider);
          } else {
            throw linkError;
          }
        }
      } else {
        result = await signInWithPopup(auth, provider);
      }
      console.log('Facebook login success', result.user);
      await syncProviderData(result.user);
      return result.user;
    } catch (e: any) {
      console.error('Facebook login failed', e);
      if (e.code === 'auth/popup-blocked') {
          
        } else if (e.code !== 'auth/popup-closed-by-user' && e.code !== 'auth/cancelled-popup-request') {
        alert('שגיאה בהתחברות: ' + (e.message || 'נסה שוב'));
      }
      throw e;
    }
  };

  const loginWithApple = async () => {
    try {
      const provider = new OAuthProvider('apple.com');
      
      let result;
      if (auth.currentUser && auth.currentUser.isAnonymous) {
        try {
          result = await linkWithPopup(auth.currentUser, provider);
        } catch (linkError: any) {
          if (linkError.code === 'auth/credential-already-in-use') {
            result = await signInWithPopup(auth, provider);
          } else {
            throw linkError;
          }
        }
      } else {
        result = await signInWithPopup(auth, provider);
      }
      console.log('Apple login success', result.user);
      await syncProviderData(result.user);
      return result.user;
    } catch (e: any) {
      console.error('Apple login failed', e);
      if (e.code === 'auth/operation-not-supported-in-this-environment' || e.code === 'auth/unauthorized-domain' || e.message?.includes('configuration')) {
         alert('Apple Sign-In דורש הגדרות מיוחדות מול Firebase. אנא הכנס מזהה Apple Developer Service ID.');
      } else if (e.code !== 'auth/popup-closed-by-user' && e.code !== 'auth/cancelled-popup-request') {
        alert('שגיאה בהתחברות: ' + (e.message || 'נסה שוב'));
      }
      throw e;
    }
  };

  const login = async (phone: string, realName: string) => {
    if (!user) return;
    
    const updatedUser = { 
      ...user, 
      phone, 
      realName, 
      isAdmin: user.isAdmin || checkIsSuperAdmin(user.email, phone) 
    };
    
    // Update local state immediately
    setUser(updatedUser);
    
    // Push to Firestore
    try {
      await updateDoc(doc(db, 'users', user.id), { phone, realName, isAdmin: updatedUser.isAdmin });
    } catch (e) {
      console.error("Failed to update user login details in Firestore", e);
    }
  };

  const logout = async () => {
    // Complete device isolation: wipe local keys, guest tokens, and instant-boot caches upon logout
    if (typeof window !== 'undefined') {
      try {
        localStorage.removeItem('smartshare_keys');
        localStorage.removeItem('smartshare_guests');
        localStorage.removeItem('smartshare_cached_user_profile');
        localStorage.removeItem('smartshare_spaces_shell_v1');
        if (user?.id) {
          localStorage.removeItem(`smartshare_calendar_cache_v1_${user.id}`);
        }
      } catch(e) {}
    }
    try {
      await signOut(auth);
      setUser(null);
    } catch (error) {
      console.error("Logout error", error);
    }
  };

  const updateProfile = async (updates: Partial<UserProfile>) => {
    if (!user) return;
    const updated = { ...user, ...updates };
    setUser(updated);
    if (updates.avatarUrl && typeof window !== 'undefined') {
      try {
        localStorage.setItem('user_avatar', updates.avatarUrl);
      } catch(e) {}
    }
    try {
      await updateDoc(doc(db, 'users', user.id), updates);
    } catch (e) {
      console.error("Failed to update profile", e);
    }
  };

  const addContact = async (contact: Omit<UserContact, 'addedAt'>) => {
    if (!user) return;
    const newContact: UserContact = { ...contact, addedAt: new Date().toISOString() };
    const updatedContacts = [...(user.contacts || []), newContact];
    setUser({ ...user, contacts: updatedContacts });
    try {
      await updateDoc(doc(db, 'users', user.id), { contacts: updatedContacts });
    } catch (e) {
      console.error("Failed to add contact", e);
    }
  };

  const blockUser = async (userId: string, block: boolean) => {
    if (!user?.isAdmin) return;
    try {
      await updateDoc(doc(db, 'users', userId), { isBlocked: block });
      setAllUsers(prev => prev.map(u => u.id === userId ? { ...u, isBlocked: block } : u));
    } catch (e) {
      console.error("Failed to block user", e);
    }
  };

  const toggleAdmin = async (userId: string, makeAdmin: boolean) => {
    if (!user?.isAdmin) return;
    try {
      await updateDoc(doc(db, 'users', userId), { isAdmin: makeAdmin });
      setAllUsers(prev => prev.map(u => u.id === userId ? { ...u, isAdmin: makeAdmin } : u));
    } catch (e) {
      console.error("Failed to toggle admin", e);
    }
  };

  const updateUserByAdmin = async (userId: string, updates: Partial<UserProfile>) => {
    if (!user?.isAdmin) return;
    try {
      await updateDoc(doc(db, 'users', userId), updates);
      setAllUsers(prev => prev.map(u => u.id === userId ? { ...u, ...updates } : u));
      if (user.id === userId) {
        setUser(prev => prev ? { ...prev, ...updates } : prev);
      }
    } catch (e) {
      console.error("Failed to update user by admin", e);
      throw e;
    }
  };

  const updateAllUsersQuotasByAdmin = async (updates: { 
    isQuotaActive: boolean; 
    storageQuotaMB?: number; 
    ocrQuota?: number; 
    quotaMode?: 'storage' | 'pages'; 
    pagesQuota?: number; 
    overrideCustom?: boolean; 
  }) => {
    if (!user?.isAdmin) return;
    try {
      const { overrideCustom = false, ...quotaFields } = updates;

      // 1. Persist to system_settings/global_quotas so all future users inherit it automatically!
      await setDoc(doc(db, 'system_settings', 'global_quotas'), {
        ...quotaFields,
        updatedAt: new Date().toISOString(),
        updatedBy: user.id
      }, { merge: true });

      // 2. Intelligent Benefiting Update for all users:
      // - Standard users: receive the exact global policy.
      // - VIP / Custom users:
      //     * If global is Unlimited (isQuotaActive === false) -> VIP becomes Unlimited too (benefits them!).
      //     * If global is active: VIP receives whichever is better (Math.max) for storage, pages, and OCR!
      //     * Their custom status (hasCustomQuota: true) is strictly preserved unless overrideCustom is selected.

      // Admins are inherently exempt from quotas
      const updatesPerUser = allUsers.filter(u => !u.isAdmin).map(u => {
        const isVip = u.hasCustomQuota === true;

        if (overrideCustom || !isVip) {
          // Standard user or forced override
          return {
            user: u,
            payload: {
              ...quotaFields,
              ...(overrideCustom ? { hasCustomQuota: false } : {})
            }
          };
        }

        // VIP User with Upward-Only Benefits:
        if (!quotaFields.isQuotaActive) {
          // Benefit 1: If admin lifted limits for everyone, VIP also gets Unlimited!
          return {
            user: u,
            payload: {
              isQuotaActive: false
            }
          };
        }

        // Benefit 2: Admin set active limits -> VIP gets the higher/better value (never degraded)
        const currentStorageMB = u.storageQuotaMB !== undefined ? u.storageQuotaMB : 500;
        const currentPages = u.pagesQuota !== undefined ? u.pagesQuota : 100;
        const currentOcr = u.ocrQuota !== undefined ? u.ocrQuota : 50;

        const targetStorageMB = quotaFields.storageQuotaMB !== undefined ? quotaFields.storageQuotaMB : 500;
        const targetPages = quotaFields.pagesQuota !== undefined ? quotaFields.pagesQuota : 100;
        const targetOcr = quotaFields.ocrQuota !== undefined ? quotaFields.ocrQuota : 50;

        const bestStorageMB = Math.max(currentStorageMB, targetStorageMB);
        const bestPages = Math.max(currentPages, targetPages);
        const bestOcr = Math.max(currentOcr, targetOcr);

        return {
          user: u,
          payload: {
            isQuotaActive: true,
            quotaMode: u.quotaMode || quotaFields.quotaMode || 'storage',
            storageQuotaMB: bestStorageMB,
            pagesQuota: bestPages,
            ocrQuota: bestOcr
          }
        };
      });

      const promises = updatesPerUser.map(item => 
        updateDoc(doc(db, 'users', item.user.id), item.payload)
      );
      await Promise.all(promises);

      // 3. Update local state
      const payloadMap = new Map(updatesPerUser.map(i => [i.user.id, i.payload]));
      setAllUsers(prev => prev.map(u => {
        const p = payloadMap.get(u.id);
        return p ? { ...u, ...p } : u;
      }));

      if (user) {
        const myPayload = payloadMap.get(user.id);
        if (myPayload) {
          setUser(prev => prev ? { ...prev, ...myPayload } : prev);
        }
      }
    } catch (e) {
      console.error("Failed to update all users quotas by admin", e);
      throw e;
    }
  };

    const deleteMyAccount = async () => {
    if (!auth.currentUser || !user) return;
    try {
      await deleteDoc(doc(db, 'users', user.id));
      await deleteUser(auth.currentUser);
      setUser(null);
    } catch (e) {
      console.error('Failed to delete my account', e);
      throw e;
    }
  };

  const deleteUserDoc = async (userId: string) => {
    if (!user?.isAdmin) return;
    try {
      await deleteDoc(doc(db, 'users', userId));
      setAllUsers(prev => prev.filter(u => u.id !== userId));
    } catch (e) {
      console.error("Failed to delete user", e);
    }
  };

  
  const loginWithPhone = async (phone: string, appVerifier: any) => {
    return await signInWithPhoneNumber(auth, phone, appVerifier);
  };
  
  const linkPhoneNumberMock = async (phone: string) => {
    if (!user) return;
    try {
      const userRef = doc(db, 'users', user.id);
      await updateDoc(userRef, { phone });
      setUser(prev => prev ? { ...prev, phone } : prev);
      setAllUsers(prev => prev.map(u => u.id === user.id ? { ...u, phone } : u));
    } catch (e) {
      console.error('Error linking phone:', e);
      throw e;
    }
  };

  const findUserByPhone = async (phone: string): Promise<UserProfile | null> => {
    try {
      const cleanQueryPhone = phone.replace(/\D/g, '');
      if (!cleanQueryPhone) return null;

      // Build canonical Israeli & international variants for O(1) indexed Firestore `in` lookup (<= 10 values)
      const candidates = new Set<string>();
      candidates.add(phone.trim());
      candidates.add(cleanQueryPhone);
      if (cleanQueryPhone.startsWith('0') && cleanQueryPhone.length === 10) {
        const noZero = cleanQueryPhone.slice(1);
        candidates.add(`+972${noZero}`);
        candidates.add(`972${noZero}`);
        candidates.add(`${cleanQueryPhone.slice(0, 3)}-${cleanQueryPhone.slice(3)}`);
        candidates.add(`+972-${noZero.slice(0, 2)}-${noZero.slice(2)}`);
      } else if (cleanQueryPhone.startsWith('972') && cleanQueryPhone.length >= 11) {
        const local = `0${cleanQueryPhone.slice(3)}`;
        candidates.add(`+${cleanQueryPhone}`);
        candidates.add(local);
        if (local.length === 10) {
          candidates.add(`${local.slice(0, 3)}-${local.slice(3)}`);
        }
      }

      const candidateList = Array.from(candidates).filter(Boolean).slice(0, 10);
      const snapshot = await getDocs(
        query(collection(db, 'users'), where('phone', 'in', candidateList), limit(5))
      );
      let foundUser: UserProfile | null = null;
      snapshot.forEach(docSnap => {
        if (foundUser) return;
        const data = docSnap.data();
        foundUser = { ...data, id: docSnap.id } as UserProfile;
      });
      return foundUser;
    } catch (e) {
      console.error('Error finding user by phone:', e);
      return null;
    }
  };

  const findUserById = async (id: string): Promise<UserProfile | null> => {
    try {
      const userSnap = await getDoc(doc(db, 'users', id));
      if (userSnap.exists()) {
        return { ...userSnap.data(), id: userSnap.id } as UserProfile;
      }
      return null;
    } catch (e) {
      console.error('Error finding user by id:', e);
      return null;
    }
  };

  
  
  
  return (
    <AuthContext.Provider value={{ 
      user, allUsers, login, 
      loginWithGoogle, loginWithFacebook, loginWithApple, 
      loginWithEmail, registerWithEmail, resetPassword,
      logout, updateProfile, addContact, blockUser, toggleAdmin, updateUserByAdmin, updateAllUsersQuotasByAdmin, deleteUserDoc, deleteMyAccount, isLoaded,
      loginWithPhone, linkPhoneNumberMock, findUserByPhone, findUserById
    }}>
      {children}
    </AuthContext.Provider>
  );
}


