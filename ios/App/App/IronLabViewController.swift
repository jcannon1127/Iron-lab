import UIKit
import Capacitor

/**
 * The app's main web view controller (set as the custom class in Main.storyboard).
 *
 * Capacitor auto-registers plugins installed from npm, but NOT plugins written inside the
 * app target. Without this registration, JavaScript calls to them fail with
 * "plugin is not implemented on ios".
 */
class IronLabViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(IronLabHealthPlugin())
        bridge?.registerPluginInstance(IronLabAppleSignInPlugin())
        bridge?.registerPluginInstance(IronLabWebAuthPlugin())
    }
}
