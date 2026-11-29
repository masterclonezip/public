import { useState, useEffect, useCallback } from 'react';
import {
  verifySessionWithServer,
  signOutAdmin,
  clearSession,
} from '../services/adminAuthService';
import { getAdminPath } from '../lib/utils';

export const useAdminAuth = () => {
  // Zero optimistic trust: never render admin views until server verifies the session
  const [user, setUser] = useState<any>(null);
  const [checkingAuth, setCheckingAuth] = useState<boolean>(true);
  const [isAdminUser, setIsAdminUser] = useState<boolean | null>(null);
  const [sessionTimeLeft] = useState(55 * 60);

  const handleLogout = useCallback(async () => {
    await signOutAdmin();
    setUser(null);
    setIsAdminUser(false);
    const currentBase = window.location.pathname.toLowerCase().startsWith('/masterworld')
      ? 'masterworld'
      : getAdminPath();
    window.location.href = `/${currentBase}/login?logout=1`;
  }, []);

  useEffect(() => {
    let isMounted = true;

    const verifyCurrentSession = async () => {
      try {
        const result = await verifySessionWithServer();
        if (!isMounted) return;

        if (result.valid) {
          setUser({
            email: result.email || result.session?.email || 'admin',
            uid: 'admin',
            getIdToken: async () => result.session?.idToken || '',
          });
          setIsAdminUser(true);
        } else {
          clearSession();
          setUser(null);
          setIsAdminUser(false);
        }
      } catch {
        if (!isMounted) return;
        clearSession();
        setUser(null);
        setIsAdminUser(false);
      } finally {
        if (isMounted) setCheckingAuth(false);
      }
    };

    verifyCurrentSession();

    return () => {
      isMounted = false;
    };
  }, []);

  return {
    user,
    checkingAuth,
    isAdminUser,
    sessionTimeLeft,
    handleLogout,
  };
};
