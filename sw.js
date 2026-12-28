/* CS 刷题 Service Worker：离线访问 + 运行时缓存（兼容 GitHub Pages 子路径） */
const CACHE_PREFIX = 'cs-exam-'
const VERSION = 'v1'
const SHELL_CACHE = `${CACHE_PREFIX}shell-${VERSION}`
const RUNTIME_CACHE = `${CACHE_PREFIX}runtime-${VERSION}`

const scopeUrl = new URL(self.registration.scope)
const SHELL_URL = scopeUrl.href
const INDEX_URL = new URL('index.html', scopeUrl).href
const SW_URL = new URL('sw.js', scopeUrl).href
const ASSETS_PREFIX = new URL('assets/', scopeUrl).pathname
const IMAGES_PREFIX = new URL('imgs/', scopeUrl).pathname
const DATA_PREFIX = new URL('data/', scopeUrl).pathname
const ICONS_PREFIX = new URL('icons/', scopeUrl).pathname

/**
 * 构建时由 vite.config.ts 注入的 JS/CSS 等带 hash 资源（相对 scope 的路径）。
 * 预缓存全部路由懒加载 chunk，确保离线时任意 SPA 路由都能完整渲染。
 */
const BUILD_ASSETS = /* __PRECACHE_ASSETS__ */ ["assets/AnswerContent.vue_vue_type_script_setup_true_lang-Du-BC89s.js","assets/CollectionView-DVdQ0yJW.js","assets/ExamView-BvRpGjnK.js","assets/HomeView-DGT3b0cw.js","assets/PracticeView-B8KUJGpD.js","assets/ProgressBar.vue_vue_type_script_setup_true_lang-WVR3il5F.js","assets/QuestionCard.vue_vue_type_script_setup_true_lang-DQxJXVzy.js","assets/QuestionDetailView-Daem8eIF.js","assets/QuestionListView-CvWDZva0.js","assets/StatsView-DcBxm_t1.js","assets/StatusBadge.vue_vue_type_script_setup_true_lang-DdNetpUH.js","assets/book-open-DokV2J-k.js","assets/book-x-Bh04DfNE.js","assets/calendar-clock-S795Jvbq.js","assets/check-Djk47Ufr.js","assets/chevron-right-BTqfzwdK.js","assets/circle-check-Bi2V8lWa.js","assets/circle-x-B1_Pm3K-.js","assets/format-D32kfAFg.js","assets/image-DKPHHb3B.js","assets/index-Cr0ZWyZC.css","assets/index-P5FiOd37.js","assets/notebook-pen-2TUKz-L5.js","assets/practice-KO6_x7ai.js","assets/rotate-ccw-jo3qNQAE.js","assets/star-DQOMR2mN.js","assets/trophy-C-HLZVio.js","assets/x-BrQpuWv-.js"]

const PRECACHE_URLS = [
  SHELL_URL,
  INDEX_URL,
  new URL('manifest.webmanifest', scopeUrl).href,
  new URL('favicon.svg', scopeUrl).href,
  new URL('icons/icon-192.png', scopeUrl).href,
  new URL('icons/icon-512.png', scopeUrl).href,
  new URL('icons/icon-maskable-512.png', scopeUrl).href,
  new URL('icons/apple-touch-icon.png', scopeUrl).href,
  ...BUILD_ASSETS.map((file) => new URL(file, scopeUrl).href),
]

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(SHELL_CACHE)
      await Promise.all(
        PRECACHE_URLS.map(async (url) => {
          try {
            const response = await fetch(new Request(url, { cache: 'reload' }))
            if (response && response.ok) await cache.put(url, response)
          } catch {
            // 某一项预缓存失败不影响安装，后续运行时会补缓存
          }
        }),
      )
      await self.skipWaiting()
    })(),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys()
      await Promise.all(
        keys
          .filter(
            (key) =>
              key.startsWith(CACHE_PREFIX) && key !== SHELL_CACHE && key !== RUNTIME_CACHE,
          )
          .map((key) => caches.delete(key)),
      )
      await self.clients.claim()
    })(),
  )
})

function isStaticAsset(url) {
  const path = url.pathname
  return (
    (path.startsWith(ASSETS_PREFIX) &&
      /\.(?:js|css|woff2?|ttf|png|jpe?g|webp|svg|gif|ico)$/i.test(path)) ||
    path.startsWith(IMAGES_PREFIX) ||
    path.startsWith(ICONS_PREFIX) ||
    path === new URL('favicon.svg', scopeUrl).pathname ||
    path === new URL('manifest.webmanifest', scopeUrl).pathname
  )
}

function isDataRequest(url) {
  return url.pathname.startsWith(DATA_PREFIX)
}

async function matchShell(cache) {
  return (
    (await cache.match(SHELL_URL, { ignoreVary: true })) ||
    (await cache.match(INDEX_URL, { ignoreVary: true })) ||
    (await cache.match(SHELL_URL, { ignoreSearch: true, ignoreVary: true }))
  )
}

async function handleNavigation(request) {
  const cache = await caches.open(SHELL_CACHE)
  try {
    const response = await fetch(request)
    const contentType = response.headers.get('content-type') || ''
    if (contentType.includes('text/html')) {
      // 更新离线使用的应用外壳；GitHub Pages 的 404.html 兜底返回 404 状态码时不写入缓存
      if (response.ok) {
        cache.put(SHELL_URL, response.clone()).catch(() => {})
      }
      return response
    }
    return (await matchShell(cache)) || response
  } catch {
    const cached = await matchShell(cache)
    if (cached) return cached
    return new Response(
      '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>离线</title></head><body style="min-height:100vh;margin:0;display:flex;align-items:center;justify-content:center;font-family:system-ui,sans-serif;color:#475569;background:#f8fafc;text-align:center;padding:24px">当前离线，尚未缓存该页面。请联网后重新打开一次。</body></html>',
      { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } },
    )
  }
}

async function cacheFirst(request) {
  // 优先命中安装时预缓存的构建资源（路由懒加载 chunk、图标、manifest 等）
  const shell = await caches.open(SHELL_CACHE)
  const precached = await shell.match(request, { ignoreVary: true })
  if (precached) return precached
  const cache = await caches.open(RUNTIME_CACHE)
  const cached = await cache.match(request, { ignoreVary: true })
  if (cached) return cached
  const response = await fetch(request)
  if (response && response.ok) {
    cache.put(request, response.clone()).catch(() => {})
  }
  return response
}

async function networkFirst(request) {
  const cache = await caches.open(RUNTIME_CACHE)
  try {
    const response = await fetch(request)
    if (response && response.ok) {
      cache.put(request, response.clone()).catch(() => {})
    }
    return response
  } catch {
    const cached = await cache.match(request, { ignoreVary: true })
    if (cached) return cached
    throw new Error('offline')
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return

  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return
  if (url.href === SW_URL) return

  if (request.mode === 'navigate') {
    event.respondWith(handleNavigation(request))
    return
  }
  if (isStaticAsset(url)) {
    event.respondWith(cacheFirst(request))
    return
  }
  if (isDataRequest(url)) {
    event.respondWith(networkFirst(request))
    return
  }
  event.respondWith(networkFirst(request))
})

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting()
  }
})
