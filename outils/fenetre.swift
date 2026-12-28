// La page dans WebKit, comme l'affiche la fenêtre du Mac, mais hors de l'écran : rien ne s'ouvre devant la personne. Lancé par outils/parcours.mjs --webkit.
//   swift fenetre.swift <adresse avec clé> <script> <largeur> <hauteur> <secondes> [image.png]
// Écrit en sortie la dernière valeur de window.clics, en JSON.
import AppKit
import WebKit

let args = CommandLine.arguments, url = URL(string: args[1])!, script = try! String(contentsOfFile: args[2], encoding: .utf8)
let width = Double(args[3])!, height = Double(args[4])!, limit = Double(args[5])!, image = args.count > 6 ? args[6] : nil

final class Page: NSObject, WKNavigationDelegate, WKUIDelegate {
    let web: WKWebView, window: NSWindow
    let start = Date()
    override init() {
        let c = WKWebViewConfiguration()
        c.websiteDataStore = .nonPersistent()
        c.applicationNameForUserAgent = "MaxxedApp"
        c.userContentController.addUserScript(WKUserScript(source: script, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        web = WKWebView(frame: NSRect(x: 0, y: 0, width: width, height: height), configuration: c)
        window = NSWindow(contentRect: NSRect(x: -30000, y: -30000, width: width, height: height), styleMask: .borderless, backing: .buffered, defer: false)
        super.init()
        // Une fenêtre que personne ne voit est mise en veille par WebKit : ici, elle doit vivre comme si elle était devant.
        let off = NSSelectorFromString("_setWindowOcclusionDetectionEnabled:")
        if web.responds(to: off) { typealias F = @convention(c) (AnyObject, Selector, Bool) -> Void; unsafeBitCast(web.method(for: off), to: F.self)(web, off, false) }
        web.navigationDelegate = self; web.uiDelegate = self
        window.contentView = web; window.ignoresMouseEvents = true; window.orderBack(nil)
        web.load(URLRequest(url: url))
        Timer.scheduledTimer(withTimeInterval: 1, repeats: true) { [self] _ in ask() }
    }
    func ask() {
        web.evaluateJavaScript("JSON.stringify(window.clics ?? null)") { [self] value, _ in
            let text = value as? String ?? "null", late = Date().timeIntervalSince(start) > limit
            guard text.contains("\"fini\":true") || late else { return }
            web.takeSnapshot(with: nil) { [self] shot, _ in
                if let image, let shot, let tiff = shot.tiffRepresentation, let png = NSBitmapImageRep(data: tiff)?.representation(using: .png, properties: [:]) { try? png.write(to: URL(fileURLWithPath: image)) }
                print(text); window.close(); exit(0)
            }
        }
    }
    func webViewWebContentProcessDidTerminate(_ w: WKWebView) { print("{\"fini\":false,\"vus\":0,\"soucis\":[\"WebKit s’est arrêté\"]}"); exit(1) }
    func webView(_ w: WKWebView, decidePolicyFor a: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        decisionHandler(!a.shouldPerformDownload && (a.request.url?.host == url.host || a.request.url?.scheme == "about") ? .allow : .cancel)
    }
}
let app = NSApplication.shared
app.setActivationPolicy(.prohibited)
let page = Page()
app.run()
