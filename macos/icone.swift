// Dessine le logo Maxxed et ses déclinaisons : un jeton rond, découpé dans une grille d'égaliseur. Les cellules éteintes
// dessinent le jeton, les allumées la courbe d'usage, avec son pic.
// Usage : swift macos/icone.swift, qui écrit les SVG de brand/. Les PNG, AppIcon.icns et public/img/icone.png en sont des exports.
import AppKit

let ink = "#171714", paper = "#f2f0e9"
func n(_ v: CGFloat) -> String { String(format: "%g", (Double(v) * 100).rounded() / 100) }

let columns = 7, radius: CGFloat = 306, center: CGFloat = 512
let slot = radius * 2 / CGFloat(columns)
let accent = [0, 1, 2, 0, 0, 3, 1], peak = 4

/// La grille : cellules allumées par colonne, nombre de rangs, demi-espaces entre cellules, arrondi.
struct Grid { var lit: [Int], rows: Int, dx, dy, round: CGFloat }
let fine = Grid(lit: [6, 5, 8, 7, 11, 9, 8], rows: 13, dx: 7, dy: 5.5, round: 9)
/// Pour les petites tailles : moins de carreaux, plus gros, qui se comptent encore à vingt-cinq pixels.
let bold = Grid(lit: [4, 3, 5, 4, 8, 6, 5], rows: 9, dx: 8, dy: 9, round: 11)

/// Couleurs des cellules, de l'éteinte au pic.
struct Palette { var off, base, top, peak: String }
let citron = Palette(off: "#45443c", base: "#f5f3ec", top: "#e08a55", peak: "#d0ff41")

/// Le jeton : un groupe .colonne par colonne, du bas vers le haut, cellules .eteinte puis .allumee.
func token(_ p: Palette, faint: Bool = false, grid: Grid = fine, accents: [Int] = accent, peakAt: Int? = peak) -> String {
    let rows = grid.rows, heights = grid.lit, pitch = radius * 2 / CGFloat(rows)
    var body = ""
    for c in 0..<columns {
        var off = "", on = ""
        // En grille fine, le cercle ne laisse qu'une miette de ces quatre cellules : elles restent vides.
        for r in 0..<rows where !(rows == fine.rows && (c == 1 || c == columns - 2) && (r == 0 || r == rows - 1)) {
            let x = center - radius + CGFloat(c) * slot + grid.dx, y = center + radius - CGFloat(r + 1) * pitch + grid.dy
            func cell(_ cls: String, _ fill: String, _ extra: String = "") -> String {
                "<rect class=\"\(cls)\" x=\"\(n(x))\" y=\"\(n(y))\" width=\"\(n(slot - 2 * grid.dx))\" height=\"\(n(pitch - 2 * grid.dy))\" rx=\"\(n(grid.round))\" fill=\"\(fill)\"\(extra)/>"
            }
            off += r < heights[c] ? "" : cell("eteinte", p.off, faint ? " opacity=\".24\"" : "")
            if r < heights[c] { on += cell("allumee", c == peakAt ? p.peak : r >= heights[c] - accents[c] ? p.top : p.base, " style=\"--c:\(c);--r:\(r)\"") }
        }
        body += "<g class=\"colonne\">\(off)\(on)</g>"
    }
    return "<g class=\"jeton\" clip-path=\"url(#jeton)\">\(body)</g>"
}
let clip = "<clipPath id=\"jeton\"><circle cx=\"512\" cy=\"512\" r=\"306\"/></clipPath>"
func plain(_ tint: String) -> String { token(Palette(off: tint, base: tint, top: tint, peak: tint), faint: true) }

func svg(_ x: CGFloat, _ y: CGFloat, _ w: CGFloat, _ h: CGFloat, _ body: String) -> String {
    "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"\(n(x)) \(n(y)) \(n(w)) \(n(h))\" width=\"\(n(w))\" height=\"\(n(h))\">\(body)</svg>\n"
}
func plate(_ inside: String, _ style: String = "") -> String {
    svg(0, 0, 1024, 1024, """
    \(style)<defs>\(clip)<clipPath id="cadre"><rect x="100" y="100" width="824" height="824" rx="186"/></clipPath>\
    <linearGradient id="fond" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#34332d"/><stop offset="1" stop-color="#12120f"/></linearGradient>\
    <filter id="ombre" x="-10%" y="-10%" width="120%" height="125%"><feDropShadow dx="0" dy="12" stdDeviation="14" flood-color="#000" flood-opacity=".35"/></filter></defs>\
    <rect x="100" y="100" width="824" height="824" rx="186" fill="#12120f" filter="url(#ombre)"/>\
    <rect class="plaque" x="100" y="100" width="824" height="824" rx="186" fill="url(#fond)"/>\
    <rect x="100" y="100" width="824" height="824" rx="186" fill="none" stroke="#fff" stroke-opacity=".13" stroke-width="5" clip-path="url(#cadre)"/>\(inside)
    """)
}
func alone(_ body: String) -> String { svg(196, 196, 632, 632, "<defs>\(clip)</defs>\(body)") }
let lime = citron.peak

// Le nom : six lettres dessinées pour Maxxed, pleines et fendues, posées sur une ligne plate. Leur haut suit une courbe
// d'usage, du m au d ; tous les angles sont arrondis. Le bout de la hampe du d est le seul endroit coloré.
/// Hauteur des lettres avant la courbe, puis la courbe : part de la largeur du mot, étirement.
let body: CGFloat = 350
let usage: [(at: CGFloat, by: CGFloat)] = [(0, 0.5), (0.2, 0.9), (0.36, 0.72), (0.62, 1.28), (0.75, 1.12), (1, 1.95)]
/// L'étirement en un point : la courbe passe par usage sans jamais dépasser entre deux points.
func stretch(_ u: CGFloat) -> CGFloat {
    let u = min(1, max(0, u)), last = usage.count - 1, i = max(1, usage.firstIndex { u <= $0.at } ?? last)
    let rate = { (j: Int) in (usage[j].by - usage[j - 1].by) / (usage[j].at - usage[j - 1].at) }
    let lean = { (j: Int) -> CGFloat in
        if j == 0 || j == last { return rate(max(1, j)) }
        let a = rate(j), b = rate(j + 1)
        return a * b <= 0 ? 0 : 2 * a * b / (a + b)
    }
    let h = usage[i].at - usage[i - 1].at, t = (u - usage[i - 1].at) / h, t2 = t * t, t3 = t2 * t
    return (2 * t3 - 3 * t2 + 1) * usage[i - 1].by + (t3 - 2 * t2 + t) * h * lean(i - 1) + (3 * t2 - 2 * t3) * usage[i].by + (t3 - t2) * h * lean(i)
}
/// Un sommet de contour, x et hauteur. bend : point de contrôle de l'arc qui y arrive. crisp : l'angle reste vif.
struct Knot {
    var x, y: CGFloat, bend: CGPoint? = nil, crisp = false
    init(_ x: CGFloat, _ y: CGFloat, bend: CGPoint? = nil, crisp: Bool = false) { self.x = x; self.y = y; self.bend = bend; self.crisp = crisp }
}
/// Trace un contour fermé : chaque côté passe par place, puis chaque angle est arrondi.
func contour(_ knots: [Knot], round: CGFloat, _ place: @escaping (CGPoint) -> CGPoint) -> String {
    let count = knots.count
    let point = { (side: Int, t: CGFloat) -> CGPoint in
        let a = knots[side], b = knots[(side + 1) % count]
        guard let c = b.bend else { return place(CGPoint(x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t)) }
        let r = 1 - t
        return place(CGPoint(x: r * r * a.x + 2 * r * t * c.x + t * t * b.x, y: r * r * a.y + 2 * r * t * c.y + t * t * b.y))
    }
    let slope = { (side: Int, t: CGFloat) -> CGPoint in
        let lo = max(0, t - 0.0005), hi = min(1, t + 0.0005), a = point(side, lo), b = point(side, hi)
        return CGPoint(x: (b.x - a.x) / (hi - lo), y: (b.y - a.y) / (hi - lo))
    }
    /// Longueur cumulée de chaque côté, pour rogner ses bouts.
    let steps = 400
    let length = (0..<count).map { side -> [CGFloat] in
        var out: [CGFloat] = [0], from = point(side, 0)
        for i in 1...steps { let to = point(side, CGFloat(i) / CGFloat(steps)); out.append(out[i - 1] + hypot(to.x - from.x, to.y - from.y)); from = to }
        return out
    }
    let trim = (0..<count).map { i -> CGFloat in
        let before = (i + count - 1) % count, a = slope(before, 1), b = slope(i, 0)
        let turn = abs(atan2(a.x * b.y - a.y * b.x, a.x * b.x + a.y * b.y))
        return knots[i].crisp || turn < 0.2 ? 0 : min(round * tan(turn / 2), length[before][steps] * (knots[before].crisp ? 0.95 : 0.5), length[i][steps] * (knots[(i + 1) % count].crisp ? 0.95 : 0.5))
    }
    let when = { (side: Int, far: CGFloat) -> CGFloat in
        let i = min(steps, max(1, length[side].firstIndex { $0 >= far } ?? steps)), a = length[side][i - 1], b = length[side][i]
        return (CGFloat(i - 1) + (b > a ? (far - a) / (b - a) : 0)) / CGFloat(steps)
    }
    let text = { (p: CGPoint) in "\(n(p.x)) \(n(p.y))" }
    var d = ""
    for side in 0..<count {
        let next = (side + 1) % count, from = when(side, trim[side]), to = trim[next] == 0 ? 1 : when(side, length[side][steps] - trim[next])
        if side == 0 { d += "M" + text(point(0, from)) }
        let a = point(side, from), b = point(side, to), chord = hypot(b.x - a.x, b.y - a.y)
        let bow = (1..<8).map { i -> CGFloat in
            let p = point(side, from + (to - from) * CGFloat(i) / 8)
            return chord < 0.01 ? 0 : abs((p.x - a.x) * (b.y - a.y) - (p.y - a.y) * (b.x - a.x)) / chord
        }.max()!
        if bow < 0.1 { if chord > 0.01 { d += "L" + text(b) } } else {
            let parts = max(2, Int((length[side][steps] / 90).rounded(.up))), h = (to - from) / CGFloat(parts)
            for i in 0..<parts {
                let t = from + h * CGFloat(i), p = point(side, t), v = slope(side, t), e = point(side, t + h), w = slope(side, t + h)
                d += "C" + text(CGPoint(x: p.x + v.x * h / 3, y: p.y + v.y * h / 3)) + " " + text(CGPoint(x: e.x - w.x * h / 3, y: e.y - w.y * h / 3)) + " " + text(e)
            }
        }
        if trim[next] > 0 {
            let angle = point(side, 1), out = point(next, when(next, trim[next])), soft: CGFloat = 0.58
            d += "C" + text(CGPoint(x: b.x + (angle.x - b.x) * soft, y: b.y + (angle.y - b.y) * soft)) + " " + text(CGPoint(x: out.x + (angle.x - out.x) * soft, y: out.y + (angle.y - out.y) * soft)) + " " + text(out)
        }
    }
    return d + "Z"
}
/// Les vides du mot : fentes verticales et horizontales, espace entre les lettres et entre les deux x.
struct Air { var slit, thin, gap, cross: CGFloat }
let large = Air(slit: 38, thin: 26, gap: 30, cross: 8)
/// En petit, les vides s'élargissent, sinon les lettres se bouchent.
let compact = Air(slit: 54, thin: 42, gap: 46, cross: 22)
/// Hauteur du mot : celle du jeton.
let rise = radius * 2
/// Le mot, posé sur base à partir de x : un tracé par lettre (m, a, x1, x2, e), puis envol, fait du d et de son bout, pic.
func wordmark(_ x: CGFloat, _ base: CGFloat, _ tint: String, _ peak: String, _ air: Air = large) -> (String, CGFloat) {
    let at = [0, 430 + air.gap, 730 + 2 * air.gap, 1082 + 2 * air.gap + air.cross, 1434 + 3 * air.gap + air.cross, 1734 + 4 * air.gap + air.cross]
    let width = at[5] + 310, scale = rise / (body * usage.last!.by)
    let place = { (p: CGPoint) in CGPoint(x: x + p.x * scale, y: base - p.y * stretch(p.x / width) * scale) }
    let draw = { (id: String, contours: [[Knot]], cls: String, fill: String) in
        "<path class=\"\(cls)\" id=\"\(id)\"\(fill.isEmpty ? "" : " fill=\"\(fill)\"") d=\"\(contours.map { contour($0, round: 29 * scale, place) }.joined())\"/>"
    }
    /// Demi-épaisseur d'une fente horizontale : la même à l'œil dans toutes les lettres, quel que soit l'étirement.
    let half = { (x: CGFloat) in air.thin / 2 / stretch(x / width) }
    let box = { (l: CGFloat, r: CGFloat, low: CGFloat, high: CGFloat) in [Knot(l, low), Knot(l, high), Knot(r, high), Knot(r, low)] }
    let s = air.slit
    let m = [[Knot(0, 0), Knot(0, body), Knot(310, body), Knot(430, body - 120, bend: CGPoint(x: 430, y: body)), Knot(430, 0),
              Knot(278 + s, 0), Knot(278 + s, body - 96), Knot(278, body - 138), Knot(278, 0), Knot(126 + s, 0), Knot(126 + s, body - 96), Knot(126, body - 138), Knot(126, 0)]]
    let a = at[1], ha = half(a + 110)
    let aa = [[Knot(a, 70, bend: CGPoint(x: a, y: 0)), Knot(a, 222 - ha), Knot(a + 196, 222 - ha), Knot(a + 196, 222 + ha), Knot(a, 222 + ha), Knot(a, body), Knot(a + 170, body),
               Knot(a + 300, body - 130, bend: CGPoint(x: a + 300, y: body)), Knot(a + 300, 0), Knot(a + 70, 0)], box(a + 92, a + 196, 112 - ha, 112 + ha)]
    let cross = { (x: CGFloat) -> [[Knot]] in
        let wide: CGFloat = 352, bar: CGFloat = 156, dent = (wide - 2 * bar) / 2 * body / (wide - bar), mid = wide / 2
        return [[(0, 0), ((wide - bar) / 2, body / 2), (0, body), (bar, body), (mid, body - dent), (wide - bar, body), (wide, body), ((wide + bar) / 2, body / 2),
                 (wide, 0), (wide - bar, 0), (mid, dent), (bar, 0)].map { Knot(x + $0.0, $0.1) }]
    }
    let e = at[4], he = half(e + 200), hi = half(e + 156)
    let ee = [[Knot(e + 130, 0), Knot(e, 130, bend: CGPoint(x: e, y: 0)), Knot(e, body - 130), Knot(e + 130, body, bend: CGPoint(x: e, y: body)), Knot(e + 230, body),
               Knot(e + 300, body - 70, bend: CGPoint(x: e + 300, y: body)), Knot(e + 300, 132 + he), Knot(e + 104, 132 + he), Knot(e + 104, 132 - he), Knot(e + 300, 132 - he), Knot(e + 300, 0)],
              box(e + 104, e + 208, 240 - hi, 240 + hi)]
    // La hampe du d dépasse de sa panse ; son bout, coupé en parallèle de la courbe, est à part.
    let d = at[5], belly = body * 0.78, stem = d + 196, cut = { (x: CGFloat, under: CGFloat) in body - (112 - under) / stretch(x / width) }
    // L'encre passe un peu sous le bout coloré, sinon un filet du fond apparaît entre les deux.
    let dd = [[Knot(d + 130, 0), Knot(d, 130 * 0.78, bend: CGPoint(x: d, y: 0)), Knot(d, (body - 130) * 0.78), Knot(d + 130, belly, bend: CGPoint(x: d, y: belly)), Knot(stem, belly),
               Knot(stem, cut(stem, 3), crisp: true), Knot(width, cut(width, 3), crisp: true), Knot(width, 0)], box(d + 108, d + 108 + s, 96 * 0.78, (body - 96) * 0.78)]
    let tip = [[Knot(stem, cut(stem, 0), crisp: true), Knot(stem, body), Knot(width, body), Knot(width, cut(width, 0), crisp: true)]]
    return ("""
    <g class="lettres" fill="\(tint)" fill-rule="evenodd">\(draw("m", m, "lettre", ""))\(draw("a", aa, "lettre", ""))\(draw("x1", cross(at[2]), "lettre", ""))\
    \(draw("x2", cross(at[3]), "lettre", ""))\(draw("e", ee, "lettre", ""))</g>\
    <g class="envol" id="envol" fill-rule="evenodd">\(draw("d", dd, "lettre", tint))\(draw("pic", tip, "pic", peak))</g>
    """, x + width * scale)
}
func name(_ tint: String, _ peak: String = lime, _ style: String = "", mark: String? = nil) -> String {
    guard let mark else { let (text, right) = wordmark(0, rise, tint, peak); return svg(-6, -6, right + 12, rise + 12, style + text) }
    // Avec le jeton, le bout du d touche la même hauteur que lui et le mot repose sur la même ligne.
    let (text, right) = wordmark(center + radius + 80, center + radius, tint, peak)
    return svg(196, 196, right - 196 + 6, 632, "<defs>\(clip)</defs>\(mark)\(text)")
}
/// Pour les petites tailles : les vides sont plus larges. Repris tel quel dans l'en-tête de public/index.html.
func small(_ tint: String) -> String {
    let (text, right) = wordmark(0, rise, tint, lime, compact)
    return svg(0, 0, right, rise, text)
}
/// La signature des images à partager : le jeton en une encre, la colonne du sommet en lime, puis le nom. Jeton et mot reposent sur la même ligne.
func signature(_ tint: String) -> String {
    let side: CGFloat = 0.84, mark = token(Palette(off: tint, base: tint, top: tint, peak: lime), faint: true, grid: bold)
    let (text, right) = wordmark(rise * 1.12, rise, tint, lime, compact)
    return svg(0, 0, right, rise, "<defs>\(clip)</defs><g transform=\"translate(0 \(n(rise * (1 - side)))) scale(\(side)) translate(\(n(radius - center)) \(n(radius - center)))\">\(mark)</g>\(text)")
}
// Version animée : les colonnes montent cellule par cellule, le pic en dernier.
let motion = """
<style>.allumee{animation:allume 260ms cubic-bezier(.2,1.4,.4,1) both;animation-delay:calc(var(--c)*55ms + var(--r)*42ms);transform-box:fill-box;transform-origin:center bottom}\
.colonne:nth-child(\(peak + 1)) .allumee{animation-delay:calc(560ms + var(--r)*46ms)}\
@keyframes allume{from{opacity:0;transform:scaleY(.2)}}@media (prefers-reduced-motion:reduce){*{animation:none!important}}</style>
"""
// Les lettres poussent l'une après l'autre depuis la ligne de base, le d et son bout lime en dernier.
let climb = """
<style>.lettres>.lettre,.envol{transform-box:fill-box;transform-origin:50% 100%;animation:pousse 620ms cubic-bezier(.2,1.3,.4,1) both}\
\((2...5).map { ".lettres>:nth-child(\($0)){animation-delay:\(($0 - 1) * 70)ms}" }.joined()).envol{animation-delay:380ms;animation-duration:760ms}\
@keyframes pousse{from{transform:scaleY(0)}}@media (prefers-reduced-motion:reduce){*{animation:none!important}}</style>
"""
let onLight = Palette(off: "#e4e2da", base: ink, top: citron.top, peak: citron.peak)
// Même jeton aux couleurs des graphiques de l'app : ChatGPT en bas, Claude au-dessus.
let duo = token(Palette(off: "#3a3a34", base: "#10a37f", top: "#d97757", peak: "#d97757"), accents: [2, 2, 5, 3, 6, 4, 5], peakAt: nil)
let files: [(String, String)] = [
    ("maxxed-icone", plate(token(citron))),
    ("maxxed-icone-animee", plate(token(citron), motion)),
    ("maxxed-icone-vert-corail", plate(duo)),
    ("maxxed-logo-sur-clair", alone(token(onLight))),
    ("maxxed-logo-sur-sombre", alone(token(citron))),
    ("maxxed-logo-noir", alone(plain(ink))),
    ("maxxed-logo-blanc", alone(plain(paper))),
    ("maxxed-texte-sur-clair", name(ink)),
    ("maxxed-texte-sur-sombre", name(paper)),
    ("maxxed-texte-anime-sur-sombre", name(paper, lime, climb)),
    ("maxxed-texte-petit-sur-sombre", small(paper)),
    ("maxxed-texte-petit-sur-clair", small(ink)),
    ("maxxed-texte-noir", name(ink, ink)),
    ("maxxed-texte-blanc", name(paper, paper)),
    ("maxxed-nom-sur-clair", name(ink, mark: token(onLight))),
    ("maxxed-nom-sur-sombre", name(paper, mark: token(citron))),
    ("maxxed-signature-sur-clair", signature(ink)),
    ("maxxed-signature-sur-sombre", signature(paper)),
]
try! FileManager.default.createDirectory(atPath: "brand", withIntermediateDirectories: true)
for (file, text) in files { try! text.write(toFile: "brand/\(file).svg", atomically: true, encoding: .utf8) }
