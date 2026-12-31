import 'dart:async';
import 'package:flutter/foundation.dart';
import '../../core/app_config.dart';
import '../../data/models/admin_models.dart';
import '../../data/repositories/admin_repository.dart';

enum DriverFilter { all, pending, approved, rejected, online, busy, offline }

enum UserFilter { all, online, tracking, offline }

class AdminDashboardViewModel extends ChangeNotifier {
  AdminDashboardViewModel({
    required this._adminRepository,
    required this._onUnauthorized,
  });

  final AdminRepository _adminRepository;
  final VoidCallback _onUnauthorized;

  Timer? _pollTimer;
  bool _isFetching = false;
  bool _disposed = false;

  AdminStats _stats = AdminStats.empty;
  List<DriverRecord> _drivers = const [];
  List<UserRecord> _users = const [];
  List<DiagnosticDevice> _devices = const [];

  bool _loading = false;
  bool _autoRefresh = true;
  String? _error;
  DateTime? _lastSyncedAt;

  DriverFilter _driverFilter = DriverFilter.all;
  String _driverQuery = '';

  UserFilter _userFilter = UserFilter.all;
  String _userQuery = '';

  final Set<String> _busyDriverIds = <String>{};

  AdminStats get stats => _stats;
  List<DriverRecord> get drivers => _drivers;
  List<UserRecord> get users => _users;
  List<DiagnosticDevice> get devices => _devices;
  bool get loading => _loading;
  bool get autoRefresh => _autoRefresh;
  String? get error => _error;
  DateTime? get lastSyncedAt => _lastSyncedAt;
  DriverFilter get driverFilter => _driverFilter;
  String get driverQuery => _driverQuery;
  UserFilter get userFilter => _userFilter;
  String get userQuery => _userQuery;
  bool isDriverBusy(String driverId) => _busyDriverIds.contains(driverId);

  List<DriverRecord> get filteredDrivers {
    final q = _driverQuery.trim().toLowerCase();
    return _drivers.where((d) {
      switch (_driverFilter) {
        case DriverFilter.pending:
          if (!d.isPending) return false;
          break;
        case DriverFilter.approved:
          if (!d.isApproved) return false;
          break;
        case DriverFilter.rejected:
          if (!d.isRejected) return false;
          break;
        case DriverFilter.online:
          if (!d.isOnline) return false;
          break;
        case DriverFilter.busy:
          if (d.driverStatus != 'busy') return false;
          break;
        case DriverFilter.offline:
          if (d.isOnline) return false;
          break;
        case DriverFilter.all:
          break;
      }

      if (q.isEmpty) return true;
      return d.name.toLowerCase().contains(q) ||
          d.email.toLowerCase().contains(q) ||
          d.phone.toLowerCase().contains(q) ||
          d.vehicleName.toLowerCase().contains(q) ||
          d.vehicleRegNumber.toLowerCase().contains(q);
    }).toList();
  }

  List<UserRecord> get filteredUsers {
    final q = _userQuery.trim().toLowerCase();
    return _users.where((u) {
      switch (_userFilter) {
        case UserFilter.online:
          if (!u.isOnline) return false;
          break;
        case UserFilter.tracking:
          if (!u.sharingEnabled) return false;
          break;
        case UserFilter.offline:
          if (u.isOnline) return false;
          break;
        case UserFilter.all:
          break;
      }

      if (q.isEmpty) return true;
      return u.name.toLowerCase().contains(q) ||
          u.email.toLowerCase().contains(q) ||
          u.phone.toLowerCase().contains(q);
    }).toList();
  }

  void start() {
    if (_pollTimer != null) return;
    unawaited(refreshAll(showLoader: true));
    _restartTimer();
  }

  void stop() {
    _pollTimer?.cancel();
    _pollTimer = null;
  }

  void toggleAutoRefresh() {
    _autoRefresh = !_autoRefresh;
    if (_autoRefresh) {
      _restartTimer();
      unawaited(refreshAll());
    } else {
      stop();
    }
    notifyListeners();
  }

  void _restartTimer() {
    _pollTimer?.cancel();
    if (!_autoRefresh) return;
    _pollTimer = Timer.periodic(AppConfig.pollInterval, (_) {
      unawaited(refreshAll());
    });
  }

  Future<void> refreshAll({bool showLoader = false}) async {
    if (_isFetching || _disposed) return;
    _isFetching = true;
    if (showLoader) {
      _loading = true;
      _error = null;
      notifyListeners();
    }

    try {
      final results = await Future.wait<dynamic>([
        _adminRepository.fetchStats(),
        _adminRepository.fetchLiveDrivers(),
        _adminRepository.fetchLiveUsers(),
        _adminRepository.fetchDiagnosticDevices(),
      ]);
      if (_disposed) return;
      _stats = results[0] as AdminStats;
      _drivers = results[1] as List<DriverRecord>;
      _users = results[2] as List<UserRecord>;
      _devices = results[3] as List<DiagnosticDevice>;
      _lastSyncedAt = DateTime.now();
      _error = null;
    } on ApiException catch (e) {
      if (_disposed) return;
      if (e.statusCode == 401 || e.statusCode == 403) {
        stop();
        _onUnauthorized();
        return;
      }
      _error = e.message;
    } catch (e) {
      if (_disposed) return;
      _error = e.toString();
    } finally {
      _isFetching = false;
      _loading = false;
      if (!_disposed) notifyListeners();
    }
  }

  void setDriverFilter(DriverFilter filter) {
    if (_driverFilter == filter) return;
    _driverFilter = filter;
    notifyListeners();
  }

  void setDriverQuery(String query) {
    _driverQuery = query;
    notifyListeners();
  }

  void setUserFilter(UserFilter filter) {
    if (_userFilter == filter) return;
    _userFilter = filter;
    notifyListeners();
  }

  void setUserQuery(String query) {
    _userQuery = query;
    notifyListeners();
  }

  Future<String> approveDriver(String driverId) async {
    _busyDriverIds.add(driverId);
    notifyListeners();
    try {
      final res = await _adminRepository.approveDriver(driverId);
      _drivers = _drivers
          .map((d) => d.id == driverId
              ? d.copyWith(
                  driverApprovalStatus: 'approved',
                  approvedAt: res['approved_at']?.toString(),
                  clearRejectionReason: true,
                )
              : d)
          .toList();
      unawaited(refreshAll());
      return res['message']?.toString() ?? 'Driver approved.';
    } finally {
      _busyDriverIds.remove(driverId);
      if (!_disposed) notifyListeners();
    }
  }

  Future<String> rejectDriver(String driverId, {String? reason}) async {
    _busyDriverIds.add(driverId);
    notifyListeners();
    try {
      final res =
          await _adminRepository.rejectDriver(driverId, reason: reason);
      _drivers = _drivers
          .map((d) => d.id == driverId
              ? d.copyWith(
                  driverApprovalStatus: 'rejected',
                  clearApprovedAt: true,
                  rejectionReason: res['rejection_reason']?.toString(),
                  sharingEnabled: false,
                  isOnline: false,
                )
              : d)
          .toList();
      unawaited(refreshAll());
      return res['message']?.toString() ?? 'Driver rejected.';
    } finally {
      _busyDriverIds.remove(driverId);
      if (!_disposed) notifyListeners();
    }
  }

  Future<KycDocumentBytes> loadAadhaarDocument(String driverId) {
    return _adminRepository.fetchAadhaarDocument(driverId);
  }

  Future<PairingCode> createPairingCode() {
    return _adminRepository.createPairingCode();
  }

  Future<void> revokeDevice(String deviceId) async {
    await _adminRepository.revokeDiagnosticDevice(deviceId);
    _devices = _devices.where((d) => d.id != deviceId).toList();
    notifyListeners();
  }

  @override
  void dispose() {
    _disposed = true;
    stop();
    super.dispose();
  }
}
