import { describe, expect, it } from 'vitest'
import cases from '../../../../data/demo/alert-cases.json'
import golden from '../../../../data/demo/alert-golden.json'
import { assessField } from './alerts'
import { buildDataset } from './dataset'
import { loadDemoData } from './demoSource'

describe('alert rule: shared test cases (data/demo/alert-cases.json)', () => {
  for (const testCase of cases.cases) {
    it(testCase.name, () => {
      const result = assessField({ ...testCase, asOf: testCase.as_of })
      expect(result.level).toBe(testCase.expected_level)
    })
  }
})

describe('TypeScript and Python give identical results (data/demo/alert-golden.json)', () => {
  // The golden file is written by the Python rule (backend: python -m tests.golden):
  // every field, every day of the last 60 days of the demo season.
  const raw = loadDemoData()
  it(`matches all ${golden.length} Python assessments`, () => {
    for (const row of golden) {
      const field = raw.fields.find((f) => f.id === row.field_id)!
      const mine = <T extends { field_id: string }>(list: T[]) => list.filter((x) => x.field_id === row.field_id)
      const a = assessField({ field, observations: mine(raw.observations), readings: mine(raw.readings), irrigation: mine(raw.irrigation), asOf: row.as_of })
      const e = a.evidence
      expect(
        { level: a.level, image_date: e.image_date, ndmi_z: e.ndmi_z, ndmi_pct_drop: e.ndmi_pct_drop, baseline_count: e.baseline_count, soil_moisture: e.soil_moisture, days_since_irrigation: e.days_since_irrigation },
        `${row.field_id} on ${row.as_of}`,
      ).toEqual({ ...row, field_id: undefined, as_of: undefined })
    }
  })
})

describe('demo data tells the intended story', () => {
  const dataset = buildDataset(loadDemoData())
  const levelOf = (id: string) => dataset.byId.get(id)?.assessment.level

  it('is evaluated as of 30 Sep 2026', () => {
    expect(dataset.asOf).toBe('2026-09-30')
  })
  it('SHA-003 (maize, irrigation stopped, sensor confirms) → inspect', () => {
    expect(levelOf('SHA-003')).toBe('inspect')
  })
  it('SHA-005 (vegetables, no sensor) → watch', () => {
    expect(levelOf('SHA-005')).toBe('watch')
  })
  it('all other fields → ok', () => {
    for (const id of ['SHA-001', 'SHA-002', 'SHA-004', 'SHA-006']) expect(levelOf(id), id).toBe('ok')
  })
})
