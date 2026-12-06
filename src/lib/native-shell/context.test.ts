import {afterEach, describe, expect, it, rs} from '@rstest/core';
import type {UserRole} from '@/lib/domain';
import {nativeContext, nativeRoleSupported} from './context';

afterEach(() => {rs.unstubAllEnvs();});

describe('native presentation context (never authentication)', () => {
  it.each(['iOS', 'Android'])('recognizes the exact v1 %s shell token', platform => {
    expect(nativeContext(`Mozilla/5.0 NEVORA-Native/${platform}/1`)).toBe(true);
  });
  it.each([null, '', 'Mozilla/5.0', 'NEVORA-Native/iOS/10', 'NEVORA-Native/iOS/1evil',
    'pretendNEVORA-Native/iOS/1', 'NEVORA-Native/Other/1', 'NEVORA-Native/iOS/2'])('ignores absent or partial markers: %s', marker => {
    expect(nativeContext(marker)).toBe(false);
  });
  it.each(['first', 'full'])('qualifies the intended roles in the %s profile', profile => {
    rs.stubEnv('NEXT_PUBLIC_NEVORA_RELEASE_PROFILE', profile);
    expect(nativeRoleSupported('EMPLOYEE')).toBe(true);
    expect(nativeRoleSupported('OWNER')).toBe(profile === 'full');
  });
  it.each(['MANAGER', 'LEAD', 'OWNER ', 'owner', undefined])('never broadens role %s', role => {
    expect(nativeRoleSupported(role as UserRole)).toBe(false);
  });
});
