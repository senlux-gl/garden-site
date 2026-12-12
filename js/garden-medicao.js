/* Espaço Garden: medição do funil (27/10/2026; pixel da Meta em 29/10/2026).
   Só do Garden: GA4, Google Ads e pixel da Meta próprios, nada de KL ou Senlux. Com os IDs vazios não
   carrega nada, então pode ir ao ar antes das contas existirem. Guarda a origem do anúncio (utm, gclid,
   fbclid) na sessão para o funil escrever na mensagem do WhatsApp e a Gabi saber de onde veio.
   Nenhum nome, telefone ou texto da conversa vai para o Google ou para a Meta. */
(function(){
  "use strict";
  /* 06/12: na prévia local nada vai para a Meta, o Google nem o painel */
  if (/^(localhost|127\.|\[::1\])/.test(location.hostname)) return;
  var GA4 = "G-L4E7WECDWE";     /* GA4 do Garden, conta Espaço Garden Eventos (10/12) */
  var ADS = "AW-17529723931";   /* conta Google Ads do Garden 488-654-4893 */
  var ROTULO = { lead: "r7N9CIDDzrAdEJu46aZB", direto: "0hexCIPDzrAdEJu46aZB" };   /* "Garden · Funil concluído (WhatsApp)" e "Garden · WhatsApp direto (site)", criadas em 02/11/2026 */
  var PIXEL = "1099609106029176"; /* pixel "Garden · Site e funil", conta 936427345967738 */
  var PIXEL_NOVO = "968767645936078"; /* 14/11/2026: pixel "Garden Eventos" da conta própria act_1480265543998657, onde a campanha roda; recebe os mesmos eventos */

  var w = window, doc = document;
  var CHAVE = "garden_origem";

  /* origem: o primeiro clique de anúncio da sessão vale */
  var origem = {};
  try { origem = JSON.parse(sessionStorage.getItem(CHAVE) || "{}"); } catch(e){}
  var q = new URLSearchParams(location.search);
  if (q.get("gclid") || q.get("fbclid") || q.get("utm_source")){
    origem = { fonte: q.get("utm_source") || (q.get("gclid") ? "google" : "meta"), campanha: q.get("utm_campaign") || "", gclid: q.get("gclid") || "" };
    try { sessionStorage.setItem(CHAVE, JSON.stringify(origem)); } catch(e){}
  }

  /* 12/12: as bibliotecas do Google e da Meta entram depois que a página carrega ou no primeiro toque,
     o que vier antes. Os eventos ficam na fila (dataLayer e fbq.queue) e nada se perde. */
  var fila = [], soltou = false;
  var soltar = function(){ if (soltou) return; soltou = true; fila.forEach(function(el){ doc.head.appendChild(el); }); };
  var depois = function(el){ if (soltou) doc.head.appendChild(el); else fila.push(el); };
  ["pointerdown","touchstart","keydown","scroll"].forEach(function(ev){ addEventListener(ev, soltar, { once:true, passive:true }); });
  if (doc.readyState === "complete") setTimeout(soltar, 0); else addEventListener("load", function(){ setTimeout(soltar, 0); });

  var google = !!(GA4 || ADS);
  if (google){
    w.dataLayer = w.dataLayer || [];
    w.gtag = function(){ w.dataLayer.push(arguments); };
    var s = doc.createElement("script"); s.async = true;
    s.src = "https://www.googletagmanager.com/gtag/js?id=" + (GA4 || ADS);
    depois(s);
    w.gtag("js", new Date());
    if (GA4) w.gtag("config", GA4);
    if (ADS) w.gtag("config", ADS);
  }

  /* pixel da Meta: PageView em toda página, ViewContent na página da oferta */
  var oferta = location.pathname.indexOf("/corporativo") === 0 ? "corporativo"
             : location.pathname.indexOf("/noivas-e-debutantes") === 0 ? "festas" : "";
  if (PIXEL){
    var f = w.fbq = function(){ f.callMethod ? f.callMethod.apply(f, arguments) : f.queue.push(arguments); };
    if (!w._fbq) w._fbq = f;
    f.push = f; f.loaded = true; f.version = "2.0"; f.queue = [];
    var p = doc.createElement("script"); p.async = true;
    p.src = "https://connect.facebook.net/en_US/fbevents.js";
    depois(p);
    w.fbq("init", PIXEL);
    if (PIXEL_NOVO) w.fbq("init", PIXEL_NOVO);
    w.fbq("track", "PageView");
    if (oferta) w.fbq("track", "ViewContent", { content_name: oferta });
  }

  /* id do evento, para a API de conversões não contar duas vezes quando entrar */
  function idEvento(){ return "g" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }

  function medir(evento, dados){
    dados = dados || {};
    if (google){
      w.gtag("event", evento, dados);
      var rotulo = evento === "generate_lead" ? ROTULO.lead : evento === "contato_direto" ? ROTULO.direto : "";
      if (ADS && rotulo) w.gtag("event", "conversion", { send_to: ADS + "/" + rotulo });
    }
    if (PIXEL){
      var meta = { content_name: dados.oferta || oferta || "", content_category: dados.evento || "" };
      var id = { eventID: idEvento() };
      if (evento === "funil_iniciado") w.fbq("trackCustom", "FunilIniciado", meta, id);
      else if (evento === "generate_lead") w.fbq("track", "Lead", meta, id);
      else if (evento === "contato_direto") w.fbq("track", "Contact", meta, id);
      /* 14/11/2026: uma resposta do funil vira "FunilResp_<pergunta>" (ex.: FunilResp_convidados, valor 100a150),
         para ler pela API em que pergunta a pessoa para. Só a opção marcada; nome e data nunca vão. */
      else if (evento === "funil_resposta" && /^[a-z]+$/.test(dados.passo || ""))
        w.fbq("trackCustom", "FunilResp_" + dados.passo, { content_name: dados.valor || "", content_category: dados.origem || "" }, id);
    }
  }

  /* etiqueta curta para a mensagem do WhatsApp: "google-festas", "meta-festas" ou vazio */
  function etiqueta(){
    if (!origem.fonte) return "";
    return (origem.fonte + (origem.campanha ? "-" + origem.campanha : "")).toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 40);
  }

  w.GardenMedicao = { medir: medir, etiqueta: etiqueta };
})();
