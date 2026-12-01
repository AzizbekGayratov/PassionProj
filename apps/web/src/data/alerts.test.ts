import { describe, expect, it } from 'vitest'
import cases from '../../../../data/demo/alert-cases.json'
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
