import Foundation
import Capacitor
import AuthenticationServices

/**
 * IronLabWebAuthPlugin
 *
 * Runs a web sign-in (Google) in ASWebAuthenticationSession, Apple's secure sign-in
 * sheet. Google blocks OAuth inside an app's own WKWebView ("disallowed_useragent"),
 * but allows this sheet. No third-party SDK, so nothing to keep in step with Capacitor.
 *
 * Flow: open https://ironlab.thisisus.ai/api/auth/google?native=1 → the server's normal
 * Google flow → it redirects to ironlab://auth-callback?code=<one-time code> → this
 * plugin returns that URL → Login.tsx swaps the code for a session (POST /api/auth/native).
 *
 * Registered as "IronLabWebAuth" in IronLabViewController.swift.
 */
@objc(IronLabWebAuthPlugin)
public class IronLabWebAuthPlugin: CAPPlugin, CAPBridgedPlugin,
    ASWebAuthenticationPresentationContextProviding {

    public let identifier = "IronLabWebAuthPlugin"
    public let jsName = "IronLabWebAuth"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "start", returnType: CAPPluginReturnPromise)
    ]

    // Held so the session is not deallocated while the sheet is open.
    private var session: ASWebAuthenticationSession?

    @objc func start(_ call: CAPPluginCall) {
        guard
            let urlString = call.getString("url"),
            let url = URL(string: urlString),
            url.scheme == "https"
        else {
            call.reject("A valid https url is required")
            return
        }
        let scheme = call.getString("callbackScheme") ?? "ironlab"

        DispatchQueue.main.async {
            let session = ASWebAuthenticationSession(url: url, callbackURLScheme: scheme) {
                [weak self] callbackURL, error in
                self?.session = nil
                if let error = error {
                    if let authError = error as? ASWebAuthenticationSessionError,
                       authError.code == .canceledLogin {
                        call.reject("The user canceled sign-in", "CANCELED")
                    } else {
                        call.reject(error.localizedDescription, "FAILED", error)
                    }
                    return
                }
                guard let callbackURL = callbackURL else {
                    call.reject("No callback URL returned", "FAILED")
                    return
                }
                call.resolve(["url": callbackURL.absoluteString])
            }
            session.presentationContextProvider = self
            // Share Safari's cookies so people already signed in to Google just tap their account.
            session.prefersEphemeralWebBrowserSession = false
            self.session = session
            if !session.start() {
                self.session = nil
                call.reject("Could not open the sign-in sheet", "FAILED")
            }
        }
    }

    public func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        return bridge?.viewController?.view.window ?? ASPresentationAnchor()
    }
}
