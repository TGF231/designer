// Designer: editor visual da página inicial de megstation.com.
//
// Não guarda nada próprio. Os cartões e as regras de layout vêm do site (hub.mjs, o mesmo
// módulo que o build usa, então a prévia é fiel), e o resultado é gravado como layout.json
// no repositório do site via API do GitHub. A Action do site reconstrói a página em seguida.
//
// Acesso: a página em si é pública, como a do MegCentral; quem manda é o token. Sem um token
// com permissão de escrita no repositório do site, nada é carregado nem salvo.

const DEV = ["localhost", "127.0.0.1"].includes(location.hostname);
const params = new URLSearchParams(location.search);
// Só em localhost dá para apontar para outro site/API (testes). Em produção são fixos.
const SITE = (DEV && params.get("site")) || "https://megstation.com";
const API = (DEV && params.get("api")) || "https://api.github.com";
const REPO = "TGF231/TGF231.github.io";
const CHAVE = "designer";
const LIMITE_IMAGEM = 1.5 * 1024 * 1024;

const $ = (id) => document.getElementById(id);

// ---------------------------------------------------------------- carga do site
const css = document.createElement("link");
css.rel = "stylesheet";
css.href = `${SITE}/assets/css/site.css`;
document.head.insertBefore(css, document.querySelector('link[href="designer.css"]'));
const cssPronto = new Promise((ok) => { css.onload = css.onerror = ok; });

let hub;
let hubJson;
try {
  [hub, hubJson] = await Promise.all([
    import(`${SITE}/assets/js/hub.mjs`),
    fetch(`${SITE}/data/hub.json`, { cache: "no-store" }).then((r) => {
      if (!r.ok) throw new Error(`hub.json: HTTP ${r.status}`);
      return r.json();
    }),
    cssPronto
  ]);
} catch (err) {
  document.body.classList.remove("dz-carregando");
  $("estado").textContent = `Não foi possível carregar o site (${err.message}).`;
  $("estado").classList.add("dz-erro-msg");
  throw err;
}
document.body.classList.remove("dz-carregando");

// ---------------------------------------------------------------- estado
let itens = [];
let cabecalho = { nome: "", papel: "" };
let acento = null;
let sha = null;
let selId = null;
let sujo = false;
let token = localStorage.getItem(CHAVE) || sessionStorage.getItem(CHAVE) || "";

const grade = $("grade");
const base64Texto = (s) => {
  let bin = "";
  for (const b of new TextEncoder().encode(s)) bin += String.fromCharCode(b);
  return btoa(bin);
};
const textoBase64 = (b64) => new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\s/g, "")), (c) => c.charCodeAt(0)));

function dizer(msg, { erro = false, link } = {}) {
  const el = $("estado");
  el.textContent = msg;
  el.classList.toggle("dz-erro-msg", erro);
  if (link) {
    const a = document.createElement("a");
    a.href = link.href;
    a.target = "_blank";
    a.rel = "noopener";
    a.textContent = link.texto;
    el.append(" ", a);
  }
}

function marcarSujo(v = true) {
  sujo = v;
  $("sujo").hidden = !v;
  $("b-salvar").disabled = !v;
  $("b-descartar").disabled = !v;
}
addEventListener("beforeunload", (e) => {
  if (sujo) {
    e.preventDefault();
    e.returnValue = "";
  }
});

// ---------------------------------------------------------------- acesso
async function gh(caminho, init = {}) {
  const r = await fetch(API + caminho, {
    ...init,
    headers: {
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      Authorization: `Bearer ${token}`,
      ...(init.body ? { "Content-Type": "application/json" } : {})
    }
  });
  if (r.status === 401) {
    sair();
    throw new Error("sessao");
  }
  return r;
}

function sair() {
  localStorage.removeItem(CHAVE);
  sessionStorage.removeItem(CHAVE);
  token = "";
}

function entrar() {
  const dlg = $("entrar");
  const form = $("form-entrar");
  dlg.addEventListener("cancel", (e) => e.preventDefault()); // sem token não há como fechar
  if (!dlg.open) dlg.showModal();
  $("f-token").focus();
  return new Promise((pronto) => {
    form.onsubmit = async (e) => {
      e.preventDefault();
      const erro = $("erro-entrar");
      erro.textContent = "";
      const t = $("f-token").value.trim();
      $("b-entrar").disabled = true;
      try {
        const r = await fetch(`${API}/repos/${REPO}`, { headers: { Accept: "application/vnd.github+json", Authorization: `Bearer ${t}` } });
        if (!r.ok) {
          erro.textContent = r.status === 401 ? "Token recusado pelo GitHub." : `O GitHub respondeu HTTP ${r.status}.`;
          return;
        }
        const j = await r.json();
        if (j.permissions && !j.permissions.push) {
          erro.textContent = "Este token só lê o repositório; precisa de Contents: read and write.";
          return;
        }
        token = t;
        (($("f-lembrar").checked ? localStorage : sessionStorage)).setItem(CHAVE, t);
        $("f-token").value = "";
        dlg.close();
        pronto();
      } catch {
        erro.textContent = "Sem conexão com o GitHub.";
      } finally {
        $("b-entrar").disabled = false;
      }
    };
  });
}

// ---------------------------------------------------------------- layout
async function carregarLayout() {
  const r = await gh(`/repos/${REPO}/contents/layout.json`);
  let bruto = null;
  if (r.status === 200) {
    const j = await r.json();
    sha = j.sha;
    try {
      bruto = JSON.parse(textoBase64(j.content));
    } catch {
      dizer("O layout.json atual está ilegível; começando do padrão.", { erro: true });
    }
  } else if (r.status === 404) {
    sha = null;
  } else {
    throw new Error(`HTTP ${r.status}`);
  }
  const { layout } = hub.normalizarLayout(bruto);
  cabecalho = { nome: layout.cabecalho?.nome ?? "", papel: layout.cabecalho?.papel ?? "" };
  acento = layout.cores?.acento ?? null;
  itens = hub.aplicarLayout(hubJson.base, layout);
  selId = null;
  marcarSujo(false);
}

// ---------------------------------------------------------------- prévia
// Imagens enviadas por aqui só existem no site depois do deploy; na prévia vêm direto do repositório.
const vista = (i) => {
  const o = { ...i };
  if (o.imagem?.startsWith("/cartoes/")) o.imagem = `https://raw.githubusercontent.com/${REPO}/main/static${o.imagem}`;
  else if (o.imagem?.startsWith("/")) o.imagem = SITE + o.imagem;
  return o;
};

function desenhar() {
  let n = 0;
  grade.innerHTML = itens.map((i) => hub.cartaoHtml(vista(i), i.oculto ? "··" : hub.dois(++n))).join("");
  [...grade.children].forEach((el, k) => {
    const it = itens[k];
    el.dataset.id = it.id;
    el.tabIndex = 0;
    el.draggable = true;
    el.setAttribute("role", "button");
    el.setAttribute("aria-pressed", String(it.id === selId));
    el.setAttribute("aria-label", `${it.titulo || it.id}, posição ${k + 1} de ${itens.length}${it.oculto ? ", oculto" : ""}`);
    el.classList.toggle("dz-sel", it.id === selId);
    el.classList.toggle("dz-oculto", Boolean(it.oculto));
  });
  $("v-nome").textContent = cabecalho.nome || hubJson.cabecalho.nome;
  $("v-papel").textContent = cabecalho.papel || hubJson.cabecalho.papel;
  document.getElementById("acento")?.remove();
  if (acento) document.head.insertAdjacentHTML("beforeend", hub.estiloAcento(acento));
}

const noCartao = (id) => grade.querySelector(`.cartao[data-id="${CSS.escape(id)}"]`);
const alterado = () => {
  marcarSujo();
  desenhar();
};

// ---------------------------------------------------------------- seleção e painel
const selecionado = () => itens.find((i) => i.id === selId);
const ehCustom = (i) => i.id.startsWith("custom:");

function abrirPainel() {
  const it = selecionado();
  $("p-cartao").hidden = !it;
  if (!it) return;
  const tipo = it.tipo;
  $("c-tipo").textContent = `· ${tipo}`;
  $("f-titulo").value = it.titulo ?? "";
  $("f-titulo").placeholder = it.padrao?.titulo ?? "";
  $("f-texto").value = it.texto ?? "";
  $("f-texto").placeholder = it.padrao?.texto ?? "";
  $("f-rotulo").value = it.rotulo ?? "";
  $("f-rotulo").placeholder = it.padrao?.rotulo ?? "";
  $("f-href").value = it.href ?? "";
  $("f-imagem").value = it.imagem ?? "";
  $("f-tamanho").value = it.tamanho || "1x1";
  $("f-visivel").checked = !it.oculto;
  $("f-destaque").checked = Boolean(it.destaque);
  $("f-cheio").checked = Boolean(it.preenchido);
  $("f-cor").value = it.cor || acento || "#7d0e0e";
  $("l-rotulo").hidden = !["projeto", "downloads", "notas", "link"].includes(tipo);
  $("l-href").hidden = !["link", "imagem"].includes(tipo);
  $("l-imagem").hidden = tipo !== "imagem";
  $("b-restaurar").hidden = ehCustom(it);
  $("b-remover").hidden = !ehCustom(it);
}

function selecionar(id, { foco = false } = {}) {
  selId = id;
  desenhar();
  abrirPainel();
  if (foco) noCartao(id)?.focus();
}

grade.addEventListener("click", (e) => {
  const c = e.target.closest(".cartao");
  if (c) selecionar(c.dataset.id);
});
grade.addEventListener("keydown", (e) => {
  const c = e.target.closest(".cartao");
  if (!c) return;
  if (e.key === "Enter" || e.key === " ") {
    e.preventDefault();
    selecionar(c.dataset.id);
  } else if (e.altKey && ["ArrowLeft", "ArrowUp", "ArrowRight", "ArrowDown"].includes(e.key)) {
    e.preventDefault();
    moverPasso(c.dataset.id, e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 1);
  }
});

// Campos do cartão: cada digitação já atualiza a prévia.
const ligar = (id, aplicar, evento = "input") =>
  $(id).addEventListener(evento, (e) => {
    const it = selecionado();
    if (!it) return;
    aplicar(it, e.target);
    alterado();
  });
// Nos cartões vindos do GitHub, campo vazio significa "voltar ao padrão".
const comPadrao = (campo) => (it, el) => (it[campo] = el.value === "" && it.padrao ? it.padrao[campo] : el.value);
ligar("f-titulo", comPadrao("titulo"));
ligar("f-texto", comPadrao("texto"));
ligar("f-rotulo", comPadrao("rotulo"));
ligar("f-href", (it, el) => (it.href = el.value.trim()));
ligar("f-imagem", (it, el) => (it.imagem = el.value.trim()));
ligar("f-tamanho", (it, el) => (it.tamanho = el.value), "change");
ligar("f-destaque", (it, el) => (it.destaque = el.checked), "change");
ligar("f-cheio", (it, el) => (it.preenchido = el.checked), "change");
ligar("f-cor", (it, el) => (it.cor = el.value));
$("b-cor-padrao").onclick = () => {
  const it = selecionado();
  if (!it) return;
  it.cor = undefined;
  abrirPainel();
  alterado();
};
ligar("f-visivel", (it, el) => (it.oculto = !el.checked), "change");

$("b-restaurar").onclick = () => {
  const it = selecionado();
  if (!it?.padrao) return;
  Object.assign(it, it.padrao, { oculto: false, preenchido: false, cor: undefined });
  abrirPainel();
  alterado();
};
$("b-remover").onclick = () => {
  const it = selecionado();
  if (!it || !confirm(`Remover o cartão "${it.titulo || it.id}"?`)) return;
  itens = itens.filter((i) => i !== it);
  selId = null;
  abrirPainel();
  alterado();
};

// Página
ligarPagina("f-nome", (v) => (cabecalho.nome = v.trim()));
ligarPagina("f-papel", (v) => (cabecalho.papel = v.trim()));
function ligarPagina(id, aplicar) {
  $(id).addEventListener("input", (e) => {
    aplicar(e.target.value);
    alterado();
  });
}
$("f-nome").placeholder = hubJson.cabecalho.nome;
$("f-papel").placeholder = hubJson.cabecalho.papel;
$("f-acento").addEventListener("input", (e) => {
  acento = e.target.value.toLowerCase() === hubJson.acentoPadrao ? null : e.target.value.toLowerCase();
  alterado();
});
$("b-acento-padrao").onclick = () => {
  acento = null;
  $("f-acento").value = hubJson.acentoPadrao;
  alterado();
};

// ---------------------------------------------------------------- ordem
function mover(id, paraId, depois) {
  const de = itens.findIndex((i) => i.id === id);
  if (de < 0 || id === paraId) return;
  const [it] = itens.splice(de, 1);
  const alvo = itens.findIndex((i) => i.id === paraId);
  itens.splice(alvo + (depois ? 1 : 0), 0, it);
  alterado();
}

function moverPasso(id, delta) {
  const de = itens.findIndex((i) => i.id === id);
  const para = de + delta;
  if (de < 0 || para < 0 || para >= itens.length) return;
  [itens[de], itens[para]] = [itens[para], itens[de]];
  alterado();
  noCartao(id)?.focus();
  dizer(`Cartão movido para a posição ${para + 1} de ${itens.length}.`);
}
$("b-antes").onclick = () => selId && moverPasso(selId, -1);
$("b-depois").onclick = () => selId && moverPasso(selId, 1);

let arrastando = null;
const limparMarcas = () => grade.querySelectorAll(".dz-antes,.dz-depois,.dz-arrasta").forEach((el) => el.classList.remove("dz-antes", "dz-depois", "dz-arrasta"));
grade.addEventListener("dragstart", (e) => {
  const c = e.target.closest(".cartao");
  if (!c) return;
  arrastando = c.dataset.id;
  e.dataTransfer.effectAllowed = "move";
  e.dataTransfer.setData("text/plain", arrastando);
  requestAnimationFrame(() => c.classList.add("dz-arrasta"));
});
grade.addEventListener("dragover", (e) => {
  const alvo = e.target.closest(".cartao");
  if (!arrastando || !alvo || alvo.dataset.id === arrastando) return;
  e.preventDefault();
  const r = alvo.getBoundingClientRect();
  const depois = e.clientX - r.left > r.width / 2;
  grade.querySelectorAll(".dz-antes,.dz-depois").forEach((el) => el.classList.remove("dz-antes", "dz-depois"));
  alvo.classList.add(depois ? "dz-depois" : "dz-antes");
});
grade.addEventListener("drop", (e) => {
  const alvo = e.target.closest(".cartao");
  if (!arrastando || !alvo) return;
  e.preventDefault();
  const r = alvo.getBoundingClientRect();
  const id = arrastando;
  arrastando = null;
  mover(id, alvo.dataset.id, e.clientX - r.left > r.width / 2);
  noCartao(id)?.focus();
});
grade.addEventListener("dragend", () => {
  arrastando = null;
  limparMarcas();
});

// ---------------------------------------------------------------- cartões novos e imagens
document.querySelectorAll("[data-novo]").forEach((b) => {
  b.onclick = () => {
    const tipo = b.dataset.novo;
    const it = {
      id: `custom:${Math.random().toString(36).slice(2, 10)}`,
      tipo,
      titulo: { link: "Novo link", imagem: "Nova imagem", texto: "Novo texto" }[tipo],
      texto: "",
      rotulo: "",
      href: tipo === "link" ? "https://" : "",
      imagem: "",
      tamanho: tipo === "imagem" ? "2x1" : "1x1"
    };
    itens.push(it);
    alterado();
    selecionar(it.id, { foco: true });
    $("f-titulo").focus();
  };
});

$("f-arquivo").addEventListener("change", async (e) => {
  const arquivo = e.target.files[0];
  e.target.value = "";
  const it = selecionado();
  if (!arquivo || !it) return;
  if (arquivo.size > LIMITE_IMAGEM) return dizer("Imagem acima de 1,5 MB; reduza antes de enviar.", { erro: true });
  const nome = `${Date.now().toString(36)}-${arquivo.name.toLowerCase().replace(/[^a-z0-9.]+/g, "-")}`.slice(0, 80);
  dizer(`Enviando ${arquivo.name}…`);
  try {
    const b64 = await new Promise((ok, falha) => {
      const fr = new FileReader();
      fr.onload = () => ok(String(fr.result).split(",")[1]);
      fr.onerror = falha;
      fr.readAsDataURL(arquivo);
    });
    const r = await gh(`/repos/${REPO}/contents/static/cartoes/${nome}`, {
      method: "PUT",
      body: JSON.stringify({ message: `Envia imagem ${nome} (designer)`, content: b64 })
    });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    it.imagem = `/cartoes/${nome}`;
    $("f-imagem").value = it.imagem;
    alterado();
    dizer("Imagem enviada. Ela fica no site depois do próximo deploy, junto com o layout.");
  } catch (err) {
    if (err.message === "sessao") return reentrar();
    dizer(`Falha ao enviar a imagem (${err.message}).`, { erro: true });
  }
});

// ---------------------------------------------------------------- salvar
async function reentrar() {
  dizer("Sessão expirada. Entre de novo.", { erro: true });
  await entrar();
  dizer("Pronto. Salve de novo.");
}

$("b-salvar").onclick = async () => {
  const { layout, avisos } = hub.normalizarLayout(
    hub.serializarLayout({ cabecalho, cores: acento ? { acento } : undefined, itens })
  );
  if (avisos.length) return dizer(`Não salvei: ${avisos.join("; ")}.`, { erro: true });

  $("b-salvar").disabled = true;
  dizer("Salvando…");
  try {
    const r = await gh(`/repos/${REPO}/contents/layout.json`, {
      method: "PUT",
      body: JSON.stringify({
        message: "Atualiza o layout da página (designer)",
        content: base64Texto(`${JSON.stringify(layout, null, 2)}\n`),
        ...(sha && { sha })
      })
    });
    if (r.status === 409 || r.status === 422) {
      dizer("O layout mudou no GitHub depois que você abriu o designer. Recarregue a página para não sobrescrever.", { erro: true });
      $("b-salvar").disabled = false;
      return;
    }
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    sha = (await r.json()).content.sha;
    marcarSujo(false);
    dizer(`Salvo às ${new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}. O site republica em cerca de 1 minuto.`, {
      link: { href: `https://github.com/${REPO}/actions`, texto: "Acompanhar" }
    });
  } catch (err) {
    $("b-salvar").disabled = false;
    if (err.message === "sessao") return reentrar();
    dizer(`Não foi possível salvar (${err.message}).`, { erro: true });
  }
};

$("b-descartar").onclick = async () => {
  if (!confirm("Descartar as alterações não salvas?")) return;
  await carregarLayout();
  preencherPagina();
  desenhar();
  abrirPainel();
  dizer("Alterações descartadas.");
};
$("b-sair").onclick = () => {
  if (sujo && !confirm("Há alterações não salvas. Sair mesmo assim?")) return;
  sair();
  sujo = false;
  location.reload();
};
$("b-tema").onclick = () => {
  const r = document.documentElement;
  const atual = r.dataset.theme || (matchMedia("(prefers-color-scheme: light)").matches ? "claro" : "escuro");
  const novo = atual === "claro" ? "escuro" : "claro";
  r.dataset.theme = novo;
  try { localStorage.setItem("tema", novo); } catch { /* sem armazenamento */ }
};

function preencherPagina() {
  $("f-nome").value = cabecalho.nome;
  $("f-papel").value = cabecalho.papel;
  $("f-acento").value = acento || hubJson.acentoPadrao;
}

// ---------------------------------------------------------------- início
async function iniciar() {
  if (!token) await entrar();
  try {
    await carregarLayout();
  } catch (err) {
    if (err.message === "sessao") {
      await entrar();
      return iniciar();
    }
    return dizer(`Não foi possível ler o layout (${err.message}).`, { erro: true });
  }
  preencherPagina();
  desenhar();
  dizer(sha ? "Layout carregado." : "Ainda não há layout salvo; mostrando o padrão do site.");
}
iniciar();
