import 'dart:convert';
import 'package:shared_preferences/shared_preferences.dart';
import '../../core/map_layers.dart';
import '../models/vahanspot_models.dart';

class SessionStorage {
  static const _tokenKey = 'vahanspot_token';
  static const _refreshKey = 'vahanspot_refresh_token';
  static const _accountKey = 'vahanspot_account';
  static const _mapLayerKey = 'vahanspot_map_layer';
  static const _privacyPrefix = 'vahanspot_privacy_';
  static const _queueKey = 'vahanspot_offline_queue';
  static const int maxQueuedSamples = 50;

  Future<String?> getToken() async {
    final prefs = await SharedPreferences.getInstance();
    return prefs.getString(_tokenKey);
  }

  Future<String?> getRefreshToken() async {
    final prefs = await SharedPreferences.getInstance();
    return prefs.getString(_refreshKey);
  }

  Future<Account?> getAccount() async {
    final prefs = await SharedPreferences.getInstance();
    final raw = prefs.getString(_accountKey);
    if (raw == null || raw.isEmpty) return null;
    try {
      return Account.fromJson(jsonDecode(raw) as Map<String, dynamic>);
    } catch (_) {
      return null;
    }
  }

  Future<void> saveSession({
    required String token,
    String? refreshToken,
    required Account account,
  }) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_tokenKey, token);
    if (refreshToken != null && refreshToken.isNotEmpty) {
      await prefs.setString(_refreshKey, refreshToken);
    }
    await prefs.setString(_accountKey, jsonEncode(account.toJson()));
  }

  Future<void> saveAccount(Account account) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_accountKey, jsonEncode(account.toJson()));
  }

  Future<void> clearSession() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.remove(_tokenKey);
    await prefs.remove(_refreshKey);
    await prefs.remove(_accountKey);
    await prefs.remove(_queueKey);
  }

  Future<bool> hasAcceptedPrivacy(String accountId) async {
    final prefs = await SharedPreferences.getInstance();
    return prefs.getBool('$_privacyPrefix$accountId') ?? false;
  }

  Future<void> acceptPrivacy(String accountId) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setBool('$_privacyPrefix$accountId', true);
  }

  Future<MapLayerId> getMapLayer() async {
    final prefs = await SharedPreferences.getInstance();
    final saved = prefs.getString(_mapLayerKey);
    for (final value in MapLayerId.values) {
      if (value.name == saved) return value;
    }
    return MapLayerId.googleRoadmap;
  }

  Future<void> saveMapLayer(MapLayerId layerId) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_mapLayerKey, layerId.name);
  }

  Future<List<LocationSample>> getQueuedSamples() async {
    final prefs = await SharedPreferences.getInstance();
    final raw = prefs.getString(_queueKey);
    if (raw == null || raw.isEmpty) return [];
    try {
      final list = jsonDecode(raw) as List<dynamic>;
      return list
          .whereType<Map<String, dynamic>>()
          .map(LocationSample.fromJson)
          .toList();
    } catch (_) {
      return [];
    }
  }

  Future<void> enqueueSample(LocationSample sample) async {
    final existing = await getQueuedSamples();
    existing.add(sample);
    final trimmed = existing.length > maxQueuedSamples
        ? existing.sublist(existing.length - maxQueuedSamples)
        : existing;
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(
      _queueKey,
      jsonEncode(trimmed.map((s) => s.toJson()).toList()),
    );
  }

  Future<void> clearQueuedSamples() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.remove(_queueKey);
  }
}
