/** Browser page and owned SQL fixtures are supplied by the integration harness. */
export function timeOffDecisionScenarios(options: {
  page: unknown; origin: string; query: (text: string, values?: unknown[]) => Promise<unknown[]>;
  employeeId: string; evidence: string; label: string; lang?: string; checkDefaultSubmit?: boolean;
}): Promise<{surface: string; decision: string; requestId: string; keepPosts: number; decisionPosts: number; busy: boolean; stored: unknown}[]>;
