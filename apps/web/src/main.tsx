import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from './App.tsx'
import { DataProvider } from './data/DataProvider.tsx'
import { I18nProvider } from './i18n/I18nProvider.tsx'
import './index.css'
import './pages.css'
import './pwa/install' // listens for the browser's install prompt as early as possible

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <I18nProvider>
        <DataProvider>
          <App />
        </DataProvider>
      </I18nProvider>
    </BrowserRouter>
  </StrictMode>,
)
