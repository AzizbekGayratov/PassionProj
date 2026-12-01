import { ArrowRight, BookOpen, Radio, Satellite, ShieldCheck, Smartphone, TriangleAlert, Users } from 'lucide-react'
import { Footer } from '../components/Layout'
import { PAPER_URL } from '../config'
import { useI18n } from '../i18n/i18n'

export function AboutPage() {
  const { t } = useI18n()

  const flow = [
    { icon: Satellite, title: t('about.how.satellite.title'), text: t('about.how.satellite.text') },
    { icon: Radio, title: t('about.how.sensors.title'), text: t('about.how.sensors.text') },
    { icon: TriangleAlert, title: t('about.how.rule.title'), text: t('about.how.rule.text') },
    { icon: Smartphone, title: t('about.how.app.title'), text: t('about.how.app.text') },
  ]
  const roadmap = [
    { label: t('about.roadmap.now'), items: [t('about.roadmap.now1')], current: true },
    { label: t('about.roadmap.next'), items: [t('about.roadmap.next1'), t('about.roadmap.next2'), t('about.roadmap.next3')] },
    { label: t('about.roadmap.later'), items: [t('about.roadmap.later1'), t('about.roadmap.later2')] },
  ]

  return (
    <>
      <div className="page about-page">
        <header className="about-hero">
          <h1>{t('about.title')}</h1>
          <p className="muted">{t('about.lead')}</p>
        </header>

        <section className="glass card about-mission">
          <h2>{t('about.mission.title')}</h2>
          <p>{t('about.mission.text')}</p>
        </section>

        <section>
          <h2 className="about-h2">{t('about.how.title')}</h2>
          <ol className="flow" aria-label={t('about.how.title')}>
            {flow.map(({ icon: Icon, title, text }, i) => (
              <li key={title} className="flow__step">
                <div className="glass flow__card">
                  <Icon aria-hidden size={24} />
                  <h3>{title}</h3>
                  <p>{text}</p>
                </div>
                {i < flow.length - 1 && <ArrowRight className="flow__arrow" aria-hidden size={22} />}
              </li>
            ))}
          </ol>
        </section>

        <section className="glass card about-paper">
          <BookOpen aria-hidden size={26} />
          <div>
            <h2>{t('about.paper.title')}</h2>
            <p>{t('about.paper.text')}</p>
            {PAPER_URL ? (
              <a className="btn btn--secondary" href={PAPER_URL} target="_blank" rel="noreferrer">
                {t('about.paper.link')} <ArrowRight size={16} aria-hidden />
              </a>
            ) : (
              <span className="pill">{t('about.paper.soon')}</span>
            )}
          </div>
        </section>

        <section>
          <h2 className="about-h2">{t('about.roadmap.title')}</h2>
          <div className="roadmap">
            {roadmap.map((stage) => (
              <div key={stage.label} className={`glass roadmap__stage${stage.current ? ' is-current' : ''}`}>
                <h3>{stage.label}</h3>
                <ul>
                  {stage.items.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>

        <div className="about-two">
          <section className="glass card">
            <h2 className="about-card-title">
              <ShieldCheck aria-hidden size={20} /> {t('about.honesty.title')}
            </h2>
            <ul className="about-list">
              <li>{t('about.honesty.1')}</li>
              <li>{t('about.honesty.2')}</li>
              <li>{t('about.honesty.3')}</li>
            </ul>
          </section>
          <section className="glass card">
            <h2 className="about-card-title">
              <Users aria-hidden size={20} /> {t('about.team.title')}
            </h2>
            <p className="muted">{t('about.team.text')}</p>
          </section>
        </div>
      </div>
      <Footer />
    </>
  )
}
