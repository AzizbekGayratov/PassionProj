// Profile: details, language, password, my fields, my reports, sign out, delete account.
import { KeyRound, LogOut, MessageSquareWarning, Sprout, Trash2, UserRound } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { authApi, initials, setToken, type Role } from '../auth/authApi'
import { useAuth } from '../auth/useAuth'
import { StatusBadge } from '../components/StatusBadge'
import type { Level } from '../data/types'
import { useI18n } from '../i18n/i18n'

type MyFields = Awaited<ReturnType<typeof authApi.myFields>>
type MyReports = Awaited<ReturnType<typeof authApi.myReports>>
const ROLES: Exclude<Role, 'admin'>[] = ['farmer', 'agronomist', 'water_user']
const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e))

function DetailsCard() {
  const { t } = useI18n()
  const { user, setUser } = useAuth()
  const [form, setForm] = useState({ name: user!.name, role: user!.role, village: user!.village, phone: user!.phone, lang: user!.lang })
  const [state, setState] = useState<{ busy: boolean; message: string | null; error: boolean }>({ busy: false, message: null, error: false })
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value })

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setState({ busy: true, message: null, error: false })
    try {
      const { role, ...rest } = form
      setUser(await authApi.update({ ...rest, ...(role !== 'admin' ? { role } : {}) }))
      setState({ busy: false, message: t('profile.saved'), error: false })
    } catch (err) {
      setState({ busy: false, message: errorText(err), error: true })
    }
  }

  return (
    <section className="glass card">
      <h2 className="about-card-title">
        <UserRound aria-hidden size={20} /> {t('profile.details')}
      </h2>
      <form className="auth-form" onSubmit={submit}>
        <label>
          <span className="field-label-text">{t('auth.name')}</span>
          <input className="input" value={form.name} onChange={set('name')} maxLength={80} required />
        </label>
        <label>
          <span className="field-label-text">{t('auth.email')}</span>
          <input className="input" value={user!.email} disabled />
        </label>
        <div className="form-row form-row--even">
          <label>
            <span className="field-label-text">{t('auth.role')}</span>
            <select className="select" value={form.role} onChange={set('role')} disabled={form.role === 'admin'}>
              {[...ROLES, ...(form.role === 'admin' ? (['admin'] as const) : [])].map((r) => (
                <option key={r} value={r}>
                  {t(`role.${r}`)}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span className="field-label-text">{t('profile.language')}</span>
            <select className="select" value={form.lang} onChange={set('lang')}>
              <option value="en">English</option>
              <option value="uz">Oʻzbekcha</option>
            </select>
          </label>
        </div>
        <div className="form-row form-row--even">
          <label>
            <span className="field-label-text">{t('draw.village')}</span>
            <input className="input" value={form.village} onChange={set('village')} maxLength={80} />
          </label>
          <label>
            <span className="field-label-text">{t('auth.phone')}</span>
            <input className="input" type="tel" value={form.phone} onChange={set('phone')} maxLength={30} />
          </label>
        </div>
        {state.message && <p className={state.error ? 'form-error' : 'small'}>{state.message}</p>}
        <button type="submit" className="btn btn--primary" disabled={state.busy}>
          {state.busy ? t('auth.working') : t('profile.save')}
        </button>
      </form>
    </section>
  )
}

function PasswordCard() {
  const { t } = useI18n()
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [state, setState] = useState<{ busy: boolean; message: string | null; error: boolean }>({ busy: false, message: null, error: false })

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setState({ busy: true, message: null, error: false })
    try {
      await authApi.changePassword(current, next)
      setCurrent('')
      setNext('')
      setState({ busy: false, message: t('profile.passwordChanged'), error: false })
    } catch (err) {
      setState({ busy: false, message: errorText(err), error: true })
    }
  }

  return (
    <section className="glass card">
      <h2 className="about-card-title">
        <KeyRound aria-hidden size={20} /> {t('profile.password')}
      </h2>
      <form className="auth-form" onSubmit={submit}>
        <label>
          <span className="field-label-text">{t('profile.currentPassword')}</span>
          <input className="input" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} required />
        </label>
        <label>
          <span className="field-label-text">
            {t('profile.newPassword')} <small className="muted">({t('auth.passwordHint')})</small>
          </span>
          <input className="input" type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} minLength={8} required />
        </label>
        {state.message && <p className={state.error ? 'form-error' : 'small'}>{state.message}</p>}
        <button type="submit" className="btn btn--secondary" disabled={state.busy}>
          {state.busy ? t('auth.working') : t('profile.password')}
        </button>
      </form>
    </section>
  )
}

function MyData() {
  const { t, formatDate, formatNumber } = useI18n()
  const [fields, setFields] = useState<MyFields | null>(null)
  const [reports, setReports] = useState<MyReports | null>(null)

  useEffect(() => {
    authApi.myFields().then(setFields).catch(() => setFields([]))
    authApi.myReports().then(setReports).catch(() => setReports([]))
  }, [])

  return (
    <>
      <section className="glass card">
        <h2 className="about-card-title">
          <Sprout aria-hidden size={20} /> {t('profile.myFields')}
        </h2>
        {fields === null ? (
          <p className="muted">{t('common.loading')}</p>
        ) : fields.length === 0 ? (
          <p className="muted">
            {t('profile.noFields')} <Link to="/map">{t('profile.addField')}</Link>
          </p>
        ) : (
          <ul className="profile-list">
            {fields.map((f) => (
              <li key={f.properties.id}>
                <Link to={`/field/${f.properties.id}`}>{f.properties.name ?? f.properties.id}</Link>
                <small className="muted">
                  {t(`crop.${f.properties.crop}` as never)} · {t('common.ha', { n: formatNumber(f.properties.area_ha, 1) })}
                </small>
                {f.assessment && <StatusBadge level={f.assessment.level as Level} size="sm" />}
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="glass card">
        <h2 className="about-card-title">
          <MessageSquareWarning aria-hidden size={20} /> {t('profile.myReports')}
        </h2>
        {reports === null ? (
          <p className="muted">{t('common.loading')}</p>
        ) : reports.length === 0 ? (
          <p className="muted">{t('profile.noReports')}</p>
        ) : (
          <ul className="profile-list">
            {reports.map((r) => (
              <li key={r.id}>
                <span>{r.title}</span>
                <small className="muted">{formatDate(r.created_at)}</small>
                <span className="pill">{t(`reportStatus.${r.status}` as never)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  )
}

function DeleteCard() {
  const { t } = useI18n()
  const { setUser } = useAuth()
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    try {
      await authApi.deleteAccount(password)
      setToken(null)
      setUser(null)
    } catch (err) {
      setError(errorText(err))
    }
  }

  return (
    <section className="glass card danger-card">
      <h2 className="about-card-title">
        <Trash2 aria-hidden size={20} /> {t('profile.danger')}
      </h2>
      <p className="muted small">{t('profile.deleteHint')}</p>
      <form className="irrigation-panel__form" onSubmit={submit}>
        <label>
          <span className="field-label-text">{t('profile.deleteConfirm')}</span>
          <input className="input" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        </label>
        <button type="submit" className="btn btn--danger">
          {t('profile.delete')}
        </button>
      </form>
      {error && <p className="form-error">{error}</p>}
    </section>
  )
}

export function ProfilePage() {
  const { t, formatDate } = useI18n()
  const { user, checking, signOut, available } = useAuth()

  if (!available) {
    return (
      <div className="page-message">
        <p>{t('auth.needsServer')}</p>
      </div>
    )
  }
  if (checking) return <div className="page-message">{t('common.loading')}</div>
  if (!user) return <Navigate to="/login" state={{ from: '/profile' }} replace />

  return (
    <div className="page profile-page">
      <header className="profile-header">
        <span className="avatar avatar--lg" aria-hidden>
          {initials(user.name)}
        </span>
        <div>
          <h1>{user.name}</h1>
          <p className="muted">
            {t(`role.${user.role}`)} · {t('profile.memberSince', { date: formatDate(user.created_at) })}
          </p>
        </div>
        <button type="button" className="btn btn--secondary" onClick={() => void signOut()}>
          <LogOut size={16} aria-hidden /> {t('auth.signOut')}
        </button>
      </header>
      <div className="profile-grid">
        <DetailsCard key={user.id} />
        <div className="profile-grid__side">
          <MyData />
        </div>
        <PasswordCard />
        <DeleteCard />
      </div>
    </div>
  )
}
