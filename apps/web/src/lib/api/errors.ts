import { type ProblemDetails } from '@cozomia/shared';

/** Error thrown for non-2xx API responses; carries the RFC 9457 problem details. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly problem: ProblemDetails,
  ) {
    super(problem.title);
  }

  get code() {
    return this.problem.code;
  }

  /** Field errors keyed by path, ready for react-hook-form `setError`. */
  get fieldErrors(): Record<string, string> {
    return Object.fromEntries((this.problem.errors ?? []).map((e) => [e.path, e.message]));
  }
}

export async function toApiError(res: Response): Promise<ApiError> {
  let problem: ProblemDetails;
  try {
    problem = (await res.json()) as ProblemDetails;
  } catch {
    problem = {
      type: 'about:blank',
      status: res.status,
      code: 'INTERNAL',
      title: 'Sunucuya ulaşılamadı. Lütfen daha sonra tekrar deneyin.',
    };
  }
  return new ApiError(res.status, problem);
}

export function errorMessage(err: unknown): string {
  if (err instanceof ApiError) return err.message;
  return 'Beklenmeyen bir hata oluştu. Lütfen tekrar deneyin.';
}
