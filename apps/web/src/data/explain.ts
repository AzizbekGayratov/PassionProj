// Turns an Assessment into plain-language sentences in the current language.
import type { I18n } from '../i18n/i18n'
import { ALERT_SETTINGS, type Assessment } from './alerts'

export function explainAssessment(a: Assessment, { t, formatDate, formatNumber }: I18n) {
  const e = a.evidence
  const days = ALERT_SETTINGS.BASELINE_DAYS
  const reasons: string[] = []

  if (a.no_data_reason === 'off_season') {
    reasons.push(t('reason.offSeason'))
  } else if (a.no_data_reason === 'stale_image') {
    reasons.push(e.image_date ? t('reason.stale', { date: formatDate(e.image_date) }) : t('reason.noImages'))
  } else if (a.no_data_reason === 'short_baseline') {
    reasons.push(t('reason.shortBaseline', { n: e.baseline_count, days }))
  } else {
    reasons.push(
      a.checks.satellite_anomaly
        ? t('reason.ndmiDrop', { pct: e.ndmi_pct_drop ?? 0, days, z: formatNumber(e.ndmi_z ?? 0, 1) })
        : t('reason.ndmiNormal', { days }),
    )
  }

  if (a.checks.soil_low === null) reasons.push(t('reason.noSensor'))
  else {
    const vars = { soil: formatNumber(e.soil_moisture ?? 0, 1), refill: e.refill_point_pct }
    reasons.push(a.checks.soil_low ? t('reason.soilLow', vars) : t('reason.soilOk', vars))
  }

  if (e.days_since_irrigation === null) reasons.push(t('reason.noIrrigation'))
  else if (a.checks.irrigated_recently && a.checks.satellite_anomaly)
    reasons.push(e.days_since_irrigation === 0 ? t('reason.irrigatedToday') : t('reason.irrigatedRecently', { days: e.days_since_irrigation }))
  else reasons.push(e.days_since_irrigation === 0 ? t('reason.lastIrrigationToday') : t('reason.lastIrrigation', { days: e.days_since_irrigation }))

  const recommendation =
    a.level === 'inspect'
      ? t('rec.inspect')
      : a.level === 'watch'
        ? t(a.checks.soil_low === null ? 'rec.watchNoSensor' : 'rec.watch')
        : a.level === 'ok'
          ? t('rec.ok')
          : t('rec.no_data')

  return { reasons, recommendation }
}
