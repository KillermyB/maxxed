// La mise à jour en un clic et les réglages du Mac, à la vraie souris. L'app est ouverte par le Finder, comme chez tout le monde.
//   essai-maj <Maxxed.app> <adresse des versions d'essai> <dossier des preuves>
import AppKit

setvbuf(stdout, nil, _IOLBF, 0)
let bundle = URL(fileURLWithPath: CommandLine.arguments[1]), server = CommandLine.arguments[2], proof = URL(fileURLWithPath: CommandLine.arguments[3])
try? FileManager.default.createDirectory(at: proof, withIntermediateDirectories: true)
var good = 0, bad: [String] = [], shots = 30

func wait(_ s: Double) { RunLoop.current.run(until: Date().addingTimeInterval(s)) }
func until(_ s: Double, _ test: () -> Bool) -> Bool { let end = Date().addingTimeInterval(s); while Date() < end { if test() { return true }; wait(0.1) }; return test() }
@discardableResult func check(_ name: String, _ ok: Bool, _ more: String = "") -> Bool {
    if ok { good += 1 } else { bad.append(name) }
    print(ok ? "  ok " : "  KO ", name, more); return ok
}
func shot(_ name: String) {
    shots += 1
    let p = Process(); p.executableURL = URL(fileURLWithPath: "/usr/sbin/screencapture")
    p.arguments = ["-x", proof.appendingPathComponent(String(format: "%02d-%@.png", shots, name)).path]; try? p.run(); p.waitUntilExit()
}

// Souris et clavier
let source = CGEventSource(stateID: .hidSystemState)
func mouse(_ type: CGEventType, _ p: CGPoint) { let e = CGEvent(mouseEventSource: source, mouseType: type, mouseCursorPosition: p, mouseButton: .left); e?.flags = []; e?.post(tap: .cghidEventTap) } // sans le ⌃ du raccourci : ce serait un clic droit
func click(_ p: CGPoint, _ after: Double = 0.7) { mouse(.mouseMoved, p); wait(0.15); mouse(.leftMouseDown, p); wait(0.06); mouse(.leftMouseUp, p); wait(after) }
func key(_ code: Int, _ flags: CGEventFlags = [], _ after: Double = 0.7) {
    for down in [true, false] { let e = CGEvent(keyboardEventSource: source, virtualKey: CGKeyCode(code), keyDown: down); e?.flags = flags; e?.post(tap: .cghidEventTap); wait(0.04) }
    wait(after)
}
func type(_ text: String) { for c in text.utf16 { for down in [true, false] { let e = CGEvent(keyboardEventSource: source, virtualKey: 0, keyDown: down); var u = c; e?.keyboardSetUnicodeString(stringLength: 1, unicodeString: &u); e?.post(tap: .cghidEventTap) }; wait(0.015) }; wait(0.3) }
let T = 17, ESC = 53, RETURN = 36, W = 13, R = 15, Q = 12, TWO = 19, G = 5, F = 3

// Fenêtres et arbre d'accessibilité
struct Win { let id: Int, layer: Int, frame: CGRect }
func windows(_ pid: pid_t) -> [Win] {
    (CGWindowListCopyWindowInfo([.optionOnScreenOnly], kCGNullWindowID) as? [[String: Any]] ?? []).compactMap {
        guard $0[kCGWindowOwnerPID as String] as? pid_t == pid, ($0[kCGWindowAlpha as String] as? Double ?? 1) > 0.01, let b = $0[kCGWindowBounds as String], let r = CGRect(dictionaryRepresentation: b as! CFDictionary) else { return nil }
        return Win(id: $0[kCGWindowNumber as String] as! Int, layer: $0[kCGWindowLayer as String] as! Int, frame: r)
    }
}
func get(_ e: AXUIElement, _ a: String) -> Any? { var v: CFTypeRef?; return AXUIElementCopyAttributeValue(e, a as CFString, &v) == .success ? v : nil }
func kids(_ e: AXUIElement) -> [AXUIElement] { get(e, "AXChildren") as? [AXUIElement] ?? [] }
func name(_ e: AXUIElement) -> String { ["AXTitle", "AXDescription", "AXValue"].compactMap { get(e, $0) as? String }.first { !$0.isEmpty }.map { $0.replacingOccurrences(of: "\u{a0}", with: " ") } ?? "" }
func role(_ e: AXUIElement) -> String { get(e, "AXRole") as? String ?? "" }
func frame(_ e: AXUIElement) -> CGRect {
    var p = CGPoint.zero, s = CGSize.zero
    if let v = get(e, "AXPosition") { AXValueGetValue(v as! AXValue, .cgPoint, &p) }
    if let v = get(e, "AXSize") { AXValueGetValue(v as! AXValue, .cgSize, &s) }
    return CGRect(origin: p, size: s)
}
func find(_ e: AXUIElement, _ depth: Int = 40, _ test: (AXUIElement) -> Bool) -> AXUIElement? {
    if test(e) { return e }
    if depth == 0 { return nil }
    // Pas la barre des menus : la lire ouvre le menu Pomme, et l'app entière attend les icônes de ses éléments récents.
    for k in kids(e) where depth < 40 || role(k) != "AXMenuBar" { if let hit = find(k, depth - 1, test) { return hit } }
    return nil
}
func center(_ r: CGRect) -> CGPoint { CGPoint(x: r.midX, y: r.midY) }


// L'app en cours, retrouvée après chaque réouverture
var pid: pid_t = 0, app = AXUIElementCreateApplication(0)
func running() -> NSRunningApplication? { NSRunningApplication.runningApplications(withBundleIdentifier: "ch.killermy.trackmytoken").first { !$0.isTerminated } }
func attach(_ s: Double, not old: pid_t = 0) -> Bool {
    let ok = until(s) { running().map { $0.processIdentifier != old } ?? false }
    if ok, let r = running() { pid = r.processIdentifier; app = AXUIElementCreateApplication(pid) }
    return ok
}
func main() -> Win? { windows(pid).filter { $0.layer == 0 && $0.frame.width > 400 }.max { $0.frame.width < $1.frame.width } }
func panel() -> Win? { windows(pid).first { $0.layer > 25 && abs($0.frame.width - 320) < 2 && $0.frame.height > 200 } }
func page(_ what: String, _ r: String? = nil, _ s: Double = 6) -> AXUIElement? {
    var hit: AXUIElement?
    _ = until(s) { hit = find(app) { (r == nil || role($0) == r) && name($0) == what && frame($0).width > 0 } ?? find(app) { (r == nil || role($0) == r) && name($0).contains(what) && frame($0).width > 0 }; return hit != nil }
    return hit
}
@discardableResult func press(_ what: String, _ r: String? = "AXButton", _ after: Double = 0.9) -> Bool {
    guard let e = page(what, r) else { check("trouvé : " + what, false); return false }
    AXUIElementPerformAction(e, "AXScrollToVisible" as CFString); wait(0.4)
    click(center(frame(e)), after); return true
}
func sheets() -> Int { (get(app, "AXWindows") as? [AXUIElement] ?? []).reduce(0) { $0 + kids($1).filter { role($0) == "AXSheet" }.count } }
func sh(_ path: String, _ a: String...) { let p = Process(); p.executableURL = URL(fileURLWithPath: path); p.arguments = a; try? p.run(); p.waitUntilExit() }
func version() -> String { (NSDictionary(contentsOf: bundle.appendingPathComponent("Contents/Info.plist"))?["CFBundleShortVersionString"] as? String) ?? "absente" }
func launch() { sh("/usr/bin/open", "--env", "MAXXED_BASE=" + server, "--env", "TMT_UPDATE_BASE=" + server, bundle.path) }
func menu(_ title: String, _ item: String) -> Bool {
    guard let bar = get(app, "AXMenuBar").map({ $0 as! AXUIElement }), let m = kids(bar).first(where: { name($0) == title }), let i = find(m, 4, { role($0) == "AXMenuItem" && name($0).hasPrefix(item) }) else { return false }
    return AXUIElementPerformAction(i, kAXPressAction as CFString) == .success
}
func barTitle() -> String { get(app, "AXExtrasMenuBar").map { $0 as! AXUIElement }.flatMap { kids($0).first }.map { (get($0, "AXTitle") as? String ?? "").replacingOccurrences(of: "\u{a0}", with: " ") } ?? "?" }

// La clé entre l'app et son service : la 1.19.1 publiée passe à la version d'après, puis la fenêtre, le widget et la barre des menus lisent les chiffres.
func status(_ path: String) -> String { let p = Process(), o = Pipe(); p.executableURL = URL(fileURLWithPath: "/usr/bin/curl"); p.arguments = ["-s", "-o", "/dev/null", "-w", "%{http_code}", "http://127.0.0.1:4747" + path]; p.standardOutput = o; try? p.run(); p.waitUntilExit(); return String(decoding: o.fileHandleForReading.readDataToEndOfFile(), as: UTF8.self) }
func figures(_ when: String) {
    check(when + " : page affichée", page("Partager", "AXButton", 30) != nil)
    check(when + " : chiffres de la page", page("$", "AXStaticText", 15) != nil || page("$", nil, 2) != nil)
    check(when + " : aucune erreur de clé", page("Ouvre Maxxed depuis son app", nil, 1) == nil)
    check(when + " : montant dans la barre des menus", until(20) { barTitle().contains("$") }, "« \(barTitle()) »"); shot(when)
    key(T, [.maskControl, .maskAlternate], 2)
    let read = until(8) { guard let p = panel() else { return false }; return find(app) { name($0).contains("$") && frame($0).width > 0 && p.frame.contains(center(frame($0))) } != nil }
    check(when + " : widget ouvert avec ses chiffres", read); shot(when + "-widget"); key(ESC, [], 1)
}
let before = version(), next = CommandLine.arguments[4]
aim() // la 1.21.0 publiée ignore déjà l'adresse d'essai
launch(); check("ouverte par le Finder", attach(30) && until(30) { main() != nil }, before); figures("avant")
check("avant : l'API refuse sans la clé", status("/api/status") == "403", status("/api/status"))
check("menu « Vérifier les mises à jour »", menu("Maxxed", "Vérifier les mises à jour")); check("nouvelle version vue", page("Installer la " + next, "AXButton", 15) != nil); shot("trouvee")
let old = pid; press("Installer la " + next, "AXButton", 0.5)
check("mise à jour : fermée puis rouverte", attach(120, not: old) && until(30) { main() != nil }); check("mise à jour : version", version() == next, "\(before) puis \(version())")
figures("apres"); check("après : l'API refuse sans la clé", status("/api/status") == "403", status("/api/status")); check("après : une mauvaise clé est refusée", status("/?cle=faux") == "403")
// Les cartes Promethee : les quatre se dessinent, l'image se copie, la vidéo s'enregistre
press("Partager", "AXButton", 3); if let t = page("Promethee", "AXRadioButton") { AXUIElementPerformAction(t, kAXPressAction as CFString) } else { check("onglet Promethee du partage", false) }; wait(5); shot("carte-arcades")
for c in ["Balance", "Constellation", "Aqueduc"] { if let r = page(c, "AXRadioButton") { AXUIElementPerformAction(r, kAXPressAction as CFString); wait(5); check("carte " + c, true) } else { check("carte " + c, false) }; shot("carte-" + c) }
// « Où je poste » : le deuxième bouton « Promethee », après celui des thèmes. L'image et la vidéo partent ensuite avec ce réglage.
func radios(_ e: AXUIElement, _ what: String, _ d: Int = 40) -> [AXUIElement] { (role(e) == "AXRadioButton" && name(e) == what && frame(e).width > 0 ? [e] : []) + (d == 0 || role(e) == "AXMenuBar" ? [] : kids(e).flatMap { radios($0, what, d - 1) }) }
func choose(_ kind: String) { if let r = page(kind, "AXRadioButton") { AXUIElementPerformAction(r, kAXPressAction as CFString); wait(2) } else { check("fichier " + kind, false) } }
check("vidéo : pas de « Où je poste »", radios(app, "Promethee").count == 1 && radios(app, "Partout").isEmpty); choose("Image")
let places2 = radios(app, "Promethee"); check("image : « Où je poste » se montre", places2.count == 2, "\(places2.count)")
if let r = places2.last { AXUIElementPerformAction(r, kAXPressAction as CFString); check("où je poste : l'explication s'affiche", page("Promethee ajoute lui-même", nil, 5) != nil) }; wait(2); shot("lieu-promethee")
NSPasteboard.general.clearContents(); press("Copier", "AXButton", 1); check("carte : image copiée", until(25) { NSPasteboard.general.data(forType: .png) != nil })
let places = ["Documents", "Downloads", "Desktop"].map { URL(fileURLWithPath: NSHomeDirectory()).appendingPathComponent($0) }
func made(_ ext: String) -> URL? { places.lazy.compactMap { (try? FileManager.default.contentsOfDirectory(at: $0, includingPropertiesForKeys: nil))?.first { $0.pathExtension == ext } }.first }
/// Fabrique un fichier, l'enregistre et le range avec les preuves : ses dimensions et ses images sont regardées ensuite.
func film(_ kind: String, _ ext: String, _ button: String, _ set: String) {
    if let r = page(kind, "AXRadioButton") { AXUIElementPerformAction(r, kAXPressAction as CFString); wait(1) }
    press(button, "AXButton", 0.5); _ = until(180) { sheets() > 0 || made(ext) != nil }; wait(1); shot("enregistrer-\(set)-\(ext)"); if sheets() > 0 { key(RETURN, [], 2) }
    check("\(kind), \(set) : enregistré", until(20) { made(ext) != nil }, made(ext)?.lastPathComponent ?? ""); wait(1)
    if let f = made(ext) { try? FileManager.default.moveItem(at: f, to: proof.appendingPathComponent("carte-\(set).\(ext)")) }
    launch(); wait(2) // le Finder est passé devant pour montrer le fichier
    if ext == "mp4" { print("   message :", page("mais sans son", nil, 3) != nil ? "sans son, dit à l'écran" : page("Il ne reste", nil, 3) != nil ? "prête, avec son" : "aucun"); shot("message-video") }
}
let gif = "Enregistrer le GIF", mp4 = "Enregistrer la vidéo"
choose("GIF"); check("GIF : pas de « Où je poste »", radios(app, "Partout").isEmpty && page("Promethee ajoute lui-même", nil, 1) == nil)
choose("Vidéo"); check("retour à la vidéo : carte entière", radios(app, "Partout").isEmpty && page("Promethee ajoute lui-même", nil, 1) == nil); shot("lieu-video")
print("   son proposé sur cette machine :", page("Le son", nil, 1) != nil, "| haut-parleur :", page("Écouter l’aperçu", nil, 1) != nil, "| avec son :", page("avec son", nil, 1) != nil, "| sans son :", page("sans son", nil, 1) != nil)
film("Vidéo", "mp4", mp4, "partout"); film("GIF", "gif", gif, "partout")
launch(); wait(2); key(ESC, [], 1.5) // le Finder est passé devant pour montrer la vidéo
key(R, .maskCommand, 3); check("⌘R recharge", page("Partager", "AXButton", 15) != nil && page("Ouvre Maxxed depuis son app", nil, 1) == nil)
key(W, .maskCommand, 1.5); check("⌘W ferme la fenêtre", until(8) { main() == nil }); launch(); check("fenêtre rouverte", until(15) { main() != nil } && page("Partager", "AXButton", 15) != nil)
key(Q, .maskCommand, 2); check("⌘Q quitte", until(10) { running() == nil }); wait(1)
launch(); check("relancée", attach(30) && until(30) { main() != nil }); figures("relancee") // nouvelle clé, ancien cookie
key(Q, .maskCommand, 2); check("⌘Q quitte encore", until(10) { running() == nil })

// Le bouton de cette version-ci : l'adresse d'essai héritée est ignorée, donc la version en ligne répond ; puis la suivante s'installe.
let after = CommandLine.arguments[5], root = URL(fileURLWithPath: CommandLine.arguments[6])
for f in ["latest/download/SHA256SUMS", "repos/KillermyB/maxxed/releases/latest"] { try! Data(contentsOf: root.appendingPathComponent("suivante/" + f)).write(to: root.appendingPathComponent(f)) }
/// L'app ne laisse plus passer d'adresse d'essai : sur cette machine, on l'écrit dans son install.sh, puis on la signe de nouveau. À refaire après chaque mise à jour.
func aim() {
    let f = bundle.appendingPathComponent("Contents/Resources/install.sh"), line = "set -euo pipefail\n", said = try! String(contentsOf: f, encoding: .utf8)
    precondition(said.contains(line)); try! said.replacingOccurrences(of: line, with: line + "MAXXED_BASE=" + server + "\n").write(to: f, atomically: true, encoding: .utf8)
    sh("/usr/bin/codesign", "--force", "--sign", "-", bundle.path)
}
func offered() -> Bool { menu("Maxxed", "Vérifier les mises à jour") && page("Installer la " + after, "AXButton", 15) != nil }
launch(); check("suivante : ouverte", attach(30) && until(30) { main() != nil } && page("Partager", "AXButton", 30) != nil); check("suivante : vue", offered())
let same = pid; press("Installer la " + after, "AXButton", 0.5)
check("ancienne version en ligne : refusée, raison affichée", page("plus ancienne que la tienne", nil, 60) != nil); shot("ancienne-refusee")
check("ancienne version en ligne : app ouverte et inchangée", running()?.processIdentifier == same && version() == next, version())
key(Q, .maskCommand, 2); check("⌘Q après le refus", until(10) { running() == nil }); aim()
launch(); check("suivante : rouverte", attach(30) && until(30) { main() != nil } && page("Partager", "AXButton", 30) != nil); check("suivante : encore vue", offered())
let last = pid; press("Installer la " + after, "AXButton", 0.5)
check("suivante : fermée puis rouverte", attach(120, not: last) && until(30) { main() != nil }); check("suivante : version", version() == after, version()); figures("suivante")
key(Q, .maskCommand, 2); check("⌘Q quitte à la fin", until(10) { running() == nil })
print("\(good) bons, \(bad.count) mauvais", bad)
exit(bad.isEmpty ? 0 : 1)
