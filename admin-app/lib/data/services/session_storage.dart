import 'dart:convert';
import 'package:shared_preferences/shared_preferences.dart';
import '../../core/app_config.dart';
import '../models/admin_models.dart';

class SessionStorage {
  static const _tokenKey = 'vahanspot_admin_token';
  static const _refreshTokenKey = 'vahanspot_admin_refresh_token';
  static const _accountKey = 'vahanspot_admin_account';
  static const _baseUrlKey = 'vahanspot_admin_base_url';

  Future<String> getBaseUrl() async {
    final prefs = await SharedPreferences.getInstance();
    final saved = prefs.getString(_baseUrlKey);
    if (saved == null || saved.trim().isEmpty) return AppConfig.defaultBaseUrl;
    return saved.trim();
  }

  Future<void> saveBaseUrl(String baseUrl) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_baseUrlKey, baseUrl.trim());
  }

  Future<String?> getToken() async {
    final prefs = await SharedPreferences.getInstance();
    return prefs.getString(_tokenKey);
  }

  Future<String?> getRefreshToken() async {
    final prefs = await SharedPreferences.getInstance();
    return prefs.getString(_refreshTokenKey);
  }

  Future<AdminAccount?> getAccount() async {
    final prefs = await SharedPreferences.getInstance();
    final raw = prefs.getString(_accountKey);
    if (raw == null || raw.isEmpty) return null;
    try {
      return AdminAccount.fromJson(jsonDecode(raw) as Map<String, dynamic>);
    } catch (_) {
      return null;
    }
  }

  Future<void> saveSession({
    required String token,
    String? refreshToken,
    required AdminAccount account,
  }) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_tokenKey, token);
    if (refreshToken != null && refreshToken.isNotEmpty) {
      await prefs.setString(_refreshTokenKey, refreshToken);
    }
    await prefs.setString(_accountKey, jsonEncode(account.toJson()));
  }

  Future<void> clearSession() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.remove(_tokenKey);
    await prefs.remove(_refreshTokenKey);
    await prefs.remove(_accountKey);
  }
}
