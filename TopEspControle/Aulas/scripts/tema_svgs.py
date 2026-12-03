"""Gera os SVG embutidos (url data:) do tema digital-tema.scss: amostras sob os títulos,
o pirulito do kicker e a senoide amostrada dos divisores. Imprime 3 linhas (nesta
ordem); cole cada url(...) no lugar correspondente do tema."""
import math, urllib.parse
def enc(svg): return "url(\"data:image/svg+xml," + urllib.parse.quote(svg, safe=" ='/") + "\")"
# sublinhado: pirulitos de uma senoide amostrada
s = ["<svg xmlns='http://www.w3.org/2000/svg' width='150' height='26' viewBox='0 0 150 26'>"]
for i in range(10):
    x = 6 + 15*i; h = 7 + 12*(0.5+0.5*math.sin(i*0.75))
    s.append(f"<line x1='{x}' y1='24' x2='{x}' y2='{24-h:.1f}' stroke='#EA6A12' stroke-width='2'/><circle cx='{x}' cy='{24-h:.1f}' r='3.4' fill='#EA6A12'/>")
s.append("</svg>"); sub = enc("".join(s))
# divisor: senoide contínua + amostras + escada (1600 x 360)
W,H=1600,360; pts=[]
f=lambda x: 180 - 110*math.sin(x/1600*2*math.pi*2.2)*math.exp(-x/2600)
d="M"+" L".join(f"{x},{f(x):.1f}" for x in range(0,W+1,8))
s=[f"<svg xmlns='http://www.w3.org/2000/svg' width='{W}' height='{H}' viewBox='0 0 {W} {H}'>",
   f"<path d='{d}' fill='none' stroke='#2563EB' stroke-width='3' opacity='0.55'/>"]
st=[]
for k in range(0, W+1, 64):
    y=f(k); st.append(f"{k},{y:.1f} {k+64},{y:.1f}")
    s.append(f"<line x1='{k}' y1='{H}' x2='{k}' y2='{y:.1f}' stroke='#EA6A12' stroke-width='2' opacity='0.5'/><circle cx='{k}' cy='{y:.1f}' r='7' fill='#EA6A12' opacity='0.85'/>")
s.insert(2, f"<polyline points='{' '.join(st)}' fill='none' stroke='#7048E8' stroke-width='2.5' opacity='0.35'/>")
s.append("</svg>"); div=enc("".join(s))
# kicker: um pirulito
k = enc("<svg xmlns='http://www.w3.org/2000/svg' width='14' height='20' viewBox='0 0 14 20'><line x1='7' y1='20' x2='7' y2='7' stroke='#EA6A12' stroke-width='2'/><circle cx='7' cy='6' r='4.5' fill='#EA6A12'/></svg>")
print(sub); print(div); print(k)
