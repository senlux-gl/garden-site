"""Testes reais (Playwright, Chromium) do funil do Espaço Garden.

Nada sai para sistema real: todo pedido para fora do servidor local é interceptado.
- POST do cadastro (garden.senlux.com.br) é respondido aqui, sem enviar.
- wa.me é respondido por uma página falsa, sem mensagem real.
- Google, Meta e CDN são bloqueados; o que o site manda para gtag/fbq é gravado para conferir que não leva nome nem telefone.

Rodar (do repo):
  LD_LIBRARY_PATH=<libs do navegador> python3 .agent/testes/test_funil.py [--shots DIR]
"""
import json, os, re, sys, threading, functools, traceback
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from urllib.parse import urlparse, parse_qs, unquote
from playwright.sync_api import sync_playwright

RAIZ = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
NOME = "Mariana Teste"
CEL = "21987654321"
CEL_DIG = "5521987654321"

UA = {
    "iphone_safari": "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1",
    "iphone_instagram": "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/21F90 Instagram 330.0.0.27.92 (iPhone14,5; iOS 17_5; pt_BR; pt; scale=3.00; 1170x2532; 600000000)",
    "android_chrome": "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
    "android_instagram": "Mozilla/5.0 (Linux; Android 14; SM-S918B Build/UP1A.231005.007; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36 Instagram 330.0.0.40.92 Android",
    "ipad_desktop_mode": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15",
    "desktop_chrome": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
}

# grava gtag (dataLayer) e fbq antes do site carregar, sobrevive só enquanto a página vive;
# cada chamada também vai para o Python por binding, para não perder na troca de página.
REGISTRO_JS = r"""
(() => {
  const envia = (canal, args) => { try { window.__registro(canal, JSON.stringify(Array.from(args))); } catch(e){} };
  let dl = [];
  const pushOrig = Array.prototype.push;
  Object.defineProperty(window, 'dataLayer', { configurable: true,
    get(){ return dl; },
    set(v){ dl = v; dl.push = function(){ for (const a of arguments) envia('gtag', a); return pushOrig.apply(dl, arguments); }; } });
  window.dataLayer = [];
  let fb;
  Object.defineProperty(window, 'fbq', { configurable: true,
    get(){ return fb; },
    set(f){ const w = function(){ envia('fbq', arguments); return f.apply(this, arguments); }; Object.assign(w, f); fb = w; } });
})();
"""


class Servidor:
    def __enter__(self):
        class Quieto(SimpleHTTPRequestHandler):
            def log_message(self, *a): pass
        h = functools.partial(Quieto, directory=RAIZ)
        self.srv = ThreadingHTTPServer(("127.0.0.1", 0), h)
        threading.Thread(target=self.srv.serve_forever, daemon=True).start()
        self.base = "http://127.0.0.1:%d" % self.srv.server_address[1]
        return self

    def __exit__(self, *a):
        self.srv.shutdown()


class Sessao:
    """Um contexto de navegador com tudo de fora interceptado."""

    def __init__(self, browser, base, ua_key, vw=390, vh=844, popup_bloqueado=False):
        self.base = base
        self.cadastros, self.wa, self.track, self.externos = [], [], [], []
        mobile = ua_key not in ("desktop_chrome",)
        opts = dict(user_agent=UA[ua_key], viewport={"width": vw, "height": vh},
                    has_touch=mobile, is_mobile=mobile and ua_key != "ipad_desktop_mode", locale="pt-BR")
        self.ctx = browser.new_context(**opts)
        self.ctx.expose_binding("__registro", lambda src, canal, a: self.track.append((canal, a)))
        self.ctx.add_init_script(REGISTRO_JS)
        if ua_key == "ipad_desktop_mode":
            self.ctx.add_init_script("Object.defineProperty(navigator,'maxTouchPoints',{get:()=>5});")
        if popup_bloqueado:
            self.ctx.add_init_script("window.open = function(){ window.__abriu = (window.__abriu||0)+1; return null; };")
        self.ctx.route("**/*", self._rota)
        self.popups = []
        self.ctx.on("page", lambda p: self.popups.append(p))
        self.page = self.ctx.new_page()
        self.popups.clear()

    def _rota(self, route):
        req = route.request
        u = req.url
        if u.startswith(self.base):
            return route.continue_()
        if "garden.senlux.com.br" in u:
            self.cadastros.append({"metodo": req.method, "corpo": req.post_data, "keepalive": None, "url": u})
            return route.fulfill(status=200, headers={"Access-Control-Allow-Origin": "*", "Content-Type": "application/json"}, body='{"ok":true}')
        if u.startswith("https://wa.me/") or "api.whatsapp.com" in u:
            self.wa.append(u)
            return route.fulfill(status=200, content_type="text/html", body="<title>wa-stub</title><p>whatsapp falso</p>")
        self.externos.append(u)
        return route.abort()

    def abrir_pagina(self, caminho="/"):
        self.page.goto(self.base + caminho, wait_until="domcontentloaded")
        self.page.wait_for_function("!!window.GardenFunil")

    def abrir_funil(self, seletor):
        self.page.evaluate("s => document.querySelector(s).click()", seletor)
        self.page.wait_for_selector("dialog.funil[open]")

    def escolher(self, texto):
        self.page.locator("dialog.funil .funil__op", has_text=texto).first.click()
        self.page.wait_for_timeout(260)

    def preencher(self, nome, cel):
        self.page.fill("dialog.funil input[name=nome]", nome)
        self.page.fill("dialog.funil input[name=celular]", cel)

    def botao_final(self):
        return self.page.locator("dialog.funil .funil__seguir")

    def fechar(self):
        self.ctx.close()


def texto_wa(url):
    q = parse_qs(urlparse(url).query)
    return q.get("text", [""])[0]


def sem_pii(s):
    tudo = " ".join(a for _, a in s.track) + " " + " ".join(s.externos)
    dig = re.sub(r"\D", "", tudo)
    assert NOME.split()[0] not in tudo, "nome apareceu na medição"
    assert CEL not in dig and "987654321" not in dig, "telefone apareceu na medição"


def eventos(s):
    return " ".join(a for _, a in s.track)


# --------------------------------------------------------------------------- testes
TESTES = []
def teste(f):
    TESTES.append(f); return f


def fluxo_normal(s, origem="home-hero", caminho="/"):
    s.abrir_pagina(caminho)
    s.abrir_funil("[data-origem='%s']" % origem)
    s.escolher("Casamento"); s.escolher("Em 2027"); s.escolher("De 100 a 150"); s.escolher("Diamante")
    s.page.wait_for_selector("dialog.funil input[name=nome]")
    s.preencher(NOME, CEL)


def checa_mesma_aba(s):
    s.page.wait_for_url(re.compile(r"^https://wa\.me/"), timeout=5000)
    s.page.wait_for_timeout(300)
    assert s.popups == [], "abriu nova janela no celular: %r" % [p.url for p in s.popups]
    assert len(s.ctx.pages) == 1, "mais de uma janela no celular"
    assert len(s.wa) == 1, "wa.me chamado %d vezes" % len(s.wa)


def checa_nova_aba(s):
    s.page.wait_for_timeout(600)
    assert len(s.popups) == 1, "desktop deveria abrir 1 aba nova, abriu %d" % len(s.popups)
    assert s.popups[0].url.startswith("https://wa.me/"), s.popups[0].url
    assert s.page.url.startswith(s.base), "desktop saiu do site: " + s.page.url
    assert s.popups[0].evaluate("window.opener") is None, "nova aba ficou com window.opener"


def checa_cadastro(s, direto=False):
    assert len(s.cadastros) == 1, "cadastro: %d POST" % len(s.cadastros)
    c = s.cadastros[0]
    assert c["metodo"] == "POST"
    corpo = json.loads(c["corpo"])
    assert corpo["nome"] == NOME and corpo["celular"] == CEL_DIG, corpo
    if not direto:
        assert corpo["evento"] == "casamento" and corpo["quando"] == "2027" and corpo["proposta"] == "diamante", corpo


for ua in ("iphone_safari", "iphone_instagram", "android_chrome", "android_instagram", "ipad_desktop_mode"):
    def _normal(b, base, ua=ua):
        s = Sessao(b, base, ua)
        try:
            fluxo_normal(s)
            bt = s.botao_final()
            assert bt.inner_text().strip() == "Solicitar visita no WhatsApp", bt.inner_text()
            assert "Consultar data" not in s.page.inner_text("dialog.funil")
            bt.click()
            checa_mesma_aba(s)
            checa_cadastro(s)
            t = texto_wa(s.wa[0])
            assert t.startswith("Olá! Sou %s" % NOME) and "[funil-home-hero]" in t, t
            assert "generate_lead" in eventos(s) and '"Lead"' in eventos(s), "lead não medido"
            sem_pii(s)
        finally:
            s.fechar()
    _normal.__name__ = "normal_mesma_aba_" + ua
    teste(_normal)

    def _direto(b, base, ua=ua):
        s = Sessao(b, base, ua)
        try:
            s.abrir_pagina("/")
            s.abrir_funil("[data-origem='home-flutuante']")
            s.page.click("dialog.funil .funil__pular")
            s.page.wait_for_selector("dialog.funil input[name=nome]")
            assert s.botao_final().inner_text().strip() == "Abrir o WhatsApp"
            s.preencher(NOME, CEL)
            s.botao_final().click()
            checa_mesma_aba(s)
            checa_cadastro(s, direto=True)
            t = texto_wa(s.wa[0])
            assert t.startswith("Olá! Sou %s." % NOME) and "[direto-home-flutuante]" in t, t
            assert "contato_direto" in eventos(s) and '"Contact"' in eventos(s), "contato direto não medido"
            sem_pii(s)
        finally:
            s.fechar()
    _direto.__name__ = "direto_mesma_aba_" + ua
    teste(_direto)


@teste
def normal_desktop_nova_aba(b, base):
    s = Sessao(b, base, "desktop_chrome", 1440, 900)
    try:
        fluxo_normal(s)
        s.botao_final().click()
        checa_nova_aba(s)
        checa_cadastro(s)
        assert "[funil-home-hero]" in texto_wa(s.popups[0].url)
        assert not s.page.is_visible("dialog.funil[open]"), "funil não fechou"
        sem_pii(s)
    finally:
        s.fechar()


@teste
def direto_desktop_nova_aba(b, base):
    s = Sessao(b, base, "desktop_chrome", 1440, 900)
    try:
        s.abrir_pagina("/portfolio/")
        s.abrir_funil("[data-origem='portfolio-topo']")
        s.page.click("dialog.funil .funil__pular")
        s.preencher(NOME, CEL)
        s.botao_final().click()
        checa_nova_aba(s)
        checa_cadastro(s, direto=True)
        assert "[direto-portfolio-topo]" in texto_wa(s.popups[0].url)
        sem_pii(s)
    finally:
        s.fechar()


@teste
def desktop_popup_bloqueado_cai_na_mesma_aba(b, base):
    s = Sessao(b, base, "desktop_chrome", 1440, 900, popup_bloqueado=True)
    try:
        fluxo_normal(s)
        s.botao_final().click()
        checa_mesma_aba(s)
        checa_cadastro(s)
    finally:
        s.fechar()


@teste
def corporativo_proposta_desktop(b, base):
    s = Sessao(b, base, "desktop_chrome", 1440, 900)
    try:
        s.abrir_pagina("/corporativo/")
        s.abrir_funil("[data-origem='corporativo-hero']")
        s.escolher("Em 2027"); s.escolher("De 50 a 99"); s.escolher("Confraternização")
        assert s.botao_final().inner_text().strip() == "Receber proposta no WhatsApp"
        s.preencher(NOME, CEL)
        s.botao_final().click()
        checa_nova_aba(s)
        assert "[funil-corporativo-hero]" in texto_wa(s.popups[0].url)
    finally:
        s.fechar()


@teste
def noivas_mobile_preset_casamento(b, base):
    s = Sessao(b, base, "iphone_instagram")
    try:
        s.abrir_pagina("/noivas-e-debutantes/?utm_campaign=casamento-teste&utm_source=meta")
        s.abrir_funil("[data-origem^='noivas-'][data-origem$='-hero']")
        s.escolher("Em 2027"); s.escolher("De 100 a 150"); s.escolher("Soft")
        assert s.botao_final().inner_text().strip() == "Solicitar visita no WhatsApp"
        s.preencher(NOME, CEL)
        s.botao_final().click()
        checa_mesma_aba(s)
        t = texto_wa(s.wa[0])
        assert "Evento: Casamento" in t and "[funil-noivas-casamento-hero-meta-casamento-teste]" in t, t
        sem_pii(s)
    finally:
        s.fechar()


@teste
def campos_obrigatorios_e_erro(b, base):
    s = Sessao(b, base, "iphone_safari")
    try:
        fluxo_normal(s)
        erro = s.page.locator("dialog.funil .funil__erro")
        s.preencher("", "")
        s.botao_final().click()
        assert erro.is_visible() and "nome" in erro.inner_text(), erro.inner_text()
        assert s.page.get_attribute("input[name=nome]", "aria-invalid") == "true"
        s.preencher("A", CEL)
        s.botao_final().click()
        assert "nome" in erro.inner_text()
        s.preencher(NOME, "2199")
        s.botao_final().click()
        assert erro.is_visible() and "WhatsApp" in erro.inner_text(), erro.inner_text()
        assert s.page.get_attribute("input[name=celular]", "aria-invalid") == "true"
        s.preencher(NOME, "(21) 3456-78")
        s.botao_final().click()
        assert "WhatsApp" in erro.inner_text()
        s.page.wait_for_timeout(300)
        assert s.cadastros == [] and s.wa == [] and s.popups == [], "saiu algo com campo inválido"
        assert s.page.url.startswith(base)
        # máscara do telefone
        s.page.fill("input[name=celular]", "")
        s.page.type("input[name=celular]", CEL)
        assert s.page.input_value("input[name=celular]") == "(21) 98765-4321"
        s.botao_final().click()
        checa_mesma_aba(s)
    finally:
        s.fechar()


@teste
def tracking_sem_pii_e_eventos_do_funil(b, base):
    s = Sessao(b, base, "desktop_chrome", 1440, 900)
    try:
        fluxo_normal(s)
        s.botao_final().click()
        s.page.wait_for_timeout(500)
        ev = eventos(s)
        for nome in ("funil_iniciado", "funil_resposta", "generate_lead", "FunilIniciado", "FunilResp_tipo", '"Lead"'):
            assert nome in ev, "faltou evento " + nome
        sem_pii(s)
        assert not any("garden.senlux" in u for u in s.externos)
    finally:
        s.fechar()


@teste
def helper_unico_no_codigo(b, base):
    src = open(os.path.join(RAIZ, "js", "garden-funil.js"), encoding="utf-8").read()
    assert src.count("window.open(") == 1, "window.open deve existir só dentro do helper"
    assert src.count("abrirWhatsApp(wa(") == 2, "as duas saídas devem usar o helper"
    assert "keepalive: true" in src and "gravar();" in src


@teste
def horarios_ate_17h30(b, base):
    achados = []
    for dp, _, fs in os.walk(RAIZ):
        if "/.git" in dp or "/.agent" in dp:
            continue
        for f in fs:
            if f.endswith((".html", ".js", ".txt")):
                t = open(os.path.join(dp, f), encoding="utf-8", errors="ignore").read()
                for m in re.finditer(r"18h|\"18:00\"", t):
                    achados.append("%s:%s" % (os.path.relpath(os.path.join(dp, f), RAIZ), t[max(0, m.start()-30):m.end()]))
    assert not achados, "ainda tem 18h: %s" % achados
    idx = open(os.path.join(RAIZ, "index.html"), encoding="utf-8").read()
    assert '"closes":"17:30"' in idx
    s = Sessao(b, base, "desktop_chrome", 1440, 900)
    try:
        for p in ("/", "/noivas-e-debutantes/", "/corporativo/", "/portfolio/"):
            s.abrir_pagina(p)
            assert "17h30" in s.page.content(), p
    finally:
        s.fechar()


def main():
    shots = None
    if "--shots" in sys.argv:
        shots = sys.argv[sys.argv.index("--shots") + 1]
    so = [a for a in sys.argv[1:] if a.startswith("-k=")]
    ok = falha = 0
    with Servidor() as srv, sync_playwright() as p:
        b = p.chromium.launch()
        for t in TESTES:
            if so and so[0][3:] not in t.__name__:
                continue
            try:
                t(b, srv.base); ok += 1; print("PASS", t.__name__)
            except Exception as e:
                falha += 1; print("FAIL", t.__name__, "->", (str(e) or traceback.format_exc()).splitlines()[0][:220])
        if shots:
            os.makedirs(shots, exist_ok=True)
            for ua, w, h in (("iphone_safari", 390, 844), ("desktop_chrome", 1440, 900)):
                s = Sessao(b, srv.base, ua, w, h)
                fluxo_normal(s)
                s.page.wait_for_timeout(500)
                s.page.screenshot(path=os.path.join(shots, "funil-final-%d.png" % w))
                s.page.click("dialog.funil .funil__fechar")
                s.abrir_funil("[data-origem='home-hero']")
                s.page.click("dialog.funil .funil__pular")
                s.page.wait_for_timeout(400)
                s.page.screenshot(path=os.path.join(shots, "funil-direto-%d.png" % w))
                s.fechar()
            print("screenshots em", shots)
        b.close()
    print("\n%d passaram, %d falharam" % (ok, falha))
    sys.exit(1 if falha else 0)


if __name__ == "__main__":
    main()
