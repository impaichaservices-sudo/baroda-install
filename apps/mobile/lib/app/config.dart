/// Configuration injectée à la compilation :
///   flutter run --dart-define=API_URL=https://api.exemple.ml/v1
class AppConfig {
  static const apiUrl = String.fromEnvironment('API_URL', defaultValue: 'http://10.0.2.2:3000/v1');

  /// Pays de lancement. L'API renvoie la liste des pays ouverts ; le Mali est le seul au lancement.
  static const defaultCountryCode = 'ML';
  static const defaultDialCode = '+223';
  static const defaultNationalLength = 8;
}
