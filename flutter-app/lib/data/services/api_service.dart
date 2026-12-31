import 'dart:async';
import 'dart:convert';
import 'package:http/http.dart' as http;
import 'package:http_parser/http_parser.dart';
import '../../core/app_config.dart';
import '../models/vahanspot_models.dart';
import 'session_storage.dart';

class ApiService {
  ApiService({
    required this._storage,
    http.Client? client,
  }) : _client = client ?? http.Client();

  final SessionStorage _storage;
  final http.Client _client;
  Future<bool>? _refreshFuture;

  Future<Map<String, dynamic>> requestJson(
    String method,
    String path, {
    Map<String, dynamic>? body,
    bool requiresAuth = true,
    bool isRetry = false,
  }) async {
    final uri = Uri.parse('${AppConfig.apiBase()}$path');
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

  Future<Map<String, dynamic>> registerMultipart({
    required Map<String, String> fields,
    PickedDocument? aadhaarDocument,
  }) async {
    final uri = Uri.parse('${AppConfig.apiBase()}/auth/register');
    final request = http.MultipartRequest('POST', uri)
      ..headers['Accept'] = 'application/json'
      ..fields.addAll(fields);

    if (aadhaarDocument != null) {
      request.files.add(
        http.MultipartFile.fromBytes(
          'aadhaar_document',
          aadhaarDocument.bytes,
          filename: aadhaarDocument.name,
          contentType: _mediaTypeForExtension(aadhaarDocument.extension),
        ),
      );
    }

    late final http.Response response;
    try {
      final streamed = await _client.send(request).timeout(AppConfig.requestTimeout);
      response = await http.Response.fromStream(streamed);
    } on TimeoutException {
      throw ApiException('Upload timed out. Please try again.');
    } catch (_) {
      throw ApiException('Could not reach server. Check your connection.');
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

  MediaType _mediaTypeForExtension(String ext) {
    switch (ext.toLowerCase()) {
      case 'jpg':
      case 'jpeg':
        return MediaType('image', 'jpeg');
      case 'png':
        return MediaType('image', 'png');
      case 'webp':
        return MediaType('image', 'webp');
      case 'pdf':
        return MediaType('application', 'pdf');
      default:
        return MediaType('application', 'octet-stream');
    }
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
      final uri = Uri.parse('${AppConfig.apiBase()}/auth/refresh');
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
        account: Account.fromJson(accountJson),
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
    if (statusCode == 403) return 'Access denied.';
    if (statusCode == 409) return 'Location sharing is currently OFF.';
    return 'Request failed ($statusCode).';
  }
}
