"""Captura do contato incompleto do funil do Garden (12/12/2026). Playwright + Chromium, tudo local.

Prova: (1) WhatsApp válido digitado sem terminar é salvo como "incompleto" com o passo; (2) quem continua
atualiza o mesmo registro, sem duplicar, nos dois destinos; (3) com a rede ou o servidor fora, o envio fica
na fila do navegador e sai depois; (4) quem termina segue idêntico ao main (mesma mensagem do WhatsApp,
mesma medição, mesmo cadastro); (5) nome e telefone nunca vão para a Meta ou o Google.

Nada sai da máquina: o site é servido do disco sob o domínio do Garden por interceptação; o sistema do Garden
e o n8n são simulados aqui (com a mesma regra de junção pelo celular); Google, Meta e wa.me são bloqueados.
Rodar do repo: python3 .agent/testes/test_captura_parcial.py
"""
import json, mimetypes, os, re, subprocess, sys, traceback
from urllib.parse import urlparse, parse_qs
from playwright.sync_api import sync_playwright

RAIZ = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
SITE = "https://espacogardeneventos.com.br"
CADASTRO = "https://garden.senlux.com.br/v1/publico/cadastro-site"
SEGUNDO = "https://n8n-teste.invalid/webhook/garden-site-parcial"
NOME, CEL, CEL_DIG = "Mariana Ficticia", "21987654321", "5521987654321"
NOVAS = {"estado", "passo", "sessao", "aviso"}   # campos que a candidata acrescenta ao cadastro
UA_CEL = ("Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) "
          "Mobile/21F90 Instagram 330.0.0.27.92")
UA_PC = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
BASE_JS = subprocess.run(["git", "-C", RAIZ, "show", "origin/main:js/garden-funil.js"],
                         capture_output=True, text=True, check=True).stdout

REGISTRO_JS = r"""
(() => {
  const envia = (canal, args) => { try { window.__registro(canal, JSON.stringify(Array.from(args))); } catch(e){} };
  let dl = []; const push = Array.prototype.push;
  Object.defineProperty(window, 'dataLayer', { configurable: true, get(){ return dl; },
    set(v){ dl = v; dl.push = function(){ for (const a of arguments) envia('gtag', a); return push.apply(dl, arguments); }; } });
  let fb;
  Object.defineProperty(window, 'fbq', { configurable: true, get(){ return fb; },
    set(f){ const w = function(){ envia('fbq', arguments); return f.apply(this, arguments); }; Object.assign(w, f); fb = w; } });
})();
"""


class Destino:
    """Simula a regra de hoje do sistema do Garden: junta pelo celular, resposta vazia não apaga a anterior;
    e a regra proposta: 'completo' nunca volta para 'incompleto'."""
    def __init__(self):
        self.linhas, self.posts, self.status = {}, [], 204

    def receber(self, corpo):
        self.posts.append(corpo)
        if self.status == "abort" or self.status >= 300:
            return self.status
        antes = self.linhas.get(corpo["celular"])
        if antes:
            for k, v in corpo.items():
                if v or k not in antes:
                    antes[k] = v
            if antes.get("_completo"):
                antes["estado"] = "completo"
            antes["vezes"] += 1
        else:
            self.linhas[corpo["celular"]] = dict(corpo, vezes=1)
        if corpo.get("estado") == "completo":
            self.linhas[corpo["celular"]]["_completo"] = True
        return self.status


class Sessao:
    def __init__(self, browser, celular=True, js=None, segundo=True, ctx=None):
        self.track, self.wa, self.externos = [], [], []
        self.cad, self.seg, self.js = Destino(), Destino(), js
        self.ctx = ctx or browser.new_context(user_agent=UA_CEL if celular else UA_PC, locale="pt-BR",
                                              viewport={"width": 390 if celular else 1440, "height": 844},
                                              is_mobile=celular, has_touch=celular)
        self.ctx.expose_binding("__registro", lambda src, canal, a: self.track.append((canal, a)))
        self.ctx.add_init_script(REGISTRO_JS)
        if segundo:
            self.ctx.add_init_script("window.GARDEN_CAPTURA = { segundo: %s };" % json.dumps(SEGUNDO))
        self.ctx.route("**/*", self._rota)
        self.popups = []
        self.ctx.on("page", lambda p: self.popups.append(p))
        self.page = self.ctx.new_page()
        self.popups.clear()

    def _rota(self, route):
        req, u = route.request, route.request.url
        cors = {"Access-Control-Allow-Origin": SITE, "Access-Control-Allow-Methods": "POST",
                "Access-Control-Allow-Headers": "Content-Type"}
        if u.startswith(SITE):
            caminho = urlparse(u).path
            if caminho.endswith("/"):
                caminho += "index.html"
            if caminho == "/js/garden-funil.js" and self.js is not None:
                return route.fulfill(status=200, content_type="application/javascript", body=self.js)
            arq = os.path.join(RAIZ, caminho.lstrip("/"))
            if not os.path.isfile(arq):
                return route.fulfill(status=404, body="")
            tipo = mimetypes.guess_type(arq)[0] or "application/octet-stream"
            return route.fulfill(status=200, content_type=tipo, body=open(arq, "rb").read())
        for alvo, dest in ((CADASTRO, self.cad), (SEGUNDO, self.seg)):
            if u.startswith(alvo):
                if req.method == "OPTIONS":
                    return route.fulfill(status=204, headers=cors, body="")
                st = dest.receber(json.loads(req.post_data))
                if st == "abort":
                    return route.abort()
                return route.fulfill(status=st, headers=cors, body="")
        if u.startswith("https://wa.me/"):
            self.wa.append(u)
            return route.fulfill(status=200, content_type="text/html", body="<title>wa</title>")
        self.externos.append(u)
        return route.abort()

    def abrir(self, caminho="/"):
        self.page.goto(SITE + caminho, wait_until="domcontentloaded")
        self.page.wait_for_function("!!window.GardenFunil")

    def ate_contato(self, caminho="/", origem="home-hero"):
        self.abrir(caminho)
        self.page.evaluate("s => document.querySelector(s).click()", "[data-origem='%s']" % origem)
        self.page.wait_for_selector("dialog.funil[open]")
        for t in ("Casamento", "Em 2027", "De 100 a 150"):
            self.page.locator("dialog.funil .funil__op", has_text=t).first.click()
            self.page.wait_for_timeout(260)
        self.page.wait_for_selector("dialog.funil input[name=celular]")

    def digitar(self, nome, cel):
        self.page.fill("dialog.funil input[name=nome]", nome)
        self.page.fill("dialog.funil input[name=celular]", cel)

    def fila(self):
        return json.loads(self.page.evaluate("localStorage.getItem('garden_fila') || '[]'"))

    def eventos(self):
        """medição normalizada: sem o id aleatório do evento"""
        out = []
        for canal, a in self.track:
            s = re.sub(r'"eventID":"[^"]+"', '"eventID":"x"', a)
            s = re.sub(r'"js",\{[^}]*\}|"js","[^"]*"', '"js"', s)
            out.append((canal, s))
        return out

    def sem_pii(self):
        tudo = " ".join(a for _, a in self.track) + " " + " ".join(self.externos)
        assert NOME.split()[0] not in tudo, "nome foi para a medição"
        assert "987654321" not in re.sub(r"\D", "", tudo), "telefone foi para a medição"

    def fechar(self):
        self.ctx.close()


TESTES = []
def teste(f):
    TESTES.append(f); return f


@teste
def parcial_salvo_com_passo_nos_dois_destinos(b):
    s = Sessao(b)
    try:
        s.ate_contato()
        aviso = s.page.inner_text("dialog.funil .funil__dica")
        assert "mesmo se você não terminar" in aviso, aviso
        s.digitar(NOME, CEL)
        s.page.wait_for_timeout(2000)
        for dest in (s.cad, s.seg):
            assert len(dest.posts) == 1, "parcial: %d envios" % len(dest.posts)
            c = dest.posts[0]
            assert c["estado"] == "incompleto" and c["passo"] == "nome", c
            assert c["celular"] == CEL_DIG and c["nome"] == NOME, c
            assert c["evento"] == "casamento" and c["quando"] == "2027" and c["pessoas"] == "100a150", c
        assert s.wa == [], "abriu o WhatsApp sem o toque final"
        s.page.click("dialog.funil .funil__fechar")      # fechar sem mudar nada não manda de novo
        s.page.wait_for_timeout(300)
        assert len(s.cad.posts) == 1, "fechar duplicou o envio"
        assert s.fila() == [], "fila deveria estar vazia depois do 204"
        assert any('"funil_parcial"' in a for _, a in s.track), "parcial não medido"
        s.sem_pii()
    finally:
        s.fechar()


@teste
def parcial_salvo_ao_fechar_antes_do_tempo(b):
    s = Sessao(b)
    try:
        s.ate_contato()
        s.digitar(NOME, CEL)
        s.page.click("dialog.funil .funil__fechar")      # fecha em menos de 1,5 s
        s.page.wait_for_timeout(400)
        assert len(s.cad.posts) == 1 and s.cad.posts[0]["estado"] == "incompleto", s.cad.posts
    finally:
        s.fechar()


@teste
def sem_whatsapp_valido_nada_sai(b):
    s = Sessao(b)
    try:
        s.ate_contato()
        s.digitar(NOME, "2198765")
        s.page.wait_for_timeout(1800)
        s.page.click("dialog.funil .funil__fechar")
        s.page.wait_for_timeout(300)
        assert s.cad.posts == [] and s.seg.posts == [], "salvou sem WhatsApp válido"
    finally:
        s.fechar()


@teste
def continuar_atualiza_o_mesmo_registro(b):
    s = Sessao(b)
    try:
        s.ate_contato()
        s.digitar(NOME, CEL)
        s.page.wait_for_timeout(2000)
        s.page.locator("dialog.funil .funil__seguir").click()
        s.page.wait_for_url(re.compile(r"^https://wa\.me/"), timeout=5000)
        for dest in (s.cad, s.seg):
            assert [p["estado"] for p in dest.posts] == ["incompleto", "completo"], dest.posts
            assert len(dest.linhas) == 1, "duplicou: %d registros" % len(dest.linhas)
            linha = dest.linhas[CEL_DIG]
            assert linha["estado"] == "completo" and linha["vezes"] == 2, linha
            assert dest.posts[0]["sessao"] == dest.posts[1]["sessao"], "sessão diferente no mesmo funil"
        assert len(s.wa) == 1
        s.sem_pii()
    finally:
        s.fechar()


@teste
def parcial_tem_teto_de_dois(b):
    s = Sessao(b)
    try:
        s.ate_contato()
        for n in ("Ana Um", "Ana Dois", "Ana Tres", "Ana Quatro"):
            s.digitar(n, CEL)
            s.page.wait_for_timeout(1800)
        assert len(s.cad.posts) == 2, "parciais: %d (teto 2)" % len(s.cad.posts)
        assert len(s.cad.linhas) == 1
    finally:
        s.fechar()


@teste
def servidor_fora_fica_na_fila_e_reenvia_na_proxima_visita(b):
    s = Sessao(b)
    try:
        s.cad.status = 503
        s.seg.status = "abort"
        s.ate_contato()
        s.digitar(NOME, CEL)
        s.page.wait_for_timeout(2000)
        f = s.fila()
        assert len(f) == 2 and {x["u"] for x in f} == {CADASTRO, SEGUNDO}, f
        assert s.cad.linhas == {} and s.seg.linhas == {}
        s.cad.status = 204; s.seg.status = 204
        s.abrir("/portfolio/")                            # próxima visita, outra página
        s.page.wait_for_timeout(800)
        assert s.fila() == [], "fila não esvaziou depois do reenvio"
        for dest in (s.cad, s.seg):
            assert len(dest.linhas) == 1 and dest.linhas[CEL_DIG]["estado"] == "incompleto", dest.linhas
    finally:
        s.fechar()


@teste
def rede_cai_e_volta_reenvia_sem_recarregar(b):
    s = Sessao(b)
    try:
        s.cad.status = s.seg.status = "abort"            # rede caída: a requisição falha sem resposta
        s.ate_contato()
        s.digitar(NOME, CEL)
        s.page.wait_for_timeout(2000)
        assert len(s.fila()) == 2, s.fila()
        assert s.cad.linhas == {}
        s.cad.status = s.seg.status = 204
        s.page.evaluate("window.dispatchEvent(new Event('online'))")   # o navegador avisa que a rede voltou
        s.page.wait_for_timeout(1000)
        assert s.fila() == [], s.fila()
        assert len(s.cad.linhas) == 1 and len(s.seg.linhas) == 1
    finally:
        s.fechar()


@teste
def fila_nao_duplica_e_completo_substitui_parcial(b):
    s = Sessao(b, celular=False)                          # no computador o site fica aberto (WhatsApp em nova aba)
    try:
        s.cad.status = 503
        s.ate_contato()
        s.digitar(NOME, CEL)
        s.page.wait_for_timeout(2000)
        s.page.locator("dialog.funil .funil__seguir").click()
        s.page.wait_for_timeout(500)
        f = [x for x in s.fila() if x["u"] == CADASTRO]
        assert len(f) == 1 and f[0]["c"]["estado"] == "completo", f
    finally:
        s.fechar()


@teste
def recusa_do_servidor_nao_fica_em_laco(b):
    s = Sessao(b)
    try:
        s.cad.status = 400
        s.ate_contato()
        s.digitar(NOME, CEL)
        s.page.wait_for_timeout(2000)
        assert [x for x in s.fila() if x["u"] == CADASTRO] == [], "400 ficou na fila"
    finally:
        s.fechar()


def percurso_final(b, js, celular, segundo):
    s = Sessao(b, celular=celular, js=js, segundo=segundo)
    try:
        s.ate_contato()
        s.digitar(NOME, CEL)
        s.page.locator("dialog.funil .funil__seguir").click()   # toque rápido, como quem termina
        if celular:
            s.page.wait_for_url(re.compile(r"^https://wa\.me/"), timeout=5000)
        else:
            s.page.wait_for_timeout(800)
        wa = s.wa[0] if s.wa else s.popups[0].url
        posts = [{k: v for k, v in p.items() if k not in NOVAS} for p in s.cad.posts]
        s.sem_pii()
        return {"wa": wa, "posts": posts, "eventos": s.eventos(), "abas": len(s.popups), "seg": len(s.seg.posts)}
    finally:
        s.fechar()


for celular in (True, False):
    def _identico(b, celular=celular):
        antes = percurso_final(b, BASE_JS, celular, segundo=False)
        depois = percurso_final(b, None, celular, segundo=False)
        assert antes["wa"] == depois["wa"], (antes["wa"], depois["wa"])
        assert antes["posts"] == depois["posts"] and len(depois["posts"]) == 1, (antes["posts"], depois["posts"])
        assert antes["eventos"] == depois["eventos"], "medição mudou:\n%r\n%r" % (antes["eventos"], depois["eventos"])
        assert antes["abas"] == depois["abas"]
        com_segundo = percurso_final(b, None, celular, segundo=True)
        assert com_segundo["wa"] == antes["wa"] and com_segundo["seg"] == 1
    _identico.__name__ = "quem_termina_segue_identico_" + ("celular" if celular else "computador")
    teste(_identico)


@teste
def pagina_do_anuncio_teste_b_sem_mudanca(b):
    s = Sessao(b)
    try:
        s.abrir("/noivas-e-debutantes/")
        s.page.evaluate("s => document.querySelector(s).click()", "[data-origem='noivas-hero'][data-quando='2027']")
        s.page.wait_for_selector("dialog.funil[open]")
        s.page.locator("dialog.funil .funil__op", has_text="De 100 a 150").first.click()
        s.page.wait_for_url(re.compile(r"^https://wa\.me/"), timeout=5000)
        assert s.cad.posts == [] and s.seg.posts == [], "teste B não pede telefone, não grava"
    finally:
        s.fechar()


def main():
    falhas = 0
    with sync_playwright() as p:
        b = p.chromium.launch(headless=True)
        for t in TESTES:
            try:
                t(b); print("ok    ", t.__name__)
            except Exception:
                falhas += 1; print("FALHOU", t.__name__); traceback.print_exc()
        b.close()
    print("%d testes, %d falhas" % (len(TESTES), falhas))
    sys.exit(1 if falhas else 0)


if __name__ == "__main__":
    main()
