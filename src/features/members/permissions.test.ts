import { expect, test } from 'vitest'
import { can, PERMISSIONS } from './permissions'

test.each(PERMISSIONS)('owner can %s', p => expect(can('owner', p)).toBe(true))
test.each(PERMISSIONS)('collaborator cannot %s', p => expect(can('collaborator', p)).toBe(false))
test('permission list matches the design', () =>
  expect([...PERMISSIONS].sort()).toEqual(['bulk_delete', 'erase_person', 'export', 'manage_members', 'manage_settings']))
