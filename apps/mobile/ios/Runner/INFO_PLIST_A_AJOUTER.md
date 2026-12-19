# Clés à ajouter dans ios/Runner/Info.plist (après `flutter create`)

```xml
<key>NSMicrophoneUsageDescription</key>
<string>BARODA utilise le micro pour vos appels audio et vidéo en direct. Rien n’est enregistré.</string>
<key>NSCameraUsageDescription</key>
<string>BARODA utilise la caméra pour vos appels vidéo en direct. Rien n’est enregistré.</string>
<key>UIBackgroundModes</key>
<array>
  <string>audio</string>
  <string>voip</string>
  <string>remote-notification</string>
</array>
<key>UISupportedInterfaceOrientations</key>
<array>
  <string>UIInterfaceOrientationPortrait</string>
</array>
```

Dans Xcode, onglet *Signing & Capabilities* de la cible Runner, ajoutez :
- **Push Notifications**
- **Background Modes** : Audio, Voice over IP, Remote notifications
