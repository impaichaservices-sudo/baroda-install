package ml.baroda.baroda

import android.os.Bundle
import android.view.WindowManager
import io.flutter.embedding.android.FlutterActivity

/**
 * BARODA — protection des captures (section 8 du cahier des charges).
 * FLAG_SECURE sur toute l'application : captures d'écran et enregistrements d'écran donnent une image noire,
 * et l'aperçu dans la liste des applications récentes est masqué.
 * Limite : rien n'empêche de filmer l'écran avec un autre appareil.
 */
class MainActivity : FlutterActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.setFlags(WindowManager.LayoutParams.FLAG_SECURE, WindowManager.LayoutParams.FLAG_SECURE)
    }
}
