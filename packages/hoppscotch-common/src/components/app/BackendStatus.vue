<template>
  <HoppButtonSecondary
    v-if="healthURL"
    v-tippy="{ theme: 'tooltip' }"
    :title="tooltip"
    :icon="icon"
    :label="label"
    :color="color"
    :class="{ 'animate-pulse': isChecking }"
    @click="check(true)"
  />
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from "vue"
import { useService } from "dioc/vue"
import { getKernelMode } from "@hoppscotch/kernel"
import * as E from "fp-ts/Either"
import * as O from "fp-ts/Option"
import IconCheckCircle from "~icons/lucide/check-circle"
import IconAlertTriangle from "~icons/lucide/alert-triangle"
import IconCloudOff from "~icons/lucide/cloud-off"
import IconLoader from "~icons/lucide/loader"
import { useI18n } from "@composables/i18n"
import { KernelInterceptorService } from "~/services/kernel-interceptor.service"
import { parseBodyAsJSON } from "~/helpers/functional/json"
import {
  BackendStatus,
  classifyHealthResponse,
  getBackendHealthURL,
} from "~/helpers/backendStatus"

/**
 * Indicador en la barra inferior del estado del backend self-hosted.
 * Consulta `/health` periódicamente (más a menudo mientras está caído) y
 * se pausa cuando la ventana no está visible. Un clic fuerza la comprobación,
 * lo que además despierta una instancia dormida de Render.
 */

const ONLINE_INTERVAL_MS = 60_000
const OFFLINE_INTERVAL_MS = 15_000
// Render free tarda ~30-60 s en arrancar una instancia dormida; la petición
// queda retenida mientras tanto, así que más allá de esto se da por caída.
const REQUEST_TIMEOUT_MS = 20_000

const t = useI18n()
const interceptorService = useService(KernelInterceptorService)

const healthURL = getBackendHealthURL(import.meta.env.VITE_BACKEND_API_URL)

const status = ref<BackendStatus>("checking")
const isChecking = ref(false)
const lastChecked = ref<Date | null>(null)
const lastOnline = ref<Date | null>(null)

let timer: ReturnType<typeof setTimeout> | null = null
let disposed = false

const withTimeout = <T,>(promise: Promise<T>, onTimeout: () => void) =>
  new Promise<T>((resolve, reject) => {
    const id = setTimeout(() => {
      onTimeout()
      reject(new Error("timeout"))
    }, REQUEST_TIMEOUT_MS)
    promise.then(
      (value) => {
        clearTimeout(id)
        resolve(value)
      },
      (err) => {
        clearTimeout(id)
        reject(err)
      }
    )
  })

// En escritorio el frontend se sirve desde `app://`, así que la petición va
// por el interceptor nativo (sin CORS). En web es mismo origen: `fetch` basta.
async function probeDesktop(url: string): Promise<BackendStatus> {
  const { response, cancel } = interceptorService.execute({
    id: Date.now(),
    url,
    method: "GET",
    version: "HTTP/1.1",
    headers: { "Cache-Control": "no-cache" },
    meta: { options: { cookies: false } },
  })

  const res = await withTimeout(response, () => void cancel())
  if (E.isLeft(res)) return "offline"

  const body = parseBodyAsJSON<unknown>(res.right.body)
  return classifyHealthResponse(
    res.right.status,
    O.isSome(body) ? body.value : null
  )
}

async function probeWeb(url: string): Promise<BackendStatus> {
  const controller = new AbortController()
  const res = await withTimeout(
    fetch(url, { cache: "no-store", signal: controller.signal }),
    () => controller.abort()
  )
  const body = await res.json().catch(() => null)
  return classifyHealthResponse(res.status, body)
}

async function probe(url: string): Promise<BackendStatus> {
  try {
    return getKernelMode() === "desktop"
      ? await probeDesktop(url)
      : await probeWeb(url)
  } catch {
    return "offline"
  }
}

function schedule() {
  if (timer) clearTimeout(timer)
  timer = null
  if (disposed || document.hidden) return
  timer = setTimeout(
    () => check(),
    status.value === "online" ? ONLINE_INTERVAL_MS : OFFLINE_INTERVAL_MS
  )
}

async function check(manual = false) {
  if (!healthURL || isChecking.value) return
  isChecking.value = true
  if (manual && status.value !== "online") status.value = "checking"

  const result = await probe(healthURL)
  if (disposed) return

  status.value = result
  lastChecked.value = new Date()
  if (result === "online") lastOnline.value = lastChecked.value
  isChecking.value = false
  schedule()
}

function onVisibilityChange() {
  if (document.hidden) {
    if (timer) clearTimeout(timer)
    timer = null
  } else {
    check()
  }
}

const onNetworkChange = () => check()

onMounted(() => {
  if (!healthURL) return
  document.addEventListener("visibilitychange", onVisibilityChange)
  window.addEventListener("online", onNetworkChange)
  window.addEventListener("offline", onNetworkChange)
  check()
})

onBeforeUnmount(() => {
  disposed = true
  if (timer) clearTimeout(timer)
  document.removeEventListener("visibilitychange", onVisibilityChange)
  window.removeEventListener("online", onNetworkChange)
  window.removeEventListener("offline", onNetworkChange)
})

const icon = computed(() => {
  switch (status.value) {
    case "online":
      return IconCheckCircle
    case "degraded":
      return IconAlertTriangle
    case "offline":
      return IconCloudOff
    default:
      return IconLoader
  }
})

const color = computed(() => {
  switch (status.value) {
    case "online":
      return "green"
    case "degraded":
      return "yellow"
    case "offline":
      return "red"
    default:
      return undefined
  }
})

const label = computed(() => t(`backend_status.${status.value}`))

const formatTime = (date: Date | null) =>
  date ? date.toLocaleTimeString() : "-"

const tooltip = computed(() =>
  [
    t(`backend_status.${status.value}_hint`),
    `${t("backend_status.last_checked")}: ${formatTime(lastChecked.value)}`,
    `${t("backend_status.last_online")}: ${formatTime(lastOnline.value)}`,
    t("backend_status.click_to_check"),
  ].join(" · ")
)
</script>
