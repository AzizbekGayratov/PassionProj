import { createContext, useContext } from 'react'
import type { SignUp, User } from './authApi'

export interface AuthState {
  /** The signed-in user, or null. */
  user: User | null
  /** True while the saved session is being checked on startup. */
  checking: boolean
  /** Accounts need the backend (API mode). */
  available: boolean
  signIn: (email: string, password: string) => Promise<void>
  signUp: (data: SignUp) => Promise<void>
  signOut: () => Promise<void>
  /** Replace the user after a profile change. */
  setUser: (user: User | null) => void
}

export const AuthContext = createContext<AuthState | null>(null)

export function useAuth(): AuthState {
  const state = useContext(AuthContext)
  if (!state) throw new Error('useAuth() must be used inside <AuthProvider>')
  return state
}
