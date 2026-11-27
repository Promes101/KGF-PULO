// Service worker do KGF-PULO / arquivos.
// Guarda o esqueleto da app para abrir mesmo sem internet.

const CACHE = "kgf-pulo-arquivos-v1";

const ESSENCIAIS = [
    "./",
    "./index.html",
    "./style.css",
    "./app.js",
    "./manifest.webmanifest",
    "./icon-192.png",
    "./icon-512.png",
];

self.addEventListener("install", (evento) => {
    evento.waitUntil(
        caches
            .open(CACHE)
            .then((cache) => cache.addAll(ESSENCIAIS))
            .then(() => self.skipWaiting())
    );
});

self.addEventListener("activate", (evento) => {
    evento.waitUntil(
        caches
            .keys()
            .then((chaves) =>
                Promise.all(
                    chaves
                        .filter((chave) => chave !== CACHE)
                        .map((chave) => caches.delete(chave))
                )
            )
            .then(() => self.clients.claim())
    );
});

self.addEventListener("fetch", (evento) => {
    const pedido = evento.request;

    if (pedido.method !== "GET") {
        return;
    }

    const endereco = new URL(pedido.url);

    // Só trata pedidos desta app (/arquivos/), nunca da API do GitHub.
    if (endereco.origin !== self.location.origin || !endereco.pathname.includes("/arquivos/")) {
        return;
    }

    if (pedido.mode === "navigate") {
        evento.respondWith(
            fetch(pedido)
                .then((resposta) => {
                    const copia = resposta.clone();
                    caches.open(CACHE).then((cache) => cache.put(pedido, copia));
                    return resposta;
                })
                .catch(() => caches.match("./index.html"))
        );
        return;
    }

    const caminho = endereco.pathname;

    if (
        caminho.endsWith("/app.js") ||
        caminho.endsWith("/style.css") ||
        caminho.includes("/icon-") ||
        caminho.endsWith("/manifest.webmanifest")
    ) {
        evento.respondWith(
            caches.match(pedido).then((resposta) => {
                if (resposta) {
                    return resposta;
                }
                return fetch(pedido).then((nova) => {
                    const copia = nova.clone();
                    caches.open(CACHE).then((cache) => cache.put(pedido, copia));
                    return nova;
                });
            })
        );
    }
});
