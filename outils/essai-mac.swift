// Essai de l'app Mac de bout en bout, à la vraie souris et au vrai clavier : fenêtre, barre des menus, ⌃⌥T, partage, panneaux.
//   essai-mac <Maxxed.app> <dossier personnel de la démo> <dossier des preuves>
// Il prend l'écran et la souris : à lancer sur une machine d'essai, voir .github/workflows/essai-mac.yml. Données inventées seulement.
import AppKit
import AVFoundation

setvbuf(stdout, nil, _IOLBF, 0)
let bundle = URL(fileURLWithPath: CommandLine.arguments[1]), home = CommandLine.arguments[2], proof = URL(fileURLWithPath: CommandLine.arguments[3])
try? FileManager.default.createDirectory(at: proof, withIntermediateDirectories: true)
var good = 0, bad: [String] = [], shots = 0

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

// Lancement, dans le dossier personnel de la démo
let started = Process()
started.executableURL = bundle.appendingPathComponent("Contents/MacOS/Maxxed")
started.environment = ["HOME": home, "CFFIXED_USER_HOME": home, "PATH": "/usr/bin:/bin", "TMPDIR": NSTemporaryDirectory(), "LANG": "fr_FR.UTF-8",
                       "TMT_DATA_DIR": home + "/Library/Application Support/Maxxed", "TMT_UPDATE_BASE": "http://127.0.0.1:9"]
print("accessibilité", AXIsProcessTrusted(), "· macOS", ProcessInfo.processInfo.operatingSystemVersionString, "· écran", NSScreen.main?.frame.size ?? .zero)
try started.run()
let pid = started.processIdentifier, app = AXUIElementCreateApplication(pid)
func main() -> Win? { windows(pid).filter { $0.layer == 0 && $0.frame.width > 400 }.max { $0.frame.width < $1.frame.width } }
func panel() -> Win? { windows(pid).first { $0.layer > 25 && abs($0.frame.width - 320) < 2 && $0.frame.height > 200 } }
func page(_ what: String, _ r: String? = nil, _ s: Double = 6) -> AXUIElement? {
    var hit: AXUIElement?
    _ = until(s) { hit = find(app) { (r == nil || role($0) == r) && name($0) == what && frame($0).width > 0 } ?? find(app) { (r == nil || role($0) == r) && name($0).contains(what) && frame($0).width > 0 }; return hit != nil }
    return hit
}
@discardableResult func press(_ what: String, _ r: String? = "AXButton", _ after: Double = 0.9) -> Bool {
    guard let e = page(what, r) else { check("trouvé : " + what, false); return false }
    AXUIElementPerformAction(e, "AXScrollToVisible" as CFString); wait(0.2)
    click(center(frame(e)), after); return true
}

check("fenêtre ouverte", until(20) { main() != nil }); wait(6); shot("ouverture")
let first = main()?.frame ?? .zero
check("page affichée", page("Partager", "AXButton", 20) != nil, "\(first)")
// Le bilan de la semaine finie se présente seul, une fois
check("bilan : il se présente", page("Le bilan de ta semaine", nil, 12) != nil); wait(2); shot("bilan-film"); wait(8); shot("bilan")
press("Partager", "AXButton", 4); shot("bilan-partage"); check("bilan : « Partager » ouvre son dessin", page("Vidéo", "AXRadioButton") != nil && page("Voir le détail", "AXButton", 0.5) == nil); key(ESC, [], 1)
check("bilan : Échap ferme", until(5) { find(app) { role($0) == "AXRadioButton" && name($0) == "Vidéo" && frame($0).width > 0 } == nil })
press("Le bilan de ta semaine", "AXButton", 2); check("bilan : il se rouvre par le bas de la colonne", page("Voir le détail", "AXButton", 6) != nil); shot("bilan-rouvert"); key(ESC, [], 1)
check("bilan : Échap le ferme", until(5) { find(app) { name($0) == "Voir le détail" && frame($0).width > 0 } == nil })

// Barre des menus
let bar = get(app, "AXExtrasMenuBar").map { $0 as! AXUIElement }, icon = bar.flatMap { kids($0).first }
let spot = icon.map(frame) ?? .zero
check("montant dans la barre des menus", icon.map { name($0).contains("$") } ?? false, "« \(icon.map(name) ?? "") » \(spot)")
if spot.width > 0 {
    click(center(spot), 1.2); check("clic sur l'icône : widget ouvert", panel() != nil, "\(panel()?.frame ?? .zero)"); shot("widget")
    if let p = panel() { check("widget sous l'icône", abs(p.frame.midX - spot.midX) < 200 && p.frame.minY < 80, "\(p.frame)") }
    click(center(spot), 0.9); check("second clic sur l'icône : fermé", panel() == nil)
}
key(T, [.maskControl, .maskAlternate], 1); check("⌃⌥T ouvre", panel() != nil)
key(T, [.maskControl, .maskAlternate], 0.8); check("⌃⌥T referme", panel() == nil)
key(T, [.maskControl, .maskAlternate], 1); key(ESC, [], 0.7); check("Échap ferme", panel() == nil)
key(T, [.maskControl, .maskAlternate], 1); check("rouvert", panel() != nil)
if let m = main() { click(CGPoint(x: m.frame.midX, y: m.frame.maxY - 14), 0.8) }; check("clic dans la fenêtre de Maxxed : fermé", panel() == nil)
let finder = NSRunningApplication.runningApplications(withBundleIdentifier: "com.apple.finder").first
finder?.activate(options: [.activateIgnoringOtherApps]); wait(1)
key(T, [.maskControl, .maskAlternate], 1); check("⌃⌥T depuis une autre app", panel() != nil && NSWorkspace.shared.frontmostApplication?.processIdentifier != pid, NSWorkspace.shared.frontmostApplication?.localizedName ?? ""); shot("widget-depuis-finder")
func inWidget(_ what: String) -> AXUIElement? { var hit: AXUIElement?; _ = until(6) { guard let p = panel() else { return false }; hit = find(app) { role($0) == "AXButton" && name($0).hasPrefix(what) && p.frame.contains(center(frame($0))) }; return hit != nil }; return hit }
if let analyse = inWidget("Analyse") {
    click(center(frame(analyse)), 1.5); check("« Analyse » : widget fermé, app devant", panel() == nil && NSWorkspace.shared.frontmostApplication?.processIdentifier == pid); shot("analyse")
} else { check("bouton « Analyse » du widget", false) }

// Clic droit : rien sur la page, pas de menu du navigateur
func menus() -> Int { windows(pid).filter { $0.layer == Int(CGWindowLevelForKey(.popUpMenuWindow)) && abs($0.frame.width - 320) > 2 }.count }
if let m = main() { let p = CGPoint(x: m.frame.midX, y: m.frame.minY + 30); CGEvent(mouseEventSource: source, mouseType: .rightMouseDown, mouseCursorPosition: p, mouseButton: .right)?.post(tap: .cghidEventTap); CGEvent(mouseEventSource: source, mouseType: .rightMouseUp, mouseCursorPosition: p, mouseButton: .right)?.post(tap: .cghidEventTap); wait(0.8); check("clic droit : aucun menu du navigateur", menus() == 0); shot("clic-droit"); if menus() > 0 { key(ESC) } }

// Partage : image, GIF, vidéo, par le vrai bouton et le vrai panneau
NSRunningApplication(processIdentifier: pid)?.activate(options: [.activateIgnoringOtherApps]); wait(0.6)
// Le panneau propose Documents ou Téléchargements, de la démo ou de la machine : le fichier est cherché dans les quatre.
let folders = [home, NSHomeDirectory()].flatMap { h in ["Documents", "Downloads", "Desktop"].map { URL(fileURLWithPath: h).appendingPathComponent($0) } }
func saved(_ ext: String) -> URL? { folders.lazy.compactMap { (try? FileManager.default.contentsOfDirectory(at: $0, includingPropertiesForKeys: [.fileSizeKey]))?.first { $0.pathExtension == ext && $0.lastPathComponent.hasPrefix("maxxed") } }.first }
func sheets() -> Int { (get(app, "AXWindows") as? [AXUIElement] ?? []).reduce(0) { $0 + kids($1).filter { role($0) == "AXSheet" }.count } }
press("Partager"); wait(1.5); shot("partager")
func why(_ what: String) { // pourquoi rien ne vient : la pile de l'app et ce qu'en dit macOS
    let p = Process(); p.executableURL = URL(fileURLWithPath: "/bin/bash")
    p.arguments = ["-c", "sample \(pid) 2 -file /tmp/w.txt >/dev/null 2>&1; echo \"=== \(what)\"; awk '/com.apple.main-thread/{p=1} p&&/Thread_/&&!/main-thread/{exit} p' /tmp/w.txt | cut -c1-170 | tail -45; ps -Aro %cpu,etime,command | head -8 | cut -c1-120; log show --last 100s --style compact --predicate '(process == \"Maxxed\" OR process CONTAINS \"SavePanel\" OR process == \"pboard\" OR process CONTAINS \"WebContent\") AND (messageType == error OR messageType == fault OR subsystem CONTAINS \"Panel\" OR eventMessage CONTAINS[c] \"clipboard\" OR eventMessage CONTAINS[c] \"download\")' 2>/dev/null | grep -v TCC | cut -c1-260 | tail -45"]
    try? p.run(); p.waitUntilExit()
}
for (kind, label, ext) in [("Image", "Enregistrer l’image", "png"), ("GIF", "Enregistrer le GIF", "gif"), ("Vidéo", "Enregistrer la vidéo", "mp4")] {
    guard let radio = page(kind, "AXRadioButton") else { check("choix " + kind, false); continue }
    AXUIElementPerformAction(radio, kAXPressAction as CFString); wait(0.6)
    if kind == "Image" {
        NSPasteboard.general.clearContents(); press("Copier", "AXButton", 1)
        check("« Copier » : image dans le presse-papiers", until(20) { NSPasteboard.general.data(forType: .png) != nil }, NSPasteboard.general.types?.map(\.rawValue).joined(separator: " ") ?? "")
        if NSPasteboard.general.data(forType: .png) == nil { why("copier"); shot("copier") }
    }
    guard press(label, "AXButton", 0.5) else { continue }
    let asked = until(100) { sheets() > 0 || saved(ext) != nil }, alone = sheets() == 0 && saved(ext) != nil // sans panneau, Maxxed enregistre dans Téléchargements
    wait(1); shot("enregistrer-" + ext)
    guard check("panneau d'enregistrement " + kind, asked) else { why(kind); continue }
    if ext == "png", !alone, let m = main() { click(CGPoint(x: m.frame.minX + 60, y: m.frame.maxY - 30)); check("clic à côté : le panneau reste devant", sheets() > 0) }
    if alone { print("      sans panneau : rangé dans Téléchargements") } else { key(RETURN, [], 1.5) }
    let hit = until(20) { saved(ext) != nil }, file = saved(ext)
    check("\(kind) enregistré", hit && sheets() == 0, file.map { "\($0.lastPathComponent) \((try? $0.resourceValues(forKeys: [.fileSizeKey]).fileSize) ?? 0) o" } ?? "")
    if let file { try? FileManager.default.copyItem(at: file, to: proof.appendingPathComponent(file.lastPathComponent)) }
    if ext == "mp4", let file { check("vidéo lisible", AVURLAsset(url: file).isPlayable) }
}
press("Copier la phrase", "AXButton", 1); check("« Copier la phrase »", (NSPasteboard.general.string(forType: .string) ?? "").contains("maxxed-app.vercel.app"), NSPasteboard.general.string(forType: .string)?.components(separatedBy: "\n").first ?? "")
shot("partage-fini"); key(ESC, [], 0.8)

// Panneaux et menus
press("Réglages", nil, 1.5)
press("Profil", "AXButton", 1.2)
if let photo = page("photo", "AXButton") ?? page("photo", nil) {
    AXUIElementPerformAction(photo, "AXScrollToVisible" as CFString); wait(0.3); click(center(frame(photo)), 1.5)
    check("choix d'une photo : panneau ouvert", until(5) { sheets() > 0 }, name(photo)); shot("photo"); key(ESC, [], 1); check("Échap : panneau fermé", sheets() == 0)
}
// Projets Claude du cloud : le guide, ⌘V sans cliquer dans le cadre, l'import, puis « Retirer » et sa question
let report = "Project usage report (2026-12-28T00:10:00Z)\nProject: Projet Comète\n\nThreads: 1\nTokens: 3.2M (1K in / 30K out / 3M cache read / 200K cache write)\n\nBy current model:\n- Opus (1): 1K in / 30K out / 3M cache read / 200K cache write\n\nThreads:\n- Fil [Opus]: 3M tokens (99%) · cache hit 98% · 1K in / 30K out / 3M cache read / 200K cache write"
press("Couverture", nil, 1.5); press("Ajouter mes projets", "AXButton", 1.2); shot("guide")
NSPasteboard.general.clearContents(); NSPasteboard.general.setString(report, forType: .string)
let V = 9; key(V, .maskCommand, 1); check("⌘V : rapport reconnu", page("1 rapport reconnu", nil, 3) != nil)
press("Importer", "AXButton", 1.5); check("rapport importé", page("1 projet importé", nil, 4) != nil); shot("importe")
press("Retirer Projet Comète", "AXButton", 1.2); check("« Retirer » demande d'abord", sheets() > 0); shot("retirer"); key(RETURN, [], 1.2); check("projet retiré", sheets() == 0 && page("Retirer Projet Comète", "AXButton", 1) == nil)
key(ESC, [], 0.8)
key(TWO, .maskCommand, 1.2); check("⌘2 ouvre l'analyse", page("Analyse", "AXRadioButton") != nil || page("Analyse", nil) != nil); shot("commande-2")
key(R, .maskCommand, 3); check("⌘R recharge", page("Partager", "AXButton", 10) != nil)

// Fenêtre : petite, plein écran, fermée, rouverte
if let w = (get(app, "AXWindows") as? [AXUIElement])?.first {
    var tiny = CGSize(width: 200, height: 200); AXUIElementSetAttributeValue(w, "AXSize" as CFString, AXValueCreate(.cgSize, &tiny)!); wait(1.5)
    check("taille minimale tenue", (main()?.frame.width ?? 0) >= 480 && (main()?.frame.height ?? 0) >= 560, "\(main()?.frame.size ?? .zero)"); shot("petite")
    AXUIElementSetAttributeValue(w, "AXFullScreen" as CFString, kCFBooleanTrue); wait(3); shot("plein-ecran")
    key(T, [.maskControl, .maskAlternate], 1.2); check("⌃⌥T par-dessus le plein écran", panel() != nil); shot("widget-plein-ecran"); key(ESC, [], 0.6)
    AXUIElementSetAttributeValue(w, "AXFullScreen" as CFString, kCFBooleanFalse); wait(3)
    _ = until(15) { get(w, "AXFullScreen") as? Bool == false }; wait(2)
    key(W, .maskCommand, 1); check("⌘W ferme la fenêtre, l'app reste", until(8) { main() == nil } && started.isRunning)
    key(T, [.maskControl, .maskAlternate], 1); check("⌃⌥T sans fenêtre", panel() != nil)
    if let open = inWidget("Ouvrir") { click(center(frame(open)), 1.5) }
    check("« Ouvrir l'app » rouvre la fenêtre", main() != nil); shot("rouverte")
}

// Langue : la page et les menus du Mac suivent le réglage, dans les deux sens
func menuNames() -> [String] { get(app, "AXMenuBar").map { $0 as! AXUIElement }.map { bar in kids(bar).dropFirst().flatMap { m in [name(m)] + kids(m).flatMap { kids($0).map(name) } } } ?? [] }
let frMenu = menuNames(); check("menus en français au départ", frMenu.contains { $0.hasPrefix("Vérifier les mises à jour") }, frMenu.prefix(12).joined(separator: ", "))
for (from, choice, share, item) in [("Réglages", "English", "Share", "Check for"), ("Settings", "Français", "Partager", "Vérifier les mises à jour")] {
    press(from, nil, 1.5)
    if let r = page(choice, "AXRadioButton") { AXUIElementPerformAction(r, "AXScrollToVisible" as CFString); wait(0.3); AXUIElementPerformAction(r, kAXPressAction as CFString) } else { check("choix de la langue " + choice, false) }
    check("page en " + choice, page(share, "AXButton", 12) != nil)
    check("menus en " + choice, until(8) { menuNames().contains { $0.hasPrefix(item) } }, menuNames().prefix(14).joined(separator: ", ")); shot("langue-" + choice)
    key(T, [.maskControl, .maskAlternate], 1.5); shot("widget-" + choice); key(ESC, [], 0.7)
}

// Mode sombre : la page, la barre de titre et le widget sont d'un noir neutre, sans brun
func tint(_ r: CGRect) -> (Int, Int, Int) { // la couleur la plus fréquente de cette zone de l'écran
    let f = proof.appendingPathComponent("zone.png"), p = Process(); p.executableURL = URL(fileURLWithPath: "/usr/sbin/screencapture")
    p.arguments = ["-x", "-R\(Int(r.minX)),\(Int(r.minY)),\(Int(r.width)),\(Int(r.height))", f.path]; try? p.run(); p.waitUntilExit()
    defer { try? FileManager.default.removeItem(at: f) }
    guard let d = try? Data(contentsOf: f), let b = NSBitmapImageRep(data: d) else { return (-1, -1, -1) }
    var seen: [[Int]: Int] = [:], c = [Int](repeating: 0, count: 5)
    for y in stride(from: 0, to: b.pixelsHigh, by: 2) { for x in stride(from: 0, to: b.pixelsWide, by: 2) { b.getPixel(&c, atX: x, y: y); seen[Array(c[0..<3]), default: 0] += 1 } }
    let top = seen.max { $0.value < $1.value }?.key ?? [-1, -1, -1]; return (top[0], top[1], top[2])
}
func black(_ c: (Int, Int, Int)) -> Bool { c.0 >= 0 && max(c.0, c.1, c.2) <= 60 && max(c.0, c.1, c.2) - min(c.0, c.1, c.2) <= 3 }
press("Réglages", nil, 1.5)
if let r = page("Sombre", "AXRadioButton") { AXUIElementPerformAction(r, "AXScrollToVisible" as CFString); wait(0.3); AXUIElementPerformAction(r, kAXPressAction as CFString); wait(2) } else { check("choix du mode sombre", false) }
if let m = main()?.frame {
    let bar = tint(CGRect(x: m.minX + 100, y: m.minY + 4, width: m.width - 200, height: 18)), body = tint(CGRect(x: m.minX + 20, y: m.minY + 60, width: m.width - 40, height: m.height - 90))
    check("sombre : barre de titre noire et neutre", black(bar), "\(bar)"); check("sombre : page noire et neutre", black(body), "\(body)"); shot("sombre-reglages")
}
press("Aperçu", nil, 2); shot("sombre-apercu")
key(T, [.maskControl, .maskAlternate], 1.5); if let p = panel()?.frame { let c = tint(p.insetBy(dx: 12, dy: 12)); check("sombre : widget noir et neutre", black(c), "\(c)") } else { check("sombre : widget ouvert", false) }; shot("sombre-widget"); key(ESC, [], 0.7)
press("Partager", "AXButton", 3); shot("sombre-partage"); key(ESC, [], 0.9)

// Fin : le moteur s'arrête avec l'app
func engines() -> Int { let p = Process(), out = Pipe(); p.executableURL = URL(fileURLWithPath: "/usr/bin/pgrep"); p.arguments = ["-P", "\(pid)"]; p.standardOutput = out; try? p.run(); p.waitUntilExit(); return String(decoding: out.fileHandleForReading.readDataToEndOfFile(), as: UTF8.self).split(separator: "\n").count }
let child = engines()
key(Q, .maskCommand, 2); check("⌘Q quitte, le moteur aussi", until(6) { !started.isRunning } && child > 0, "moteur : \(child)")
if started.isRunning { started.terminate() }
print("\(good) bons, \(bad.count) mauvais", bad)
exit(bad.isEmpty ? 0 : 1)
