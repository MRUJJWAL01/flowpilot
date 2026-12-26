import { useEffect, useMemo, useSyncExternalStore } from 'react'
import { AuthContext } from './authContext.js'
import { authSession } from '../services/authSession.service.js'
import { AUTH_STATUS } from '../constants/auth.js'
import { settingsApi } from '../features/settings/settings.api.js'

async function updateProfile(input) {
  const expected = authSession.getEpoch()
  const user = await settingsApi.updateProfile(input)
  authSession.updateUser(user, expected)
  return user
}
async function changePassword(input) {
  const expected = authSession.getEpoch()
  await settingsApi.changePassword(input)
  authSession.passwordChanged(expected)
}
export default function AuthProvider({ children }) {
  const state = useSyncExternalStore(authSession.subscribe, authSession.getSnapshot)
  useEffect(() => {
    const stop = authSession.startCoordination()
    void authSession.restoreSession()
    return stop
  }, [])
  const value = useMemo(() => ({
    ...state,
    isAuthenticated: state.status === AUTH_STATUS.AUTHENTICATED,
    isInitializing: state.status === AUTH_STATUS.INITIALIZING,
    login: authSession.login, register: authSession.register,
    restoreSession: authSession.restoreSession, refreshSession: authSession.refreshSession,
    logout: authSession.logout, logoutAll: authSession.logoutAll, retryLogout: authSession.retryLogout,
    retrySessionRestoration: authSession.retrySessionRestoration,
    updateProfile, changePassword, resetPassword: authSession.resetPassword,
  }), [state])
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
