// Chamadas ao backend. 401 leva para o login.

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

type Method = "GET" | "POST" | "PUT" | "DELETE";

export async function api<T>(path: string, method: Method = "GET", body?: unknown): Promise<T> {
  const res = await fetch(`/api${path}`, {
    method,
    credentials: "same-origin",
    headers: body === undefined ? {} : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  const data = (await res.json().catch(() => ({}))) as { error?: string };

  if (res.status === 401 && !path.startsWith("/auth/")) {
    location.href = "/login.html";
  }
  if (!res.ok) throw new ApiError(res.status, data.error ?? "Erro inesperado.");
  return data as T;
}
