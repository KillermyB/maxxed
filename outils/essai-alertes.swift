// Suite de essai-maj.swift, dont elle reprend le début : la question de macOS, puis la notification, vues pour de vrai.
func center() -> AXUIElement? { NSRunningApplication.runningApplications(withBundleIdentifier: "com.apple.notificationcenterui").first.map { AXUIElementCreateApplication($0.processIdentifier) } }
func actions(_ e: AXUIElement) -> [String] { var a: CFArray?; return AXUIElementCopyActionNames(e, &a) == .success ? a as? [String] ?? [] : [] }
func texts() -> [String] { var all: [String] = []; if let c = center() { _ = find(c) { e in let t = ["AXTitle", "AXDescription", "AXValue"].compactMap { get(e, $0) as? String }.filter { !$0.isEmpty }; if !t.isEmpty { all.append(role(e) + " « " + t.joined(separator: " | ") + " » " + actions(e).filter { $0.contains("Name:") }.map { $0.components(separatedBy: "\n")[0] }.joined(separator: ", ")) }; return false } }; return all }
func banner(_ what: String) -> AXUIElement? { center().flatMap { c in find(c) { name($0).contains(what) || (get($0, "AXValue") as? String ?? "").contains(what) || (get($0, "AXDescription") as? String ?? "").contains(what) } } }

launch(); check("ouverte par le Finder", attach(20) && until(20) { main() != nil }, version())
check("page affichée", page("Partager", "AXButton", 30) != nil)
if page("Le bilan de ta semaine", nil, 8) != nil { key(ESC, [], 1) }
let asked = until(90) { banner("Maxxed") != nil }
check("macOS demande l'accord", asked); wait(1); shot("alerte-question"); texts().forEach { print("      ", $0) }
if let b = banner("Maxxed") {
    mouse(.mouseMoved, CGPoint(x: frame(b).midX, y: frame(b).midY)); wait(1.5); shot("alerte-question-survol"); texts().forEach { print("       survol", $0) }
    // Accepter : l'action de la bannière, sinon son bouton « Options »
    func yes(_ s: String) -> Bool { s.contains("Allow") && !s.contains("Don") || s.contains("Autoriser") && !s.contains("Ne pas") }
    if let c = center(), let e = find(c, 40, { actions($0).contains(where: yes) }), let a = actions(e).first(where: yes) { print("       action", a.components(separatedBy: "\n")[0]); AXUIElementPerformAction(e, a as CFString) }
    else if let c = center(), let o = find(c, 40, { role($0).contains("Button") && (name($0) == "Options") }) { AXUIElementPerformAction(o, kAXPressAction as CFString); wait(1); shot("alerte-options"); texts().forEach { print("       options", $0) }
        if let e = find(c, 40, { yes(name($0)) }) { AXUIElementPerformAction(e, kAXPressAction as CFString) } }
}
let seen = until(80) { banner("de ta semaine") != nil }
check("notification à l'écran", seen); shot("alerte-notification"); texts().forEach { print("      ", $0) }
key(43, .maskCommand, 1.5); press("Quotas", "AXButton", 1.5); shot("alerte-reglages")
check("réglages : rien à autoriser", page("Autoriser les notifications", "AXButton", 1) == nil && page("notifications de Maxxed sont coupées", nil, 1) == nil)
key(W, .maskCommand, 1); _ = until(5) { main() == nil }
if let b = banner("de ta semaine") { click(CGPoint(x: frame(b).midX, y: frame(b).midY), 2); check("un clic rouvre la fenêtre", until(6) { main() != nil }); shot("alerte-clic") }
wait(65); check("elle n'est pas répétée", texts().filter { $0.contains("de ta semaine") }.count <= 1); shot("alerte-fin")
let log = Process(); log.executableURL = URL(fileURLWithPath: "/usr/bin/log"); log.arguments = ["show", "--last", "6m", "--style", "compact", "--predicate", "(process == \"Maxxed\" AND (eventMessage CONTAINS[c] \"notif\" OR eventMessage CONTAINS \"Maxxed :\")) OR (process == \"usernoted\" AND eventMessage CONTAINS \"trackmytoken\")"]
if !bad.isEmpty { try? log.run(); log.waitUntilExit() }
key(Q, .maskCommand, 2); running()?.terminate()
print("\(good) bons, \(bad.count) mauvais", bad)
exit(bad.isEmpty ? 0 : 1)
