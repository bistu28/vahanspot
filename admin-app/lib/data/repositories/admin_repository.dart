import '../models/admin_models.dart';
import '../services/admin_api_service.dart';

class AdminRepository {
  AdminRepository({required this._api});

  final AdminApiService _api;

  Future<AdminStats> fetchStats() async {
    final json = await _api.requestJson('GET', '/admin/stats');
    return AdminStats.fromJson(json);
  }

  Future<List<DriverRecord>> fetchLiveDrivers() async {
    final json = await _api.requestJson('GET', '/admin/drivers/live');
    final list = (json['drivers'] as List<dynamic>?) ?? const [];
    return list
        .whereType<Map<String, dynamic>>()
        .map(DriverRecord.fromJson)
        .toList();
  }

  Future<List<UserRecord>> fetchLiveUsers() async {
    final json = await _api.requestJson('GET', '/admin/users/live');
    final list = (json['users'] as List<dynamic>?) ?? const [];
    return list
        .whereType<Map<String, dynamic>>()
        .map(UserRecord.fromJson)
        .toList();
  }

  Future<Map<String, dynamic>> approveDriver(String driverId) {
    return _api.requestJson(
      'POST',
      '/admin/drivers/${Uri.encodeComponent(driverId)}/approve',
      body: {},
    );
  }

  Future<Map<String, dynamic>> rejectDriver(
    String driverId, {
    String? reason,
  }) {
    final trimmed = reason?.trim() ?? '';
    return _api.requestJson(
      'POST',
      '/admin/drivers/${Uri.encodeComponent(driverId)}/reject',
      body: {
        if (trimmed.isNotEmpty) 'reason': trimmed,
      },
    );
  }

  Future<KycDocumentBytes> fetchAadhaarDocument(String driverId) {
    return _api.fetchBytes(
      '/admin/drivers/${Uri.encodeComponent(driverId)}/aadhaar-document',
    );
  }

  Future<List<DiagnosticDevice>> fetchDiagnosticDevices() async {
    final json = await _api.requestJson('GET', '/admin/diagnostics/devices');
    final list = (json['devices'] as List<dynamic>?) ?? const [];
    return list
        .whereType<Map<String, dynamic>>()
        .map(DiagnosticDevice.fromJson)
        .toList();
  }

  Future<PairingCode> createPairingCode() async {
    final json = await _api.requestJson(
      'POST',
      '/admin/diagnostics/pairing-codes',
      body: {},
    );
    return PairingCode.fromJson(json);
  }

  Future<void> revokeDiagnosticDevice(String deviceId) async {
    await _api.requestJson(
      'DELETE',
      '/admin/diagnostics/devices/${Uri.encodeComponent(deviceId)}',
    );
  }
}
