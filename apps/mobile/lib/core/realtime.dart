import 'dart:async';

import 'package:socket_io_client/socket_io_client.dart' as sio;

import '../app/config.dart';
import 'session_store.dart';

class RealtimeEvent {
  RealtimeEvent(this.name, this.data);
  final String name;
  final Map<String, dynamic> data;
}

/// WebSocket vers l'API : sonnerie et réponses d'appel, connexion mutuelle, contact retiré.
/// Le téléphone n'envoie qu'un signal de présence toutes les 60 secondes ; aucun texte ne circule.
class RealtimeClient {
  RealtimeClient(this._session);
  final SessionStore _session;

  sio.Socket? _socket;
  Timer? _ping;
  final _events = StreamController<RealtimeEvent>.broadcast();
  Stream<RealtimeEvent> get events => _events.stream;

  static const _names = [
    'match.created',
    'contact.removed',
    'call.incoming',
    'call.accepted',
    'call.declined',
    'call.ended',
    'call.switch_audio',
  ];

  /// L'adresse WebSocket est celle de l'API, sans le suffixe /v1.
  static String get _origin => AppConfig.apiUrl.replaceFirst(RegExp(r'/v1/?$'), '');

  Future<void> connect() async {
    if (_socket?.connected == true) return;
    final token = await _session.accessToken();
    if (token == null) return;
    _socket?.dispose();
    final socket = sio.io(
      _origin,
      sio.OptionBuilder()
          .setPath('/v1/realtime')
          .setTransports(['websocket'])
          .setAuth({'token': token})
          .enableReconnection()
          .disableAutoConnect()
          .build(),
    );
    for (final name in _names) {
      socket.on(name, (data) => _events.add(RealtimeEvent(name, Map<String, dynamic>.from((data as Map?) ?? const {}))));
    }
    // Jeton expiré : on se reconnectera avec un jeton renouvelé au prochain appel d'API.
    socket.on('session.expired', (_) => socket.disconnect());
    socket.onReconnectAttempt((_) async {
      final fresh = await _session.accessToken();
      if (fresh != null) socket.auth = {'token': fresh};
    });
    socket.connect();
    _socket = socket;
    _ping?.cancel();
    _ping = Timer.periodic(const Duration(seconds: 60), (_) => _socket?.emit('presence.ping'));
  }

  void disconnect() {
    _ping?.cancel();
    _socket?.dispose();
    _socket = null;
  }
}
