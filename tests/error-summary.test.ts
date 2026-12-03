import {experimental_AstroContainer as AstroContainer} from 'astro/container'
import {expect, test} from 'vitest'
import ErrorSummary from '../src/components/admin/ErrorSummary.astro'

test('field errors are focused on load and link to their fields', async () => {
  const container = await AstroContainer.create()
  const html = await container.renderToString(ErrorSummary, {
    props: {errors: {name: 'This field is required.', endDate: 'End date must be on or after the start date.'}},
  })
  expect(html).toMatch(/role="alert"/)
  expect(html).toMatch(/tabindex="-1"/)
  expect(html).toMatch(/autofocus/)
  expect(html).toMatch(/<a href="#name"[^>]*>This field is required\.<\/a>/)
  expect(html).toMatch(/<a href="#endDate"[^>]*>End date must be on or after the start date\.<\/a>/)
})

test('a plain message (like a refused delete) is shown without a link', async () => {
  const container = await AstroContainer.create()
  const html = await container.renderToString(ErrorSummary, {props: {errors: "Can't delete Gallery: it still has 1 show."}})
  expect(html).toMatch(/autofocus/)
  expect(html).not.toMatch(/<a /)
})

test('no errors renders nothing', async () => {
  const container = await AstroContainer.create()
  expect((await container.renderToString(ErrorSummary, {props: {errors: {}}})).trim()).toBe('')
})
