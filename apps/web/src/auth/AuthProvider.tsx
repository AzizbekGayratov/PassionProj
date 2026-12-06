import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { USES_API } from '../data/source'
import { useI18n } from '../i18n/i18n'
import { AuthError, authApi, getToken, setToken, type SignUp, type User } from './authApi'
import { AuthContext, type AuthState } from './useAuth'

export function AuthProvider({ children }: { children: ReactNode }) {
  const { setLang } = useI18n()
  const [user, setUserState] = useState<User | null>(null)
  const [checking, setChecking] = useState(() => USES_API && getToken() !== null)

  const setUser = useCallback(
    (next: User | null) => {
      setUserState(next)
      if (next) setLang(next.lang) // the app follows the language saved in the profile
    },
    [setLang],
  )

  // On startup: if a token was saved, check it is still valid.
  useEffect(() => {
    if (!USES_API || !getToken()) return
    authApi
      .me()
      .then(setUser)
      .catch((e: unknown) => {
        if (e instanceof AuthError && e.status === 401) setToken(null) // expired or signed out elsewhere
      })
      .finally(() => setChecking(false))
  }, [setUser])

  const signIn = useCallback(
    async (email: string, password: string) => {
      const { token, user } = await authApi.login(email, password)
      setToken(token)
      setUser(user)
    },
    [setUser],
  )

  const signUp = useCallback(
    async (data: SignUp) => {
      const { token, user } = await authApi.register(data)
      setToken(token)
      setUser(user)
    },
    [setUser],
  )

  const signOut = useCallback(async () => {
    try {
      await authApi.logout()
    } catch {
      // Offline or already expired: forget it locally anyway.
    }
    setToken(null)
    setUserState(null)
  }, [])

  const value = useMemo((): AuthState => ({ user, checking, available: USES_API, signIn, signUp, signOut, setUser }), [user, checking, signIn, signUp, signOut, setUser])
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
