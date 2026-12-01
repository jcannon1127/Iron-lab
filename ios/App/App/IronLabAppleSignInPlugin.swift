import Foundation
import Capacitor
import AuthenticationServices

/**
 * IronLabAppleSignInPlugin
 *
 * Native Sign in with Apple, using Apple's own AuthenticationServices framework.
 * Replaces @capacitor-community/apple-sign-in, whose Swift package only supports
 * Capacitor 7 and so cannot resolve alongside Capacitor 8.
 *
 * Registered as "IronLabAppleSignIn" (see IronLabViewController.swift) and called from
 * client/src/pages/Login.tsx. Returns the same shape the old plugin did:
 *   { response: { user, email, givenName, familyName, identityToken, authorizationCode } }
 *
 * Requires the "Sign in with Apple" capability on the App target.
 */
@objc(IronLabAppleSignInPlugin)
public class IronLabAppleSignInPlugin: CAPPlugin, CAPBridgedPlugin,
    ASAuthorizationControllerDelegate, ASAuthorizationControllerPresentationContextProviding {

    public let identifier = "IronLabAppleSignInPlugin"
    public let jsName = "IronLabAppleSignIn"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "authorize", returnType: CAPPluginReturnPromise)
    ]

    private var pendingCall: CAPPluginCall?

    @objc func authorize(_ call: CAPPluginCall) {
        if pendingCall != nil {
            call.reject("A Sign in with Apple request is already in progress")
            return
        }

        let request = ASAuthorizationAppleIDProvider().createRequest()
        let scopes = (call.getString("scopes") ?? "email name").lowercased()
        var requested: [ASAuthorization.Scope] = []
        if scopes.contains("email") { requested.append(.email) }
        if scopes.contains("name") { requested.append(.fullName) }
        request.requestedScopes = requested
        if let state = call.getString("state") { request.state = state }
        if let nonce = call.getString("nonce") { request.nonce = nonce }

        pendingCall = call
        DispatchQueue.main.async {
            let controller = ASAuthorizationController(authorizationRequests: [request])
            controller.delegate = self
            controller.presentationContextProvider = self
            controller.performRequests()
        }
    }

    public func presentationAnchor(for controller: ASAuthorizationController) -> ASPresentationAnchor {
        return bridge?.viewController?.view.window ?? ASPresentationAnchor()
    }

    public func authorizationController(controller: ASAuthorizationController,
                                        didCompleteWithAuthorization authorization: ASAuthorization) {
        guard let call = pendingCall else { return }
        pendingCall = nil

        guard let credential = authorization.credential as? ASAuthorizationAppleIDCredential else {
            call.reject("Unexpected credential type from Apple")
            return
        }

        func text(_ data: Data?) -> Any {
            guard let data = data, let s = String(data: data, encoding: .utf8) else { return NSNull() }
            return s
        }

        // Apple only sends name and email the FIRST time a user signs in to the app.
        let response: [String: Any] = [
            "user": credential.user,
            "email": credential.email ?? NSNull(),
            "givenName": credential.fullName?.givenName ?? NSNull(),
            "familyName": credential.fullName?.familyName ?? NSNull(),
            "identityToken": text(credential.identityToken),
            "authorizationCode": text(credential.authorizationCode),
        ]
        call.resolve(["response": response])
    }

    public func authorizationController(controller: ASAuthorizationController,
                                        didCompleteWithError error: Error) {
        guard let call = pendingCall else { return }
        pendingCall = nil
        if let authError = error as? ASAuthorizationError, authError.code == .canceled {
            call.reject("The user canceled Sign in with Apple", "CANCELED")
        } else if let authError = error as? ASAuthorizationError, authError.code == .unknown {
            // Error 1000: no Apple ID signed in on this device, or the app is missing the
            // Sign in with Apple capability (common in unsigned or simulator builds).
            call.reject("Sign in with Apple isn't available on this device. Check that you're signed in to iCloud in Settings, or use another sign-in option.", "UNAVAILABLE", error)
        } else {
            call.reject(error.localizedDescription, "FAILED", error)
        }
    }
}
