/**
 * Estado del backend self-hosted (p. ej. en Render), consultado con su
 * endpoint `/health`, que también hace ping a la base de datos.
 */
export type BackendStatus =
  | "checking" // primera comprobación en curso
  | "online" // backend y base de datos responden
  | "degraded" // el backend responde pero la base de datos no
  | "offline" // sin respuesta, timeout o error del proxy (dormido/caído)

type HealthBody = {
  status?: string
  info?: Record<string, { status?: string }>
  error?: Record<string, { status?: string }>
  details?: Record<string, { status?: string }>
}

/**
 * Deriva la URL de `/health` a partir de `VITE_BACKEND_API_URL`
 * (`https://host/backend/v1` -> `https://host/backend/health`).
 * Devuelve `null` si no hay backend configurado.
 */
export function getBackendHealthURL(apiUrl: string | undefined | null) {
  if (!apiUrl) return null
  const base = apiUrl.replace(/\/+$/, "").replace(/\/v1$/, "")
  return `${base}/health`
}

/**
 * Traduce la respuesta de `/health` (Nest Terminus) a un estado.
 * 200 -> online. 503 con cuerpo de Terminus -> degraded (la BD falla).
 * Cualquier otra cosa (502/503 del proxy de Render, HTML, etc.) -> offline.
 */
export function classifyHealthResponse(
  status: number,
  body: unknown
): BackendStatus {
  if (status >= 200 && status < 300) return "online"

  const health = (body ?? null) as HealthBody | null
  const isTerminusBody =
    !!health &&
    typeof health === "object" &&
    health.status === "error" &&
    !!(health.details || health.error)

  if (status === 503 && isTerminusBody) return "degraded"
  return "offline"
}
