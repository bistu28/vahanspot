import '../models/vahanspot_models.dart';
import '../services/api_service.dart';
import '../services/session_storage.dart';

class AuthRepository {
  AuthRepository({required this._api, required this._storage});

  final ApiService _api;
  final SessionStorage _storage;

  Future<Account?> restoreSession() async {
    final token = await _storage.getToken();
    if (token == null || token.isEmpty) return null;

    try {
      final res = await _api.requestJson('GET', '/auth/me');
      final json = res['account'] as Map<String, dynamic>?;
      if (json == null) return null;
      final account = Account.fromJson(json);
      await _storage.saveAccount(account);
      return account;
    } on ApiException catch (e) {
      if (e.statusCode == 401) {
        await _storage.clearSession();
        return null;
      }
      return _storage.getAccount();
    }
  }

  Future<Account> refreshAccount() async {
    final res = await _api.requestJson('GET', '/auth/me');
    final json = res['account'] as Map<String, dynamic>?;
    if (json == null) {
      throw ApiException('Could not refresh account.');
    }
    final account = Account.fromJson(json);
    await _storage.saveAccount(account);
    return account;
  }

  Future<Account> login({
    required String email,
    required String password,
    required String role,
  }) async {
    final res = await _api.requestJson(
      'POST',
      '/auth/login',
      requiresAuth: false,
      body: {
        'email': email.trim(),
        'password': password,
        'role': role,
      },
    );
    return _persistAuthResponse(res);
  }

  Future<Account> register({
    required String name,
    required String email,
    required String password,
    required String passwordConfirmation,
    required String role,
    String? vehicleName,
    String? vehicleRegNumber,
    String? vehicleType,
    String? aadhaarNumber,
    PickedDocument? aadhaarDocument,
  }) async {
    final fields = <String, String>{
      'name': name.trim(),
      'email': email.trim(),
      'password': password,
      'password_confirmation': passwordConfirmation,
      'role': role,
      if (role == 'driver' && vehicleName != null && vehicleName.isNotEmpty)
        'vehicle_name': vehicleName,
      if (role == 'driver' &&
          vehicleRegNumber != null &&
          vehicleRegNumber.trim().isNotEmpty)
        'vehicle_reg_number': vehicleRegNumber.trim(),
      if (role == 'driver' && vehicleType != null && vehicleType.isNotEmpty)
        'vehicle_type': vehicleType,
      if (role == 'driver' &&
          aadhaarNumber != null &&
          aadhaarNumber.trim().isNotEmpty)
        'aadhaar_number': aadhaarNumber.trim(),
    };

    final res = await _api.registerMultipart(
      fields: fields,
      aadhaarDocument: role == 'driver' ? aadhaarDocument : null,
    );
    return _persistAuthResponse(res);
  }

  Future<Account> _persistAuthResponse(Map<String, dynamic> res) async {
    final accountJson = res['account'] as Map<String, dynamic>?;
    final token = res['token']?.toString();
    if (accountJson == null || token == null || token.isEmpty) {
      throw ApiException('Invalid authentication response from server.');
    }
    final account = Account.fromJson(accountJson);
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

  Future<bool> hasAcceptedPrivacy(String accountId) =>
      _storage.hasAcceptedPrivacy(accountId);

  Future<void> acceptPrivacy(String accountId) =>
      _storage.acceptPrivacy(accountId);
}
