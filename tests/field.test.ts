import {experimental_AstroContainer as AstroContainer} from 'astro/container'
import {expect, test} from 'vitest'
import Field from '../src/components/admin/Field.astro'

test('Field ties its error to the input', async () => {
  const container = await AstroContainer.create()
  const html = await container.renderToString(Field, {props: {name: 'website', label: 'Website', error: 'Bad'}})
  expect(html).toMatch(/<label[^>]*for="website"/)
  expect(html).toMatch(/aria-invalid="true"/)
  expect(html).toMatch(/aria-describedby="website-error"/)
  expect(html).toMatch(/id="website-error"[^>]*>Bad</)
})

test('Field without an error has no invalid markers and keeps its value', async () => {
  const container = await AstroContainer.create()
  const html = await container.renderToString(Field, {
    props: {name: 'startDate', label: 'Start date', value: '2026-12-01', type: 'date', required: true},
  })
  expect(html).not.toMatch(/aria-invalid/)
  expect(html).not.toMatch(/aria-describedby/)
  expect(html).toMatch(/type="date"/)
  expect(html).toMatch(/value="2026-12-01"/)
  expect(html).toMatch(/required/)
})
