/* Espaço Garden · hero que "entra" (12/12/2026). Só visual: lê a rolagem e escreve três números no hero.
   Sem biblioteca, para rodar igual no celular. Com "reduzir movimento" nada se move e o arco fica aberto de leve. */
(function(){
  "use strict";
  var hero = document.querySelector("[data-entrar]");
  if (!hero) return;
  var calmo = matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* a trilha "Início › ..." empurra o hero: o texto sobe essa altura, para o botão ficar na primeira tela */
  var migalha = document.querySelector(".migalha");
  var medirMigalha = function(){ if (migalha) hero.style.setProperty("--migalhas", migalha.offsetHeight + "px"); };
  medirMigalha();

  /* fotos de dentro do portão: a primeira entra logo depois da fachada; a segunda, quando a rolagem começa */
  var pedir1 = function(sel){
    hero.querySelectorAll(sel + " img[data-src]").forEach(function(im){
      im.addEventListener("load", function(){ im.classList.add("is-pronta"); }, { once:true });
      if (im.getAttribute("data-srcset")) im.srcset = im.getAttribute("data-srcset");
      im.src = im.getAttribute("data-src");
      im.removeAttribute("data-src"); im.removeAttribute("data-srcset");
    });
  };
  var primeira = function(){ setTimeout(function(){ pedir1(".entrar__arco--1"); }, 250); };
  if (document.readyState === "complete") primeira(); else addEventListener("load", primeira);
  if (calmo) return;

  var pista = hero.querySelector(".entrar__pista");
  var palco = hero.querySelector(".entrar__palco");
  var corrida = hero.querySelector(".entrar__corrida");
  if (!pista || !palco || !corrida) return;
  hero.classList.add("entrar-on");

  var pedido = false;
  var chamar = function(){ if (pedido) return; pedido = true; pedir1(".entrar__arco--2"); };
  ["scroll", "touchstart", "wheel", "keydown"].forEach(function(e){ addEventListener(e, chamar, { passive:true, once:true }); });
  setTimeout(chamar, 9000);

  var topoPalco = 0, alcance = 1, pendente = false, ultimo = "";
  var clamp = function(v){ return v < 0 ? 0 : v > 1 ? 1 : v; };
  var medir = function(){
    topoPalco = parseFloat(getComputedStyle(palco).top) || 0;
    alcance = Math.max(1, corrida.offsetHeight);
  };
  var quadro = function(){
    pendente = false;
    var r = pista.getBoundingClientRect();
    if (r.bottom < -50 || r.top > innerHeight + 50) return;
    var p = clamp((topoPalco - r.top) / alcance);
    var t1 = clamp(p / .5), t2 = clamp((p - .5) / .5);
    var chave = p.toFixed(3);
    if (chave === ultimo) return; ultimo = chave;
    hero.style.setProperty("--p", p.toFixed(3));
    hero.style.setProperty("--t1", t1.toFixed(3));
    hero.style.setProperty("--t2", t2.toFixed(3));
  };
  var pedir = function(){ if (!pendente){ pendente = true; requestAnimationFrame(quadro); } };
  addEventListener("scroll", pedir, { passive:true });
  addEventListener("resize", function(){ medirMigalha(); medir(); ultimo = ""; pedir(); }, { passive:true });
  medir(); quadro();
})();
