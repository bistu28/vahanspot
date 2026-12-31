import 'dart:async';
import 'dart:convert';
import 'package:http/http.dart' as http;
import '../../core/app_config.dart';
import '../models/admin_models.dart';
import 'session_storage.dart';

class AdminApiService {
  AdminApiService({
    required this._storage,
    http.Client? client,
  })  : _client = client ?? http.Client();

  final SessionStorage _storage;
  final http.Client _client;
  Future<bool>? _refreshFuture;

  Future<String> getBaseUrl() => _storage.getBaseUrl();

  Future<void> setBaseUrl(String baseUrl) => _storage.saveBaseUrl(baseUrl);

  Future<Map<String, dynamic>> requestJson(
    String method,
    String path, {
    Map<String, dynamic>? body,
    bool requiresAuth = true,
    bool isRetry = false,
  }) async {
    final baseUrl = await _storage.getBaseUrl();
    final uri = Uri.parse('${AppConfig.apiBase(baseUrl)}$path');
    final token = requiresAuth ? await _storage.getToken() : null;

    final headers = <String, String>{
      'Accept': 'application/json',
      if (body != null) 'Content-Type': 'application/json',
      if (token != null && token.isNotEmpty) 'Authorization': 'Bearer $token',
    };

    final response = await _send(method, uri, headers, body);

    if (response.statusCode == 401 && requiresAuth && !isRetry) {
      final refreshed = await _tryRefreshToken();
      if (refreshed) {
        return requestJson(
          method,
          path,
          body: body,
          requiresAuth: requiresAuth,
          isRetry: true,
        );
      }
    }

    final decoded = _decodeBody(response.body);
    if (response.statusCode < 200 || response.statusCode >= 300) {
      throw ApiException(
        _extractError(decoded, response.statusCode),
        statusCode: response.statusCode,
      );
    }

    return decoded;
  }

  Future<KycDocumentBytes> fetchBytes(
    String path, {
    bool isRetry = false,
  }) async {
    final baseUrl = await _storage.getBaseUrl();
    final uri = Uri.parse('${AppConfig.apiBase(baseUrl)}$path');
    final token = await _storage.getToken();

    final headers = <String, String>{
      'Accept': 'image/*,application/pdf,application/json',
      if (token != null && token.isNotEmpty) 'Authorization': 'Bearer $token',
    };

    late final http.Response response;
    try {
      response =
          await _client.get(uri, headers: headers).timeout(AppConfig.requestTimeout);
    } on TimeoutException {
      throw ApiException('Request timed out while downloading document.');
    } catch (_) {
      throw ApiException('Could not reach server. Check your connection.');
    }

    if (response.statusCode == 401 && !isRetry) {
      final refreshed = await _tryRefreshToken();
      if (refreshed) return fetchBytes(path, isRetry: true);
    }

    if (response.statusCode < 200 || response.statusCode >= 300) {
      final decoded = _decodeBody(response.body);
      throw ApiException(
        _extractError(decoded, response.statusCode),
        statusCode: response.statusCode,
      );
    }

    return KycDocumentBytes(
      bytes: response.bodyBytes,
      contentType:
          response.headers['content-type'] ?? 'application/octet-stream',
    );
  }

  Future<http.Response> _send(
    String method,
    Uri uri,
    Map<String, String> headers,
    Map<String, dynamic>? body,
  ) async {
    final encoded = body != null ? jsonEncode(body) : null;
    try {
      switch (method.toUpperCase()) {
        case 'GET':
          return await _client
              .get(uri, headers: headers)
              .timeout(AppConfig.requestTimeout);
        case 'POST':
          return await _client
              .post(uri, headers: headers, body: encoded)
              .timeout(AppConfig.requestTimeout);
        case 'DELETE':
          return await _client
              .delete(uri, headers: headers, body: encoded)
              .timeout(AppConfig.requestTimeout);
        default:
          throw ApiException('Unsupported HTTP method: $method');
      }
    } on TimeoutException {
      throw ApiException('Server took too long to respond.');
    } catch (e) {
      if (e is ApiException) rethrow;
      throw ApiException('Could not connect to server. Check your internet.');
    }
  }

  Future<bool> _tryRefreshToken() {
    _refreshFuture ??= _performRefresh().whenComplete(() {
      _refreshFuture = null;
    });
    return _refreshFuture!;
  }

  Future<bool> _performRefresh() async {
    final refreshToken = await _storage.getRefreshToken();
    if (refreshToken == null || refreshToken.isEmpty) {
      await _storage.clearSession();
      return false;
    }

    try {
      final baseUrl = await _storage.getBaseUrl();
      final uri = Uri.parse('${AppConfig.apiBase(baseUrl)}/auth/refresh');
      final response = await _client
          .post(
            uri,
            headers: const {
              'Accept': 'application/json',
              'Content-Type': 'application/json',
            },
            body: jsonEncode({'refresh_token': refreshToken}),
          )
          .timeout(AppConfig.requestTimeout);

      if (response.statusCode != 200) {
        if (response.statusCode == 401 || response.statusCode == 403) {
          await _storage.clearSession();
        }
        return false;
      }

      final json = _decodeBody(response.body);
      final newToken = json['token']?.toString();
      final accountJson = json['account'] as Map<String, dynamic>?;
      if (newToken == null || newToken.isEmpty || accountJson == null) {
        return false;
      }
      await _storage.saveSession(
        token: newToken,
        refreshToken: json['refresh_token']?.toString(),
        account: AdminAccount.fromJson(accountJson),
      );
      return true;
    } catch (_) {
      return false;
    }
  }

  Map<String, dynamic> _decodeBody(String raw) {
    if (raw.trim().isEmpty) return <String, dynamic>{};
    try {
      final decoded = jsonDecode(raw);
      if (decoded is Map<String, dynamic>) return decoded;
    } catch (_) {
      // Ignore non-JSON bodies
    }
    return <String, dynamic>{};
  }

  String _extractError(Map<String, dynamic> body, int statusCode) {
    final errors = body['errors'];
    if (errors is Map<String, dynamic> && errors.isNotEmpty) {
      final first = errors.values.first;
      if (first is List && first.isNotEmpty) {
        return first.first.toString();
      }
    }
    final msg = body['message']?.toString();
    if (msg != null && msg.isNotEmpty) return msg;
    if (statusCode == 401) return 'Session expired. Please sign in again.';
    if (statusCode == 403) return 'Admin privileges required.';
    if (statusCode == 404) return 'Resource not found.';
    return 'Request failed ($statusCode).';
  }
}
