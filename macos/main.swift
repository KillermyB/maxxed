import AppKit
import Carbon.HIToolbox
import WebKit

/// Panneau du widget : prend le clavier sans activer l'app, sur tous les bureaux et par-dessus le plein écran.
final class WidgetPanel: NSPanel {
    var onCancel: () -> Void = {}
    override var canBecomeKey: Bool { true }
    override func cancelOperation(_ sender: Any?) { onCancel() }

    init() {
        super.init(contentRect: NSRect(x: 0, y: 0, width: 320, height: 462), styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: false)
        isOpaque = false
        backgroundColor = .clear
        hasShadow = true
        level = .popUpMenu
        hidesOnDeactivate = false
        isReleasedWhenClosed = false
        animationBehavior = .utilityWindow
        collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .ignoresCycle]
    }
}

/// Un montant écrit comme dans la page : 4,59 $, 1 503 $, 25,4 M CHF.
func menuAmount(_ value: Double, _ currency: String) -> String {
    let n = NumberFormatter(), (div, unit) = value >= 999.5e6 ? (1e9, "\u{a0}Md") : value >= 1e7 ? (1e6, "\u{a0}M") : (1, ""), v = value / div
    n.locale = Locale(identifier: "fr_FR")
    n.numberStyle = .decimal
    n.minimumFractionDigits = v == 0 || v >= 100 ? 0 : div == 1 ? 2 : 0
    n.maximumFractionDigits = v == 0 || v >= 100 ? 0 : div == 1 ? 2 : 1
    return (n.string(from: NSNumber(value: v)) ?? "0") + unit + "\u{a0}" + (["USD": "$", "EUR": "€"][currency] ?? currency)
}

/// Ce que la personne lit si le moteur ne tourne plus : une phrase, et quoi faire.
func failureText(started: Bool) -> (String, String) {
    started ? ("Maxxed s'est arrêté", "Rouvre l'app. Si ça recommence, copie le détail et ouvre un ticket sur GitHub. Tes données restent en place.")
            : ("Maxxed n'a pas pu démarrer", "Relance l'installation de Maxxed. Si ça recommence, copie le détail et ouvre un ticket sur GitHub. Tes données restent en place.")
}

/// Fenêtre locale et élément de barre des menus autour du serveur Node embarqué.
final class AppDelegate: NSObject, NSApplicationDelegate, WKUIDelegate, WKNavigationDelegate, WKDownloadDelegate, WKScriptMessageHandler, NSWindowDelegate {
    private var window: NSWindow!
    private var web: WKWebView!
    private var item: NSStatusItem!
    private let server = Process()
    private let stdinPipe = Pipe()
    private var base: URL?
    private var buffer = ""
    private var trace = ""
    private var widget: WKWebView!
    private let panel = WidgetPanel()
    private var outside: [Any] = []

    func applicationDidFinishLaunching(_ n: Notification) {
        buildMenu()
        let config = WKWebViewConfiguration()
        config.applicationNameForUserAgent = "MaxxedApp/1.0"
        config.userContentController.add(self, name: "theme")
        web = WKWebView(frame: .zero, configuration: config)
        web.uiDelegate = self
        web.navigationDelegate = self
        web.setValue(false, forKey: "drawsBackground")
        window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1280, height: 860),
                          styleMask: [.titled, .closable, .miniaturizable, .resizable, .fullSizeContentView],
                          backing: .buffered, defer: false)
        window.title = "Maxxed"
        window.titlebarAppearsTransparent = true
        window.titleVisibility = .hidden
        window.minSize = NSSize(width: 480, height: 560)
        window.isReleasedWhenClosed = false
        window.contentView = web
        window.center()
        window.setFrameAutosaveName("main")
        window.makeKeyAndOrderFront(nil)
        NotificationCenter.default.addObserver(self, selector: #selector(tellVisible), name: NSWindow.didChangeOcclusionStateNotification, object: window)
        NSApp.activate(ignoringOtherApps: true)

        item = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
        item.button?.title = "Maxxed"
        item.button?.toolTip = "Maxxed : équivalent API d'aujourd'hui (⌃⌥T)"
        item.button?.image = Self.glyph()
        item.button?.imagePosition = .imageLeading
        item.button?.font = .monospacedDigitSystemFont(ofSize: NSFont.systemFontSize, weight: .medium)
        item.button?.target = self
        item.button?.action = #selector(toggleWidget)
        buildWidget()
        registerShortcut()
        startServer()
        Timer.scheduledTimer(withTimeInterval: 60, repeats: true) { [weak self] _ in self?.refreshStatus() }
    }

    /// Le jeton rond du logo, réduit à cinq colonnes, dans la couleur de la barre des menus.
    private static func glyph() -> NSImage {
        let image = NSImage(size: NSSize(width: 16, height: 16), flipped: false) { _ in
            NSBezierPath(ovalIn: NSRect(x: 0, y: 0, width: 16, height: 16)).addClip()
            for (column, height) in [3, 4, 3, 6, 5].enumerated() {
                for row in 0..<7 {
                    NSColor.black.withAlphaComponent(row < height ? 1 : 0.25).setFill()
                    NSRect(x: Double(column) * 3.3, y: 0.1 + Double(row) * 2.3, width: 2.8, height: 1.8).fill()
                }
            }
            return true
        }
        image.isTemplate = true
        return image
    }

    // Le widget est une petite page du même service, gardée prête pour s'ouvrir sans attente.
    private func buildWidget() {
        let config = WKWebViewConfiguration()
        config.userContentController.add(self, name: "widget")
        widget = WKWebView(frame: NSRect(x: 0, y: 0, width: 320, height: 420), configuration: config)
        widget.navigationDelegate = self
        widget.setValue(false, forKey: "drawsBackground")
        let glass = NSVisualEffectView(frame: widget.frame)
        glass.material = .popover
        glass.state = .active
        // Un masque plutôt que des coins de calque : l'ombre de la fenêtre suit alors l'arrondi.
        let round = NSImage(size: NSSize(width: 33, height: 33), flipped: false) { NSBezierPath(roundedRect: $0, xRadius: 16, yRadius: 16).fill(); return true }
        round.capInsets = NSEdgeInsets(top: 16, left: 16, bottom: 16, right: 16)
        round.resizingMode = .stretch
        glass.maskImage = round
        widget.autoresizingMask = [.width, .height]
        glass.addSubview(widget)
        panel.contentView = glass
        panel.onCancel = { [weak self] in self?.closeWidget() }
    }
    private func closeWidget() {
        panel.orderOut(nil)
        widget.evaluateJavaScript("window.regarde = false")
        outside.forEach(NSEvent.removeMonitor)
        outside = []
    }
    /// Un clic ailleurs ferme le widget, dans une autre app comme dans la fenêtre de Maxxed. Celui sur l'icône revient à toggleWidget.
    private func pressed(_ e: NSEvent) {
        let icon = item.button?.window?.frame ?? .zero
        if e.window !== panel, !icon.contains(NSEvent.mouseLocation) { closeWidget() }
    }

    /// Fenêtre cachée, réduite ou sur un autre bureau : la page cesse de demander des lectures rapprochées.
    @objc private func tellVisible() {
        let seen = window.occlusionState.contains(.visible)
        web.evaluateJavaScript("window.regarde = \(seen); if (\(seen)) window.revient?.(); 0")
    }

    /// ⌃⌥T ouvre le widget depuis n'importe quelle app, sans autorisation système.
    private func registerShortcut() {
        var kind = EventTypeSpec(eventClass: OSType(kEventClassKeyboard), eventKind: UInt32(kEventHotKeyPressed))
        InstallEventHandler(GetApplicationEventTarget(), { _, _, me in
            Unmanaged<AppDelegate>.fromOpaque(me!).takeUnretainedValue().toggleWidget()
            return noErr
        }, 1, &kind, Unmanaged.passUnretained(self).toOpaque(), nil)
        var key: EventHotKeyRef?
        let status = RegisterEventHotKey(UInt32(kVK_ANSI_T), UInt32(controlKey | optionKey), EventHotKeyID(signature: 0x544D5431, id: 1), GetApplicationEventTarget(), 0, &key)
        if status != noErr { NSLog("Maxxed : raccourci ⌃⌥T indisponible (%d)", status) }
    }
    @objc private func toggleWidget() {
        if panel.isVisible { return closeWidget() }
        guard base != nil else { return }
        panel.appearance = window.appearance
        // Sous l'icône si elle est à l'écran ; un gestionnaire de barre des menus peut la cacher, le widget va alors en haut à droite.
        let icon = item.button?.window?.frame ?? .zero, mouse = NSEvent.mouseLocation
        let holds = { (p: NSPoint) in NSScreen.screens.first { $0.frame.contains(p) } }
        let shown = icon.minX > 0 ? holds(NSPoint(x: icon.midX, y: icon.midY)) : nil
        guard let screen = shown ?? holds(mouse) ?? NSScreen.main else { return }
        let area = screen.visibleFrame, size = panel.frame.size
        let x = shown == nil ? area.maxX - size.width - 12 : min(max(icon.midX - size.width / 2, area.minX + 8), area.maxX - size.width - 8)
        panel.setFrameOrigin(NSPoint(x: x, y: area.maxY - size.height - 6))
        panel.makeKeyAndOrderFront(nil)
        panel.orderFrontRegardless()
        let presses: NSEvent.EventTypeMask = [.leftMouseDown, .rightMouseDown]
        outside = [NSEvent.addGlobalMonitorForEvents(matching: presses) { [weak self] in self?.pressed($0) },
                   NSEvent.addLocalMonitorForEvents(matching: presses) { [weak self] in self?.pressed($0); return $0 }].compactMap { $0 }
        widget.evaluateJavaScript("window.ouvre?.()")
        refreshStatus()
    }
    private func widgetSaid(_ body: Any) {
        if let height = (body as? [String: Any])?["hauteur"] as? Double, (200...700).contains(height) {
            let top = panel.frame.maxY
            panel.setFrame(NSRect(x: panel.frame.minX, y: top - height, width: 320, height: height), display: true)
        }
        switch body as? String {
        case "ouvrir": closeWidget(); show()
        case "analyse": closeWidget(); showAnalysis()
        case "quitter": NSApp.terminate(nil)
        case "chiffres": refreshStatus()
        default: break
        }
    }

    // La page choisit clair, sombre ou « comme le Mac » ; la fenêtre et ses panneaux suivent.
    func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage) {
        if m.name == "widget" { return widgetSaid(m.body) }
        switch m.body as? String {
        case "clair": window.appearance = NSAppearance(named: .aqua)
        case "sombre": window.appearance = NSAppearance(named: .darkAqua)
        default: window.appearance = nil
        }
    }

    private func startServer() {
        let env = ProcessInfo.processInfo.environment
        // Node est dans l'app ; les autres chemins servent au développement.
        let own = Bundle.main.bundleURL.appendingPathComponent("Contents/Helpers/node").path
        let candidates = [own, env["TMT_NODE"], "/opt/homebrew/bin/node", "/usr/local/bin/node"].compactMap { $0 }
        guard let node = candidates.first(where: { FileManager.default.isExecutableFile(atPath: $0) }) else {
            return fail("Node est absent de l'app.")
        }
        server.executableURL = URL(fileURLWithPath: node)
        server.arguments = [Bundle.main.resourceURL!.appendingPathComponent("app/src/server.js").path]
        server.environment = env.merging(["TMT_PARENT": "1"]) { $1 }
        server.standardInput = stdinPipe
        let out = Pipe()
        server.standardOutput = out
        out.fileHandleForReading.readabilityHandler = { [weak self] h in
            let text = String(decoding: h.availableData, as: UTF8.self)
            if text.isEmpty { h.readabilityHandler = nil; return }
            DispatchQueue.main.async { self?.received(text) }
        }
        let err = Pipe()
        server.standardError = err
        err.fileHandleForReading.readabilityHandler = { [weak self] h in
            let data = h.availableData
            if data.isEmpty { h.readabilityHandler = nil; return }
            FileHandle.standardError.write(data)
            DispatchQueue.main.async { self.map { $0.trace = String(($0.trace + String(decoding: data, as: UTF8.self)).suffix(4000)) } }
        }
        server.terminationHandler = { [weak self] _ in
            // Un instant pour recevoir les dernières lignes d'erreur.
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) {
                self?.fail("Le moteur s'est arrêté.")
            }
        }
        do { try server.run() } catch { fail("Le moteur ne se lance pas : \(error.localizedDescription)") }
    }

    private func received(_ text: String) {
        guard base == nil else { return }
        buffer += text
        guard let r = buffer.range(of: #"http://127\.0\.0\.1:\d+(?=\n)"#, options: .regularExpression) else { return }
        base = URL(string: String(buffer[r]))
        web.load(URLRequest(url: base!))
        widget.load(URLRequest(url: base!.appendingPathComponent("widget.html")))
        for s in [0.0, 5] { DispatchQueue.main.asyncAfter(deadline: .now() + s) { self.refreshStatus() } }
    }

    private func fetch(_ path: String, _ done: @escaping ([String: Any]) -> Void) {
        guard let url = URL(string: path, relativeTo: base) else { return }
        URLSession.shared.dataTask(with: url) { data, _, _ in
            guard let data, let j = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else { return }
            DispatchQueue.main.async { done(j) }
        }.resume()
    }

    private func refreshStatus() {
        guard base != nil else { return }
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.dateFormat = "yyyy-MM-dd"
        let day = f.string(from: Date())
        fetch("/api/settings") { s in
            self.fetch("/api/overview?from=\(day)&to=\(day)") { o in
                guard let cost = (o["totals"] as? [String: Any])?["cost"] as? Double else { return }
                let cur = s["displayCurrency"] as? String ?? "USD"
                self.item.button?.title = menuAmount(cost * (s["fxRate"] as? Double ?? 1), cur)
            }
        }
    }

    /// La cause ne sort que par le bouton, pour un rapport de problème.
    private func fail(_ cause: String) {
        let a = NSAlert()
        (a.messageText, a.informativeText) = failureText(started: base != nil)
        // Le moteur a parfois déjà la bonne phrase : « Maxxed n’a pas le droit d’écrire… »
        if let r = trace.range(of: #"(?<=Error: )Maxxed [^\n]+"#, options: .regularExpression) { a.informativeText = String(trace[r]) }
        a.addButton(withTitle: "Quitter")
        a.addButton(withTitle: "Copier le détail et quitter")
        if a.runModal() == .alertSecondButtonReturn {
            NSPasteboard.general.clearContents()
            NSPasteboard.general.setString("Maxxed \(Self.version)\n\(cause)\n\(trace)", forType: .string)
        }
        NSApp.terminate(nil)
    }

    private static let version = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? ""
    /// Dépôt GitHub, lu dans `repository` de package.json ; nil tant qu'il n'y est pas.
    private static let repo: URL? = {
        guard let data = try? Data(contentsOf: Bundle.main.resourceURL!.appendingPathComponent("app/package.json")),
              let field = (try? JSONSerialization.jsonObject(with: data) as? [String: Any])?["repository"],
              let text = field as? String ?? (field as? [String: Any])?["url"] as? String,
              let name = text.range(of: #"[\w.-]+/[\w.-]+?(?=(\.git)?$)"#, options: .regularExpression) else { return nil }
        return URL(string: "https://github.com/\(text[name])")
    }()
    @objc private func about() {
        NSApp.activate(ignoringOtherApps: true)
        NSApp.orderFrontStandardAboutPanel(options: [.version: ""])
    }
    @objc private func openRepo() { openExternal(Self.repo) }

    @objc private func show() { window.makeKeyAndOrderFront(nil); NSApp.activate(ignoringOtherApps: true) }
    @objc private func showAnalysis() {
        show()
        web.evaluateJavaScript("document.getElementById('onglet-analyse')?.click()")
    }
    @objc private func reload() { web.reload() }
    func applicationShouldHandleReopen(_ s: NSApplication, hasVisibleWindows: Bool) -> Bool { show(); return true }
    func applicationWillTerminate(_ n: Notification) {
        server.terminationHandler = nil
        if server.isRunning { server.terminate() }
    }

    // Sélecteur de fichier pour l'import, boîtes de dialogue et liens externes.
    func webView(_ w: WKWebView, runOpenPanelWith p: WKOpenPanelParameters, initiatedByFrame f: WKFrameInfo,
                 completionHandler: @escaping ([URL]?) -> Void) {
        let panel = NSOpenPanel()
        panel.allowsMultipleSelection = p.allowsMultipleSelection
        panel.beginSheetModal(for: window) { completionHandler($0 == .OK ? panel.urls : nil) }
    }
    func webView(_ w: WKWebView, runJavaScriptConfirmPanelWithMessage m: String, initiatedByFrame f: WKFrameInfo,
                 completionHandler: @escaping (Bool) -> Void) {
        let a = NSAlert()
        a.messageText = m
        a.addButton(withTitle: "OK")
        a.addButton(withTitle: "Annuler")
        a.beginSheetModal(for: window) { completionHandler($0 == .alertFirstButtonReturn) }
    }
    func webView(_ w: WKWebView, createWebViewWith c: WKWebViewConfiguration, for a: WKNavigationAction,
                 windowFeatures: WKWindowFeatures) -> WKWebView? { openExternal(a.request.url); return nil }
    func webView(_ w: WKWebView, decidePolicyFor a: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        if a.shouldPerformDownload { return decisionHandler(.download) }
        guard let url = a.request.url, a.targetFrame != nil, url.host != base?.host || url.port != base?.port,
              url.scheme != "about" else { return decisionHandler(.allow) }
        openExternal(url)
        decisionHandler(.cancel)
    }
    func webView(_ w: WKWebView, didFinish navigation: WKNavigation!) { if w === web { tellVisible() } }
    /// macOS peut arrêter la page pour libérer de la mémoire : elle resterait blanche.
    func webViewWebContentProcessDidTerminate(_ w: WKWebView) { w.reload() }
    // Image ou vidéo à partager : l'emplacement est choisi par la personne.
    func webView(_ w: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) { download.delegate = self }
    func download(_ d: WKDownload, decideDestinationUsing r: URLResponse, suggestedFilename name: String,
                  completionHandler: @escaping (URL?) -> Void) {
        let panel = NSSavePanel()
        panel.nameFieldStringValue = name
        // Accroché à la fenêtre : un clic à côté ne peut pas le faire passer derrière.
        panel.beginSheetModal(for: window) { answer in
            guard answer == .OK, let url = panel.url else { return completionHandler(nil) }
            // WebKit refuse d'écrire sur un fichier existant ; le remplacement vient d'être confirmé dans le panneau.
            try? FileManager.default.removeItem(at: url)
            completionHandler(url)
        }
    }
    private func openExternal(_ url: URL?) {
        if let url, url.scheme == "https" { NSWorkspace.shared.open(url) }
    }

    private func buildMenu() {
        let bar = NSMenu()
        func add(_ title: String, _ items: [(String, Selector?, String)]) {
            let m = NSMenu(title: title)
            for (t, s, k) in items { if t == "-" { m.addItem(.separator()) } else { m.addItem(withTitle: t, action: s, keyEquivalent: k) } }
            let i = NSMenuItem()
            i.submenu = m
            bar.addItem(i)
        }
        add("Maxxed", [("À propos de Maxxed", #selector(about), ""), ("-", nil, ""), ("Masquer", #selector(NSApplication.hide(_:)), "h"), ("-", nil, ""),
                             ("Quitter", #selector(NSApplication.terminate(_:)), "q")])
        add("Édition", [("Annuler", Selector(("undo:")), "z"), ("Couper", #selector(NSText.cut(_:)), "x"),
                        ("Copier", #selector(NSText.copy(_:)), "c"), ("Coller", #selector(NSText.paste(_:)), "v"),
                        ("Tout sélectionner", #selector(NSText.selectAll(_:)), "a")])
        add("Fenêtre", [("Analyse", #selector(showAnalysis), "2"), ("Widget (⌃⌥T partout)", #selector(toggleWidget), "3"), ("Recharger", #selector(reload), "r"), ("Réduire", #selector(NSWindow.performMiniaturize(_:)), "m"),
                        ("Fermer", #selector(NSWindow.performClose(_:)), "w")])
        if Self.repo != nil {
            add("Aide", [("Maxxed sur GitHub", #selector(openRepo), "?")])
            NSApp.helpMenu = bar.items.last?.submenu
        }
        NSApp.mainMenu = bar
    }
}

let app = NSApplication.shared
let delegate = AppDelegate()
app.delegate = delegate
app.setActivationPolicy(.regular)
app.run()
