import { CloudUpload, Download, LogIn, Map, MessageSquareWarning, Sprout, UserRound, WifiOff } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, NavLink, Outlet } from 'react-router-dom'
import { initials } from '../auth/authApi'
import { useAuth } from '../auth/useAuth'
import { brand } from '../brand'
import { API_URL, USES_API } from '../data/source'
import { useData } from '../data/useData'
import { useI18n } from '../i18n/i18n'
import type { Lang } from '../i18n/translations'
import { promptInstall, useCanInstall } from '../pwa/install'
import { BrandMark, DemoChip } from './Bits'

function LanguageToggle() {
  const { lang, setLang, t } = useI18n()
  const options: Lang[] = ['en', 'uz']
  return (
    <div className="segmented" role="group" aria-label={t('nav.language')}>
      {options.map((option) => (
        <button key={option} type="button" aria-pressed={lang === option} onClick={() => setLang(option)}>
          {option.toUpperCase()}
        </button>
      ))}
    </div>
  )
}

/** Offline / "n to send" chips and the Install button. */
function StatusTools() {
  const { t } = useI18n()
  const { sync, lastLiveUpdate } = useData()
  const canInstall = useCanInstall()
  // "Live" while new readings keep arriving (they come every few seconds when a sensor runs).
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 5000)
    return () => window.clearInterval(timer)
  }, [])
  const live = lastLiveUpdate !== null && now - lastLiveUpdate.getTime() < 20_000
  return (
    <>
      {live && (
        <span className="status-chip status-chip--live" title={t('status.liveHint', { time: lastLiveUpdate.toLocaleTimeString() })}>
          <span className="live-dot" aria-hidden /> {t('status.live')}
        </span>
      )}
      {!sync.online && (
        <span className="status-chip status-chip--offline" role="status">
          <WifiOff aria-hidden size={14} /> {t('status.offline')}
        </span>
      )}
      {sync.pending > 0 && (
        <Link to="/reports" className="status-chip status-chip--pending">
          <CloudUpload aria-hidden size={14} /> {t('status.pending', { n: sync.pending })}
        </Link>
      )}
      {canInstall && (
        <button type="button" className="btn btn--secondary btn--small" onClick={() => void promptInstall()}>
          <Download aria-hidden size={14} /> <span className="hide-on-phone">{t('status.install')}</span>
        </button>
      )}
    </>
  )
}

/** Avatar (signed in) or "Sign in"; only shown when accounts are available (API mode). */
function AccountButton() {
  const { t } = useI18n()
  const { user, available } = useAuth()
  if (!available) return null
  return user ? (
    <Link to="/profile" className="avatar" title={user.name} aria-label={t('nav.profile')}>
      {initials(user.name)}
    </Link>
  ) : (
    <Link to="/login" className="btn btn--secondary btn--small">
      <LogIn size={14} aria-hidden /> <span className="hide-on-phone">{t('auth.signIn')}</span>
    </Link>
  )
}

function TopNav() {
  const { t } = useI18n()
  const { dataset } = useData()
  return (
    <header className="top-nav">
      <Link to="/" className="top-nav__brand">
        <BrandMark />
        <span>{brand.name}</span>
      </Link>
      <nav className="top-nav__links" aria-label={t('nav.main')}>
        <NavLink to="/" end>{t('nav.home')}</NavLink>
        <NavLink to="/map">{t('nav.map')}</NavLink>
        <NavLink to="/reports">{t('nav.reports')}</NavLink>
        <NavLink to="/about">{t('nav.about')}</NavLink>
      </nav>
      <div className="top-nav__tools">
        <StatusTools />
        <DemoChip show={dataset.hasDemo} />
        <LanguageToggle />
        <AccountButton />
      </div>
    </header>
  )
}

/** Mobile only: tab bar at the bottom of the screen. */
function BottomTabs() {
  const { t } = useI18n()
  const { selectedFieldId } = useData()
  return (
    <nav className="bottom-tabs" aria-label={t('nav.main')}>
      <NavLink to="/map"><Map aria-hidden size={22} />{t('nav.map')}</NavLink>
      <NavLink to="/reports"><MessageSquareWarning aria-hidden size={22} />{t('nav.reports')}</NavLink>
      <NavLink to={selectedFieldId ? `/field/${selectedFieldId}` : '/map'}><Sprout aria-hidden size={22} />{t('nav.field')}</NavLink>
      <NavLink to="/profile"><UserRound aria-hidden size={22} />{t('nav.profile')}</NavLink>
    </nav>
  )
}

export function Footer() {
  const { t } = useI18n()
  const { dataset } = useData()
  return (
    <footer className="footer">
      <div className="footer__brand">
        <BrandMark size={28} />
        <div>
          <strong>{brand.name}</strong>
          <p>{t('footer.tagline')}</p>
        </div>
      </div>
      <div className="footer__notes">
        {dataset.hasDemo && <p>{t('footer.demo')}</p>}
        <p>{USES_API ? t('footer.sourceApi', { url: API_URL }) : t('footer.sourceFiles')}</p>
        <p>{t('footer.imagery')}</p>
        <p>{t('footer.license')}</p>
      </div>
    </footer>
  )
}

export function Layout() {
  return (
    <div className="app">
      <TopNav />
      <main className="app__main">
        <Outlet />
      </main>
      <BottomTabs />
    </div>
  )
}
