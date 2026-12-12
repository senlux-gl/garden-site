/* Espaço Garden: conversa com a Gabi no site (12/12/2026). Candidata, desligada por padrão.
   Interruptor: window.GARDEN_IA = { url: "https://.../webhook/garden-site-chat" }. Com url vazia este arquivo
   não faz nada e os botões .js-whats seguem para o funil (js/garden-funil.js), exatamente como hoje.
   Carregar ANTES de garden-funil.js: o clique nos botões .js-whats é interceptado aqui só quando a conversa está ligada.
   Medição: mesmos eventos do funil (funil_iniciado, funil_resposta, generate_lead) por js/garden-medicao.js.
   Nome, telefone e texto da conversa nunca vão para o Google nem para a Meta; o cadastro vai para o sistema do Garden. */
(function(){
  "use strict";
  var URL_IA = "https://n8n.janotattec.com.br/webhook/garden-site-chat";   /* vazio = desligado; ligado 12/12 */
  var cfg = window.GARDEN_IA || {};
  if (typeof cfg.url === "string") URL_IA = cfg.url;
  var doc = document;
  var pagina = doc.body.dataset.pagina || "inicio";
  var FORA = cfg.fora || ["noivas-e-debutantes"];   /* teste B do anúncio em andamento: sem conversa */
  if (!URL_IA || FORA.indexOf(pagina) > -1) return;

  var CADASTRO = cfg.cadastro || "https://garden.senlux.com.br/v1/publico/cadastro-site";
  var MAX_MSG = cfg.maxMensagens || 20;       /* mensagens do visitante por sessão */
  var MAX_CHARS = 600;                        /* tamanho de cada mensagem */
  var TIMEOUT = cfg.timeout || 30000;
  var CH = "garden_ia_v1";

  var CSS = cfg.css || "/css/garden-ia.css";
  var lk = doc.createElement("link"); lk.rel = "stylesheet"; lk.href = CSS; doc.head.appendChild(lk);

  var TIPOS = ["casamento","15anos","empresa","outro"], QUANDO = ["2026","2027","2028","definindo"],
      PESSOAS = ["menos50","50a99","100a150","151a200","mais200"];
  var ROTULO = { casamento:"Casamento", "15anos":"15 anos", empresa:"Evento da empresa", outro:"Outra celebração",
    "2026":"Ainda em 2026", "2027":"Em 2027", "2028":"Em 2028", definindo:"Ainda estou definindo",
    menos50:"Menos de 50", "50a99":"De 50 a 99", "100a150":"De 100 a 150", "151a200":"De 151 a 200", mais200:"Mais de 200" };
  var NUM = "5521990782367";

  var st = { hist: [], dados: {}, sid: "", enviadas: 0, iniciada: false, pedido: false, medidos: {} };
  try { var g = JSON.parse(sessionStorage.getItem(CH) || "null"); if (g && g.sid) st = g; } catch(e){}
  if (!st.sid) st.sid = "s" + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
  function salvar(){ try { sessionStorage.setItem(CH, JSON.stringify(st)); } catch(e){} }

  function medir(ev, dados){ dados = dados || {}; dados.canal = "ia"; if (window.GardenMedicao) window.GardenMedicao.medir(ev, dados); }
  function marca(){ var et = window.GardenMedicao && window.GardenMedicao.etiqueta(); return et ? "-" + et : ""; }

  function celular(v){
    var n = String(v || "").replace(/\D/g, "");
    if (n.length >= 12 && n.indexOf("55") === 0) n = n.slice(2);
    if (n.length === 11 && n.charAt(2) === "9" && /^[1-9]{2}/.test(n)) return "55" + n;
    if (n.length === 10 && /^[1-9]{2}[2-5]/.test(n)) return "55" + n;
    return "";
  }

  /* ---------- painel ---------- */
  var raiz = doc.createElement("div");
  raiz.className = "gia"; raiz.hidden = true;
  raiz.innerHTML =
    '<div class="gia__fundo"></div>' +
    '<section class="gia__painel" role="dialog" aria-modal="true" aria-labelledby="gia-titulo">' +
      '<header class="gia__topo"><div><p class="gia__marca" id="gia-titulo">Espaço Garden</p>' +
      '<p class="gia__sub">Gabi, assistente virtual</p></div>' +
      '<button type="button" class="gia__fechar" aria-label="Fechar a conversa">&times;</button></header>' +
      '<div class="gia__log" role="log" aria-live="polite" tabindex="0"></div>' +
      '<div class="gia__rapidas"></div>' +
      '<form class="gia__form" autocomplete="off"><label class="gia__rotulo" for="gia-texto">Sua mensagem</label>' +
      '<textarea id="gia-texto" class="gia__texto" rows="1" maxlength="' + MAX_CHARS + '" placeholder="Escreva aqui" enterkeyhint="send"></textarea>' +
      '<button type="submit" class="gia__enviar" aria-label="Enviar">Enviar</button></form>' +
      '<div class="gia__pe"><a href="#" class="gia__whats">Prefiro falar no WhatsApp</a></div>' +
    '</section>';
  doc.body.appendChild(raiz);
  var $ = function(s){ return raiz.querySelector(s); };
  var log = $(".gia__log"), campo = $(".gia__texto"), rapidas = $(".gia__rapidas"), enviar = $(".gia__enviar");
  var origem = pagina, gatilho = null, ocupado = false, passar = false;

  function bolha(quem, texto){
    var p = doc.createElement("p"); p.className = "gia__msg gia__msg--" + quem; p.textContent = texto;
    log.appendChild(p); log.scrollTop = log.scrollHeight; return p;
  }
  function chips(lista){
    rapidas.textContent = "";
    (lista || []).forEach(function(c){
      var b = doc.createElement("button"); b.type = "button"; b.className = "gia__chip"; b.textContent = c[1];
      b.addEventListener("click", function(){ mandar(c[1]); });
      rapidas.appendChild(b);
    });
  }
  function destacarWhats(sim){ raiz.classList.toggle("gia--whats", !!sim); }

  /* tipo vindo do botão, como no funil */
  function presetDe(org){
    if (/debutante/.test(org)) return "15anos";
    if (/casamento/.test(org)) return "casamento";
    if (pagina === "corporativo") return "empresa";
    return "";
  }
  function abertura(){
    var t = st.dados.tipo || presetDe(origem);
    if (t && !st.dados.tipo) st.dados.tipo = t;
    if (t === "casamento") return ["Olá! Sou a Gabi, assistente virtual do Espaço Garden. Para quando você está pensando o casamento?", "quando"];
    if (t === "15anos") return ["Olá! Sou a Gabi, assistente virtual do Espaço Garden. Para quando é a festa de 15 anos?", "quando"];
    if (t === "empresa") return ["Olá! Sou a Gabi, assistente virtual do Espaço Garden. Para quando é o evento da empresa?", "quando"];
    return ["Olá! Sou a Gabi, assistente virtual do Espaço Garden. Que evento você está planejando?", "tipo"];
  }
  function opcoesRapidas(fase){
    var l = fase === "tipo" ? TIPOS : fase === "quando" ? QUANDO : fase === "pessoas" ? PESSOAS : [];
    return l.map(function(k){ return [k, ROTULO[k]]; });
  }
  function proximaFase(){
    if (!st.dados.tipo) return "tipo";
    if (!st.dados.quando) return "quando";
    if (!st.dados.convidados) return "pessoas";
    return "";
  }

  function montar(){
    log.textContent = "";
    if (!st.hist.length){
      var a = abertura();
      st.hist.push({ role: "assistant", content: a[0] }); salvar();
    }
    st.hist.forEach(function(m){ bolha(m.role === "user" ? "eu" : "gabi", m.content); });
    if (st.pedido) mostrarFim();
    else chips(opcoesRapidas(st.enviadas ? proximaFase() : (st.dados.tipo ? "quando" : "tipo")));
  }

  function abrir(a){
    gatilho = a || null;
    origem = (a && a.dataset.origem) || pagina;
    raiz.hidden = false;
    doc.documentElement.classList.add("gia-aberto");
    montar();
    if (!st.iniciada){ st.iniciada = true; salvar(); medir("funil_iniciado", { origem: origem }); }
    ajustarAltura();
    setTimeout(function(){ campo.focus({ preventScroll: true }); }, 60);
  }
  function fechar(){
    raiz.hidden = true; doc.documentElement.classList.remove("gia-aberto");
    raiz.style.removeProperty("--gia-h");
    if (gatilho && gatilho.focus) { try { gatilho.focus({ preventScroll: true }); } catch(e){} }
  }

  /* teclado no celular: o painel acompanha a área visível */
  function ajustarAltura(){
    var v = window.visualViewport; if (raiz.hidden) return;
    raiz.style.setProperty("--gia-h", (v ? Math.round(v.height) : window.innerHeight) + "px");
    raiz.style.setProperty("--gia-t", (v ? Math.round(v.offsetTop) : 0) + "px");
    log.scrollTop = log.scrollHeight;
  }
  if (window.visualViewport){ window.visualViewport.addEventListener("resize", ajustarAltura); window.visualViewport.addEventListener("scroll", ajustarAltura); }
  window.addEventListener("resize", ajustarAltura);

  function auto(){ campo.style.height = "auto"; campo.style.height = Math.min(campo.scrollHeight, 110) + "px"; }
  campo.addEventListener("input", auto);
  campo.addEventListener("keydown", function(e){
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing){ e.preventDefault(); $(".gia__form").requestSubmit ? $(".gia__form").requestSubmit() : enviarForm(); }
  });
  function enviarForm(){ var t = campo.value.trim(); if (t) mandar(t); }
  $(".gia__form").addEventListener("submit", function(e){ e.preventDefault(); enviarForm(); });
  $(".gia__fechar").addEventListener("click", fechar);
  $(".gia__fundo").addEventListener("click", fechar);
  doc.addEventListener("keydown", function(e){ if (e.key === "Escape" && !raiz.hidden) fechar(); });

  /* saída para o funil atual: reenvia o mesmo clique, que desta vez passa direto */
  $(".gia__whats").addEventListener("click", function(e){
    e.preventDefault();
    var a = gatilho; fechar();
    if (a && doc.contains(a)){ passar = true; a.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true })); passar = false; }
    else if (window.GardenFunil) window.GardenFunil.abrir(origem, presetDe(origem) || null, null, "");
  });

  /* ---------- conversa ---------- */
  function lerDados(novos){
    if (!novos || typeof novos !== "object") return;
    var d = st.dados;
    function pega(k, lista, passo){
      if (novos[k] && lista.indexOf(novos[k]) > -1 && d[k] !== novos[k]){
        d[k] = novos[k];
        if (!st.medidos[passo]){ st.medidos[passo] = 1; medir("funil_resposta", { passo: passo, valor: novos[k], origem: origem }); }
      }
    }
    pega("tipo", TIPOS, "tipo"); pega("quando", QUANDO, "quando"); pega("convidados", PESSOAS, "convidados");
    if (typeof novos.nome === "string" && novos.nome.trim().length > 1) d.nome = novos.nome.replace(/\s+/g, " ").trim().slice(0, 60);
    if (novos.celular) d.celular = String(novos.celular).replace(/\D/g, "").slice(0, 13);
    if (typeof novos.quando_texto === "string") d.quando_texto = novos.quando_texto.slice(0, 40);
  }

  function mandar(texto){
    if (ocupado || st.pedido) return;
    texto = String(texto).replace(/\s+/g, " ").trim().slice(0, MAX_CHARS);
    if (!texto) return;
    if (st.enviadas >= MAX_MSG){
      bolha("gabi", "Chegamos ao limite desta conversa. Para continuar, fale com a nossa equipe no WhatsApp.");
      destacarWhats(true); return;
    }
    campo.value = ""; auto(); chips([]);
    st.hist.push({ role: "user", content: texto }); st.enviadas++; salvar();
    bolha("eu", texto);
    ocupado = true; enviar.disabled = true;
    var digitando = bolha("gabi", "Digitando…"); digitando.classList.add("gia__msg--digitando");
    var ctl = ("AbortController" in window) ? new AbortController() : null;
    var t = setTimeout(function(){ if (ctl) ctl.abort(); }, TIMEOUT);
    var corpo = JSON.stringify({ sid: st.sid, pagina: pagina, origem: origem, historico: st.hist.slice(-16), dados: { tipo: st.dados.tipo || "", quando: st.dados.quando || "", convidados: st.dados.convidados || "", nome: st.dados.nome || "", celular: st.dados.celular || "" } });
    fetch(URL_IA, { method: "POST", mode: "cors", credentials: "omit", signal: ctl ? ctl.signal : undefined,
      headers: { "Content-Type": "text/plain;charset=UTF-8" }, body: corpo })
      .then(function(r){ if (!r.ok) throw new Error("http " + r.status); return r.json(); })
      .then(function(j){ clearTimeout(t); resposta(digitando, j); })
      .catch(function(){ clearTimeout(t); falha(digitando); });
  }

  function falha(el){
    el.classList.remove("gia__msg--digitando");
    el.textContent = "Não consegui responder agora. Você pode tentar de novo ou falar com a nossa equipe no WhatsApp.";
    st.hist.pop(); st.enviadas = Math.max(0, st.enviadas - 1); salvar();
    ocupado = false; enviar.disabled = false; destacarWhats(true);
  }

  function resposta(el, j){
    el.classList.remove("gia__msg--digitando");
    ocupado = false; enviar.disabled = false;
    var txt = (j && typeof j.resposta === "string") ? j.resposta.trim() : "";
    if (!txt){ falha(el); return; }
    el.textContent = txt;
    st.hist.push({ role: "assistant", content: txt });
    lerDados(j.dados);
    destacarWhats(!!j.whatsapp);
    if (j.pedido) finalizar(el);
    else { chips(opcoesRapidas(proximaFase())); }
    salvar(); log.scrollTop = log.scrollHeight;
    if (!raiz.hidden && !st.pedido) campo.focus({ preventScroll: true });
  }

  /* pedido de visita: mesmo cadastro do funil; só depois de conferir o telefone aqui no site */
  function finalizar(el){
    var d = st.dados, cel = celular(d.celular);
    if (!d.nome || !cel || !d.tipo || !d.quando || !d.convidados){
      bolha("gabi", "Confira o WhatsApp com DDD, como (21) 99999-9999, para eu enviar o pedido.");
      delete d.celular; return;
    }
    st.pedido = true; salvar();
    gravar(d, cel);
    medir("generate_lead", { oferta: d.proposta || "", evento: d.tipo, quando: d.quando, pessoas: d.convidados, origem: origem });
    mostrarFim();
  }
  function gravar(d, cel){
    if (/^(localhost|127\.|\[::1\])/.test(location.hostname) && !cfg.gravarLocal) return;
    var o = {}; try { o = JSON.parse(sessionStorage.getItem("garden_origem") || "{}"); } catch(e){}
    var corpo = JSON.stringify({ nome: d.nome, celular: cel, evento: d.tipo, quando: d.quando, pessoas: d.convidados,
      proposta: "", formato: "", origem: origem, etiqueta: (marca() || "").replace(/^-/, ""),
      fonte: o.fonte || "", campanha: o.campanha || "", pagina: location.pathname });
    try { fetch(CADASTRO, { method: "POST", mode: "cors", keepalive: true, credentials: "omit",
      headers: { "Content-Type": "text/plain;charset=UTF-8" }, body: corpo }).catch(function(){}); } catch(e){}
  }
  function mostrarFim(){
    chips([]); campo.disabled = true; enviar.disabled = true; campo.placeholder = "Pedido enviado";
    if (!log.querySelector(".gia__fim")){
      var c = doc.createElement("div"); c.className = "gia__fim";
      var b = doc.createElement("button"); b.type = "button"; b.className = "btn gia__abrirwa"; b.textContent = "Abrir o WhatsApp da equipe";
      b.addEventListener("click", function(){
        var d = st.dados;
        var l = ["Olá! Sou " + (d.nome || "") + " e vim pelo site do Espaço Garden.", "Evento: " + (ROTULO[d.tipo] || "-"),
          "Quando: " + (ROTULO[d.quando] || "-"), "Pessoas: " + (ROTULO[d.convidados] || "-"),
          d.tipo === "empresa" ? "Quero receber a proposta e agendar a visita técnica." : "Quero agendar uma visita para conhecer o espaço.",
          "[funil-ia-" + origem + marca() + "]"];
        var url = "https://wa.me/" + NUM + "?text=" + encodeURIComponent(l.join("\n"));
        if (window.GardenFunil) window.GardenFunil.abrirWhatsApp(url); else window.location.href = url;
      });
      c.appendChild(b); log.appendChild(c); log.scrollTop = log.scrollHeight;
    }
  }

  /* ---------- gancho nos botões do site ---------- */
  doc.addEventListener("click", function(e){
    if (passar) return;
    var a = e.target.closest && e.target.closest(".js-whats");
    if (!a || e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault(); e.stopImmediatePropagation();
    abrir(a);
  }, true);

  window.GardenIA = { abrir: abrir, fechar: fechar };
})();
