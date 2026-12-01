import { ArrowRight, Droplets, Leaf, Radio, Satellite, Smartphone, TriangleAlert } from 'lucide-react'
import { Link } from 'react-router-dom'
import { DemoChip } from '../components/Bits'
import { HeroVisual } from '../components/HeroVisual'
import { Footer } from '../components/Layout'
import { IS_DEMO } from '../data/source'
import { useData } from '../data/useData'
import { useI18n } from '../i18n/i18n'

export function LandingPage() {
  const { t, formatDate } = useI18n()
  const { dataset, reports } = useData()

  const cards = [
    { icon: Leaf, title: t('landing.card.crop.title'), text: t('landing.card.crop.text') },
    { icon: Droplets, title: t('landing.card.water.title'), text: t('landing.card.water.text') },
    { icon: Smartphone, title: t('landing.card.offline.title'), text: t('landing.card.offline.text') },
    { icon: Radio, title: t('landing.card.sensors.title'), text: t('landing.card.sensors.text') },
  ]
  const stats = [
    { label: t('landing.stats.fields'), value: dataset.fields.length },
    { label: t('landing.stats.inspect'), value: dataset.fields.filter((f) => f.assessment.level === 'inspect').length },
    { label: t('landing.stats.sensors'), value: `${dataset.raw.devices.filter((d) => d.status !== 'offline').length}/${dataset.raw.devices.length}` },
    { label: t('landing.stats.reports'), value: reports.length },
  ]
  const steps = [
    { icon: Satellite, title: t('landing.how.step1.title'), text: t('landing.how.step1.text') },
    { icon: Radio, title: t('landing.how.step2.title'), text: t('landing.how.step2.text') },
    { icon: TriangleAlert, title: t('landing.how.step3.title'), text: t('landing.how.step3.text') },
  ]

  return (
    <>
      <section className="hero">
        <div className="hero__text">
          <h1>
            {t('landing.title1')} <span>{t('landing.title2')}</span>
          </h1>
          <p className="hero__lead">{t('landing.lead')}</p>
          <div className="hero__actions">
            <Link to="/map" className="btn btn--primary">
              {t('landing.explore')} <ArrowRight size={16} aria-hidden />
            </Link>
            <Link to="/about" className="btn btn--secondary">
              {t('landing.learn')}
            </Link>
          </div>
        </div>
        <HeroVisual />
      </section>

      <section className="page landing-section">
        <div className="feature-cards">
          {cards.map(({ icon: Icon, title, text }) => (
            <article key={title} className="feature-card glass">
              <span className="feature-card__icon">
                <Icon aria-hidden size={22} />
              </span>
              <h2>{title}</h2>
              <p>{text}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="page landing-section">
        <div className="landing-section__head">
          <h2>{t('landing.stats.title')}</h2>
          <span className="muted small">{t('common.dataAsOf', { date: formatDate(dataset.asOf) })}</span>
          <DemoChip show={IS_DEMO} />
        </div>
        <dl className="stat-row">
          {stats.map((s) => (
            <div key={s.label} className="glass">
              <dt>{s.label}</dt>
              <dd>{s.value}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="page landing-section">
        <div className="landing-section__head">
          <h2>{t('landing.how.title')}</h2>
        </div>
        <ol className="steps">
          {steps.map(({ icon: Icon, title, text }, i) => (
            <li key={title} className="glass">
              <span className="steps__num">{i + 1}</span>
              <Icon aria-hidden size={22} />
              <h3>{title}</h3>
              <p>{text}</p>
            </li>
          ))}
        </ol>
        <Link to="/about" className="text-link">
          {t('landing.how.more')} <ArrowRight size={14} aria-hidden />
        </Link>
      </section>

      <Footer />
    </>
  )
}
