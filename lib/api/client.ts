export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code: string;

  constructor(message: string, status: number, code = "API_ERROR") {
    super(message);
    this.name = "ApiClientError";
    this.status = status;
    this.code = code;
  }
}

export interface ApiResponse<TData> {
  data: TData;
  timestamp: string;
}

export interface RequestOptions extends Omit<RequestInit, "body"> {
  body?: unknown;
}

const DEFAULT_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL ?? "";

/**
 * Typed HTTP helper scaffold for future backend integration.
 * No live network requests are executed during the UI foundation milestone.
 */
export async function requestJson<TResponse>(
  path: string,
  options: RequestOptions = {},
): Promise<ApiResponse<TResponse>> {
  const { body, headers, credentials = "include", ...rest } = options;
  const response = await fetch(`${DEFAULT_BASE_URL}${path}`, {
    ...rest,
    credentials,
    headers: {
      "Content-Type": "application/json",
      ...headers,
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  if (!response.ok) {
    throw new ApiClientError(
      `Request failed with status ${response.status}`,
      response.status,
    );
  }

  const payload = (await response.json()) as ApiResponse<TResponse>;
  return payload;
}
