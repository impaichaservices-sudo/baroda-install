import 'package:dio/dio.dart';

import '../app/config.dart';
import 'session_store.dart';

/// Erreur présentée à l'utilisateur, toujours en français et compréhensible.
class ApiException implements Exception {
  ApiException(this.message, {this.statusCode});
  final String message;
  final int? statusCode;

  @override
  String toString() => message;

  static ApiException from(Object error) {
    if (error is ApiException) return error;
    if (error is DioException) {
      switch (error.type) {
        case DioExceptionType.connectionTimeout:
        case DioExceptionType.sendTimeout:
        case DioExceptionType.receiveTimeout:
          return ApiException('Le réseau est trop lent. Réessayez dans un instant.');
        case DioExceptionType.connectionError:
          return ApiException('Pas de connexion Internet. Vérifiez votre réseau et réessayez.');
        default:
          break;
      }
      final status = error.response?.statusCode;
      final data = error.response?.data;
      String? message;
      if (data is Map && data['message'] != null) {
        final m = data['message'];
        message = m is List ? m.join('\n') : m.toString();
      }
      if (status == 429) message = 'Trop de tentatives. Patientez un peu avant de réessayer.';
      if (status != null && status >= 500) message = 'Le service est momentanément indisponible. Réessayez plus tard.';
      return ApiException(message ?? 'Une erreur est survenue. Réessayez.', statusCode: status);
    }
    return ApiException('Une erreur est survenue. Réessayez.');
  }
}

/// Client HTTP : ajoute le jeton, le renouvelle une fois si besoin, et ne plante jamais sur une coupure réseau.
class ApiClient {
  ApiClient(this._session, {void Function()? onSessionExpired}) : _onSessionExpired = onSessionExpired {
    _dio = Dio(BaseOptions(
      baseUrl: AppConfig.apiUrl,
      connectTimeout: const Duration(seconds: 15),
      receiveTimeout: const Duration(seconds: 20),
      contentType: 'application/json',
    ));
    _dio.interceptors.add(QueuedInterceptorsWrapper(
      onRequest: (options, handler) async {
        final token = await _session.accessToken();
        if (token != null && options.extra['public'] != true) {
          options.headers['Authorization'] = 'Bearer $token';
        }
        handler.next(options);
      },
      onError: (error, handler) async {
        final isAuthRoute = error.requestOptions.path.startsWith('/auth/');
        if (error.response?.statusCode != 401 || isAuthRoute || error.requestOptions.extra['retried'] == true) {
          return handler.next(error);
        }
        if (!await _tryRefresh()) {
          await _session.clearTokens();
          _onSessionExpired?.call();
          return handler.next(error);
        }
        final retry = error.requestOptions..extra['retried'] = true;
        retry.headers['Authorization'] = 'Bearer ${await _session.accessToken()}';
        try {
          handler.resolve(await _dio.fetch(retry));
        } on DioException catch (e) {
          handler.next(e);
        }
      },
    ));
  }

  final SessionStore _session;
  final void Function()? _onSessionExpired;
  late final Dio _dio;

  Future<bool> _tryRefresh() async {
    final refresh = await _session.refreshToken();
    if (refresh == null) return false;
    try {
      final res = await Dio(BaseOptions(baseUrl: AppConfig.apiUrl)).post('/auth/refresh', data: {'refreshToken': refresh});
      await _session.saveTokens(access: res.data['accessToken'], refresh: res.data['refreshToken']);
      return true;
    } catch (_) {
      return false;
    }
  }

  Future<dynamic> get(String path, {bool public = false}) => _send(() => _dio.get(path, options: Options(extra: {'public': public})));
  Future<dynamic> post(String path, Object? body, {bool public = false}) =>
      _send(() => _dio.post(path, data: body, options: Options(extra: {'public': public})));
  Future<dynamic> patch(String path, Object? body) => _send(() => _dio.patch(path, data: body));
  Future<dynamic> put(String path, Object? body) => _send(() => _dio.put(path, data: body));
  Future<dynamic> delete(String path) => _send(() => _dio.delete(path));

  Future<dynamic> _send(Future<Response<dynamic>> Function() call) async {
    try {
      return (await call()).data;
    } catch (e) {
      throw ApiException.from(e);
    }
  }
}
