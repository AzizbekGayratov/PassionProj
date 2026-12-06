import { useEffect } from 'react'
import { Link, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { Layout } from './components/Layout'
import { useData } from './data/useData'
import { useI18n } from './i18n/i18n'
import { AboutPage } from './pages/AboutPage'
import { SignInPage, SignUpPage } from './pages/AuthPages'
import { FieldPage } from './pages/FieldPage'
import { LandingPage } from './pages/LandingPage'
import { MapPage } from './pages/MapPage'
import { ProfilePage } from './pages/ProfilePage'
import { ReportsPage } from './pages/ReportsPage'

function ScrollToTop() {
  const { pathname } = useLocation()
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname])
  return null
}

/** /field without an id opens the field the user last looked at. */
function CurrentField() {
  const { selectedFieldId } = useData()
  return <Navigate to={selectedFieldId ? `/field/${selectedFieldId}` : '/map'} replace />
}

function NotFound() {
  const { t } = useI18n()
  return (
    <div className="page-message">
      <p>{t('common.notFound')}</p>
      <Link to="/">{t('common.goHome')}</Link>
    </div>
  )
}

export default function App() {
  return (
    <>
      <ScrollToTop />
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<LandingPage />} />
          <Route path="map" element={<MapPage />} />
          <Route path="field" element={<CurrentField />} />
          <Route path="field/:id" element={<FieldPage />} />
          <Route path="reports" element={<ReportsPage />} />
          <Route path="about" element={<AboutPage />} />
          <Route path="login" element={<SignInPage />} />
          <Route path="signup" element={<SignUpPage />} />
          <Route path="profile" element={<ProfilePage />} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </>
  )
}
