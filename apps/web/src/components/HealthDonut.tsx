// Fields by alert level: a small donut + a legend that repeats icon, label and count,
// so the chart never relies on colour alone.
import { Cell, Pie, PieChart, Tooltip } from 'recharts'
import type { FieldSummary } from '../data/dataset'
import { useI18n } from '../i18n/i18n'
import { LEVEL_ORDER, LEVEL_STYLE } from './status'

export function HealthDonut({ fields }: { fields: FieldSummary[] }) {
  const { t } = useI18n()
  const rows = LEVEL_ORDER.map((level) => ({
    level,
    name: t(`level.${level}`),
    value: fields.filter((f) => f.assessment.level === level).length,
  })).filter((row) => row.value > 0)
  const okPct = fields.length ? Math.round(((rows.find((r) => r.level === 'ok')?.value ?? 0) / fields.length) * 100) : 0

  return (
    <div className="donut">
      <div className="donut__chart">
        <PieChart width={116} height={116}>
          <Pie data={rows} dataKey="value" nameKey="name" innerRadius={38} outerRadius={56} stroke="var(--navy-2)" strokeWidth={2} startAngle={90} endAngle={-270} isAnimationActive={false}>
            {rows.map((row) => (
              <Cell key={row.level} fill={LEVEL_STYLE[row.level].color} />
            ))}
          </Pie>
          <Tooltip
            contentStyle={{ background: 'var(--glass-strong)', border: '1px solid var(--glass-border)', borderRadius: 8, fontSize: 12 }}
            itemStyle={{ color: 'var(--text)' }}
          />
        </PieChart>
        <div className="donut__center" aria-hidden>
          <strong>{okPct}%</strong>
        </div>
      </div>
      <ul className="donut__legend" aria-label={t('map.summary.distribution')}>
        {rows.map((row) => {
          const Icon = LEVEL_STYLE[row.level].icon
          return (
            <li key={row.level}>
              <Icon aria-hidden size={14} color={LEVEL_STYLE[row.level].color} strokeWidth={2.4} />
              <span>{row.name}</span>
              <strong>{row.value}</strong>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
