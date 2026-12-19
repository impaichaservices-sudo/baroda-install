import Flutter
import PushKit
import UIKit
import flutter_callkit_incoming

/// BARODA — iPhone :
///  - protection des captures : détection de l'enregistrement d'écran et des captures (voir lib/core/screen_guard.dart) ;
///  - sonnerie des appels application fermée : PushKit (VoIP) + CallKit.
///    Apple exige que chaque notification VoIP affiche immédiatement un appel CallKit : c'est fait ci-dessous.
@main
@objc class AppDelegate: FlutterAppDelegate, FlutterStreamHandler, PKPushRegistryDelegate {
  private var captureSink: FlutterEventSink?

  override func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?
  ) -> Bool {
    GeneratedPluginRegistrant.register(with: self)
    if let registrar = self.registrar(forPlugin: "BarodaScreenCapture") {
      FlutterEventChannel(name: "baroda/screen_capture", binaryMessenger: registrar.messenger())
        .setStreamHandler(self)
    }
    NotificationCenter.default.addObserver(
      self, selector: #selector(captureChanged), name: UIScreen.capturedDidChangeNotification, object: nil)
    NotificationCenter.default.addObserver(
      self, selector: #selector(screenshotTaken), name: UIApplication.userDidTakeScreenshotNotification, object: nil)

    let voipRegistry = PKPushRegistry(queue: DispatchQueue.main)
    voipRegistry.delegate = self
    voipRegistry.desiredPushTypes = [.voIP]
    return super.application(application, didFinishLaunchingWithOptions: launchOptions)
  }

  // MARK: - Protection des captures

  @objc private func captureChanged() {
    captureSink?(["event": "capture", "active": UIScreen.main.isCaptured])
  }

  @objc private func screenshotTaken() {
    captureSink?(["event": "screenshot"])
  }

  func onListen(withArguments arguments: Any?, eventSink events: @escaping FlutterEventSink) -> FlutterError? {
    captureSink = events
    events(["event": "capture", "active": UIScreen.main.isCaptured])
    return nil
  }

  func onCancel(withArguments arguments: Any?) -> FlutterError? {
    captureSink = nil
    return nil
  }

  // MARK: - Sonnerie des appels (PushKit + CallKit)

  func pushRegistry(_ registry: PKPushRegistry, didUpdate credentials: PKPushCredentials, for type: PKPushType) {
    let token = credentials.token.map { String(format: "%02x", $0) }.joined()
    SwiftFlutterCallkitIncomingPlugin.sharedInstance?.setDevicePushTokenVoIP(token)
  }

  func pushRegistry(_ registry: PKPushRegistry, didInvalidatePushTokenFor type: PKPushType) {
    SwiftFlutterCallkitIncomingPlugin.sharedInstance?.setDevicePushTokenVoIP("")
  }

  func pushRegistry(
    _ registry: PKPushRegistry,
    didReceiveIncomingPushWith payload: PKPushPayload,
    for type: PKPushType,
    completion: @escaping () -> Void
  ) {
    guard type == .voIP else { return completion() }
    let p = payload.dictionaryPayload
    let callId = p["callId"] as? String ?? UUID().uuidString
    let caller = p["callerPseudonym"] as? String ?? "BARODA"
    let isVideo = (p["kind"] as? String) == "video"
    let data = flutter_callkit_incoming.Data(id: callId, nameCaller: caller, handle: caller, type: isVideo ? 1 : 0)
    data.appName = "BARODA"
    data.duration = 45000
    data.extra = ["kind": p["kind"] as? String ?? "audio", "callerId": p["callerId"] as? String ?? ""] as NSDictionary
    SwiftFlutterCallkitIncomingPlugin.sharedInstance?.showCallkitIncoming(data, fromPushKit: true)
    DispatchQueue.main.asyncAfter(deadline: .now() + 1) { completion() }
  }
}
