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

let before = version()
launch(); check("ouverte par le Finder", attach(20) && until(20) { main() != nil }, before)
check("page affichée", page("Partager", "AXButton", 30) != nil); wait(2); shot("maj-ouverture")
if page("Le bilan de ta semaine", nil, 4) != nil { key(ESC, [], 1) }

// Réglages du Mac
key(43, .maskCommand, 1.5); check("⌘, ouvre les réglages", page("Sur ce Mac", "AXButton") != nil)
press("Sur ce Mac", "AXButton", 1.4); shot("sur-ce-mac"); let money = barTitle()
for (label, test) in [("Tokens du jour", { (t: String) in t != money && t.range(of: #"\d"#, options: .regularExpression) != nil && !t.contains("$") }), ("Quota", { $0.contains("%") || $0 == money }), ("Icône seule", { $0.isEmpty }), ("Coût du jour", { $0.contains("$") })] {
    if let r = page(label, "AXRadioButton") { AXUIElementPerformAction(r, kAXPressAction as CFString) }
    check("barre des menus : " + label, until(5) { test(barTitle()) }, "« \(barTitle()) »")
}
if let box = page("Ouvrir Maxxed avec le Mac", nil) ?? find(app, 40, { role($0) == "AXCheckBox" }) {
    AXUIElementPerformAction(box, "AXScrollToVisible" as CFString); wait(0.3); click(center(frame(box)), 2.5); shot("ouverture-avec-le-mac")
    let said = page("macOS", "AXStaticText", 1).map(name) ?? ""
    check("ouverture avec le Mac acceptée", !said.contains("refusé"), said)
    click(center(frame(box)), 1.5)
}

// « Partager ma journée » depuis le widget
key(T, [.maskControl, .maskAlternate], 1.5)
var share: AXUIElement?; _ = until(6) { guard let p = panel() else { return false }; share = find(app) { role($0) == "AXButton" && name($0).contains("Partager ma journée") && p.frame.contains(center(frame($0))) }; return share != nil }
if let share { click(center(frame(share)), 3); check("widget : partager sa journée", panel() == nil && page("La phrase qui va avec", nil, 8) != nil); shot("partager-ma-journee"); key(ESC, [], 1) } else { check("bouton de partage du widget", false) }

// Un remplacement refusé une fois l'app fermée : l'ancienne se rouvre et le dit
check("menu « Vérifier les mises à jour »", menu("Maxxed", "Vérifier les mises à jour")); check("nouvelle version vue", page("Installer la 1.99.0", "AXButton", 12) != nil); shot("maj-trouvee")
sh("/usr/bin/chflags", "uchg", bundle.path); var old = pid
press("Installer la 1.99.0", "AXButton", 0.4); shot("maj-refusee-1")
check("refus : l'app s'est rouverte", attach(60, not: old) && until(20) { main() != nil }, version()); check("refus : même version", version() == before, version())
_ = page("Partager", "AXButton", 30); check("refus : la raison est affichée d'elle-même", page("macOS refuse", nil, 8) != nil && page("Ouvrir les réglages du Mac", "AXButton", 2) != nil); shot("maj-refusee-2")
key(43, .maskCommand, 1.5); press("Mises à jour", "AXButton", 1.5); check("refus : la raison est aussi dans les réglages", page("macOS refuse", nil, 8) != nil); shot("maj-refusee-3")
sh("/usr/bin/chflags", "nouchg", bundle.path); running()?.terminate(); _ = until(10) { running() == nil }; wait(1)

// La vraie mise à jour, en un clic depuis le bandeau ou les réglages
launch(); check("relancée", attach(20) && until(20) { main() != nil } && page("Partager", "AXButton", 30) != nil); wait(2); shot("maj-bandeau")
if page("Installer", "AXButton", 2) == nil { _ = menu("Maxxed", "Vérifier les mises à jour"); wait(3) }
old = pid; press("Installer", "AXButton", 0.3); check("progression à l'écran", { () -> Bool in guard let m = main(), let t = page("Installation de Maxxed", nil, 3) else { return false }; return m.frame.contains(center(frame(t))) }()); for i in 1...3 { shot("maj-pose-\(i)"); wait(0.3) }
check("mise à jour : l'app s'est fermée puis rouverte", attach(90, not: old) && until(25) { main() != nil }); check("mise à jour : version", version() == "1.99.0", "\(before) puis \(version())")
check("mise à jour : page affichée", page("Partager", "AXButton", 30) != nil); check("mise à jour : annoncée", page("1.99.0 est installé", nil, 8) != nil); wait(1); shot("maj-faite")
check("aucun reste à côté de l'app", (try? FileManager.default.contentsOfDirectory(atPath: bundle.deletingLastPathComponent().path)) == ["Maxxed.app"], "\((try? FileManager.default.contentsOfDirectory(atPath: bundle.deletingLastPathComponent().path)) ?? [])")
key(Q, .maskCommand, 2); check("⌘Q quitte la nouvelle", until(8) { running() == nil })
print("\(good) bons, \(bad.count) mauvais", bad)
exit(bad.isEmpty ? 0 : 1)
