//
//  ViewController.swift
//  Shared (App)
//
//  Created by send-16 on 12/21/26.
//

import SafariServices
import WebKit

#if os(iOS)
import UIKit
typealias PlatformViewController = UIViewController
#elseif os(macOS)
import Cocoa
typealias PlatformViewController = NSViewController
#endif

let extensionBundleIdentifier = "com.mrseth.email-aliases.Extension"
let privacyPolicy = URL(string: "https://github.com/sethhorsley/email-aliases/blob/main/PRIVACY.md")!

class ViewController: PlatformViewController, WKNavigationDelegate, WKScriptMessageHandler {

    @IBOutlet var webView: WKWebView!

    override func viewDidLoad() {
        super.viewDidLoad()

        self.webView.navigationDelegate = self

#if os(iOS)
        self.webView.scrollView.isScrollEnabled = false
        // Coming back from Settings: show whether the extension was turned on.
        NotificationCenter.default.addObserver(forName: UIApplication.didBecomeActiveNotification, object: nil, queue: .main) { [weak self] _ in
            self?.showExtensionState()
        }
#endif

        self.webView.configuration.userContentController.add(self, name: "controller")

        self.webView.loadFileURL(Bundle.main.url(forResource: "Main", withExtension: "html")!, allowingReadAccessTo: Bundle.main.resourceURL!)
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
#if os(iOS)
        webView.evaluateJavaScript("show('ios')")
        showExtensionState()
#elseif os(macOS)
        webView.evaluateJavaScript("show('mac')")

        SFSafariExtensionManager.getStateOfSafariExtension(withIdentifier: extensionBundleIdentifier) { (state, error) in
            guard let state = state, error == nil else {
                // Insert code to inform the user that something went wrong.
                return
            }

            DispatchQueue.main.async {
                if #available(macOS 13, *) {
                    webView.evaluateJavaScript("show('mac', \(state.isEnabled), true)")
                } else {
                    webView.evaluateJavaScript("show('mac', \(state.isEnabled), false)")
                }
            }
        }
#endif
    }

#if os(iOS)
    // Before iOS 26.2 the state can't be read, and the page keeps its "turn it on" text.
    func showExtensionState() {
        guard #available(iOS 26.2, *) else { return }
        Task {
            guard let state = try? await SFSafariExtensionManager.stateOfExtension(withIdentifier: extensionBundleIdentifier) else { return }
            _ = try? await webView.evaluateJavaScript("show('ios', \(state.isEnabled))")
        }
    }
#endif

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        if (message.body as! String == "open-privacy") {
#if os(iOS)
            UIApplication.shared.open(privacyPolicy)
#elseif os(macOS)
            NSWorkspace.shared.open(privacyPolicy)
#endif
            return
        }

        if (message.body as! String != "open-preferences") {
            return
        }

#if os(iOS)
        // Before iOS 26.2 the closest page an app can open is its own in Settings.
        let openAppSettings = { UIApplication.shared.open(URL(string: UIApplication.openSettingsURLString)!) }
        if #available(iOS 26.2, *) {
            SFSafariSettings.openExtensionsSettings(forIdentifiers: [extensionBundleIdentifier]) { error in
                if error != nil { openAppSettings() }
            }
        } else {
            openAppSettings()
        }
#elseif os(macOS)
        SFSafariApplication.showPreferencesForExtension(withIdentifier: extensionBundleIdentifier) { error in
            guard error == nil else {
                // Insert code to inform the user that something went wrong.
                return
            }

            DispatchQueue.main.async {
                NSApp.terminate(self)
            }
        }
#endif
    }

}
