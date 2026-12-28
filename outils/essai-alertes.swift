// Suite de essai-maj.swift, dont elle reprend le début : la question de macOS, puis la notification, vues pour de vrai.
func center() -> AXUIElement? { NSRunningApplication.runningApplications(withBundleIdentifier: "com.apple.notificationcenterui").first.map { AXUIElementCreateApplication($0.processIdentifier) } }
func actions(_ e: AXUIElement) -> [String] { var a: CFArray?; return AXUIElementCopyActionNames(e, &a) == .success ? a as? [String] ?? [] : [] }
func words(_ e: AXUIElement) -> String { ["AXTitle", "AXDescription", "AXValue", "AXSubrole"].compactMap { get(e, $0) as? String }.filter { !$0.isEmpty }.joined(separator: " | ") }
func tree(_ e: AXUIElement, _ depth: Int = 0) { // « Name:Allow\nTarget:… » : le nom de chaque action offerte
    print(String(repeating: "  ", count: depth + 3), role(e), words(e), NSStringFromRect(frame(e)), actions(e).map { $0.components(separatedBy: "\n")[0] }.filter { $0.hasPrefix("Name:") }.joined(separator: ", "))
    if depth < 12 { kids(e).forEach { tree($0, depth + 1) } }
}
func shown() -> [String] { (CGWindowListCopyWindowInfo([.optionOnScreenOnly], kCGNullWindowID) as? [[String: Any]] ?? []).filter { ($0[kCGWindowOwnerName as String] as? String ?? "").contains("Notif") }.map { "\($0[kCGWindowOwnerName as String] ?? "") \($0[kCGWindowBounds as String] ?? "")".replacingOccurrences(of: "\n", with: "") } }
func banner(_ what: String) -> AXUIElement? { center().flatMap { c in find(c) { words($0).contains(what) } } }
let film = Process(); film.executableURL = URL(fileURLWithPath: "/bin/bash"); let screen = NSScreen.main!.frame
film.arguments = ["-c", "mkdir -p '\(proof.path)/film'; for i in $(seq -w 1 200); do screencapture -x -t jpg -R \(Int(screen.width) - 460),0,460,330 '\(proof.path)/film/'$i-$(date +%H%M%S).jpg; sleep 0.8; done"]
try? film.run(); var last: [String] = []
func look(_ s: Double, _ test: () -> Bool) -> Bool { until(s) { let now = shown(); if now != last { last = now; print("      ", Date(), "fenêtres :", now) }; return test() } }

launch(); check("ouverte par le Finder", attach(20) && until(20) { main() != nil }, version())
let asked = look(60) { banner("Maxxed") != nil }
check("macOS demande l'accord", asked); shot("alerte-question"); if let c = center() { tree(c) }
if let b = banner("Maxxed") {
    func yes(_ s: String) -> Bool { (s.contains("Allow") && !s.contains("Don")) || (s.contains("Autoriser") && !s.contains("Ne pas")) }
    mouse(.mouseMoved, CGPoint(x: frame(b).midX, y: frame(b).midY)); wait(1.5); shot("alerte-question-survol"); if let c = center() { tree(c) }
    if let c = center(), let e = find(c, 40, { actions($0).contains(where: yes) }), let a = actions(e).first(where: yes) { print("       action", a.components(separatedBy: "\n")[0], AXUIElementPerformAction(e, a as CFString).rawValue) }
    else if let c = center(), let o = find(c, 40, { role($0).contains("Button") && words($0).contains("Options") }) { AXUIElementPerformAction(o, kAXPressAction as CFString); wait(1.2); shot("alerte-options"); tree(c)
        if let e = find(c, 40, { yes(words($0)) }) { print("       choix", words(e)); AXUIElementPerformAction(e, kAXPressAction as CFString) } }
}
let seen = look(80) { banner("de ta semaine") != nil }
check("notification à l'écran", seen); shot("alerte-notification"); if let c = center() { tree(c) }
if let b = banner("de ta semaine") { key(W, .maskCommand, 0.5); click(CGPoint(x: frame(b).midX, y: frame(b).midY), 2); check("un clic rouvre la fenêtre", until(6) { main() != nil }); shot("alerte-clic") }
// Le centre de notifications, ouvert par l'horloge : ce qui y est rangé
click(CGPoint(x: screen.width - 60, y: 12), 2.5); shot("alerte-centre"); if let c = center() { tree(c) }
film.terminate()
key(Q, .maskCommand, 2); running()?.terminate()
print("\(good) bons, \(bad.count) mauvais", bad)
exit(bad.isEmpty ? 0 : 1)
