import { handle } from "@/lib/payroll/http";
import { runs, command, readPayrollCapabilities } from "@/lib/payroll/service";
import { readPayrollCalculationMode } from "@/lib/payroll/calculation-mode";
import { PayrollError } from "@/lib/payroll/model";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
/** Shared payroll HTTP boundary owns session/envelope handling; service owns run visibility. */
export const GET = (request: Request) =>
  handle(request, (proof) => runs(proof));
/** Historical records remain readable when the workspace shares issued statements. */
export const POST = (request: Request) =>
  handle(
    request,
    async (proof, input) => {
      if (readPayrollCalculationMode() === "external") {
        if (!(await readPayrollCapabilities(proof)).canReview) throw new PayrollError("ACCESS_DENIED", 403);
        throw new PayrollError("PAY_STATEMENTS_ONLY", 409);
      }
      return { receipt: await command(proof, input) };
    },
    true,
  );
