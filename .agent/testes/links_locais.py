"""Confere que todo href/src/srcset local das páginas aponta para arquivo que existe no repo."""
import os, re, sys
R = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
faltam, total = [], 0
for dp, _, fs in os.walk(R):
    if "/.git" in dp or "/.agent" in dp: continue
    for f in fs:
        if not f.endswith((".html", ".css")): continue
        arq = os.path.join(dp, f); t = open(arq, encoding="utf-8").read()
        refs = re.findall(r'(?:href|src|poster)="([^"]+)"', t) + re.findall(r'url\(["\']?([^"\')]+)', t)
        for s in re.findall(r'srcset="([^"]+)"', t): refs += [x.strip().split(" ")[0] for x in s.split(",")]
        for u in refs:
            if re.match(r"^(https?:|mailto:|tel:|#|%23|data:|javascript:)", u) or not u: continue
            u = u.split("#")[0].split("?")[0]
            p = os.path.join(R, u.lstrip("/")) if u.startswith("/") else os.path.join(dp, u)
            if os.path.isdir(p): p = os.path.join(p, "index.html")
            total += 1
            if not os.path.exists(p): faltam.append("%s -> %s" % (os.path.relpath(arq, R), u))
print("%d links locais, %d quebrados" % (total, len(faltam))); print("\n".join(faltam)); sys.exit(1 if faltam else 0)
