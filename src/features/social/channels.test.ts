import { describe, expect, test } from 'vitest'
import { channelFromUtm, channelIssues, cropBox, isLate, linkWithUtm, mediaProblem, personalDataIn, postState, textLength } from './channels'

const photo = (w: number, h: number) => ({ contentType: 'image/jpeg', width: w, height: h })

describe('channelIssues', () => {
  test('a text too long says by how much', () => {
    const issues = channelIssues({ channels: ['google'], body: 'a'.repeat(1510), channelTexts: {}, media: [] })
    expect(issues).toEqual([expect.objectContaining({ channel: 'google', level: 'error', code: 'too_long', text: expect.stringContaining('di 10 caratteri') })])
  })
  test('the text changed for a channel is the one checked', () => {
    const issues = channelIssues({ channels: ['google', 'facebook'], body: 'a'.repeat(2000), channelTexts: { google: 'corto' }, media: [] })
    expect(issues.filter(i => i.code === 'too_long')).toEqual([])
  })
  test('Instagram without photo, with a link and a photo of the wrong shape', () => {
    expect(channelIssues({ channels: ['instagram'], body: 'Ciao https://x.it', channelTexts: {}, media: [] }).map(i => i.code)).toEqual(['needs_media', 'link'])
    expect(channelIssues({ channels: ['instagram'], body: 'Ciao', channelTexts: {}, media: [photo(1000, 2000)] }).map(i => i.code)).toEqual(['ratio'])
    expect(channelIssues({ channels: ['instagram'], body: 'Ciao', channelTexts: {}, media: [photo(1080, 1350)] })).toEqual([])
  })
  test('too many hashtags; none on Google', () => {
    const tags = Array.from({ length: 6 }, (_, i) => `#tag${i}`).join(' ')
    expect(channelIssues({ channels: ['linkedin', 'google'], body: `Post ${tags}`, channelTexts: {}, media: [] }).map(i => `${i.channel}:${i.code}`)).toEqual([
      'linkedin:hashtags',
      'google:hashtags',
    ])
  })
  test('video where it does not go, too many photos', () => {
    expect(channelIssues({ channels: ['google'], body: 'x', channelTexts: {}, media: [{ contentType: 'video/mp4' }] }).map(i => i.code)).toEqual(['no_video'])
    expect(
      channelIssues({ channels: ['linkedin'], body: 'x', channelTexts: {}, media: Array.from({ length: 10 }, () => photo(1, 1)) }).map(i => i.code),
    ).toEqual(['too_many_photos'])
  })
  test('an emoji counts as one character', () => expect(textLength('ciao 👋')).toBe(6))
})

describe('mediaProblem', () => {
  test('types, sizes, photos or one video', () => {
    expect(mediaProblem({ type: 'image/gif', size: 1 }, [])).toMatch(/JPEG/)
    expect(mediaProblem({ type: 'image/png', size: 11 * 1024 * 1024 }, [])).toMatch(/10 MB/)
    expect(mediaProblem({ type: 'video/mp4', size: 101 * 1024 * 1024 }, [])).toMatch(/100 MB/)
    expect(mediaProblem({ type: 'video/mp4', size: 5 }, [{ contentType: 'image/png' }])).toMatch(/o un video o delle foto/)
    expect(mediaProblem({ type: 'image/png', size: 5 }, [{ contentType: 'video/mp4' }])).toMatch(/togli prima il video/)
    expect(
      mediaProblem(
        { type: 'image/png', size: 5 },
        Array.from({ length: 10 }, () => ({ contentType: 'image/png' })),
      ),
    ).toMatch(/10 foto/)
    expect(mediaProblem({ type: 'image/webp', size: 5 }, [{ contentType: 'image/png' }])).toBeNull()
  })
})

describe('cropBox', () => {
  test('the biggest centred box of the shape', () => {
    expect(cropBox(2000, 1000, '1:1')).toEqual({ x: 500, y: 0, width: 1000, height: 1000 })
    expect(cropBox(1000, 2000, '4:5')).toEqual({ x: 0, y: 375, width: 1000, height: 1250 })
    expect(cropBox(1000, 1000, '16:9')).toEqual({ x: 0, y: 218, width: 1000, height: 563 })
  })
})

describe('links', () => {
  const id = '11111111-2222-3333-4444-555555555555'
  test('utm per channel, the ones written by hand stay', () => {
    expect(linkWithUtm('https://officina.it/p/a/b', 'instagram', id)).toBe(`https://officina.it/p/a/b?utm_source=instagram&utm_medium=social&utm_content=${id}`)
    expect(linkWithUtm('www.officina.it?utm_source=mia', 'google')).toBe('https://www.officina.it/?utm_source=mia&utm_medium=social')
    expect(linkWithUtm('non è un link', 'facebook')).toBe('non è un link')
  })
  test('the channel back from utm_source', () => {
    expect(channelFromUtm('google_business')).toBe('google')
    expect(channelFromUtm('IG')).toBe('instagram')
    expect(channelFromUtm('newsletter')).toBeNull()
  })
})

describe('personalDataIn', () => {
  const business = { emails: ['info@officina.it'], phones: ['+39 070 123 4567'] }
  test('the business ones are fine, the others are reported', () => {
    expect(personalDataIn('Scrivici a info@officina.it o chiama 070 1234567', business)).toEqual([])
    expect(personalDataIn('Grazie mario.rossi@gmail.com! Chiama il 347 123 4567', business)).toEqual(['mario.rossi@gmail.com', '347 123 4567'])
  })
  test('dates and prices are not phones', () => expect(personalDataIn('Dal 2026-12-01 a soli 1.200 euro, sconto 30%', business)).toEqual([]))
})

describe('states', () => {
  const now = new Date('2026-12-10T10:00:00Z')
  test('scheduled becomes "da pubblicare" when its time comes, late after 2 days', () => {
    expect(postState({ status: 'scheduled', scheduledAt: '2026-12-10T11:00:00Z' }, now)).toBe('scheduled')
    expect(postState({ status: 'scheduled', scheduledAt: '2026-12-10T09:00:00Z' }, now)).toBe('due')
    expect(postState({ status: 'published', scheduledAt: '2026-12-01T09:00:00Z' }, now)).toBe('published')
    expect(isLate({ status: 'scheduled', scheduledAt: '2026-12-08T09:00:00Z' }, now)).toBe(true)
    expect(isLate({ status: 'scheduled', scheduledAt: '2026-12-09T09:00:00Z' }, now)).toBe(false)
  })
})

describe('calendar', async () => {
  const { monthCells, mondayOf, occasionsBetween, rangeOf, socialFilters, socialQuery } = await import('./calendar')
  test('a month from Monday, a week, the range', () => {
    const cells = monthCells('2027-02')
    expect(cells.slice(0, 1)).toEqual(['2027-02-01'])
    expect(cells.length).toBe(28)
    expect(monthCells('2026-12').filter(Boolean)).toHaveLength(31)
    expect(mondayOf('2026-12-06')).toBe('2026-11-30')
    expect(rangeOf('settimana', '2026-12-06')).toEqual({ from: '2026-11-30', to: '2026-12-07' })
    expect(rangeOf('mese', '2026-12-06')).toEqual({ from: '2026-12-01', to: '2027-01-01' })
  })
  test('occasions of the range, also of the business and across the year', () => {
    const o = occasionsBetween([{ name: 'Anniversario', month: 12, day: 30 }], '2026-12-28', '2027-01-04')
    expect(o.map(x => `${x.date} ${x.name}`)).toEqual(['2026-12-30 Anniversario', '2026-12-31 San Silvestro', '2027-01-01 Capodanno'])
  })
  test('filters back and forth', () => {
    const f = socialFilters({ canale: 'instagram', stato: 'due', responsabile: 'x', dal: '2026-12-01', cerca: ' natale ' })
    expect(f).toEqual({ channel: 'instagram', state: 'due', ownerUserId: null, from: '2026-12-01', to: null, q: 'natale' })
    expect(socialQuery(f, { vista: 'elenco' })).toBe('?canale=instagram&stato=due&dal=2026-12-01&cerca=natale&vista=elenco')
  })
})
