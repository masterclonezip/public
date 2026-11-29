export const adminFetch = async (url: string, init?: any) => {
  return fetch(url, init);
};

export const getValidAdminToken = async () => null;
export const loadSession = () => null;
export const saveSession = () => {};
export const clearSession = () => {};
export const verifySessionWithServer = async () => ({ valid: false });
export const signOutAdmin = async () => {};
export const getAuthStatus = async () => ({
  locked: false,
  retryAfterSeconds: 0,
  lockoutUntil: 0,
  setupRequired: false,
});
export const setupInitialAdmin = async () => ({ ok: false });
export const signInAdmin = async () => ({ ok: false });
export const signInAdminWithGoogle = async () => ({ ok: false });

export default {
  adminFetch,
  getValidAdminToken,
  loadSession,
  saveSession,
  clearSession,
  verifySessionWithServer,
  signOutAdmin,
  getAuthStatus,
  setupInitialAdmin,
  signInAdmin,
  signInAdminWithGoogle,
};
