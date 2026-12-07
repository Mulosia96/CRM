import { describe, expect, test } from 'vitest'
import { dayOfWeek, weeklyPosts } from './weekly'

const settings = { on: true, channels: ['instagram', 'facebook'], days: [4, 2], time: '12:30', link: 'https://sito.it/analisi.html' }
const study = { plural: 'ristoranti', area: 'Vasto', counts: { total: 84, withSite: 53, socialOnly: 20, nothing: 11 } }

describe('post della settimana (tappa 17)', () => {
  test('two posts on the chosen days, at the chosen time, with the link', () => {
    const posts = weeklyPosts({ monday: '2026-12-07', settings, rotation: 0, studies: [study] })
    expect(posts.map(p => p.scheduledAt)).toEqual(['2026-12-08T12:30', '2026-12-10T12:30'])
    expect(posts.every(p => p.link === settings.link && p.channels.length === 2)).toBe(true)
  })

  test('the first turn is a number from the studies; without studies it becomes a tip', () => {
    const [first] = weeklyPosts({ monday: '2026-12-07', settings, rotation: 0, studies: [study] })
    expect(first.kind).toBe('dato')
    expect(first.body).toContain('Su 84 ristoranti a Vasto, 31 non hanno un sito (37%)')
    const [noStudy] = weeklyPosts({ monday: '2026-12-07', settings, rotation: 0, studies: [] })
    expect(noStudy.kind).toBe('consiglio')
  })

  test('the rotation changes the posts from week to week', () => {
    const a = weeklyPosts({ monday: '2026-12-07', settings, rotation: 0, studies: [study] }).map(p => p.title)
    const b = weeklyPosts({ monday: '2026-12-14', settings, rotation: 2, studies: [study] }).map(p => p.title)
    expect(a).not.toEqual(b)
  })

  test('days cross the end of the month', () => {
    expect(dayOfWeek('2026-12-28', 7, '09:00')).toBe('2027-01-03T09:00')
  })
})
