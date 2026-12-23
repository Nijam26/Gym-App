import { describe, expect, it } from 'vitest';
import { ALL_PERMISSIONS, normalizePermissions, hasPermission, hasAnyPermission } from '../src/shared/permissions';

describe('permission helpers', () => {
  it('honours wildcard access and individual permissions', () => {
    expect(hasPermission(['*'], 'members.manage')).toBe(true);
    expect(hasPermission(['members.view'], 'members.manage')).toBe(false);
    expect(hasAnyPermission(['dashboard.view'], ['members.view', 'dashboard.view'])).toBe(true);
    expect(hasPermission([], 'dashboard.view')).toBe(false);
  });

  it('normalizes permission lists and removes unknown values', () => {
    expect(normalizePermissions(['members.view', 'not.a.permission', '*'])).toEqual(['*']);
    expect(normalizePermissions(['members.view', 'members.manage', 'members.view'])).toEqual([
      'members.view',
      'members.manage'
    ]);
    expect(ALL_PERMISSIONS.length).toBeGreaterThan(15);
  });
});
