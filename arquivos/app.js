// KGF-PULO - arquivos permanentes no GitHub.
// Lista, navega, busca, baixa, pré-visualiza e (com token) envia e apaga
// ficheiros guardados na pasta "ficheiros/" do repositório KGF-PULO.

const REPO = "Promes101/KGF-PULO";
const RAMO = "main";
const PASTA = "ficheiros";
const API = "https://api.github.com/repos/" + REPO + "/contents";
const RAW = "https://raw.githubusercontent.com/" + REPO + "/" + RAMO + "/";
const CDN = "https://cdn.jsdelivr.net/gh/" + REPO + "@" + RAMO + "/";
const UPLOAD_WEB = "https://github.com/" + REPO + "/upload/" + RAMO + "/" + PASTA;
const LIMITE = 20 * 1024 * 1024;
const CHAVE_TOKEN = "kgf-pulo-token";
const CHAVE_MATRIZ = "kgf-pulo-matriz";
const TTL = 60 * 1000;

// ---------------------------------------------------------------------------
// Estado
// ---------------------------------------------------------------------------

const estado = {
    caminho: [],
    itens: [],
    carregando: true,
    erro: null,
    aviso: null,
    busca: "",
    buscando: false,
    resultadoBusca: null,
    erroBusca: null,
    token: lerLocal(CHAVE_TOKEN) || "",
    tokenTestado: false,
    vista: "ficheiros",
    fila: [],
    modal: null,
};

const cacheListas = new Map();
const cacheArvore = { quando: 0, ficheiros: null };
let temporizadorBusca = null;

// ---------------------------------------------------------------------------
// Utilitários gerais
// ---------------------------------------------------------------------------

function lerLocal(chave) {
    try {
        return localStorage.getItem(chave);
    } catch (erro) {
        return null;
    }
}

function gravarLocal(chave, valor) {
    try {
        localStorage.setItem(chave, valor);
    } catch (erro) {
        // Sem armazenamento: a app continua a funcionar nesta sessão.
    }
}

function apagarLocal(chave) {
    try {
        localStorage.removeItem(chave);
    } catch (erro) {
        // ignorar
    }
}

function formatarTamanho(bytes) {
    const valor = Number(bytes) || 0;
    if (valor < 1024) {
        return valor + " B";
    }
    const unidades = ["KB", "MB", "GB", "TB"];
    let numero = valor;
    let indice = -1;
    do {
        numero = numero / 1024;
        indice++;
    } while (numero >= 1024 && indice < unidades.length - 1);
    return numero.toFixed(numero >= 10 ? 0 : 1) + " " + unidades[indice];
}

function extensao(nome) {
    const partes = String(nome || "").split(".");
    if (partes.length < 2) {
        return "";
    }
    return partes.pop().toLowerCase();
}

function grupoTipo(nome) {
    const ext = extensao(nome);
    if (["png", "jpg", "jpeg", "gif", "webp", "svg", "bmp", "ico", "avif"].indexOf(ext) >= 0) return "imagem";
    if (["mp4", "webm", "ogv", "mov", "mkv", "m4v", "avi"].indexOf(ext) >= 0) return "vídeo";
    if (["mp3", "wav", "ogg", "oga", "m4a", "flac", "aac", "opus"].indexOf(ext) >= 0) return "áudio";
    if (ext === "pdf") return "PDF";
    if (["txt", "md", "csv", "log", "srt", "vtt"].indexOf(ext) >= 0) return "texto";
    if (["js", "mjs", "cjs", "ts", "jsx", "tsx", "py", "html", "htm", "css", "json", "xml", "yml", "yaml", "toml", "ini", "conf", "sh", "c", "h", "cpp", "java", "kt", "rs", "go", "rb", "php", "sql", "bat", "ps1"].indexOf(ext) >= 0) return "código";
    if (["zip", "rar", "7z", "gz", "tar", "bz2", "xz"].indexOf(ext) >= 0) return "arquivo";
    return "ficheiro";
}

function seloTexto(item) {
    if (item.tipo === "dir") {
        return "DIR";
    }
    const ext = extensao(item.nome);
    if (!ext) {
        return "ARQ";
    }
    return ext.slice(0, 4).toUpperCase();
}

function descrever(item) {
    if (item.tipo === "dir") {
        return "pasta";
    }
    return grupoTipo(item.nome) + " · " + formatarTamanho(item.tamanho);
}

function tipoPreview(nome) {
    const grupo = grupoTipo(nome);
    if (grupo === "imagem" || grupo === "vídeo" || grupo === "áudio" || grupo === "PDF" || grupo === "texto" || grupo === "código") {
        return grupo;
    }
    return null;
}

function formatarData(ms) {
    const d = new Date(ms);
    const dois = (n) => String(n).padStart(2, "0");
    return dois(d.getDate()) + "/" + dois(d.getMonth() + 1) + "/" + d.getFullYear() +
        " " + dois(d.getHours()) + ":" + dois(d.getMinutes());
}

// ---------------------------------------------------------------------------
// Utilitários de DOM
// ---------------------------------------------------------------------------

const app = document.getElementById("app");
const botaoMatriz = document.getElementById("botao-matriz");

function el(tag, classe, texto) {
    const elemento = document.createElement(tag);
    if (classe) {
        elemento.className = classe;
    }
    if (texto !== undefined && texto !== null) {
        elemento.textContent = String(texto);
    }
    return elemento;
}

function botao(texto, classe, aoClicar, atributos) {
    const b = el("button", classe, texto);
    b.type = "button";
    if (atributos) {
        for (const chave of Object.keys(atributos)) {
            b.dataset[chave] = atributos[chave];
        }
    }
    b.addEventListener("click", aoClicar);
    return b;
}

function link(texto, href, classe) {
    const a = el("a", classe, texto);
    a.href = href;
    a.target = "_blank";
    a.rel = "noopener";
    return a;
}

function mostrarAviso(texto, tipo) {
    estado.aviso = { texto, tipo: tipo || "ok" };
    render();
}

function cartaoAviso() {
    return el("div", "aviso " + (estado.aviso.tipo || "ok"), estado.aviso.texto);
}

// ---------------------------------------------------------------------------
// GitHub
// ---------------------------------------------------------------------------

function caminhoCompleto(partes) {
    return [PASTA].concat(partes || []).filter(Boolean).join("/");
}

function codificarCaminho(caminho) {
    return String(caminho).split("/").map(encodeURIComponent).join("/");
}

function cabecalhos() {
    const h = { "Accept": "application/vnd.github+json" };
    if (estado.token) {
        h["Authorization"] = "Bearer " + estado.token;
    }
    return h;
}

function urlCru(caminho) {
    return RAW + codificarCaminho(caminho);
}

function urlCdn(caminho) {
    return CDN + codificarCaminho(caminho);
}

function normalizarItem(item) {
    if (!item || !item.name) {
        return null;
    }
    if (item.type !== "file" && item.type !== "dir") {
        return null;
    }
    if (item.name === ".gitkeep") {
        return null;
    }
    return {
        nome: item.name,
        tipo: item.type,
        tamanho: Number(item.size) || 0,
        sha: item.sha || "",
        caminho: item.path || "",
        url: item.download_url || "",
    };
}

function ordenarItens(lista) {
    return lista.slice().sort(function (a, b) {
        if (a.tipo !== b.tipo) {
            return a.tipo === "dir" ? -1 : 1;
        }
        return String(a.nome).localeCompare(String(b.nome), "pt", { sensitivity: "base", numeric: true });
    });
}

async function listar(partes, forcar) {
    const caminho = caminhoCompleto(partes);

    if (!forcar) {
        const guardado = cacheListas.get(caminho);
        if (guardado && Date.now() - guardado.quando < TTL) {
            return guardado.itens;
        }
    }

    const url = API + "/" + codificarCaminho(caminho);
    let resposta;

    try {
        resposta = await fetch(url, { headers: cabecalhos() });
    } catch (erro) {
        return await listarPorCdn(partes);
    }

    if (resposta.ok) {
        const dados = await resposta.json();
        if (!Array.isArray(dados)) {
            throw new Error("O GitHub devolveu uma resposta inesperada.");
        }
        const itens = dados.map(normalizarItem).filter(Boolean);
        cacheListas.set(caminho, { quando: Date.now(), itens });
        return itens;
    }

    if (resposta.status === 404) {
        return [];
    }

    if (resposta.status === 401) {
        throw new Error("Token inválido ou expirado.");
    }

    if (resposta.status === 403 || resposta.status === 429) {
        // Limite de pedidos sem token: usar a listagem do CDN.
        return await listarPorCdn(partes);
    }

    throw new Error("O GitHub respondeu " + resposta.status + ".");
}

async function obterArvore(forcar) {
    if (!forcar && cacheArvore.ficheiros && Date.now() - cacheArvore.quando < TTL) {
        return cacheArvore.ficheiros;
    }

    const url = "https://data.jsdelivr.com/v1/packages/gh/" + REPO + "@" + RAMO + "?structure=flat";
    const resposta = await fetch(url);
    if (!resposta.ok) {
        throw new Error("A busca global está indisponível.");
    }
    const dados = await resposta.json();
    const ficheiros = (dados.files || [])
        .map(function (f) {
            return { caminho: String(f.name || "").replace(/^\//, ""), tamanho: Number(f.size) || 0 };
        })
        .filter(function (f) {
            return f.caminho.indexOf(PASTA + "/") === 0 && f.caminho.split("/").pop() !== ".gitkeep";
        });

    cacheArvore.ficheiros = ficheiros;
    cacheArvore.quando = Date.now();
    return ficheiros;
}

async function listarPorCdn(partes) {
    const ficheiros = await obterArvore();
    const base = caminhoCompleto(partes);
    const itens = new Map();

    for (const f of ficheiros) {
        if (f.caminho.indexOf(base + "/") !== 0) {
            continue;
        }
        const resto = f.caminho.slice(base.length + 1);
        if (!resto) {
            continue;
        }
        const pedacos = resto.split("/");
        if (pedacos.length === 1) {
            itens.set(f.caminho, {
                nome: pedacos[0],
                tipo: "file",
                tamanho: f.tamanho,
                sha: "",
                caminho: f.caminho,
                url: urlCdn(f.caminho),
            });
        } else if (pedacos[0] && !itens.has(base + "/" + pedacos[0])) {
            itens.set(base + "/" + pedacos[0], {
                nome: pedacos[0],
                tipo: "dir",
                tamanho: 0,
                sha: "",
                caminho: base + "/" + pedacos[0],
                url: "",
            });
        }
    }

    const lista = ordenarItens(Array.from(itens.values()));
    cacheListas.set(base, { quando: Date.now(), itens: lista });
    return lista;
}

// ---------------------------------------------------------------------------
// Carregamento e navegação
// ---------------------------------------------------------------------------

async function carregar(partes, forcar) {
    estado.caminho = (partes || []).slice();
    estado.carregando = true;
    estado.erro = null;
    estado.busca = "";
    estado.buscando = false;
    estado.resultadoBusca = null;
    estado.erroBusca = null;
    render();

    try {
        estado.itens = await listar(estado.caminho, forcar);
    } catch (erro) {
        estado.erro = erro && erro.message ? erro.message : String(erro);
        estado.itens = [];
    }

    estado.carregando = false;
    render();
}

function abrirPasta(nome) {
    carregar(estado.caminho.concat([nome]));
}

function irParaCaminho(partes) {
    carregar(partes);
}

function abrirItem(item) {
    if (item.tipo === "dir") {
        abrirPasta(item.nome);
        return;
    }
    if (tipoPreview(item.nome)) {
        abrirPreview(item);
    } else {
        baixar(item);
    }
}

// ---------------------------------------------------------------------------
// Renderização principal
// ---------------------------------------------------------------------------

function render() {
    document.querySelectorAll(".modal").forEach(function (n) { n.remove(); });
    app.textContent = "";

    if (estado.aviso) {
        app.appendChild(cartaoAviso());
    }

    app.appendChild(cartaoRepo());

    if (estado.vista === "config") {
        app.appendChild(cartaoConfig());
        if (estado.modal) {
            renderModal();
        }
        return;
    }

    app.appendChild(cartaoNavegacao());

    const areaBusca = el("div");
    areaBusca.id = "area-busca";
    app.appendChild(areaBusca);

    app.appendChild(cartaoLista());
    app.appendChild(cartaoFila());
    app.appendChild(cartaoSobre());

    if (estado.busca.trim()) {
        atualizarAreaBusca();
    }
    atualizarFila();

    if (estado.modal) {
        renderModal();
    }
}

function cartaoRepo() {
    const c = el("div", "cartao");

    const linha = el("div", "repo-linha");
    linha.appendChild(link(REPO, "https://github.com/" + REPO, "repo-nome"));
    let etiqueta;
    if (!estado.token) {
        etiqueta = el("span", "etiqueta", "só leitura");
    } else {
        etiqueta = estado.tokenTestado
            ? el("span", "etiqueta escrita", "envio ligado")
            : el("span", "etiqueta", "token guardado");
    }
    linha.appendChild(etiqueta);
    c.appendChild(linha);

    c.appendChild(el("p", "subtitulo",
        estado.token
            ? "Token guardado neste navegador. Pode enviar ficheiros, criar pastas e apagar."
            : "Qualquer pessoa pode ver e baixar. Para enviar directamente daqui precisa de um token (opcional)."
    ));

    const acoes = el("div", "linha-botoes");
    acoes.appendChild(botao("Atualizar", "secundario", function () {
        cacheListas.clear();
        cacheArvore.quando = 0;
        carregar(estado.caminho, true);
    }, { acao: "atualizar" }));
    acoes.appendChild(botao(estado.token ? "Configuração" : "Ligar envio", "secundario", function () {
        estado.aviso = null;
        estado.vista = "config";
        render();
    }, { acao: "config" }));
    c.appendChild(acoes);

    return c;
}

function cartaoNavegacao() {
    const c = el("div", "cartao");

    // Migalhas de pão
    const migalhas = el("div", "migalhas");
    migalhas.appendChild(botao("ficheiros", null, function () {
        irParaCaminho([]);
    }, { migalha: "0" }));

    estado.caminho.forEach(function (segmento, indice) {
        migalhas.appendChild(el("span", "sep", "/"));
        if (indice === estado.caminho.length - 1) {
            migalhas.appendChild(el("span", "actual", segmento));
        } else {
            migalhas.appendChild(botao(segmento, null, function () {
                irParaCaminho(estado.caminho.slice(0, indice + 1));
            }, { migalha: String(indice + 1) }));
        }
    });
    c.appendChild(migalhas);

    // Busca
    const busca = el("input", "campo-busca");
    busca.id = "campo-busca";
    busca.type = "search";
    busca.placeholder = "Buscar em todos os ficheiros…";
    busca.value = estado.busca;
    busca.autocomplete = "off";
    busca.addEventListener("input", function () {
        aoDigitarBusca(busca.value);
    });
    c.appendChild(busca);

    // Enviar
    const acoes = el("div", "acoes-topo");
    acoes.appendChild(botao("Enviar ficheiros", null, escolherFicheiros, { acao: "enviar" }));
    acoes.appendChild(botao("Enviar pasta", "secundario", escolherPasta, { acao: "enviar-pasta" }));
    c.appendChild(acoes);

    const acoes2 = el("div", "acoes-topo");
    if (estado.token) {
        acoes2.appendChild(botao("Nova pasta", "secundario", pedirNovaPasta, { acao: "nova-pasta" }));
        acoes2.appendChild(botao("Abrir no GitHub", "secundario", abrirGithub, { acao: "github" }));
    } else {
        acoes2.appendChild(botao("Abrir upload no GitHub", "secundario", abrirUploadWeb, { acao: "upload-github" }));
    }
    c.appendChild(acoes2);

    if (!estado.token) {
        c.appendChild(el("p", "subtitulo",
            "Sem token, o envio abre a página de upload do GitHub. Para enviar nesta página, use «Ligar envio»."
        ));
    }

    // Inputs escondidos
    const entradaFicheiros = el("input", "oculto");
    entradaFicheiros.type = "file";
    entradaFicheiros.multiple = true;
    entradaFicheiros.id = "entrada-ficheiros";
    entradaFicheiros.addEventListener("change", function (evento) {
        const lista = evento.target.files;
        evento.target.value = "";
        enviarFicheiros(lista);
    });
    c.appendChild(entradaFicheiros);

    const entradaPasta = el("input", "oculto");
    entradaPasta.type = "file";
    entradaPasta.multiple = true;
    entradaPasta.id = "entrada-pasta";
    entradaPasta.setAttribute("webkitdirectory", "");
    entradaPasta.setAttribute("directory", "");
    entradaPasta.addEventListener("change", function (evento) {
        const lista = evento.target.files;
        evento.target.value = "";
        enviarFicheiros(lista);
    });
    c.appendChild(entradaPasta);

    return c;
}

function cartaoLista() {
    const c = el("div", "cartao");
    const titulo = estado.caminho.length ? estado.caminho[estado.caminho.length - 1] : PASTA;
    c.appendChild(el("h2", null, "Conteúdo · " + titulo));

    if (estado.carregando) {
        c.appendChild(el("div", "vazio", "A carregar…"));
        return c;
    }

    if (estado.erro) {
        c.appendChild(el("div", "vazio", "Erro: " + estado.erro));
        const recarregar = botao("Tentar novamente", "secundario", function () {
            carregar(estado.caminho, true);
        }, { acao: "recarregar" });
        c.appendChild(recarregar);
        return c;
    }

    if (!estado.itens.length) {
        c.appendChild(el("div", "vazio",
            estado.caminho.length
                ? "Esta pasta está vazia."
                : "Ainda não há ficheiros. Envie o primeiro!"
        ));
        return c;
    }

    const lista = el("ul", "ficheiros");
    const itens = ordenarItens(estado.itens);
    for (const item of itens) {
        lista.appendChild(linhaItem(item));
    }
    c.appendChild(lista);
    c.appendChild(el("p", "contagem-lista", itens.length + " item(ns) nesta pasta."));
    return c;
}

function linhaItem(item) {
    const li = el("li");
    li.dataset.nome = item.nome;

    li.appendChild(el("div", "selo" + (item.tipo === "dir" ? " pasta" : ""), seloTexto(item)));

    const dados = el("div", "dados");
    dados.appendChild(botao(item.nome, "nome-ficheiro", function () {
        abrirItem(item);
    }, { ficheiro: item.nome }));
    dados.appendChild(el("div", "meta", descrever(item)));
    li.appendChild(dados);

    const acoes = el("div", "acoes-ficheiro");

    if (item.tipo === "dir") {
        acoes.appendChild(botao("Abrir", "mini", function () {
            abrirItem(item);
        }, { acao: "abrir" }));
    } else {
        if (tipoPreview(item.nome)) {
            acoes.appendChild(botao("Ver", "mini", function () {
                abrirPreview(item);
            }, { acao: "ver" }));
        }
        acoes.appendChild(botao("Baixar", "mini", function () {
            baixar(item);
        }, { acao: "baixar" }));
        acoes.appendChild(botao("Link", "mini", function () {
            copiarLink(item);
        }, { acao: "link" }));
        if (estado.token) {
            acoes.appendChild(botao("Apagar", "mini perigo", function () {
                apagar(item);
            }, { acao: "apagar" }));
        }
    }

    li.appendChild(acoes);
    return li;
}

function cartaoFila() {
    const c = el("div", "cartao oculto");
    c.id = "cartao-fila";
    c.appendChild(el("h2", null, "Envio"));
    const area = el("div", "fila");
    area.id = "area-fila";
    c.appendChild(area);
    return c;
}

function atualizarFila() {
    const cartao = document.getElementById("cartao-fila");
    const area = document.getElementById("area-fila");
    if (!cartao || !area) {
        return;
    }
    cartao.classList.toggle("oculto", estado.fila.length === 0);
    area.textContent = "";

    for (const item of estado.fila) {
        const linha = el("div", "item");
        linha.appendChild(el("span", null, item.nome));
        const classe = "estado" + (item.ok === true ? " ok" : item.ok === false ? " erro" : "");
        linha.appendChild(el("span", classe, item.estado));
        area.appendChild(linha);
    }
}

function cartaoSobre() {
    const c = el("div", "cartao");
    c.appendChild(el("h2", null, "Sobre"));
    const info = el("ul", "lista-info");
    const linhas = [
        "Tudo o que enviar fica público neste repositório do GitHub.",
        "Qualquer pessoa com o link pode ver e baixar, sem conta.",
        "Limite de 20 MB por ficheiro no envio pela página.",
        "Pastas são criadas ao enviar ficheiros ou com «Nova pasta».",
        "Os ficheiros ficam guardados de forma permanente no GitHub.",
    ];
    for (const texto of linhas) {
        info.appendChild(el("li", null, texto));
    }
    c.appendChild(info);
    return c;
}

// ---------------------------------------------------------------------------
// Busca
// ---------------------------------------------------------------------------

function aoDigitarBusca(valor) {
    estado.busca = valor;

    if (!valor.trim()) {
        estado.buscando = false;
        estado.resultadoBusca = null;
        estado.erroBusca = null;
        clearTimeout(temporizadorBusca);
        atualizarAreaBusca();
        return;
    }

    estado.buscando = true;
    estado.erroBusca = null;
    atualizarAreaBusca();

    clearTimeout(temporizadorBusca);
    temporizadorBusca = setTimeout(function () {
        executarBusca(valor.trim());
    }, 300);
}

async function executarBusca(termo) {
    const alvo = termo.toLowerCase();

    try {
        const ficheiros = await obterArvore();
        if (estado.busca.trim() !== termo) {
            return;
        }
        estado.resultadoBusca = ficheiros
            .filter(function (f) { return f.caminho.toLowerCase().indexOf(alvo) >= 0; })
            .slice(0, 300);
    } catch (erro) {
        const locais = estado.itens
            .filter(function (i) { return i.nome.toLowerCase().indexOf(alvo) >= 0; })
            .map(function (i) {
                return { caminho: i.caminho, tamanho: i.tamanho, tipo: i.tipo, sha: i.sha };
            });
        estado.resultadoBusca = locais;
        estado.erroBusca = "Busca global indisponível; a mostrar apenas a pasta actual.";
    }

    estado.buscando = false;
    atualizarAreaBusca();
}

function atualizarAreaBusca() {
    const area = document.getElementById("area-busca");
    if (!area) {
        return;
    }
    area.textContent = "";

    const termo = estado.busca.trim();
    if (!termo) {
        return;
    }

    const c = el("div", "cartao");
    c.appendChild(el("h2", null, "Busca · " + termo));

    if (estado.buscando) {
        c.appendChild(el("div", "vazio", "A procurar…"));
        area.appendChild(c);
        return;
    }

    if (estado.erroBusca) {
        c.appendChild(el("p", "subtitulo", estado.erroBusca));
    }

    const resultados = estado.resultadoBusca || [];

    if (!resultados.length) {
        c.appendChild(el("div", "vazio", "Nenhum ficheiro encontrado para «" + termo + "»."));
        area.appendChild(c);
        return;
    }

    const lista = el("ul", "ficheiros");
    for (const resultado of resultados) {
        lista.appendChild(linhaResultado(resultado));
    }
    c.appendChild(lista);
    c.appendChild(el("p", "contagem-lista",
        resultados.length + (resultados.length >= 300 ? "+" : "") + " resultado(s)."
    ));
    area.appendChild(c);
}

function linhaResultado(resultado) {
    const pedacos = String(resultado.caminho).split("/");
    const nome = pedacos[pedacos.length - 1];
    const item = {
        nome: nome,
        tipo: resultado.tipo || "file",
        tamanho: resultado.tamanho || 0,
        sha: resultado.sha || "",
        caminho: resultado.caminho,
    };

    const li = linhaItem(item);
    const dados = li.querySelector(".dados");
    if (dados) {
        dados.appendChild(el("div", "meta", pedacos.slice(0, -1).join("/")));
    }

    const acoes = li.querySelector(".acoes-ficheiro");
    if (acoes) {
        acoes.appendChild(botao("Pasta", "mini", function () {
            irParaCaminho(pedacos.slice(1, -1));
        }, { acao: "pasta" }));
    }
    return li;
}

// ---------------------------------------------------------------------------
// Download e pré-visualização
// ---------------------------------------------------------------------------

async function copiarLink(item) {
    const url = urlCru(item.caminho);

    try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
            await navigator.clipboard.writeText(url);
            mostrarAviso("Link copiado: " + url);
        } else {
            window.prompt("Copie o link do ficheiro:", url);
        }
    } catch (erro) {
        window.prompt("Copie o link do ficheiro:", url);
    }
}

async function baixar(item) {
    const url = urlCru(item.caminho);
    estado.aviso = null;

    try {
        const resposta = await fetch(url);
        if (!resposta.ok) {
            throw new Error("sem resposta");
        }
        const blob = await resposta.blob();
        const endereco = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = endereco;
        a.download = item.nome;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(function () { URL.revokeObjectURL(endereco); }, 2000);
        mostrarAviso("Download iniciado: " + item.nome);
    } catch (erro) {
        // Se não for possível descarregar em memória, abre o ficheiro original.
        window.open(url, "_blank", "noopener");
    }
}

function abrirPreview(item) {
    estado.modal = item;
    renderModal();
}

function fecharModal() {
    estado.modal = null;
    document.querySelectorAll(".modal").forEach(function (n) { n.remove(); });
}

function renderModal() {
    document.querySelectorAll(".modal").forEach(function (n) { n.remove(); });
    const item = estado.modal;
    if (!item) {
        return;
    }

    const modal = el("div", "modal");
    modal.dataset.modal = "1";

    const tipo = tipoPreview(item.nome);
    const url = urlCru(item.caminho);
    let caixa;

    if (tipo === "imagem") {
        caixa = el("img");
        caixa.src = url;
        caixa.alt = item.nome;
    } else if (tipo === "vídeo") {
        caixa = el("video");
        caixa.src = url;
        caixa.controls = true;
        caixa.autoplay = true;
        caixa.setAttribute("playsinline", "");
    } else if (tipo === "áudio") {
        caixa = el("audio");
        caixa.src = url;
        caixa.controls = true;
        caixa.autoplay = true;
    } else if (tipo === "PDF") {
        caixa = el("iframe", "pdf");
        caixa.src = url;
    } else {
        caixa = el("pre", null, "A carregar…");
        carregarTexto(item, caixa);
    }

    modal.appendChild(caixa);
    modal.appendChild(el("div", "legenda", item.nome + " · " + descrever(item)));

    const acoes = el("div", "linha-botoes");
    acoes.appendChild(botao("Baixar", null, function () { baixar(item); }, { acao: "modal-baixar" }));
    acoes.appendChild(botao("Fechar", "secundario", fecharModal, { acao: "fechar-modal" }));
    modal.appendChild(acoes);

    modal.addEventListener("click", function (evento) {
        if (evento.target === modal) {
            fecharModal();
        }
    });

    document.body.appendChild(modal);
}

async function carregarTexto(item, alvo) {
    try {
        const resposta = await fetch(urlCru(item.caminho));
        if (!resposta.ok) {
            throw new Error("sem resposta");
        }
        const texto = await resposta.text();
        alvo.textContent = texto.length > 200000
            ? texto.slice(0, 200000) + "\n\n[mostrado apenas o início do ficheiro]"
            : texto;
    } catch (erro) {
        alvo.textContent = "Não consegui mostrar este ficheiro. Use «Baixar».";
    }
}

// ---------------------------------------------------------------------------
// Envio
// ---------------------------------------------------------------------------

function escolherFicheiros() {
    if (!estado.token) {
        abrirUploadWeb();
        return;
    }
    const entrada = document.getElementById("entrada-ficheiros");
    if (entrada) {
        entrada.click();
    }
}

function escolherPasta() {
    if (!estado.token) {
        abrirUploadWeb();
        return;
    }
    const entrada = document.getElementById("entrada-pasta");
    if (entrada) {
        entrada.click();
    }
}

function limparSegmento(segmento) {
    return String(segmento || "")
        .replace(/[\u0000-\u001f]/g, "")
        .replace(/^\.+$/, "")
        .trim();
}

function ficheiroBase64(ficheiro) {
    return new Promise(function (resolver, rejeitar) {
        const leitor = new FileReader();
        leitor.onload = function () {
            const resultado = String(leitor.result || "");
            const virgula = resultado.indexOf(",");
            resolver(virgula >= 0 ? resultado.slice(virgula + 1) : resultado);
        };
        leitor.onerror = function () {
            rejeitar(new Error("Não consegui ler o ficheiro."));
        };
        leitor.readAsDataURL(ficheiro);
    });
}

async function enviarUm(ficheiro, caminho, conteudo) {
    const base64 = conteudo !== undefined ? conteudo : await ficheiroBase64(ficheiro);
    const url = API + "/" + codificarCaminho(caminho);

    // Ver se o ficheiro já existe (para o substituir em vez de falhar).
    let sha = null;
    const existente = await fetch(url, { headers: cabecalhos() });
    if (existente.ok) {
        const dados = await existente.json();
        if (dados && dados.sha) {
            sha = dados.sha;
        }
    } else if (existente.status !== 404) {
        throw new Error("Não consegui verificar o ficheiro (" + existente.status + ").");
    }

    const corpo = {
        message: (sha ? "Substituir " : "Enviar ") + caminho.split("/").pop(),
        content: base64,
        branch: RAMO,
    };
    if (sha) {
        corpo.sha = sha;
    }

    const resposta = await fetch(url, {
        method: "PUT",
        headers: Object.assign({ "Content-Type": "application/json" }, cabecalhos()),
        body: JSON.stringify(corpo),
    });

    if (!resposta.ok) {
        let detalhe = null;
        try {
            detalhe = await resposta.json();
        } catch (erro) {
            detalhe = null;
        }
        if (resposta.status === 401) {
            throw new Error("token inválido");
        }
        if (resposta.status === 403) {
            throw new Error("sem permissão (Contents: read/write)");
        }
        if (resposta.status === 422) {
            throw new Error("nome inválido ou ficheiro grande demais");
        }
        throw new Error((detalhe && detalhe.message) || ("GitHub: " + resposta.status));
    }
}

async function enviarFicheiros(lista) {
    const ficheiros = Array.from(lista || []);
    if (!ficheiros.length) {
        return;
    }

    if (!estado.token) {
        abrirUploadWeb();
        return;
    }

    estado.aviso = null;
    estado.fila = ficheiros.map(function (ficheiro) {
        return { nome: ficheiro.name, estado: "à espera", ok: null };
    });
    atualizarFila();

    let enviados = 0;
    let falhados = 0;

    for (let i = 0; i < ficheiros.length; i++) {
        const ficheiro = ficheiros[i];
        const itemFila = estado.fila[i];
        const relativo = ficheiro.webkitRelativePath || ficheiro.name;
        const pedacos = relativo.split("/").map(limparSegmento).filter(Boolean);

        if (!pedacos.length) {
            itemFila.estado = "nome inválido";
            itemFila.ok = false;
            falhados++;
            atualizarFila();
            continue;
        }

        const caminho = caminhoCompleto(estado.caminho.concat(pedacos));
        itemFila.nome = pedacos.join("/");

        if (ficheiro.size > LIMITE) {
            itemFila.estado = "demasiado grande (máx. 20 MB)";
            itemFila.ok = false;
            falhados++;
            atualizarFila();
            continue;
        }

        itemFila.estado = "a enviar…";
        atualizarFila();

        try {
            await enviarUm(ficheiro, caminho);
            itemFila.estado = "enviado";
            itemFila.ok = true;
            enviados++;
        } catch (erro) {
            itemFila.estado = erro && erro.message ? erro.message : "erro";
            itemFila.ok = false;
            falhados++;
        }
        atualizarFila();
    }

    cacheListas.clear();
    cacheArvore.quando = 0;

    if (falhados === 0) {
        estado.aviso = { texto: enviados + " ficheiro(s) enviado(s).", tipo: "ok" };
    } else {
        estado.aviso = {
            texto: enviados + " enviado(s), " + falhados + " com erro. Veja a lista de envio.",
            tipo: "erro",
        };
    }

    await carregar(estado.caminho, true);
}

// ---------------------------------------------------------------------------
// Pastas, apagar e links do GitHub
// ---------------------------------------------------------------------------

function pedirNovaPasta() {
    if (!estado.token) {
        estado.vista = "config";
        render();
        return;
    }
    const nome = window.prompt("Nome da nova pasta:");
    if (nome && nome.trim()) {
        criarPasta(nome.trim());
    }
}

async function criarPasta(nome) {
    const limpo = limparSegmento(nome);
    if (!limpo || limpo.indexOf("/") >= 0) {
        mostrarAviso("Nome de pasta inválido.", "erro");
        return;
    }

    const caminho = caminhoCompleto(estado.caminho.concat([limpo, ".gitkeep"]));

    try {
        await enviarUm({ name: ".gitkeep", size: 0 }, caminho, "");
        cacheListas.clear();
        cacheArvore.quando = 0;
        estado.aviso = { texto: "Pasta «" + limpo + "» criada.", tipo: "ok" };
        await carregar(estado.caminho, true);
    } catch (erro) {
        mostrarAviso("Não consegui criar a pasta: " + (erro.message || "erro") + ".", "erro");
    }
}

async function apagar(item) {
    if (!estado.token) {
        return;
    }

    if (!window.confirm("Apagar «" + item.nome + "»? Esta acção é permanente.")) {
        return;
    }

    try {
        let sha = item.sha;
        const url = API + "/" + codificarCaminho(item.caminho);

        if (!sha) {
            const resposta = await fetch(url, { headers: cabecalhos() });
            if (!resposta.ok) {
                throw new Error("não encontrei o ficheiro");
            }
            const dados = await resposta.json();
            sha = dados.sha;
        }

        const resposta = await fetch(url, {
            method: "DELETE",
            headers: Object.assign({ "Content-Type": "application/json" }, cabecalhos()),
            body: JSON.stringify({
                message: "Apagar " + item.nome,
                sha: sha,
                branch: RAMO,
            }),
        });

        if (!resposta.ok) {
            throw new Error(resposta.status === 401 ? "token inválido" : "GitHub: " + resposta.status);
        }

        cacheListas.clear();
        cacheArvore.quando = 0;
        estado.aviso = { texto: "«" + item.nome + "» apagado.", tipo: "ok" };
        await carregar(estado.caminho, true);
    } catch (erro) {
        mostrarAviso("Não consegui apagar: " + (erro.message || "erro") + ".", "erro");
    }
}

function abrirUploadWeb() {
    const sub = estado.caminho.map(encodeURIComponent).join("/");
    window.open(UPLOAD_WEB + (sub ? "/" + sub : ""), "_blank", "noopener");
    mostrarAviso("Abri o upload do GitHub. Para enviar nesta página, ligue o envio com um token.");
}

function abrirGithub() {
    const sub = estado.caminho.map(encodeURIComponent).join("/");
    window.open("https://github.com/" + REPO + "/tree/" + RAMO + "/" + PASTA + (sub ? "/" + sub : ""), "_blank", "noopener");
}

// ---------------------------------------------------------------------------
// Configuração do token
// ---------------------------------------------------------------------------

function cartaoConfig() {
    const c = el("div", "cartao");
    c.appendChild(el("h2", null, "Envio · token do GitHub"));

    c.appendChild(el("p", "subtitulo",
        "O token fica guardado apenas neste navegador (localStorage) e só é enviado ao GitHub. " +
        "Nunca aparece para outras pessoas. Sem token, a página continua a funcionar só para ver e baixar."
    ));

    if (estado.token) {
        c.appendChild(el("p", "subtitulo", "Estado: existe um token guardado neste navegador."));
    }

    const label = el("label", null, estado.token ? "Substituir token" : "Colar token");
    label.setAttribute("for", "campo-token");
    c.appendChild(label);

    const campo = el("input");
    campo.id = "campo-token";
    campo.type = "password";
    campo.placeholder = "github_pat_…";
    campo.autocomplete = "off";
    c.appendChild(campo);

    const acoes = el("div", "linha-botoes");
    acoes.appendChild(botao("Guardar e testar", null, function () {
        guardarToken(campo.value);
    }, { acao: "guardar-token" }));
    acoes.appendChild(botao("Voltar", "secundario", function () {
        estado.aviso = null;
        estado.vista = "ficheiros";
        render();
    }, { acao: "voltar-config" }));
    c.appendChild(acoes);

    if (estado.token) {
        const acoes2 = el("div", "linha-botoes");
        acoes2.appendChild(botao("Remover token", "perigo", removerToken, { acao: "remover-token" }));
        c.appendChild(acoes2);
    }

    c.appendChild(el("p", "subtitulo", "Como obter um token (uma vez só):"));
    const passos = el("ol", "passos");
    const instrucoes = [
        "Abra GitHub → Settings → Developer settings → Personal access tokens → Fine-grained tokens.",
        "Em Repository access escolha «Only select repositories» e seleccione KGF-PULO.",
        "Em Permissions → Repository permissions → Contents escolha «Read and write».",
        "Gere o token, copie e cole aqui em cima. Não partilhe o token com ninguém.",
    ];
    for (const texto of instrucoes) {
        passos.appendChild(el("li", null, texto));
    }
    c.appendChild(passos);

    const linkToken = link("Criar token no GitHub", "https://github.com/settings/personal-access-tokens/new", "mini");
    c.appendChild(linkToken);

    return c;
}

async function guardarToken(valor) {
    const token = String(valor || "").trim();

    if (!token) {
        mostrarAviso("Cole o token antes de guardar.", "erro");
        return;
    }

    estado.token = token;
    gravarLocal(CHAVE_TOKEN, token);
    cacheListas.clear();
    cacheArvore.quando = 0;
    estado.aviso = { texto: "A testar o token…", tipo: "ok" };
    render();

    try {
        const resposta = await fetch("https://api.github.com/repos/" + REPO, { headers: cabecalhos() });

        if (resposta.ok) {
            estado.tokenTestado = true;
            estado.vista = "ficheiros";
            estado.aviso = { texto: "Token válido. Envio ligado.", tipo: "ok" };
            render();
            await carregar(estado.caminho, true);
            return;
        }

        if (resposta.status === 401) {
            throw new Error("Token inválido ou expirado.");
        }
        throw new Error("O token não tem acesso ao repositório (" + resposta.status + ").");
    } catch (erro) {
        estado.tokenTestado = false;
        estado.aviso = {
            texto: (erro && erro.message ? erro.message : "Falha ao testar o token.") +
                " O token ficou guardado; pode removê-lo abaixo.",
            tipo: "erro",
        };
        render();
    }
}

async function verificarToken() {
    if (!estado.token) {
        estado.tokenTestado = false;
        return;
    }

    try {
        const resposta = await fetch("https://api.github.com/repos/" + REPO, { headers: cabecalhos() });
        estado.tokenTestado = resposta.ok;
    } catch (erro) {
        estado.tokenTestado = false;
    }

    render();
}

function removerToken() {
    if (!window.confirm("Remover o token guardado neste navegador?")) {
        return;
    }

    estado.token = "";
    estado.tokenTestado = false;
    apagarLocal(CHAVE_TOKEN);
    cacheListas.clear();
    cacheArvore.quando = 0;
    estado.vista = "ficheiros";
    estado.aviso = { texto: "Token removido. Envio desligado.", tipo: "ok" };
    carregar(estado.caminho, true);
}

// ---------------------------------------------------------------------------
// Fundo matrix
// ---------------------------------------------------------------------------

const canvasMatriz = document.getElementById("fundo-matriz");
const ctxMatriz = canvasMatriz && canvasMatriz.getContext ? canvasMatriz.getContext("2d") : null;
const GLIFOS = "アイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホ0123456789";

let colunasMatriz = [];
let animacaoMatriz = null;
let ultimoPasso = 0;
let matrizAtiva = false;
let medidas = { largura: 0, altura: 0, passo: 16 };

function matrizPreferida() {
    const guardado = lerLocal(CHAVE_MATRIZ);
    if (guardado === "0") return false;
    if (guardado === "1") return true;

    const reduzir = window.matchMedia
        ? window.matchMedia("(prefers-reduced-motion: reduce)")
        : null;
    return !(reduzir && reduzir.matches);
}

function novoGlifo() {
    return GLIFOS[Math.floor(Math.random() * GLIFOS.length)];
}

function criarColuna(x, abaixo) {
    return {
        x: x,
        y: abaixo ? -Math.random() * 240 : Math.random() * (medidas.altura || 800),
        comprimento: 50 + Math.random() * 140,
        velocidade: 1.1 + Math.random() * 3.0,
        glifo: novoGlifo(),
    };
}

function prepararMatriz() {
    const largura = window.innerWidth;
    const altura = window.innerHeight;
    const densidade = Math.min(window.devicePixelRatio || 1, 2);

    canvasMatriz.width = Math.floor(largura * densidade);
    canvasMatriz.height = Math.floor(altura * densidade);
    canvasMatriz.style.width = largura + "px";
    canvasMatriz.style.height = altura + "px";

    ctxMatriz.setTransform(densidade, 0, 0, densidade, 0, 0);

    const passo = largura < 480 ? 15 : 18;
    const total = Math.ceil(largura / passo);

    medidas = { largura: largura, altura: altura, passo: passo };
    colunasMatriz = Array.from({ length: total }, function (_, indice) {
        return criarColuna(indice * passo + passo / 2, false);
    });

    ctxMatriz.fillStyle = "#050506";
    ctxMatriz.fillRect(0, 0, largura, altura);
}

function desenharMatriz(agora) {
    if (!matrizAtiva) {
        return;
    }

    animacaoMatriz = window.requestAnimationFrame(desenharMatriz);

    if (agora - ultimoPasso < 50) {
        return;
    }

    ultimoPasso = agora;

    const largura = medidas.largura;
    const altura = medidas.altura;
    const passo = medidas.passo;

    ctxMatriz.fillStyle = "rgba(5, 5, 6, 0.16)";
    ctxMatriz.fillRect(0, 0, largura, altura);

    ctxMatriz.lineCap = "round";
    ctxMatriz.textAlign = "center";
    ctxMatriz.textBaseline = "middle";
    ctxMatriz.font = passo + "px monospace";

    for (const coluna of colunasMatriz) {
        const inicio = coluna.y - coluna.comprimento;

        const gradiente = ctxMatriz.createLinearGradient(0, inicio, 0, coluna.y);
        gradiente.addColorStop(0, "rgba(255, 43, 43, 0)");
        gradiente.addColorStop(0.7, "rgba(255, 43, 43, 0.30)");
        gradiente.addColorStop(1, "rgba(255, 43, 43, 0.85)");

        ctxMatriz.strokeStyle = gradiente;
        ctxMatriz.lineWidth = Math.max(1.5, passo * 0.20);
        ctxMatriz.beginPath();
        ctxMatriz.moveTo(coluna.x, inicio);
        ctxMatriz.lineTo(coluna.x, coluna.y);
        ctxMatriz.stroke();

        ctxMatriz.fillStyle = "#ffd9d9";
        ctxMatriz.fillText(coluna.glifo, coluna.x, coluna.y);

        coluna.y += coluna.velocidade;

        if (inicio > altura + 40) {
            const nova = criarColuna(coluna.x, true);
            coluna.y = nova.y;
            coluna.comprimento = nova.comprimento;
            coluna.velocidade = nova.velocidade;
            coluna.glifo = novoGlifo();
        }
    }
}

function ligarMatriz() {
    if (!ctxMatriz) return;

    prepararMatriz();
    matrizAtiva = true;
    ultimoPasso = 0;
    animacaoMatriz = window.requestAnimationFrame(desenharMatriz);

    botaoMatriz.setAttribute("aria-pressed", "true");
    botaoMatriz.textContent = "MATRIX";
}

function desligarMatriz() {
    matrizAtiva = false;

    if (animacaoMatriz) {
        window.cancelAnimationFrame(animacaoMatriz);
        animacaoMatriz = null;
    }

    if (ctxMatriz) {
        ctxMatriz.clearRect(0, 0, medidas.largura, medidas.altura);
    }

    botaoMatriz.setAttribute("aria-pressed", "false");
    botaoMatriz.textContent = "MATRIX OFF";
}

if (ctxMatriz && botaoMatriz) {
    if (matrizPreferida()) {
        ligarMatriz();
    } else {
        desligarMatriz();
    }

    botaoMatriz.addEventListener("click", function () {
        if (matrizAtiva) {
            desligarMatriz();
            gravarLocal(CHAVE_MATRIZ, "0");
        } else {
            ligarMatriz();
            gravarLocal(CHAVE_MATRIZ, "1");
        }
    });

    let redimensionar = null;
    window.addEventListener("resize", function () {
        clearTimeout(redimensionar);
        redimensionar = setTimeout(function () {
            if (matrizAtiva) prepararMatriz();
        }, 250);
    });

    document.addEventListener("visibilitychange", function () {
        if (document.hidden) {
            if (animacaoMatriz) {
                window.cancelAnimationFrame(animacaoMatriz);
                animacaoMatriz = null;
            }
        } else if (matrizAtiva) {
            ultimoPasso = 0;
            animacaoMatriz = window.requestAnimationFrame(desenharMatriz);
        }
    });
}

// ---------------------------------------------------------------------------
// Efeito de toque
// ---------------------------------------------------------------------------

function criarOnda(evento) {
    const alvo = evento.target;
    if (!alvo || typeof alvo.closest !== "function") return;

    const alvoBotao = alvo.closest("button");
    if (!alvoBotao || alvoBotao.disabled) return;

    const caixa = alvoBotao.getBoundingClientRect
        ? alvoBotao.getBoundingClientRect()
        : { left: 0, top: 0, width: 0, height: 0 };

    const x = (typeof evento.clientX === "number" ? evento.clientX : caixa.left + caixa.width / 2) - caixa.left;
    const y = (typeof evento.clientY === "number" ? evento.clientY : caixa.top + caixa.height / 2) - caixa.top;
    const tamanho = Math.max(caixa.width, caixa.height, 44) * 2.4;

    const onda = document.createElement("span");
    onda.className = "ripple";
    onda.style.width = tamanho + "px";
    onda.style.height = tamanho + "px";
    onda.style.left = x + "px";
    onda.style.top = y + "px";

    alvoBotao.appendChild(onda);

    const remover = function () {
        if (onda.parentNode) onda.parentNode.removeChild(onda);
    };

    onda.addEventListener("animationend", remover, { once: true });
    setTimeout(remover, 700);
}

document.addEventListener("click", criarOnda);

document.addEventListener("keydown", function (evento) {
    if (evento.key === "Escape" && estado.modal) {
        fecharModal();
    }
});

// ---------------------------------------------------------------------------
// Arranque
// ---------------------------------------------------------------------------

if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./sw.js").catch(function () {});
}

carregar([]);

if (estado.token) {
    verificarToken();
}
