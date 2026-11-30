'use server';

import { requireSessionMutationProof } from '@/lib/auth/session';
import { saveWeeklyShiftPlan } from '@/lib/data/weekly-shift-plan.server';

export async function saveWeekPlanAction(input: unknown) {
  return saveWeeklyShiftPlan(await requireSessionMutationProof(), input);
}
