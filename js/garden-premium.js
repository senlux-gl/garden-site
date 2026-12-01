/* Espaço Garden · acabamento premium (01/12/2026). Camada só visual: não envia dados e não muda texto.
   Rolagem suave (Lenis) só no computador e sem "reduzir movimento"; no celular a rolagem é a do aparelho.
   Sem as bibliotecas, só os detalhes parados continuam. */
(function(){
  "use strict";
  var doc = document, root = doc.documentElement, w = window;
  var calmo = matchMedia("(prefers-reduced-motion: reduce)").matches;
  var fino = matchMedia("(hover: hover) and (pointer: fine)").matches;
  if (!calmo) root.classList.add("pm-on");

  /* textura de filme */
  var grao = doc.createElement("div"); grao.className = "pm-grao"; grao.setAttribute("aria-hidden", "true");
  doc.body.appendChild(grao);

  /* topo que se compacta */
  var topo = doc.querySelector(".topo");
  if (topo){
    var marcar = function(){ topo.classList.toggle("pm-rolado", (w.scrollY || 0) > 24); };
    addEventListener("scroll", marcar, { passive:true }); marcar();
  }

  /* moldura dourada nos cartões e brilho nos botões */
  doc.querySelectorAll(".caminho").forEach(function(c){
    if (c.classList.contains("caminho--texto") || c.querySelector(".pm-moldura")) return;
    var m = doc.createElement("span"); m.className = "pm-moldura"; m.setAttribute("aria-hidden", "true"); c.appendChild(m);
  });
  doc.querySelectorAll(".btn:not(.btn--vazado)").forEach(function(b){
    if (b.querySelector(".pm-brilho")) return;
    var s = doc.createElement("span"); s.className = "pm-brilho"; s.setAttribute("aria-hidden", "true"); b.appendChild(s);
  });

  if (calmo) return;

  /* "Ver" que segue o cursor nas fotos */
  if (fino){
    var alvos = doc.querySelectorAll(".caminho:not(.caminho--texto), .galeria__item figure");
    if (alvos.length){
      var cur = doc.createElement("div"); cur.className = "pm-cursor"; cur.setAttribute("aria-hidden", "true");
      cur.innerHTML = "<span>Ver</span>"; doc.body.appendChild(cur);
      var x = -200, y = -200, cx = -200, cy = -200, s = 0, alvoS = 0, rodando = false;
      var passo = function(){
        cx += (x - cx) * .18; cy += (y - cy) * .18; s += (alvoS - s) * .16;
        cur.style.transform = "translate3d(" + cx.toFixed(1) + "px," + cy.toFixed(1) + "px,0) scale(" + s.toFixed(3) + ")";
        if (Math.abs(alvoS - s) > .002 || Math.abs(x - cx) > .3 || Math.abs(y - cy) > .3) requestAnimationFrame(passo);
        else rodando = false;
      };
      var mexer = function(){ if (!rodando){ rodando = true; requestAnimationFrame(passo); } };
      addEventListener("pointermove", function(e){ x = e.clientX; y = e.clientY; mexer(); }, { passive:true });
      alvos.forEach(function(a){
        a.style.cursor = "none";
        a.addEventListener("pointerenter", function(e){ x = cx = e.clientX; y = cy = e.clientY; alvoS = 1; mexer(); });
        a.addEventListener("pointerleave", function(){ alvoS = 0; mexer(); });
      });
    }
  }

  /* rolagem suave no computador, junto com o GSAP da página */
  var ligarLenis = function(){
    if (!fino || !w.Lenis || w.innerWidth < 900) return;
    var lenis = new w.Lenis({ lerp:.085, wheelMultiplier:.95, smoothWheel:true, anchors:{ offset:-72 } });
    w.GardenLenis = lenis;
    if (w.gsap && w.ScrollTrigger){
      lenis.on("scroll", w.ScrollTrigger.update);
      w.gsap.ticker.add(function(t){ lenis.raf(t * 1000); });
      w.gsap.ticker.lagSmoothing(0);
    } else {
      var raf = function(t){ lenis.raf(t); requestAnimationFrame(raf); }; requestAnimationFrame(raf);
    }
    /* o funil (diálogo) rola por conta própria */
    var funil = doc.querySelector("dialog.funil");
    if (funil){
      funil.setAttribute("data-lenis-prevent", "");
      new MutationObserver(function(){ funil.open ? lenis.stop() : lenis.start(); }).observe(funil, { attributes:true, attributeFilter:["open"] });
    }
  };
  if (doc.readyState === "complete") ligarLenis(); else addEventListener("load", ligarLenis);
})();
