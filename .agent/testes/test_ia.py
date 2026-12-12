"""Testes reais (Playwright, Chromium) da conversa com a Gabi no site (12/12/2026).

O webhook é o servidor de mentira ia-no-site-20261212/teste/servidor_falso.mjs: roda o JS real dos nós do
n8n-gabi-site.json (validação, limites, extração) com um modelo falso. Nada sai para sistema real:
Google, Meta, wa.me e o cadastro do Garden são interceptados; gtag e fbq são gravados para conferir os eventos e
que nome, telefone e texto da conversa nunca aparecem neles.

Rodar (do repo):  python3 .agent/testes/test_ia.py [--shots DIR]
Precisa de: node, playwright (python). O host garden.test aponta para 127.0.0.1 (a medição não roda em localhost).
"""
import json, os, re, subprocess, sys, time, traceback
from urllib.parse import parse_qs, urlparse
sys.path.insert(0, os.path.dirname(__file__))
from test_funil import Servidor, REGISTRO_JS, UA, RAIZ  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402

FALSO = os.environ.get("SERVIDOR_FALSO", os.path.expanduser(
    "~/senlux-brain/projects/senlux/garden/ia-no-site-20261212/teste/servidor_falso.mjs"))
NOME, CEL, CEL_DIG = "Mariana Teste", "(21) 98765-4321", "5521987654321"
HOST = "garden.test"


class Falso:
    def __enter__(self):
        import random
        for _ in range(20):
            porta = random.randint(20000, 40000)
            self.p = subprocess.Popen(["node", FALSO, str(porta)], stdout=subprocess.PIPE, text=True)
            linha = self.p.stdout.readline()
            if "servidor falso" in linha:
                self.url = "http://127.0.0.1:%d/webhook" % porta
                return self
            self.p.kill()
        raise RuntimeError("servidor falso não subiu")

    def __exit__(self, *a):
        self.p.kill()


class Sessao:
    def __init__(self, browser, porta_site, url_ia, ua="iphone_safari", vw=390, vh=844, cfg=None):
        self.base = "http://%s:%d" % (HOST, porta_site)
        self.url_ia = url_ia
        self.cadastros, self.wa, self.track, self.externos = [], [], [], []
        mobile = ua != "desktop_chrome"
        self.ctx = browser.new_context(user_agent=UA[ua], viewport={"width": vw, "height": vh}, has_touch=mobile,
                                       is_mobile=mobile, locale="pt-BR")
        self.ctx.expose_binding("__registro", lambda src, canal, a: self.track.append((canal, a)))
        self.ctx.add_init_script(REGISTRO_JS)
        c = dict(cfg or {}); c.setdefault("url", url_ia)
        self.ctx.add_init_script("window.GARDEN_IA = %s;" % json.dumps(c))
        self.ctx.route("**/*", self._rota)
        self.page = self.ctx.new_page()
        self.reqs = []
        self.page.on("request", lambda r: self.reqs.append(r.url))

    def _rota(self, route):
        u = route.request.url
        if u.startswith(self.base) or u.startswith(self.url_ia.rsplit("/", 1)[0]):
            return route.continue_()
        if "garden.senlux.com.br" in u:
            self.cadastros.append(json.loads(route.request.post_data or "{}"))
            return route.fulfill(status=200, headers={"Access-Control-Allow-Origin": "*", "Content-Type": "application/json"}, body='{"ok":true}')
        if u.startswith("https://wa.me/"):
            self.wa.append(u)
            return route.fulfill(status=200, content_type="text/html", body="<title>wa-stub</title>")
        self.externos.append(u)
        return route.abort()

    def abrir_pagina(self, caminho="/"):
        self.page.goto(self.base + caminho, wait_until="domcontentloaded")
        self.page.wait_for_function("!!window.GardenFunil")

    def tocar(self, seletor):
        self.page.evaluate("s => document.querySelector(s).click()", seletor)

    def falar(self, texto):
        self.page.wait_for_timeout(1300)   # o servidor exige 1,2 s entre mensagens da mesma sessão
        self.page.fill(".gia__texto", texto)
        self.page.press(".gia__texto", "Enter")
        self.page.wait_for_function("() => !document.querySelector('.gia__msg--digitando')", timeout=8000)

    def chip(self, texto):
        self.page.wait_for_timeout(1300)
        self.page.locator(".gia__chip", has_text=texto).first.click()
        self.page.wait_for_function("() => !document.querySelector('.gia__msg--digitando')", timeout=8000)

    def bolhas(self):
        return self.page.locator(".gia__msg").all_inner_texts()

    def ev(self):
        return " ".join(a for _, a in self.track)

    def fechar(self):
        self.ctx.close()


TESTES = []
def teste(f):
    TESTES.append(f); return f


def conversa_completa(s, shots=None, tag=""):
    s.abrir_pagina("/")
    t0 = time.time()
    s.tocar("[data-origem='home-hero']")
    s.page.wait_for_selector(".gia:not([hidden]) .gia__msg", timeout=3000)
    abriu_ms = int((time.time() - t0) * 1000)
    assert abriu_ms < 1500, "painel demorou %d ms" % abriu_ms
    assert "Gabi" in s.bolhas()[0]
    s.chip("Casamento")
    s.chip("Em 2027")
    if shots:
        s.page.screenshot(path=os.path.join(shots, "ia-conversa-%s.png" % tag))
    s.falar("Somos umas 120 pessoas")
    s.falar("Sou %s e meu whats é %s" % (NOME.split()[0] + " Teste", CEL))
    s.page.wait_for_selector(".gia__abrirwa", timeout=4000)
    return abriu_ms


@teste
def desligado_igual_a_hoje(b, porta, ia):
    # url vazia: nada de painel, nada de css, o funil abre como sempre
    s = Sessao(b, porta, ia, cfg={"url": ""})
    try:
        s.abrir_pagina("/")
        s.tocar("[data-origem='home-hero']")
        s.page.wait_for_selector("dialog.funil[open]")
        assert s.page.locator(".gia").count() == 0
        assert not any("garden-ia.css" in u for u in s.reqs), "css da conversa carregou com o interruptor vazio"
    finally:
        s.fechar()


@teste
def noivas_fica_desligada_mesmo_com_url(b, porta, ia):
    s = Sessao(b, porta, ia)
    try:
        s.abrir_pagina("/noivas-e-debutantes/")
        s.page.evaluate("document.querySelector('.js-whats').click()")
        s.page.wait_for_selector("dialog.funil[open]")
        assert s.page.locator(".gia").count() == 0
    finally:
        s.fechar()


@teste
def todas_as_paginas_do_funil_tem_o_script(b, porta, ia):
    for dp, _, fs in os.walk(RAIZ):
        if "/.git" in dp or "/.agent" in dp: continue
        for f in fs:
            if f == "index.html":
                t = open(os.path.join(dp, f), encoding="utf-8").read()
                tem_funil = "garden-funil.js" in t
                assert ("garden-ia.js" in t) == tem_funil, dp
                if tem_funil:
                    assert t.index("garden-ia.js") < t.index("garden-funil.js"), "ia precisa vir antes do funil: " + dp


@teste
def celular_ponta_a_ponta(b, porta, ia):
    s = Sessao(b, porta, ia, "iphone_safari", 390, 844)
    try:
        conversa_completa(s, SHOTS, "celular-390") if SHOTS else conversa_completa(s)
        ev = s.ev()
        for nome in ("funil_iniciado", "funil_resposta", "generate_lead", "FunilIniciado", "FunilResp_tipo",
                     "FunilResp_quando", "FunilResp_convidados", '"Lead"'):
            assert nome in ev, "faltou evento " + nome
        tudo = ev + " " + " ".join(s.externos)
        assert "Mariana" not in tudo and "987654321" not in re.sub(r"\D", "", tudo), "dado pessoal na medição"
        assert "120 pessoas" not in tudo and "meu whats" not in tudo, "texto da conversa na medição"
        assert len(s.cadastros) == 1, s.cadastros
        c = s.cadastros[0]
        assert c["nome"] == "Mariana Teste" and c["celular"] == CEL_DIG and c["evento"] == "casamento"
        assert c["quando"] == "2027" and c["pessoas"] == "100a150" and c["origem"] == "ia-home-hero", c
        # evento do pedido só uma vez
        assert ev.count('"generate_lead"') == 1, "generate_lead repetido"
        s.page.click(".gia__abrirwa")
        s.page.wait_for_timeout(300)
        assert len(s.wa) == 1
        txt = parse_qs(urlparse(s.wa[0]).query)["text"][0]
        assert "[funil-ia-home-hero" in txt and "Casamento" in txt and "Em 2027" in txt
    finally:
        s.fechar()


@teste
def desktop_ponta_a_ponta(b, porta, ia):
    s = Sessao(b, porta, ia, "desktop_chrome", 1440, 900)
    try:
        conversa_completa(s, SHOTS, "desktop-1440") if SHOTS else conversa_completa(s)
        assert "generate_lead" in s.ev() and len(s.cadastros) == 1
        box = s.page.locator(".gia__painel").bounding_box()
        assert box["width"] <= 430 and box["x"] + box["width"] <= 1440
        if SHOTS:
            s.page.screenshot(path=os.path.join(SHOTS, "ia-pedido-enviado-desktop-1440.png"))
    finally:
        s.fechar()


@teste
def saida_para_o_funil_atual(b, porta, ia):
    s = Sessao(b, porta, ia)
    try:
        s.abrir_pagina("/")
        s.tocar("[data-origem='home-hero']")
        s.page.wait_for_selector(".gia:not([hidden])")
        s.page.click(".gia__whats")
        s.page.wait_for_selector("dialog.funil[open]")
        assert s.page.locator(".gia").first.is_hidden()
        assert s.page.locator("dialog.funil .funil__titulo").inner_text().strip() != ""
        assert "funil_iniciado" in s.ev()
        assert s.cadastros == []
    finally:
        s.fechar()


@teste
def fechar_esc_botao_e_rolagem(b, porta, ia):
    s = Sessao(b, porta, ia)
    try:
        s.abrir_pagina("/")
        s.tocar("[data-origem='home-hero']")
        s.page.wait_for_selector(".gia:not([hidden])")
        assert s.page.evaluate("document.documentElement.classList.contains('gia-aberto')")
        assert s.page.evaluate("getComputedStyle(document.documentElement).overflow") == "hidden"
        h = s.page.evaluate("document.querySelector('.gia__painel').getBoundingClientRect().height")
        assert abs(h - 844) < 4, h
        fs = s.page.evaluate("getComputedStyle(document.querySelector('.gia__texto')).fontSize")
        assert fs == "16px", "iOS dá zoom com fonte menor que 16px"
        s.page.keyboard.press("Escape")
        assert s.page.locator(".gia").first.is_hidden()
        s.tocar("[data-origem='home-hero']")
        s.page.wait_for_selector(".gia:not([hidden])")
        s.page.click(".gia__fechar")
        assert s.page.locator(".gia").first.is_hidden()
        assert not s.page.evaluate("document.documentElement.classList.contains('gia-aberto')")
        # conversa longa rola dentro do painel
        s.tocar("[data-origem='home-hero']")
        for i in range(6):
            s.falar("mensagem %d de teste sobre o espaço" % i)
        sc = s.page.evaluate("(() => { const l = document.querySelector('.gia__log'); return [l.scrollHeight, l.clientHeight, l.scrollTop]; })()")
        assert sc[0] > sc[1] and sc[2] > 0, sc
    finally:
        s.fechar()


@teste
def teclado_reduz_a_area_visivel(b, porta, ia):
    s = Sessao(b, porta, ia)
    try:
        s.abrir_pagina("/")
        s.tocar("[data-origem='home-hero']")
        s.page.wait_for_selector(".gia:not([hidden])")
        # simula o teclado: o painel segue a altura visível
        s.page.evaluate("(() => { const r = document.querySelector('.gia'); r.style.setProperty('--gia-h','500px'); })()")
        h = s.page.evaluate("document.querySelector('.gia__painel').getBoundingClientRect().height")
        assert abs(h - 500) < 2
        vis = s.page.evaluate("(() => { const r = document.querySelector('.gia__form').getBoundingClientRect(); return r.bottom <= 502; })()")
        assert vis, "campo de texto ficou fora da área visível"
    finally:
        s.fechar()


@teste
def servidor_com_erro_mostra_saida(b, porta, ia):
    s = Sessao(b, porta, ia)
    try:
        s.abrir_pagina("/")
        s.tocar("[data-origem='home-hero']")
        s.page.wait_for_selector(".gia:not([hidden])")
        s.falar("falha500 por favor")
        t = " ".join(s.bolhas())
        assert "Não consegui responder" in t
        assert s.page.locator(".gia--whats").count() == 1, "WhatsApp não foi destacado"
        s.falar("Quero um casamento")   # recupera
        assert "Que evento" not in s.bolhas()[-1]
    finally:
        s.fechar()


@teste
def limite_de_mensagens_no_site(b, porta, ia):
    s = Sessao(b, porta, ia, cfg={"maxMensagens": 3})
    try:
        s.abrir_pagina("/")
        s.tocar("[data-origem='home-hero']")
        s.page.wait_for_selector(".gia:not([hidden])")
        for i in range(4):
            s.page.fill(".gia__texto", "oi %d" % i); s.page.press(".gia__texto", "Enter")
            s.page.wait_for_timeout(1500)
        assert "limite desta conversa" in " ".join(s.bolhas())
    finally:
        s.fechar()


@teste
def pedido_com_telefone_ruim_nao_conta_lead(b, porta, ia):
    s = Sessao(b, porta, ia)
    try:
        s.abrir_pagina("/")
        s.tocar("[data-origem='home-hero']")
        s.page.wait_for_selector(".gia:not([hidden])")
        s.chip("Casamento"); s.chip("Em 2027"); s.falar("150 pessoas")
        s.falar("Sou Ana Lima, whats 2199")
        t = " ".join(s.bolhas())
        assert "generate_lead" not in s.ev() and s.cadastros == []
        assert s.page.locator(".gia__abrirwa").count() == 0
    finally:
        s.fechar()


@teste
def desconto_manda_para_o_whatsapp(b, porta, ia):
    s = Sessao(b, porta, ia)
    try:
        s.abrir_pagina("/")
        s.tocar("[data-origem='home-hero']")
        s.page.wait_for_selector(".gia:not([hidden])")
        s.falar("quero desconto")
        assert s.page.locator(".gia--whats").count() == 1
        assert "[[" not in " ".join(s.bolhas())
    finally:
        s.fechar()


@teste
def preset_do_botao_de_casamento(b, porta, ia):
    s = Sessao(b, porta, ia)
    try:
        s.abrir_pagina("/casamento-ao-ar-livre-niteroi/")
        s.page.evaluate("document.querySelector('.js-whats').click()")
        s.page.wait_for_selector(".gia:not([hidden]) .gia__msg")
        # a página só presetou o tipo se a origem tiver casamento; senão pergunta o tipo
        assert s.page.locator(".gia__msg").first.inner_text().startswith("Olá! Sou a Gabi")
    finally:
        s.fechar()


@teste
def servidor_limites_marcadores_e_texto(b, porta, ia):
    """Os nós do n8n com entradas hostis (sem navegador): limite por sessão, por IP, teto do dia, travessão, emoji, vazio."""
    r = subprocess.run(["node", os.path.join(os.path.dirname(FALSO), "teste_servidor.mjs")], capture_output=True, text=True)
    assert r.returncode == 0, r.stdout + r.stderr
    print(r.stdout.strip())


SHOTS = None


def main():
    global SHOTS
    if "--shots" in sys.argv:
        SHOTS = sys.argv[sys.argv.index("--shots") + 1]; os.makedirs(SHOTS, exist_ok=True)
    so = [a for a in sys.argv[1:] if a.startswith("-k=")]
    ok = falha = 0
    with Servidor() as srv, Falso() as f, sync_playwright() as p:
        porta = int(srv.base.rsplit(":", 1)[1])
        b = p.chromium.launch(args=["--host-resolver-rules=MAP %s 127.0.0.1" % HOST])
        for t in TESTES:
            if so and so[0][3:] not in t.__name__:
                continue
            try:
                t(b, porta, f.url); ok += 1; print("PASS", t.__name__)
            except Exception as e:
                falha += 1; print("FAIL", t.__name__, "->", (str(e) or traceback.format_exc()).splitlines()[0][:300])
        b.close()
    print("\n%d passaram, %d falharam" % (ok, falha))
    sys.exit(1 if falha else 0)


if __name__ == "__main__":
    main()
