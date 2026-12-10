/*  이미지 변환기 서비스워커
 * - 앱 파일(HTML·아이콘)과 CDN 라이브러리(Tailwind, PDF.js, jsPDF, JSZip, HEIC, TIFF, 폰트)를
 *   저장해 두었다가 인터넷이 없어도 변환기가 동작하게 함
 * - 페이지(HTML)는 네트워크 우선(최신 버전), 느리거나 오프라인이면 저장본 사용
 * - 라이브러리·아이콘·폰트는 저장본 우선 + 백그라운드 갱신
 * 라이브러리 주소(버전)를 바꿨다면 VER 숫자를 올려 주세요.
 */
const VER = 'imgconv-v1';

const CORE = [
  './', './index.html', './manifest.webmanifest',
  './icon-192.png', './icon-512.png', './icon-maskable-512.png', './icon-180.png', './favicon-32.png'
];

const CDN = [
  'https://cdn.tailwindcss.com/3.4.17',
  'https://cdn.jsdelivr.net/npm/heic2any@0.0.4/dist/heic2any.min.js',
  'https://cdn.jsdelivr.net/npm/utif@3.1.0/UTIF.js',
  'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.5.1/css/all.min.css',
  'https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.5.1/webfonts/fa-solid-900.woff2',
  'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Noto+Sans+KR:wght@400;500;600;700&display=swap'
];

/* 저장해도 되는 외부 주소 (그 외 외부 요청은 건드리지 않음) */
const CDN_HOSTS = ['cdn.tailwindcss.com', 'cdn.jsdelivr.net', 'cdnjs.cloudflare.com', 'fonts.googleapis.com', 'fonts.gstatic.com'];

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const c = await caches.open(VER);
    /* 파일 하나가 실패해도 설치가 멈추지 않도록 개별 저장 */
    await Promise.all(CORE.map(async u => {
      try { const r = await fetch(u, { cache: 'reload' }); if (r.ok) await c.put(u, r); } catch (_) {}
    }));
    await Promise.all(CDN.map(async u => {
      try {
        let r;
        try { r = await fetch(u, { mode: 'cors', credentials: 'omit' }); }
        catch (_) { r = await fetch(u, { mode: 'no-cors' }); }
        if (r && (r.ok || r.type === 'opaque')) await c.put(u, r);
      } catch (_) {}
    }));
    self.skipWaiting();
  })());
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== VER && k.startsWith('imgconv-')) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || req.headers.has('range')) return;
  const url = new URL(req.url);

  if (url.origin === location.origin) {
    if (req.mode === 'navigate') { e.respondWith(networkFirst(req)); return; }
    e.respondWith(staleWhileRevalidate(e, req));
    return;
  }
  if (CDN_HOSTS.includes(url.hostname)) e.respondWith(staleWhileRevalidate(e, req));
});

async function networkFirst(req) {
  const c = await caches.open(VER);
  try {
    const r = await Promise.race([fetch(req), new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 4000))]);
    if (r && r.ok) c.put('./index.html', r.clone()).catch(() => {});
    return r;
  } catch (err) {
    return (await c.match('./index.html')) || (await c.match('./')) ||
      new Response('오프라인이에요. 한 번 온라인에서 열어 두면 다음부터 인터넷 없이도 열려요.', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  }
}

async function staleWhileRevalidate(e, req) {
  const c = await caches.open(VER);
  const hit = await c.match(req, { ignoreVary: true });
  const net = fetch(req).then(r => {
    if (r && (r.ok || r.type === 'opaque')) c.put(req, r.clone()).catch(() => {});
    return r;
  }).catch(() => null);
  e.waitUntil(net);
  return hit || (await net) || new Response('', { status: 504 });
}
