/* Espaço Garden: funil de qualificação (22/10/2026).
   Mesmo formato da Koisa Linda (/agendar-perfil): ocasião → data → convidados → investimento/formato → nome,
   uma pergunta por tela. Termina no WhatsApp do Garden com as respostas já escritas, para a Gabi atender
   sabendo quem é.
   01/12/2026, pedido do Guilherme ("no site, antes"): a última tela pede nome e WhatsApp e grava no
   sistema do Garden ANTES de abrir o WhatsApp, para a equipe ter o contato de quem toca e não manda a
   mensagem. Se a gravação falhar, o WhatsApp abre do mesmo jeito. Nome e telefone nunca vão para a Meta
   ou o Google. */
(function(){
  "use strict";
  var NUM = "5521990782367";
  /* 06/12/2026. CONTATO_NO_SITE true = última tela pede nome e WhatsApp e grava no sistema.
     false = teste B: o WhatsApp abre logo depois da última pergunta, sem pedir telefone (a Gabi já recebe o nome pela conversa). */
  /* sistema do Garden; vazio = não grava e o funil segue como antes */
  var CADASTRO = "https://garden.senlux.com.br/v1/publico/cadastro-site";
  var doc = document;
  var pagina = (doc.body.dataset.pagina || "inicio");
  /* 10/12/2026: teste B ligado só na página do anúncio (/noivas-e-debutantes/). Desde 01/12 a tela de nome e
     WhatsApp derrubou o toque final de 59% para 37% e as conversas do anúncio de 6,8 para 3,4 a cada 100 visitas.
     Home, corporativo e portfólio seguem pedindo nome e WhatsApp. Voltar: trocar a linha abaixo por "= true". */
  var CONTATO_NO_SITE = pagina !== "noivas-e-debutantes";

  var T = {
    tipo: { q:"Qual é o seu evento?", ops:[
      ["casamento","Casamento","Cerimônia e festa"],["15anos","15 anos","Festa da debutante"],
      ["empresa","Evento da empresa","Confraternização, imersão, treinamento"],["outro","Outra celebração","Aniversário, bodas e outras"]]},
    quando: { q:"Para quando é o evento?", ops:[
      ["2026","Ainda em 2026",""],["2027","Em 2027",""],["2028","Em 2028",""],["definindo","Ainda estou definindo",""]]},
    convidados: { q:"Quantas pessoas, mais ou menos?", ops:[
      ["menos50","Menos de 50",""],["50a99","De 50 a 99",""],["100a150","De 100 a 150",""],["151a200","De 151 a 200",""],["mais200","Mais de 200",""]]},
    proposta: { q:"Qual proposta chama mais sua atenção?", ops:[
      ["diamante","Diamante","A mais completa, todos os dias da semana"],["soft","Soft","Domingo a quinta"],["ajuda","Quero ajuda para escolher","A gerência explica na visita"]]},
    formato: { q:"Qual é o formato?", ops:[
      ["confra","Confraternização","Fim de ano, celebração da equipe"],["imersao","Imersão ou treinamento","Um ou mais dias de conteúdo"],
      ["aniversario","Aniversário da empresa",""],["clientes","Evento com clientes e parceiros",""]]}
  };
  var ROTULO = {};
  Object.keys(T).forEach(function(k){ T[k].ops.forEach(function(o){ ROTULO[k+":"+o[0]] = o[1]; }); });
  /* 06/12: a página de anúncio de casamento e 15 anos sem público definido não pergunta o evento */
  ROTULO["tipo:festa"] = "Casamento ou 15 anos";

  function passos(r){
    if (r.direto) return ["nome"];
    /* 06/12: casamento e 15 anos não perguntam mais a proposta (o preço das duas já está na página);
       sem cartões de proposta clicáveis. Empresa segue com o formato. */
    var p = ["tipo","quando","convidados"];
    if (r.tipo === "empresa") p.push("formato");
    if (CONTATO_NO_SITE) p.push("nome");
    return p;
  }

  /* monta o diálogo */
  var d = doc.createElement("dialog");
  d.className = "funil"; d.setAttribute("aria-labelledby","funil-titulo");
  /* innerHTML só com texto fixo; resposta do visitante entra por textContent/value */
  d.innerHTML =
    '<form method="dialog" class="funil__caixa" novalidate>' +
      '<div class="funil__topo"><p class="funil__marca">Espaço Garden</p>' +
      '<button type="button" class="funil__fechar" aria-label="Fechar">&times;</button></div>' +
      '<div class="funil__barra" aria-hidden="true"><span></span></div>' +
      '<p class="funil__passo" aria-live="polite"></p>' +
      '<h2 id="funil-titulo" class="funil__titulo"></h2>' +
      '<div class="funil__corpo"></div>' +
      '<p class="funil__aviso" hidden></p>' +
      '<div class="funil__acoes"><button type="button" class="funil__voltar">Voltar</button>' +
      '<button type="button" class="btn funil__seguir" hidden>Continuar</button></div>' +
      '<p class="funil__direto"><a href="#" class="funil__pular">Prefiro falar direto no WhatsApp</a></p>' +
    '</form>';
  doc.body.appendChild(d);
  var $ = function(s){ return d.querySelector(s); };
  var r = {}, i = 0, origem = "site", seq = [], vistos = {}, pre = false;
  /* 14/11/2026: "tudo múltipla escolha". 01/12/2026: a exceção é a última tela, só nome e WhatsApp,
     com o teclado certo em cada campo. */
  function wa(texto){ return "https://wa.me/" + NUM + "?text=" + encodeURIComponent(texto); }

  /* 04/12/2026: saída única para o WhatsApp (funil e direto). No celular, no Safari do iPhone e no
     navegador do Instagram, nova aba some ou é bloqueada: abre NA MESMA ABA, sem popup. No computador,
     nova aba como antes; se o navegador bloquear, cai na mesma aba. O cadastro já saiu com keepalive. */
  function celularOuApp(){
    var n = window.navigator || {}, ua = n.userAgent || "";
    if (/Android|iPhone|iPad|iPod|Mobi|Instagram|FBAN|FBAV|FB_IAB|Line\/|; wv\)/i.test(ua)) return true;
    return /Macintosh/.test(ua) && n.maxTouchPoints > 1; /* iPad em modo computador */
  }
  function abrirWhatsApp(url){
    if (!celularOuApp()){
      var w = null;
      try { w = window.open(url, "_blank"); } catch(e){}
      if (w){ try { w.opener = null; } catch(e){} return "nova-aba"; }
    }
    window.location.href = url;
    return "mesma-aba";
  }

  /* medição do Garden (js/garden-medicao.js); sem o arquivo ou sem IDs, não faz nada */
  function medir(ev, dados){ if (window.GardenMedicao) window.GardenMedicao.medir(ev, dados); }
  function marca(){ var et = window.GardenMedicao && window.GardenMedicao.etiqueta(); return et ? "-" + et : ""; }

  /* celular do Brasil: DDD + 8 ou 9 dígitos, com ou sem 55; devolve 55DDNNNNNNNNN ou "" */
  function celular(v){
    var n = String(v || "").replace(/\D/g, "");
    if (n.length >= 12 && n.indexOf("55") === 0) n = n.slice(2);
    if (n.length === 11 && n.charAt(2) === "9" && /^[1-9]{2}/.test(n)) return "55" + n;
    if (n.length === 10 && /^[1-9]{2}[2-5]/.test(n)) return "55" + n;
    return "";
  }
  function mascara(v){
    var n = String(v || "").replace(/\D/g, "").slice(0, 11);
    if (n.length <= 2) return n.length ? "(" + n : "";
    if (n.length <= 6) return "(" + n.slice(0,2) + ") " + n.slice(2);
    if (n.length <= 10) return "(" + n.slice(0,2) + ") " + n.slice(2,6) + "-" + n.slice(6);
    return "(" + n.slice(0,2) + ") " + n.slice(2,7) + "-" + n.slice(7);
  }
  /* 12/12/2026, pedido do Guilherme ("ponto chave da estrutura"): quem digita um WhatsApp válido e não termina
     fica salvo como "incompleto", com o passo em que parou. O mesmo registro vira "completo" se a pessoa seguir
     (o sistema do Garden junta pelo celular em 24 h; o CRM da Gabi, pelo telefone). Dois destinos: o sistema do
     Garden (CADASTRO) e o CRM da Gabi pelo n8n (SEGUNDO, vazio = desligado). Se a rede cair, o envio fica numa
     fila no navegador e sai na próxima visita ou quando a rede voltar. Nome e telefone nunca vão para a Meta
     ou o Google: a medição só recebe o passo. */
  var CAP = window.GARDEN_CAPTURA || {};
  var SEGUNDO = CAP.segundo || "https://n8n-kl.senlux.com.br/webhook/garden-site-contato";
  var FILA = "garden_fila", FILA_MAX = 10, FILA_DIAS = 7, PARCIAIS_MAX = 2;
  var sessao = "", parciais = 0, ultimoParcial = "", concluido = false, espera = null;
  function local(){ return /^(localhost|127\.|\[::1\])/.test(location.hostname); } /* prévia local nunca grava pedido falso */
  function novaSessao(){ return Date.now().toString(36) + Math.random().toString(36).slice(2, 10); }

  function corpoCadastro(estado, passo){
    var o = {};
    try { o = JSON.parse(sessionStorage.getItem("garden_origem") || "{}"); } catch(e){}
    return { nome: r.nome || "", celular: r.celular, evento: r.tipo || "", quando: r.quando || "",
      pessoas: r.convidados || "", proposta: r.proposta || "", formato: r.formato || "", origem: origem,
      etiqueta: (marca() || "").replace(/^-/, ""), fonte: o.fonte || "", campanha: o.campanha || "", pagina: location.pathname,
      estado: estado, passo: passo || "", sessao: sessao, aviso: "contato-v1" };
  }

  function lerFila(){
    try {
      var f = JSON.parse(localStorage.getItem(FILA) || "[]"), corte = Date.now() - FILA_DIAS * 864e5;
      return Array.isArray(f) ? f.filter(function(x){ return x && x.u && x.c && x.t > corte; }) : [];
    } catch(e){ return []; }
  }
  function gravarFila(f){ try { if (f.length) localStorage.setItem(FILA, JSON.stringify(f.slice(-FILA_MAX))); else localStorage.removeItem(FILA); } catch(e){} }
  /* um item por destino e celular: o envio novo substitui o velho, então a fila nunca duplica a pessoa */
  function chave(x){ return x.u + "|" + x.c.celular; }
  function porNaFila(item){
    var f = lerFila().filter(function(x){ return chave(x) !== chave(item); });
    f.push(item); gravarFila(f);
  }
  function tirarDaFila(item){
    gravarFila(lerFila().filter(function(x){ return !(chave(x) === chave(item) && x.t <= item.t); }));
  }

  /* 2xx: chegou. 4xx (menos 429): o servidor recusou o dado, reenviar não adianta. Resto: fica na fila. */
  function mandar(item){
    try {
      return fetch(item.u, { method: "POST", mode: "cors", keepalive: true, credentials: "omit",
        headers: { "Content-Type": "text/plain;charset=UTF-8" }, body: JSON.stringify(item.c) })
        .then(function(res){ if (res.ok || (res.status >= 400 && res.status < 500 && res.status !== 429)) tirarDaFila(item); })
        .catch(function(){});
    } catch(e){ return null; }
  }

  function salvar(estado, passo){
    if (local() || !r.celular) return;
    var corpo = corpoCadastro(estado, passo), agora = Date.now();
    [CADASTRO, SEGUNDO].forEach(function(u){
      if (!u) return;
      var item = { u: u, c: corpo, t: agora };
      porNaFila(item);   /* entra na fila antes de sair: se a página fechar no meio, sai na próxima visita */
      mandar(item);
    });
  }
  function reenviar(){ if (!local()) lerFila().forEach(mandar); }

  /* parcial: só com WhatsApp válido, só se mudou algo, no máximo 2 por abertura (o sistema aceita 6 por hora
     por celular; parcial + parcial + final = 3) */
  function parcial(passo){
    if (concluido || !r.celular || parciais >= PARCIAIS_MAX) return;
    var marcaParcial = [r.celular, r.nome || "", r.tipo, r.quando, r.convidados, r.formato, r.proposta].join("|");
    if (marcaParcial === ultimoParcial) return;
    ultimoParcial = marcaParcial; parciais++;
    salvar("incompleto", passo);
    medir("funil_parcial", { passo: passo, origem: origem });
  }

  function gravar(){
    if (!CADASTRO) return;
    concluido = true; clearTimeout(espera);
    salvar("completo", "fim");
  }

  function mensagem(){
    var l = ["Olá! Vim pelo site do Espaço Garden."];
    if (r.nome) l[0] = "Olá! Sou " + r.nome + " e vim pelo site do Espaço Garden.";
    l.push("Evento: " + (ROTULO["tipo:"+r.tipo] || "-"));
    l.push("Quando: " + (ROTULO["quando:"+r.quando] || "-"));
    l.push("Pessoas: " + (ROTULO["convidados:"+r.convidados] || "-"));
    if (r.formato) l.push("Formato: " + ROTULO["formato:"+r.formato]);
    if (r.proposta) l.push("Proposta: " + ROTULO["proposta:"+r.proposta]);
    l.push(r.tipo === "empresa" ? "Quero receber a proposta e agendar a visita técnica."
         : "Quero agendar uma visita para conhecer o espaço.");
    l.push("[funil-" + origem + marca() + "]");
    return l.join("\n");
  }

  /* teste B (CONTATO_NO_SITE = false): sem tela de nome e telefone */
  function concluirSemContato(){
    medir("generate_lead", { oferta: r.proposta || r.formato || "", evento: r.tipo, quando: r.quando, pessoas: r.convidados, origem: origem });
    abrirWhatsApp(wa(mensagem()));
    $(".funil__barra span").style.width = "100%";
    d.close();
  }

  function aviso(){
    var a = "";
    var social = r.tipo === "casamento" || r.tipo === "15anos" || r.tipo === "outro" || r.tipo === "festa";
    if (social && (r.convidados === "menos50" || r.convidados === "50a99"))
      a = "Nossas propostas de festa partem de 100 convidados. Mande mesmo assim: a gerência avalia o seu caso na visita.";
    if (r.tipo === "empresa" && r.convidados === "menos50")
      a = "O corporativo parte de 50 pessoas (a partir de R$ 19 mil). Mande mesmo assim que a gerência avalia.";
    return a;
  }

  function render(){
    seq = passos(r);
    var k = seq[i], total = seq.length + (CONTATO_NO_SITE ? 0 : 1);
    /* 06/12: na página do anúncio só existe um caminho, o das perguntas; sem "falar direto" */
    $(".funil__direto").hidden = k === "nome" || pagina === "noivas-e-debutantes";
    $(".funil__barra span").style.width = Math.round((i) / total * 100) + "%";
    $(".funil__passo").textContent = k === "nome" ? "Último passo" : "Pergunta " + (i+1-(pre?1:0)) + " de " + (total-1-(pre?1:0));
    $(".funil__voltar").style.visibility = i ? "visible" : "hidden";
    var corpo = $(".funil__corpo"), seguir = $(".funil__seguir"), av = $(".funil__aviso");
    corpo.textContent = ""; av.hidden = true;
    if (k === "nome"){
      $(".funil__passo").textContent = r.direto ? "Antes de abrir o WhatsApp" : "Último passo";
      $(".funil__titulo").textContent = r.tipo === "empresa" ? "Seu nome e WhatsApp" : "Para quem mandamos os horários?";
      var txt = aviso();
      if (txt){ av.textContent = txt; av.hidden = false; }
      var res = doc.createElement("ul"); res.className = "funil__resumo";
      [["Evento",ROTULO["tipo:"+r.tipo]],["Quando",ROTULO["quando:"+r.quando]],["Pessoas",ROTULO["convidados:"+r.convidados]],
       r.formato ? ["Formato",ROTULO["formato:"+r.formato]] : null, r.proposta ? ["Proposta",ROTULO["proposta:"+r.proposta]] : null]
        .filter(Boolean).forEach(function(x){ var li = doc.createElement("li"); var b = doc.createElement("b"); b.textContent = x[0]; li.appendChild(b); li.appendChild(doc.createTextNode(x[1] || "-")); res.appendChild(li); });
      if (!r.direto) corpo.appendChild(res);
      function campo(rotulo, nome, attrs){
        var l = doc.createElement("label"); l.className = "funil__campo";
        var sp = doc.createElement("span"); sp.textContent = rotulo; l.appendChild(sp);
        var inp = doc.createElement("input"); inp.name = nome; inp.required = true;
        Object.keys(attrs).forEach(function(a){ inp.setAttribute(a, attrs[a]); });
        l.appendChild(inp); corpo.appendChild(l); return inp;
      }
      var iNome = campo("Seu nome", "nome", { type:"text", autocomplete:"name", autocapitalize:"words", maxlength:"60", enterkeyhint:"next" });
      var iCel = campo("Seu WhatsApp com DDD", "celular", { type:"tel", inputmode:"tel", autocomplete:"tel-national", placeholder:"(21) 99999-9999", maxlength:"16", enterkeyhint:"go" });
      iNome.value = r.nome || ""; iCel.value = r.celular ? mascara(r.celular.slice(2)) : "";
      var erro = doc.createElement("p"); erro.className = "funil__erro"; erro.setAttribute("role","alert"); erro.hidden = true; corpo.appendChild(erro);
      var lgpd = doc.createElement("p"); lgpd.className = "funil__dica";
      /* 12/12: aviso de uso do dado (LGPD) antes de digitar, porque o contato fica salvo mesmo sem terminar */
      lgpd.textContent = (r.tipo === "empresa" ? "" : "Em seguida abrimos o WhatsApp, com horários para a sua visita. ") +
        "Ao digitar seu WhatsApp, o Garden guarda seu contato e suas respostas, mesmo se você não terminar, só para falar sobre o seu evento."; corpo.appendChild(lgpd);
      /* 12/12: WhatsApp válido digitado já vale como contato incompleto (salvo 1,5 s depois de parar de digitar
         ou ao fechar o funil e sair da página); o botão final continua sendo o único que abre o WhatsApp */
      function capturar(agora){
        var cel = celular(iCel.value);
        if (!cel) return;
        r.celular = cel;
        var nm = iNome.value.replace(/\s+/g, " ").trim().slice(0, 60);
        if (nm.length >= 2) r.nome = nm;
        clearTimeout(espera);
        var passo = r.direto ? "direto" : "nome";
        if (agora) parcial(passo); else espera = setTimeout(function(){ parcial(passo); }, 1500);
      }
      iCel.addEventListener("input", function(){ iCel.value = mascara(iCel.value); capturar(false); });
      iNome.addEventListener("input", function(){ if (celular(iCel.value)) capturar(false); });
      fecharParcial = function(){ if (!concluido) capturar(true); };
      iNome.addEventListener("keydown", function(e){ if (e.key === "Enter"){ e.preventDefault(); iCel.focus(); } });
      iCel.addEventListener("keydown", function(e){ if (e.key === "Enter"){ e.preventDefault(); seguir.click(); } });
      seguir.hidden = false;
      seguir.textContent = r.direto ? "Abrir o WhatsApp" : (r.tipo === "empresa" ? "Receber proposta no WhatsApp" : "Agendar visita");
      seguir.onclick = function(){
        var nome = iNome.value.replace(/\s+/g, " ").trim().slice(0, 60);
        var cel = celular(iCel.value);
        iNome.removeAttribute("aria-invalid"); iCel.removeAttribute("aria-invalid"); erro.hidden = true;
        if (nome.length < 2){ erro.textContent = "Escreva o seu nome."; erro.hidden = false; iNome.setAttribute("aria-invalid","true"); iNome.focus(); return; }
        if (!cel){ erro.textContent = "Confira o WhatsApp: DDD e número, como (21) 99999-9999."; erro.hidden = false; iCel.setAttribute("aria-invalid","true"); iCel.focus(); return; }
        r.nome = nome; r.celular = cel;
        gravar();
        if (r.direto){
          medir("contato_direto", { origem: origem });
          var t = (window.GARDEN_SAUDACAO || "Olá! Vim pelo site e gostaria de agendar uma visita ao Espaço Garden.");
          t = t.replace(/^Olá!/, "Olá! Sou " + nome + ".") + " [direto-" + origem + marca() + "]";
          abrirWhatsApp(wa(t));
        } else {
          medir("generate_lead", { oferta: r.proposta || r.formato || "", evento: r.tipo, quando: r.quando, pessoas: r.convidados, origem: origem });
          abrirWhatsApp(wa(mensagem()));
        }
        $(".funil__barra span").style.width = "100%";
        d.close();
      };
      setTimeout(function(){ (iNome.value ? iCel : iNome).focus(); }, 50);
      return;
    }
    seguir.hidden = true;
    $(".funil__titulo").textContent = T[k].q;
    var grade = doc.createElement("div"); grade.className = "funil__opcoes"; grade.setAttribute("role","list");
    T[k].ops.forEach(function(o){
      var b = doc.createElement("button"); b.type = "button"; b.className = "funil__op"; b.setAttribute("role","listitem");
      if (r[k] === o[0]) b.classList.add("is-marcada");
      var s = doc.createElement("strong"); s.textContent = o[1]; b.appendChild(s);
      if (o[2]){ var sm = doc.createElement("small"); sm.textContent = o[2]; b.appendChild(sm); }
      b.addEventListener("click", function(){
        r[k] = o[0];
        if (k === "tipo"){ if (o[0] === "empresa") delete r.proposta; else delete r.formato; }
        /* 14/11/2026: cada resposta conta uma vez por abertura, para ver em que pergunta a pessoa para */
        if (!vistos[k]){ vistos[k] = 1; medir("funil_resposta", { passo: k, valor: o[0], origem: origem }); }
        b.classList.add("is-marcada");
        setTimeout(function(){ i++; if (seq[i]) render(); else concluirSemContato(); }, 180);
      });
      grade.appendChild(b);
    });
    corpo.appendChild(grade);
    /* 10/12: sem a tela de contato, a última pergunta avisa que o próximo toque abre o WhatsApp */
    if (!CONTATO_NO_SITE && i === seq.length - 1 && r.tipo !== "empresa"){
      var dica = doc.createElement("p"); dica.className = "funil__dica";
      dica.textContent = "Em seguida abrimos o WhatsApp, com horários para a sua visita.";
      corpo.appendChild(dica);
    }
    var primeiro = grade.querySelector("button"); if (primeiro) setTimeout(function(){ primeiro.focus(); }, 50);
  }

  function abrir(org, preset, prop, quando){
    origem = org || pagina; r = {}; i = 0; vistos = {};
    sessao = novaSessao(); parciais = 0; ultimoParcial = ""; concluido = false; fecharParcial = null; clearTimeout(espera);
    if (!preset && pagina === "noivas-e-debutantes") preset = "festa";
    pre = !!preset;
    if (preset){ r.tipo = preset; i = 1; }
    if (prop) r.proposta = prop;
    /* 06/12: a data respondida nos botões do topo da página já vale como 2ª resposta */
    if (quando && preset){ r.quando = quando; i = 2; }
    render();
    medir("funil_iniciado", { origem: origem });
    if (r.quando){ vistos.quando = 1; medir("funil_resposta", { passo: "quando", valor: r.quando, origem: origem }); }
    if (typeof d.showModal === "function") d.showModal(); else d.setAttribute("open","");
  }

  /* 12/12: fechar o funil, trocar de aba ou sair da página com WhatsApp válido digitado salva o incompleto na hora */
  var fecharParcial = null;
  function saindo(){ if (fecharParcial) fecharParcial(); }
  d.addEventListener("close", saindo);
  window.addEventListener("pagehide", saindo);
  doc.addEventListener("visibilitychange", function(){ if (doc.visibilityState === "hidden") saindo(); });
  window.addEventListener("online", reenviar);
  reenviar();   /* o que ficou na fila de uma visita anterior sai agora */

  $(".funil__fechar").addEventListener("click", function(){ d.close(); });
  $(".funil__voltar").addEventListener("click", function(){ if (i > 0){ i--; render(); } });
  d.addEventListener("click", function(e){ if (e.target === d) d.close(); });
  $(".funil__pular").addEventListener("click", function(e){
    e.preventDefault();
    /* 01/12/2026: quem pula as perguntas também deixa nome e WhatsApp antes */
    var guardado = { nome: r.nome, celular: r.celular };
    r = { direto: true, nome: guardado.nome, celular: guardado.celular }; i = 0; render();
  });

  /* todo botão de WhatsApp do site passa pelo funil */
  var presetPagina = pagina === "corporativo" ? "empresa" : null;
  doc.addEventListener("click", function(e){
    var a = e.target.closest && e.target.closest(".js-whats");
    if (!a || e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault();
    var org = a.dataset.origem || pagina;
    var preset = presetPagina;
    if (/debutante/.test(org)) preset = "15anos";
    else if (/casamento/.test(org)) preset = "casamento";
    var prop = /-(diamante|soft)$/.test(org) ? org.split("-").pop() : null;
    abrir(org, preset, prop, a.dataset.quando || "");
  }, true);

  window.GardenFunil = { abrir: abrir, abrirWhatsApp: abrirWhatsApp, celular: celularOuApp };
})();
