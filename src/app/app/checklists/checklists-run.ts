import {readStaffTaskOperation, sendStaffTaskCommand} from '@/lib/staff-tasks/client';
import type {StaffTaskCommand} from '@/lib/staff-tasks/types';
import {settle} from './checklists-model';

/** One checklist command through the staff-task API, settled (a lost answer is looked up once by its operation ID). */
export const run = (c: StaffTaskCommand) => settle(c, x => sendStaffTaskCommand(x), (a, o, x) => readStaffTaskOperation(a, o, undefined, x));
