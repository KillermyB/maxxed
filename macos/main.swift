import AppKit
import Carbon.HIToolbox
import ServiceManagement
import UserNotifications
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

/// La langue choisie dans la page. Gardée ici : le menu et les pannes doivent parler avant que le service réponde.
var english = UserDefaults.standard.string(forKey: "langue") == "en"
func tr(_ french: String, _ inEnglish: String) -> String { english ? inEnglish : french }

/// Un montant écrit comme dans la page : 4,59 $, 1 503 $, 25,4 M CHF ; en anglais $4.59, $1,503, CHF 25.4M.
func menuAmount(_ value: Double, _ currency: String) -> String {
    if value > 0, value < 0.01 { return english ? "<" + menuAmount(0.01, currency) : "<\u{a0}" + menuAmount(0.01, currency) }
    let n = NumberFormatter(), (div, unit) = value >= 999.5e6 ? (1e9, tr("\u{a0}Md", "B")) : value >= 1e7 ? (1e6, tr("\u{a0}M", "M")) : (1, ""), v = value / div
    n.locale = Locale(identifier: tr("fr_FR", "en_US"))
    n.numberStyle = .decimal
    n.roundingMode = .halfUp // comme la page : sans ça, une moitié va au chiffre pair
    n.minimumFractionDigits = v == 0 || v >= 100 ? 0 : div == 1 ? 2 : 0
    n.maximumFractionDigits = v == 0 || v >= 100 ? 0 : div == 1 ? 2 : 1
    let text = (n.string(from: NSNumber(value: v)) ?? "0") + unit, sign = ["USD": "$", "EUR": "€"][currency]
    return english ? (sign ?? currency + "\u{a0}") + text : text + "\u{a0}" + (sign ?? currency)
}

/// Des tokens écrits comme dans la page : 4,2 M, 840 k ; en anglais 4.2M, 840K.
func menuTokens(_ value: Double) -> String {
    let n = NumberFormatter(), (div, unit) = [(1e9, tr("\u{a0}Md", "B")), (1e6, tr("\u{a0}M", "M")), (1e3, tr("\u{a0}k", "K"))].first { value >= $0.0 * 0.9995 } ?? (1, "")
    n.locale = Locale(identifier: tr("fr_FR", "en_US"))
    n.numberStyle = .decimal
    n.roundingMode = .halfUp // comme la page : sans ça, une moitié va au chiffre pair
    n.maximumFractionDigits = value / div >= 100 ? 0 : 1
    return (n.string(from: NSNumber(value: value / div)) ?? "0") + unit
}

/// Ce que la personne lit si le moteur ne tourne plus : une phrase, et quoi faire.
func failureText(started: Bool) -> (String, String) {
    let then = tr("Si ça recommence, copie le détail et ouvre un ticket sur GitHub. Tes données restent en place.", "If it happens again, copy the details and open an issue on GitHub. Your data stays in place.")
    return started ? (tr("Maxxed s'est arrêté", "Maxxed stopped"), tr("Rouvre l'app. ", "Reopen the app. ") + then)
                   : (tr("Maxxed n'a pas pu démarrer", "Maxxed couldn't start"), tr("Relance l'installation de Maxxed. ", "Run the Maxxed installer again. ") + then)
}

/// Fenêtre locale et élément de barre des menus autour du serveur Node embarqué.
final class AppDelegate: NSObject, NSApplicationDelegate, WKUIDelegate, WKNavigationDelegate, WKDownloadDelegate, WKScriptMessageHandler, WKScriptMessageHandlerWithReply, NSWindowDelegate, UNUserNotificationCenterDelegate {
    private var window: NSWindow!
    private var web: WKWebView!
    private var item: NSStatusItem!
    private let server = Process()
    private let stdinPipe = Pipe()
    private var base: URL?
    /// La clé du service, neuve à chaque ouverture : sans elle, une autre session ou une autre app du Mac n'obtient rien de lui.
    private let key = (0..<32).map { _ in String(format: "%02x", UInt8.random(in: .min ... .max)) }.joined()
    private var buffer = ""
    private var trace = ""
    private var widget: WKWebView!
    private let panel = WidgetPanel()
    private var outside: [Any] = []
    private var installing: Process?
    private var missed: String?
    private var written: [ObjectIdentifier: URL] = [:]
    private var warned = Set<String>()
    private var asking = false
    /// « oui », « non » si macOS les bloque, « demande » s'il n'a pas encore posé la question. Relu à l'avance : la page ne doit jamais l'attendre.
    private var alerts = "demande"

    func applicationDidFinishLaunching(_ n: Notification) {
        UserDefaults.standard.set(Bundle.main.bundlePath, forKey: "emplacement") // install.sh met à jour cette copie, où qu'elle soit
        buildMenu()
        UNUserNotificationCenter.current().delegate = self
        readPermission()
        let config = WKWebViewConfiguration()
        config.applicationNameForUserAgent = "MaxxedApp/1.0"
        config.userContentController.add(self, name: "theme")
        config.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "mac")
        missed = readJournal().error
        try? FileManager.default.removeItem(at: Self.journal)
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
        // Ouverte avec le Mac : l'app attend dans la barre des menus, sans poser sa fenêtre.
        let event = NSAppleEventManager.shared().currentAppleEvent
        let quiet = event?.eventID == kAEOpenApplication && event?.paramDescriptor(forKeyword: keyAEPropData)?.enumCodeValue == keyAELaunchedAsLogInItem
        if !quiet { window.makeKeyAndOrderFront(nil) }
        NotificationCenter.default.addObserver(self, selector: #selector(tellVisible), name: NSWindow.didChangeOcclusionStateNotification, object: window)
        if !quiet { NSApp.activate(ignoringOtherApps: true) }

        item = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
        item.button?.title = "Maxxed"
        item.button?.toolTip = tr("Maxxed : équivalent API d'aujourd'hui (⌃⌥T)", "Maxxed: today at API rates (⌃⌥T)")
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
        case "partager": closeWidget(); show(); web.evaluateJavaScript("window.partageJour?.()")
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

    // MARK: Ce que la page demande au Mac

    /// Seule la page de Maxxed est écoutée. La réponse est toujours l'état complet : la page ne devine rien.
    func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage, replyHandler: @escaping (Any?, String?) -> Void) {
        let from = m.frameInfo.securityOrigin
        guard m.frameInfo.isMainFrame, from.host == base?.host, from.port == base?.port, let ask = m.body as? [String: Any] else { return replyHandler(nil, tr("Demande refusée.", "Request refused.")) }
        do {
            switch ask["action"] as? String {
            case "installer": try install(again: ask["encore"] as? Bool ?? false)
            case "ouverture": if ask["oui"] as? Bool == true { try SMAppService.mainApp.register() } else { try SMAppService.mainApp.unregister() }
            case "reglages" where ask["page"] as? String == "apps": NSWorkspace.shared.open(URL(string: "x-apple.systempreferences:com.apple.preference.security?Privacy_AppBundles")!)
            case "reglages" where ask["page"] as? String == "alertes": NSWorkspace.shared.open(URL(string: "x-apple.systempreferences:com.apple.Notifications-Settings.extension?id=\(Bundle.main.bundleIdentifier ?? "")")!)
            case "reglages": SMAppService.openSystemSettingsLoginItems()
            case "vu": missed = nil
            case "barre": refreshStatus()
            case "image": // WebKit a refusé la copie : l'app la fait elle-même
                NSPasteboard.general.clearContents()
                guard let text = ask["png"] as? String, let data = Data(base64Encoded: text), NSPasteboard.general.setData(data, forType: .png) else { throw CocoaError(.fileWriteUnknown) }
            default: break
            }
        } catch { return replyHandler(nil, error.localizedDescription) }
        // La question de macOS, posée une seule fois : la page attend la réponse de la personne.
        if ask["action"] as? String == "alertes", alerts == "demande" { return allowAlerts { replyHandler(self.state(), nil) } }
        replyHandler(state(), nil)
    }
    private func state() -> [String: Any] {
        let run = readJournal(), login = SMAppService.mainApp.status
        return ["installe": Self.canInstall, "occupe": installing != nil, "part": run.part, "etape": run.step, "echec": missed ?? "",
                      "ouverture": login == .enabled ? "oui" : login == .requiresApproval ? "attente" : "non", "alertes": alerts]
    }

    /// Le journal de l'installation. Un fichier et pas un tuyau : l'app se ferme au milieu, et le script doit pouvoir continuer d'écrire.
    private static let journal = FileManager.default.temporaryDirectory.appendingPathComponent("maxxed-maj.log")
    /// Une copie ouverte depuis les téléchargements tourne dans un dossier provisoire en lecture seule : elle ne peut pas se remplacer.
    private static let canInstall: Bool = {
        let app = Bundle.main.bundleURL
        return !app.path.contains("/AppTranslocation/") && app.lastPathComponent == "Maxxed.app" && Bundle.main.url(forResource: "install", withExtension: "sh") != nil
            && FileManager.default.isWritableFile(atPath: app.deletingLastPathComponent().path)
    }()

    /// Lance install.sh, celui de la commande du Terminal : somme SHA-256 et signature vérifiées, ancienne app remise en cas d'échec.
    private func install(again: Bool) throws {
        guard installing == nil, Self.canInstall, let script = Bundle.main.url(forResource: "install", withExtension: "sh") else { return }
        missed = nil
        // Lu en entier avant de partir : le fichier disparaît avec l'ancienne app.
        let text = try String(contentsOf: script, encoding: .utf8)
        guard FileManager.default.createFile(atPath: Self.journal.path, contents: nil) else { throw CocoaError(.fileWriteUnknown) }
        let out = try FileHandle(forWritingTo: Self.journal), p = Process()
        p.executableURL = URL(fileURLWithPath: "/bin/bash")
        p.arguments = ["-c", text]
        // MAXXED_BASE sert aux essais dans un terminal : hérité ici, il ferait venir la mise à jour d'une autre adresse.
        p.environment = ProcessInfo.processInfo.environment.filter { !$0.key.hasPrefix("MAXXED_") }.merging(["PATH": "/usr/bin:/bin:/usr/sbin:/sbin", "MAXXED_APP": "oui", "MAXXED_FORCER": again ? "oui" : "non", "MAXXED_LANGUE": tr("fr", "en"),
                                                                    "MAXXED_DEST": Bundle.main.bundleURL.deletingLastPathComponent().path]) { $1 }
        p.standardInput = FileHandle.nullDevice
        p.standardOutput = out
        p.standardError = out
        p.terminationHandler = { [weak self] p in
            DispatchQueue.main.async {
                guard let self else { return }
                self.installing = nil
                if p.terminationStatus != 0 { self.missed = self.readJournal().error ?? tr("L'installation s'est arrêtée. Rien n'a changé, réessaie.", "The installation stopped. Nothing changed, try again.") }
                try? FileManager.default.removeItem(at: Self.journal)
            }
        }
        try p.run()
        installing = p
    }
    /// install.sh parle la langue de l'app : ses repères se lisent dans les deux.
    private func readJournal() -> (step: String, part: Double, error: String?) {
        guard let data = try? Data(contentsOf: Self.journal) else { return ("", 0, nil) }
        let lines = String(decoding: data, as: UTF8.self).components(separatedBy: CharacterSet(charactersIn: "\r\n"))
        let error = lines.last { $0.hasPrefix("Maxxed : ") || $0.hasPrefix("Maxxed: ") }.map { String($0.drop { $0 != ":" }.dropFirst(2)) }.map { $0.hasPrefix("macOS") ? $0 : $0.prefix(1).uppercased() + $0.dropFirst() }
        let done = lines.contains { $0.contains("je lui demande de quitter") || $0.contains("asking it to quit") }
        let percent = lines.last { $0.contains("%") }?.range(of: #"\d+([.,]\d+)?(?=%)"#, options: .regularExpression).flatMap { r in lines.last { $0.contains("%") }.map { String($0[r]) } }
        let part = done ? 1 : (Double((percent ?? "0").replacingOccurrences(of: ",", with: ".")) ?? 0) / 100
        return (done ? "pose" : lines.contains { $0.hasPrefix("Téléchargement") || $0.hasPrefix("Downloading") } ? "telechargement" : "recherche", part, error)
    }

    private func startServer() {
        let env = ProcessInfo.processInfo.environment
        // Node est dans l'app ; les autres chemins servent au développement.
        let own = Bundle.main.bundleURL.appendingPathComponent("Contents/Helpers/node").path
        let candidates = [own, env["TMT_NODE"], "/opt/homebrew/bin/node", "/usr/local/bin/node"].compactMap { $0 }
        guard let node = candidates.first(where: { FileManager.default.isExecutableFile(atPath: $0) }) else {
            return fail(tr("Node est absent de l'app.", "Node is missing from the app."))
        }
        server.executableURL = URL(fileURLWithPath: node)
        server.arguments = [Bundle.main.resourceURL!.appendingPathComponent("app/src/server.js").path]
        // Pour une installation neuve seulement : la première langue du Mac, lue hors des réglages de l'app, qui imposent la sienne.
        let spoken = (UserDefaults.standard.persistentDomain(forName: UserDefaults.globalDomain)?["AppleLanguages"] as? [String])?.first
        server.environment = env.merging(["TMT_PARENT": "1", "TMT_CLE": key, "TMT_LANGUE": spoken?.hasPrefix("fr") ?? true ? "fr" : "en"]) { $1 }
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
                self?.fail(tr("Le moteur s'est arrêté.", "The engine stopped."))
            }
        }
        do { try server.run() } catch { fail(tr("Le moteur ne se lance pas : ", "The engine won't start: ") + error.localizedDescription) }
        // macOS vérifie une app neuve avant de la laisser partir : sur un Mac chargé, la fenêtre resterait vide sans rien dire.
        DispatchQueue.main.asyncAfter(deadline: .now() + 4) { [weak self] in
            guard let self, self.base == nil else { return }
            self.web.loadHTMLString("""
            <!doctype html><meta charset="utf-8"><style>:root { color-scheme: light dark } body { font: 15px/1.5 -apple-system; height: 100vh; margin: 0; display: grid; place-content: center; text-align: center } p { margin: 0 } p + p { opacity: .6 }</style>
            <p role="status">\(tr("Maxxed démarre…", "Maxxed is starting…"))</p><p>\(tr("La première ouverture peut être plus longue : macOS vérifie l'app.", "The first launch can take longer: macOS checks the app."))</p>
            """, baseURL: nil)
        }
    }

    private func received(_ text: String) {
        guard base == nil else { return }
        buffer += text
        guard let r = buffer.range(of: #"http://127\.0\.0\.1:\d+(?=\n)"#, options: .regularExpression) else { return }
        base = URL(string: String(buffer[r]))
        // Le service échange la clé contre un cookie, puis renvoie vers la même page sans elle.
        for (view, page) in [(web!, "/"), (widget!, "/widget.html")] { view.load(URLRequest(url: URL(string: "\(page)?cle=\(key)", relativeTo: base)!)) }
        for s in [0.0, 5] { DispatchQueue.main.asyncAfter(deadline: .now() + s) { self.refreshStatus() } }
    }

    private func request(_ path: String) -> URLRequest? {
        guard let url = URL(string: path, relativeTo: base) else { return nil }
        var r = URLRequest(url: url)
        r.setValue(key, forHTTPHeaderField: "Maxxed-Cle")
        return r
    }
    private func fetch(_ path: String, _ done: @escaping ([String: Any]) -> Void) {
        guard let r = request(path) else { return }
        URLSession.shared.dataTask(with: r) { data, _, _ in
            guard let data, let j = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else { return }
            DispatchQueue.main.async { done(j) }
        }.resume()
    }

    private func fetchList(_ path: String, _ done: @escaping ([[String: Any]]) -> Void) {
        guard let r = request(path) else { return }
        URLSession.shared.dataTask(with: r) { data, _, _ in
            let list = data.flatMap { try? JSONSerialization.jsonObject(with: $0) as? [[String: Any]] } ?? []
            DispatchQueue.main.async { done(list) }
        }.resume()
    }

    // MARK: Alertes de quota

    /// Le service dit quoi annoncer, une fois par seuil et par semaine. Il l'oublie dès que la notification est partie.
    private func warn() {
        fetchList("/api/alertes") { list in
            guard !list.isEmpty else { return }
            self.readPermission {
                if self.alerts == "oui" { list.forEach(self.announce) } else if self.alerts == "demande", !self.asking { self.allowAlerts { if self.alerts == "oui" { list.forEach(self.announce) } } }
            }
        }
    }
    private func announce(_ alert: [String: Any]) {
        guard let id = alert["id"] as? String, let title = alert["title"] as? String, let text = alert["text"] as? String else { return }
        guard warned.insert(id).inserted else { return confirm(id) }
        let content = UNMutableNotificationContent()
        (content.title, content.body) = (title, text)
        UNUserNotificationCenter.current().add(UNNotificationRequest(identifier: id, content: content, trigger: nil)) { error in
            DispatchQueue.main.async { if error == nil { self.confirm(id) } else { self.warned.remove(id) } }
        }
    }
    private func confirm(_ id: String) {
        guard var r = request("/api/alertes") else { return }
        r.httpMethod = "POST"
        r.setValue("application/json", forHTTPHeaderField: "Content-Type")
        r.httpBody = try? JSONSerialization.data(withJSONObject: ["id": id])
        URLSession.shared.dataTask(with: r).resume()
    }
    private func readPermission(_ then: @escaping () -> Void = {}) {
        UNUserNotificationCenter.current().getNotificationSettings { s in
            let now = s.authorizationStatus == .notDetermined ? "demande" : s.authorizationStatus == .denied ? "non" : "oui"
            DispatchQueue.main.async { self.alerts = now; then() }
        }
    }
    /// Une demande à la fois. Refusée, elle ne revient plus : seuls les réglages du Mac la rouvrent.
    private func allowAlerts(_ then: @escaping () -> Void) {
        guard !asking else { return then() }
        asking = true
        UNUserNotificationCenter.current().requestAuthorization(options: [.alert]) { _, error in
            if let error { NSLog("Maxxed : notifications refusées (%@)", error.localizedDescription) }
            DispatchQueue.main.async { self.asking = false; self.readPermission(then) }
        }
    }
    /// De retour des réglages du Mac, peut-être.
    func applicationDidBecomeActive(_ n: Notification) { readPermission() }
    /// Affichée même si Maxxed est au premier plan. Un clic ouvre la fenêtre.
    func userNotificationCenter(_ c: UNUserNotificationCenter, willPresent n: UNNotification, withCompletionHandler done: @escaping (UNNotificationPresentationOptions) -> Void) { done([.banner, .list]) }
    func userNotificationCenter(_ c: UNUserNotificationCenter, didReceive r: UNNotificationResponse, withCompletionHandler done: @escaping () -> Void) { DispatchQueue.main.async { self.show(); done() } }

    private func refreshStatus() {
        guard base != nil else { return }
        warn()
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.dateFormat = "yyyy-MM-dd"
        let day = f.string(from: Date())
        fetch("/api/settings") { s in
            self.speak(s["language"] as? String == "en")
            self.fetch("/api/overview?from=\(day)&to=\(day)") { o in
                guard let cost = (o["totals"] as? [String: Any])?["cost"] as? Double else { return }
                let cur = s["displayCurrency"] as? String ?? "USD"
                let money = menuAmount(cost * (s["fxRate"] as? Double ?? 1), cur), set = { (title: String, tip: String) in
                    self.item.button?.title = title
                    self.item.button?.toolTip = tr("Maxxed : ", "Maxxed: ") + "\(tip) (⌃⌥T)"
                }
                switch s["menuBar"] as? String {
                case "tokens": set(menuTokens((o["totals"] as? [String: Any])?["tokens"] as? Double ?? 0), tr("tokens d'aujourd'hui", "tokens today"))
                case "icone": set("", "\(money) " + tr("aujourd'hui", "today"))
                case "quota":
                    self.fetchList("/api/limits") { list in
                        // Le quota le plus entamé : c'est lui qui bloque en premier.
                        let now = Date().timeIntervalSince1970 * 1000
                        let top = list.filter { ($0["resetsAt"] as? Double ?? .infinity) > now }.max { ($0["used"] as? Double ?? 0) < ($1["used"] as? Double ?? 0) }
                        guard let top, let used = top["used"] as? Double else { return set(money, tr("équivalent API d'aujourd'hui", "today at API rates")) }
                        let name = top["label"] as? String ?? ["anthropic": "Claude", "openai": "ChatGPT", "google": "Gemini"][top["provider"] as? String ?? ""] ?? "Quota"
                        set("\(name) \(Int(used.rounded()))" + tr("\u{a0}%", "%"), tr("ton quota le plus entamé", "your most used quota"))
                    }
                default: set(money, tr("équivalent API d'aujourd'hui", "today at API rates"))
                }
            }
        }
    }

    /// La langue a changé dans les réglages : les menus suivent aussitôt, les panneaux de macOS à la prochaine ouverture.
    private func speak(_ inEnglish: Bool) {
        guard inEnglish != english else { return }
        english = inEnglish
        UserDefaults.standard.set(tr("fr", "en"), forKey: "langue")
        UserDefaults.standard.set([tr("fr", "en")], forKey: "AppleLanguages")
        buildMenu()
    }

    /// La cause ne sort que par le bouton, pour un rapport de problème.
    private func fail(_ cause: String) {
        let a = NSAlert()
        (a.messageText, a.informativeText) = failureText(started: base != nil)
        // Le moteur a parfois déjà la bonne phrase : « Maxxed n’a pas le droit d’écrire… »
        if let r = trace.range(of: #"(?<=Error: )Maxxed [^\n]+"#, options: .regularExpression) { a.informativeText = String(trace[r]) }
        a.addButton(withTitle: tr("Quitter", "Quit"))
        a.addButton(withTitle: tr("Copier le détail et quitter", "Copy the details and quit"))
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
    @objc private func showSettings() { show(); web.evaluateJavaScript("document.getElementById('onglet-reglages')?.click()") }
    @objc private func lookForUpdate() { show(); web.evaluateJavaScript("window.verifieMaj?.()") }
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
        a.addButton(withTitle: tr("Annuler", "Cancel"))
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
    /// D'abord dans un dossier provisoire, où WebKit peut toujours écrire : le panneau vient ensuite, et s'il manque le fichier est déjà là.
    func download(_ d: WKDownload, decideDestinationUsing r: URLResponse, suggestedFilename name: String,
                  completionHandler: @escaping (URL?) -> Void) {
        let folder = FileManager.default.temporaryDirectory.appendingPathComponent("\(UUID().uuidString)/Maxxed"), file = folder.appendingPathComponent((name as NSString).lastPathComponent)
        guard (try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)) != nil else { completionHandler(nil); return unsaved() }
        written[ObjectIdentifier(d)] = file
        completionHandler(file)
    }
    func downloadDidFinish(_ d: WKDownload) { if let file = written.removeValue(forKey: ObjectIdentifier(d)) { place(file) } }
    func download(_ d: WKDownload, didFailWithError e: Error, resumeData: Data?) {
        if let file = written.removeValue(forKey: ObjectIdentifier(d)) { try? FileManager.default.removeItem(at: file.deletingLastPathComponent().deletingLastPathComponent()); unsaved() }
    }
    private func unsaved() {
        let a = NSAlert()
        a.messageText = tr("Le fichier n’a pas pu être enregistré.", "The file couldn’t be saved.")
        a.informativeText = tr("Vérifie qu’il reste de la place sur le disque, puis réessaie.", "Check that there’s space left on the disk, then try again.")
        a.beginSheetModal(for: window)
    }
    /// L'emplacement est choisi par la personne, accroché à la fenêtre : un clic à côté ne peut pas le faire passer derrière.
    private func place(_ file: URL) {
        let files = FileManager.default, folder = file.deletingLastPathComponent().deletingLastPathComponent()
        var at = file, answered = false
        func move(to url: URL) -> Bool {
            if url.standardizedFileURL == at.standardizedFileURL { return true }
            try? files.removeItem(at: url) // le remplacement vient d'être confirmé dans le panneau
            guard (try? files.moveItem(at: at, to: url)) != nil else { return false }
            at = url; try? files.removeItem(at: folder); return true
        }
        // Il arrive que macOS n'affiche jamais ce panneau, sans le dire, surtout sur un Mac très occupé : le fichier va dans Téléchargements, et le Finder le montre.
        // Prévu avant de créer le panneau, qui peut bloquer ou échouer ; compté une fois qu'il a rendu la main.
        DispatchQueue.main.async { DispatchQueue.main.asyncAfter(deadline: .now() + 3) { [self] in
            guard !answered, window.attachedSheet == nil else { return }
            if let downloads = files.urls(for: .downloadsDirectory, in: .userDomainMask).first {
                let base = file.deletingPathExtension().lastPathComponent, names = [file.lastPathComponent] + (2...99).map { "\(base) \($0).\(file.pathExtension)" }
                if let free = names.map(downloads.appendingPathComponent).first(where: { !files.fileExists(atPath: $0.path) }) { _ = move(to: free) }
            }
            NSWorkspace.shared.activateFileViewerSelecting([at])
        } }
        let panel = NSSavePanel()
        panel.nameFieldStringValue = file.lastPathComponent
        panel.beginSheetModal(for: window) { answer in
            answered = true
            if answer == .OK, let url = panel.url { if !move(to: url) { NSWorkspace.shared.activateFileViewerSelecting([at]) } }
            else if at == file { try? files.removeItem(at: folder) }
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
        add("Maxxed", [(tr("À propos de Maxxed", "About Maxxed"), #selector(about), ""), (tr("Vérifier les mises à jour…", "Check for Updates…"), #selector(lookForUpdate), ""), ("-", nil, ""),
                             (tr("Réglages…", "Settings…"), #selector(showSettings), ","), ("-", nil, ""), (tr("Masquer", "Hide Maxxed"), #selector(NSApplication.hide(_:)), "h"), ("-", nil, ""),
                             (tr("Quitter", "Quit Maxxed"), #selector(NSApplication.terminate(_:)), "q")])
        add(tr("Édition", "Edit"), [(tr("Annuler", "Undo"), Selector(("undo:")), "z"), (tr("Couper", "Cut"), #selector(NSText.cut(_:)), "x"),
                        (tr("Copier", "Copy"), #selector(NSText.copy(_:)), "c"), (tr("Coller", "Paste"), #selector(NSText.paste(_:)), "v"),
                        (tr("Tout sélectionner", "Select All"), #selector(NSText.selectAll(_:)), "a")])
        add(tr("Fenêtre", "Window"), [(tr("Analyse", "Analysis"), #selector(showAnalysis), "2"), (tr("Widget (⌃⌥T partout)", "Widget (⌃⌥T anywhere)"), #selector(toggleWidget), "3"), (tr("Recharger", "Reload"), #selector(reload), "r"), (tr("Réduire", "Minimize"), #selector(NSWindow.performMiniaturize(_:)), "m"),
                        (tr("Fermer", "Close"), #selector(NSWindow.performClose(_:)), "w")])
        if Self.repo != nil {
            add(tr("Aide", "Help"), [(tr("Maxxed sur GitHub", "Maxxed on GitHub"), #selector(openRepo), "?")])
            NSApp.helpMenu = bar.items.last?.submenu
        }
        NSApp.mainMenu = bar
    }
}

// Les panneaux de macOS parlent la langue de l'app, pas celle du Mac.
UserDefaults.standard.set([tr("fr", "en")], forKey: "AppleLanguages")
let app = NSApplication.shared
let delegate = AppDelegate()
app.delegate = delegate
app.setActivationPolicy(.regular)
app.run()
