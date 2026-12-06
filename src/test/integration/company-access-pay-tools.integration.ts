import { randomUUID } from 'node:crypto';
import { expect, it, rs } from '@rstest/core';
import { readActivePresentation, saveWorkspacePresentation } from '../../lib/workspace-presentation/service';
import { companyAccessFixture } from './company-access-fixture';

rs.mock('server-only', () => ({}));

it('starts with pay hidden and only saves an explicit Owner choice across sessions and retries', async () => {
  const company = await companyAccessFixture();
  try {
    const executor = company.db.executor;
    const [workspace] = await company.q<{id: string}>('SELECT id FROM workspaces WHERE singleton');
    const read = () => readActivePresentation(workspace.id, executor, { strict: true });
    expect((await read()).modules.payStatements).toBe(false);

    const legacy = { section: 'modules', disabled: ['breaks'], operationId: randomUUID(), expectedRevision: 0 };
    await saveWorkspacePresentation(company.owner, legacy, executor);
    expect((await read()).modules).toMatchObject({ payStatements: false, breaks: false });

    const turnOn = { ...legacy, operationId: randomUUID(), expectedRevision: 1, payToolsEnabled: true };
    await expect(saveWorkspacePresentation(company.manager, turnOn, executor)).rejects.toThrow();
    const saved = await saveWorkspacePresentation(company.owner, turnOn, executor);
    expect(saved.revision).toBe(2);
    expect(saved.changedKeys).toContain('modules.payToolsEnabled');
    expect((await read()).modules).toMatchObject({ payStatements: true, breaks: false });
    expect((await saveWorkspacePresentation(company.owner, turnOn, executor)).revision).toBe(saved.revision);

    const turnOff = { ...turnOn, operationId: randomUUID(), disabled: ['breaks', 'payStatements'], payToolsEnabled: false };
    await expect(saveWorkspacePresentation(company.owner, turnOff, executor)).rejects.toThrow('workspace_presentation_conflict');
    await saveWorkspacePresentation(company.owner, { ...turnOff, expectedRevision: saved.revision }, executor);
    expect((await read()).modules).toMatchObject({ payStatements: false, breaks: false });
    // A delayed replay can read its original receipt, never restore the earlier state.
    expect((await saveWorkspacePresentation(company.owner, turnOn, executor)).revision).toBe(2);
    expect((await read()).modules.payStatements).toBe(false);
  } finally {
    await company.db.dispose();
  }
});
