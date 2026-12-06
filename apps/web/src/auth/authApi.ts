// Account calls to the backend. The session token is kept in this browser's localStorage
// and sent as "Authorization: Bearer <token>". (A cookie would need the app and the API on
// the same site; on Netlify + a separate backend they are not.)
import { API_URL } from '../data/source'

export type Role = 'farmer' | 'agronomist' | 'water_user' | 'admin'

export interface User {
  id: string
  email: string
  name: string
  role: Role
  village: string
  phone: string
  lang: 'en' | 'uz'
  created_at: string
}

const TOKEN_KEY = 'session-token'

export function getToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY)
  } catch {
    return null
  }
}

export function setToken(token: string | null): void {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token)
    else localStorage.removeItem(TOKEN_KEY)
  } catch {
    // Storage blocked (private mode): the session lasts until the page closes.
  }
}

/** Header to add to API requests when signed in. */
export function authHeader(): Record<string, string> {
  const token = getToken()
  return token ? { Authorization: `Bearer ${token}` } : {}
}

export class AuthError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const response = await fetch(`${API_URL}${path}`, {
    method,
    headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...authHeader() },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })
  if (!response.ok) {
    let message = `HTTP ${response.status}`
    try {
      const detail = (await response.json()).detail
      message = typeof detail === 'string' ? detail : Array.isArray(detail) ? detail.map((d: { msg: string }) => d.msg).join('; ') : message
    } catch {
      // not JSON
    }
    throw new AuthError(response.status, message)
  }
  return response.status === 204 ? (undefined as T) : ((await response.json()) as T)
}

export interface SignUp {
  name: string
  email: string
  password: string
  role: Exclude<Role, 'admin'>
  village: string
  phone: string
  lang: 'en' | 'uz'
}

export const authApi = {
  register: (data: SignUp) => call<{ token: string; user: User }>('POST', '/api/auth/register', data),
  login: (email: string, password: string) => call<{ token: string; user: User }>('POST', '/api/auth/login', { email, password }),
  logout: () => call<void>('POST', '/api/auth/logout'),
  me: () => call<User>('GET', '/api/me'),
  update: (changes: Partial<Pick<User, 'name' | 'role' | 'village' | 'phone' | 'lang'>>) => call<User>('PATCH', '/api/me', changes),
  changePassword: (current_password: string, new_password: string) => call<void>('POST', '/api/me/password', { current_password, new_password }),
  deleteAccount: (password: string) => call<void>('DELETE', '/api/me', { password }),
  myFields: () => call<{ properties: { id: string; name: string | null; crop: string; area_ha: number }; assessment: { level: string } | null }[]>('GET', '/api/me/fields'),
  myReports: () => call<{ id: string; title: string; status: string; created_at: string; category: string }[]>('GET', '/api/me/reports'),
}

/** "Dilnoza Karimova" → "DK", for the avatar circle. */
export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]!.toUpperCase())
    .join('')
}
