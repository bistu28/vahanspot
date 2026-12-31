import '../models/admin_models.dart';
import '../services/admin_api_service.dart';
import '../services/session_storage.dart';

class AuthRepository {
  AuthRepository({
    required this._api,
    required this._storage,
  });

  final AdminApiService _api;
  final SessionStorage _storage;

  Future<String> getBaseUrl() => _api.getBaseUrl();

  Future<void> setBaseUrl(String baseUrl) => _api.setBaseUrl(baseUrl);

  Future<AdminAccount?> restoreSession() async {
    final token = await _storage.getToken();
    if (token == null || token.isEmpty) return null;

    try {
      final res = await _api.requestJson('GET', '/auth/me');
      final accountJson = res['account'] as Map<String, dynamic>?;
      if (accountJson == null) return null;
      final account = AdminAccount.fromJson(accountJson);
      if (account.role != 'admin') {
        await _storage.clearSession();
        return null;
      }
      final currentToken = await _storage.getToken() ?? token;
      await _storage.saveSession(token: currentToken, account: account);
      return account;
    } on ApiException catch (e) {
      if (e.statusCode == 401 || e.statusCode == 403) {
        await _storage.clearSession();
        return null;
      }
      // Keep cached admin account when offline
      final cached = await _storage.getAccount();
      return cached?.role == 'admin' ? cached : null;
    }
  }

  Future<AdminAccount> login({
    required String email,
    required String password,
    String? baseUrl,
  }) async {
    if (baseUrl != null && baseUrl.trim().isNotEmpty) {
      await _api.setBaseUrl(baseUrl.trim());
    }

    final res = await _api.requestJson(
      'POST',
      '/auth/login',
      requiresAuth: false,
      body: {
        'email': email.trim(),
        'password': password,
        'role': 'admin',
      },
    );

    final accountJson = res['account'] as Map<String, dynamic>?;
    final token = res['token']?.toString();
    if (accountJson == null || token == null || token.isEmpty) {
      throw ApiException('Invalid login response from server.');
    }

    final account = AdminAccount.fromJson(accountJson);
    if (account.role != 'admin') {
      throw ApiException('This account does not have admin access.',
          statusCode: 403);
    }

    await _storage.saveSession(
      token: token,
      refreshToken: res['refresh_token']?.toString(),
      account: account,
    );
    return account;
  }

  Future<void> logout() async {
    try {
      await _api.requestJson('POST', '/auth/logout', body: {});
    } catch (_) {
      // Clear local session even if server is unreachable
    } finally {
      await _storage.clearSession();
    }
  }
}
