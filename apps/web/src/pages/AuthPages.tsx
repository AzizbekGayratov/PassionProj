// Sign in and Sign up: a split card with the farmland photo on the left and the form on
// the right. Accounts need the backend (API mode).
import { useState, type FormEvent, type ReactNode } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import type { Role } from '../auth/authApi'
import { useAuth } from '../auth/useAuth'
import { BrandMark } from '../components/Bits'
import { brand } from '../brand'
import { useI18n } from '../i18n/i18n'

function AuthLayout({ title, hint, children }: { title: string; hint: string; children: ReactNode }) {
  const { t } = useI18n()
  return (
    <div className="page auth-page">
      <div className="auth-card glass">
        <div className="auth-card__photo" role="img" aria-label="">
          <div className="auth-card__photo-text">
            <span className="auth-card__brand">
              <BrandMark size={36} /> {brand.name}
            </span>
            <p>{t('auth.tagline')}</p>
          </div>
        </div>
        <div className="auth-card__form">
          <h1>{title}</h1>
          <p className="muted">{hint}</p>
          {children}
        </div>
      </div>
    </div>
  )
}

/** After signing in, go back to where the user came from (e.g. the map). */
function useReturnTo() {
  const location = useLocation()
  return (location.state as { from?: string } | null)?.from ?? '/profile'
}

export function SignInPage() {
  const { t } = useI18n()
  const { user, signIn, available } = useAuth()
  const navigate = useNavigate()
  const returnTo = useReturnTo()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (user) return <Navigate to={returnTo} replace />

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await signIn(email, password)
      navigate(returnTo, { replace: true })
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
      setBusy(false)
    }
  }

  return (
    <AuthLayout title={t('auth.welcome')} hint={t('auth.welcomeHint')}>
      {!available ? (
        <p className="form-error">{t('auth.needsServer')}</p>
      ) : (
        <form className="auth-form" onSubmit={submit}>
          <label>
            <span className="field-label-text">{t('auth.email')}</span>
            <input className="input" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus />
          </label>
          <label>
            <span className="field-label-text">{t('auth.password')}</span>
            <input className="input" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
          </label>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <button type="submit" className="btn btn--primary btn--block" disabled={busy}>
            {busy ? t('auth.working') : t('auth.signIn')}
          </button>
          <p className="small muted">
            {t('auth.noAccount')} <Link to="/signup">{t('auth.signUp')}</Link>
          </p>
        </form>
      )}
    </AuthLayout>
  )
}

const ROLES: Exclude<Role, 'admin'>[] = ['farmer', 'agronomist', 'water_user']

export function SignUpPage() {
  const { t, lang } = useI18n()
  const { user, signUp, available } = useAuth()
  const navigate = useNavigate()
  const returnTo = useReturnTo()
  const [form, setForm] = useState({ name: '', email: '', password: '', role: 'farmer' as Exclude<Role, 'admin'>, village: '', phone: '' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value })

  if (user) return <Navigate to={returnTo} replace />

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await signUp({ ...form, lang })
      navigate(returnTo, { replace: true })
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
      setBusy(false)
    }
  }

  return (
    <AuthLayout title={t('auth.create')} hint={t('auth.createHint')}>
      {!available ? (
        <p className="form-error">{t('auth.needsServer')}</p>
      ) : (
        <form className="auth-form" onSubmit={submit}>
          <label>
            <span className="field-label-text">{t('auth.name')}</span>
            <input className="input" autoComplete="name" value={form.name} onChange={set('name')} maxLength={80} required autoFocus />
          </label>
          <label>
            <span className="field-label-text">{t('auth.email')}</span>
            <input className="input" type="email" autoComplete="email" value={form.email} onChange={set('email')} maxLength={120} required />
          </label>
          <label>
            <span className="field-label-text">
              {t('auth.password')} <small className="muted">({t('auth.passwordHint')})</small>
            </span>
            <input className="input" type="password" autoComplete="new-password" value={form.password} onChange={set('password')} minLength={8} maxLength={128} required />
          </label>
          <label>
            <span className="field-label-text">{t('auth.role')}</span>
            <select className="select" value={form.role} onChange={set('role')}>
              {ROLES.map((r) => (
                <option key={r} value={r}>
                  {t(`role.${r}`)}
                </option>
              ))}
            </select>
          </label>
          <div className="form-row form-row--even">
            <label>
              <span className="field-label-text">{t('draw.village')}</span>
              <input className="input" value={form.village} onChange={set('village')} maxLength={80} />
            </label>
            <label>
              <span className="field-label-text">{t('auth.phone')}</span>
              <input className="input" type="tel" autoComplete="tel" value={form.phone} onChange={set('phone')} maxLength={30} />
            </label>
          </div>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <button type="submit" className="btn btn--primary btn--block" disabled={busy}>
            {busy ? t('auth.working') : t('auth.signUp')}
          </button>
          <p className="small muted">
            {t('auth.haveAccount')} <Link to="/login">{t('auth.signIn')}</Link>
          </p>
        </form>
      )}
    </AuthLayout>
  )
}
