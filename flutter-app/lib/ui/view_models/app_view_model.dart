import 'dart:async';
import 'dart:io';
import 'package:flutter/foundation.dart';
import 'package:geolocator/geolocator.dart';
import '../../core/app_config.dart';
import '../../core/map_layers.dart';
import '../../data/models/vahanspot_models.dart';
import '../../data/repositories/auth_repository.dart';
import '../../data/repositories/location_repository.dart';
import '../../data/services/session_storage.dart';

class AppViewModel extends ChangeNotifier {
  AppViewModel({
    required this._authRepository,
    required this._locationRepository,
    required this._storage,
  });

  final AuthRepository _authRepository;
  final LocationRepository _locationRepository;
  final SessionStorage _storage;

  Account? _account;
  bool _initializing = true;
  bool _sharingBusy = false;
  bool _trackingActive = false;
  bool _authSubmitting = false;
  String? _statusMessage;
  String? _authError;

  MapLayerId _activeLayer = MapLayerId.googleRoadmap;
  List<LiveMarker> _markers = const [];
  Position? _currentPosition;
  DateTime? _lastFixTime;
  DateTime? _lastUploadTime;
  int _queuedCount = 0;

  Timer? _mapPollTimer;
  Timer? _heartbeatTimer;
  StreamSubscription<Position>? _positionSub;
  bool _isPollingMap = false;
  bool _isUploading = false;
  bool _disposed = false;

  Account? get account => _account;
  bool get initializing => _initializing;
  bool get sharingBusy => _sharingBusy;
  bool get trackingActive => _trackingActive;
  bool get authSubmitting => _authSubmitting;
  String? get statusMessage => _statusMessage;
  String? get authError => _authError;
  MapLayerId get activeLayer => _activeLayer;
  List<LiveMarker> get markers => _markers;
  Position? get currentPosition => _currentPosition;
  DateTime? get lastFixTime => _lastFixTime;
  int get queuedCount => _queuedCount;

  double get speedKmh {
    final s = _currentPosition?.speed ?? 0;
    if (s <= 0 || s.isNaN) return 0;
    return s * 3.6;
  }

  Future<void> initialize() async {
    _activeLayer = await _storage.getMapLayer();
    _account = await _authRepository.restoreSession();
    _queuedCount = await _locationRepository.queuedCount();
    _initializing = false;
    notifyListeners();

    _startMapPolling();
    if (_account != null &&
        _account!.sharingEnabled &&
        !_account!.isUnapprovedDriver) {
      unawaited(_startPositionStream());
    }
  }

  void _startMapPolling() {
    _mapPollTimer?.cancel();
    unawaited(refreshMarkers());
    _mapPollTimer = Timer.periodic(AppConfig.mapPollInterval, (_) {
      unawaited(refreshMarkers());
    });
  }

  Future<void> refreshMarkers() async {
    if (_isPollingMap || _disposed) return;
    _isPollingMap = true;
    try {
      final list = await _locationRepository.fetchLiveLocations();
      if (_disposed) return;
      _markers = list;
      notifyListeners();
    } catch (_) {
      // Keep last known markers on transient network drop
    } finally {
      _isPollingMap = false;
    }
  }

  Future<void> setMapLayer(MapLayerId layerId) async {
    _activeLayer = layerId;
    await _storage.saveMapLayer(layerId);
    notifyListeners();
  }

  void clearStatusMessage() {
    if (_statusMessage == null) return;
    _statusMessage = null;
    notifyListeners();
  }

  void clearAuthError() {
    if (_authError == null) return;
    _authError = null;
    notifyListeners();
  }

  Future<bool> login({
    required String email,
    required String password,
    required String role,
  }) async {
    _authSubmitting = true;
    _authError = null;
    notifyListeners();

    try {
      final account = await _authRepository.login(
        email: email,
        password: password,
        role: role,
      );
      _account = account;
      _statusMessage = null;
      if (account.sharingEnabled && !account.isUnapprovedDriver) {
        unawaited(_startPositionStream());
      }
      return true;
    } catch (e) {
      _authError = e.toString();
      return false;
    } finally {
      _authSubmitting = false;
      notifyListeners();
    }
  }

  Future<bool> register({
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
    _authSubmitting = true;
    _authError = null;
    notifyListeners();

    try {
      final account = await _authRepository.register(
        name: name,
        email: email,
        password: password,
        passwordConfirmation: passwordConfirmation,
        role: role,
        vehicleName: vehicleName,
        vehicleRegNumber: vehicleRegNumber,
        vehicleType: vehicleType,
        aadhaarNumber: aadhaarNumber,
        aadhaarDocument: aadhaarDocument,
      );
      _account = account;
      if (account.isUnapprovedDriver) {
        _statusMessage =
            'Account created. An admin must approve your driver profile before you can go live.';
      } else {
        _statusMessage = null;
      }
      return true;
    } catch (e) {
      _authError = e.toString();
      return false;
    } finally {
      _authSubmitting = false;
      notifyListeners();
    }
  }

  Future<void> refreshAccount() async {
    if (_account == null) return;
    try {
      _account = await _authRepository.refreshAccount();
      if (_account!.isUnapprovedDriver && _trackingActive) {
        await _stopPositionStream();
      }
      notifyListeners();
    } catch (_) {
      // Keep current cached account when offline
    }
  }

  Future<void> logout() async {
    await _stopPositionStream();
    _sharingBusy = true;
    notifyListeners();
    try {
      await _authRepository.logout();
    } finally {
      _account = null;
      _statusMessage = null;
      _queuedCount = 0;
      _sharingBusy = false;
      notifyListeners();
    }
  }

  Future<bool> needsPrivacyConsent() async {
    final acc = _account;
    if (acc == null) return false;
    return !(await _authRepository.hasAcceptedPrivacy(acc.id));
  }

  Future<void> acceptPrivacyAndEnableSharing() async {
    final acc = _account;
    if (acc == null) return;
    await _authRepository.acceptPrivacy(acc.id);
    await enableSharing();
  }

  Future<Position?> locateOnce() async {
    final permitted = await _ensureLocationPermission(requestIfNeeded: true);
    if (!permitted) return null;

    try {
      final pos = await Geolocator.getCurrentPosition(
        locationSettings: const LocationSettings(
          accuracy: LocationAccuracy.high,
          timeLimit: Duration(seconds: 15),
        ),
      );
      _currentPosition = pos;
      _lastFixTime = DateTime.now();
      notifyListeners();
      return pos;
    } catch (_) {
      _statusMessage = 'Could not get GPS fix right now. Try again outdoors.';
      notifyListeners();
      return null;
    }
  }

  Future<bool> _ensureLocationPermission({required bool requestIfNeeded}) async {
    final serviceEnabled = await Geolocator.isLocationServiceEnabled();
    if (!serviceEnabled) {
      _statusMessage = 'Please turn on GPS / Location Services on your device.';
      notifyListeners();
      return false;
    }

    var permission = await Geolocator.checkPermission();
    if (permission == LocationPermission.denied && requestIfNeeded) {
      permission = await Geolocator.requestPermission();
    }

    if (permission == LocationPermission.denied) {
      _statusMessage = 'Location permission is required to use live GPS.';
      notifyListeners();
      return false;
    }

    if (permission == LocationPermission.deniedForever) {
      _statusMessage =
          'Location permission is permanently denied. Enable it in App Settings.';
      notifyListeners();
      return false;
    }

    return true;
  }

  Future<void> enableSharing() async {
    final acc = _account;
    if (acc == null) return;

    if (acc.isUnapprovedDriver) {
      final reason = acc.rejectionReason != null && acc.rejectionReason!.isNotEmpty
          ? ' Reason: ${acc.rejectionReason}'
          : '';
      _statusMessage = acc.isRejectedDriver
          ? 'Your driver account was rejected by an admin and cannot go live.$reason'
          : 'Your driver account is pending admin approval before you can go live.';
      notifyListeners();
      return;
    }

    _sharingBusy = true;
    _statusMessage = null;
    notifyListeners();

    try {
      final permitted = await _ensureLocationPermission(requestIfNeeded: true);
      if (!permitted) return;

      final pos = await Geolocator.getCurrentPosition(
        locationSettings: const LocationSettings(
          accuracy: LocationAccuracy.high,
          timeLimit: Duration(seconds: 20),
        ),
      );
      _currentPosition = pos;
      _lastFixTime = DateTime.now();

      final sample = _toSample(pos);
      await _locationRepository.enable(sample);
      _lastUploadTime = DateTime.now();
      _account = acc.copyWith(sharingEnabled: true);
      await _storage.saveAccount(_account!);
      await _startPositionStream();
      unawaited(refreshMarkers());
    } on ApiException catch (e) {
      if (e.statusCode == 403) {
        _statusMessage = e.message;
        unawaited(refreshAccount());
      } else {
        _statusMessage = e.message;
      }
    } catch (_) {
      _statusMessage = 'GPS took too long or is unavailable. Please try again.';
    } finally {
      _sharingBusy = false;
      notifyListeners();
    }
  }

  Future<void> disableSharing() async {
    _sharingBusy = true;
    _statusMessage = null;
    notifyListeners();

    await _stopPositionStream();
    try {
      await _locationRepository.disable();
      if (_account != null) {
        _account = _account!.copyWith(sharingEnabled: false);
        await _storage.saveAccount(_account!);
      }
      unawaited(refreshMarkers());
    } on ApiException catch (e) {
      _statusMessage = '${e.message} Tracking stopped on this device.';
      if (_account != null) {
        _account = _account!.copyWith(sharingEnabled: false);
        await _storage.saveAccount(_account!);
      }
    } finally {
      _sharingBusy = false;
      notifyListeners();
    }
  }

  LocationSettings _buildStreamSettings() {
    if (!kIsWeb && Platform.isAndroid) {
      return AndroidSettings(
        accuracy: LocationAccuracy.bestForNavigation,
        distanceFilter: 5,
        intervalDuration: const Duration(seconds: 5),
        foregroundNotificationConfig: const ForegroundNotificationConfig(
          notificationTitle: 'VahanSpot – Live Tracking',
          notificationText: 'Sharing your live GPS location',
          notificationChannelName: 'VahanSpot Live Tracking',
          enableWakeLock: true,
          setOngoing: true,
        ),
      );
    }
    if (!kIsWeb && Platform.isIOS) {
      return AppleSettings(
        accuracy: LocationAccuracy.bestForNavigation,
        activityType: ActivityType.automotiveNavigation,
        distanceFilter: 5,
        pauseLocationUpdatesAutomatically: false,
        showBackgroundLocationIndicator: true,
        allowBackgroundLocationUpdates: true,
      );
    }
    return const LocationSettings(
      accuracy: LocationAccuracy.high,
      distanceFilter: 5,
    );
  }

  Future<void> _startPositionStream() async {
    if (_positionSub != null) return;
    final permitted = await _ensureLocationPermission(requestIfNeeded: false);
    if (!permitted) return;

    _trackingActive = true;
    notifyListeners();

    _positionSub = Geolocator.getPositionStream(
      locationSettings: _buildStreamSettings(),
    ).listen(
      (pos) => unawaited(_handlePosition(pos)),
      onError: (_) {
        _statusMessage = 'GPS signal interrupted. Waiting for fix...';
        notifyListeners();
      },
    );

    _heartbeatTimer?.cancel();
    _heartbeatTimer = Timer.periodic(AppConfig.heartbeatInterval, (_) {
      unawaited(_sendHeartbeat());
    });
  }

  Future<void> _stopPositionStream() async {
    await _positionSub?.cancel();
    _positionSub = null;
    _heartbeatTimer?.cancel();
    _heartbeatTimer = null;
    _trackingActive = false;
    notifyListeners();
  }

  Future<void> _handlePosition(Position pos) async {
    _currentPosition = pos;
    _lastFixTime = DateTime.now();
    notifyListeners();

    if (pos.accuracy > AppConfig.maxAcceptableAccuracyMeters) {
      return;
    }

    if (_isUploading) return;
    if (_lastUploadTime != null &&
        DateTime.now().difference(_lastUploadTime!) <
            AppConfig.minUploadInterval) {
      return;
    }

    _isUploading = true;
    final sample = _toSample(pos);
    try {
      if (_queuedCount > 0) {
        await _locationRepository.flushQueue();
        _queuedCount = 0;
      }
      await _locationRepository.update(sample);
      _lastUploadTime = DateTime.now();
      _statusMessage = null;
    } on ApiException catch (e) {
      if (e.statusCode == 403) {
        _statusMessage = e.message;
        await _stopPositionStream();
        unawaited(refreshAccount());
      } else if (e.statusCode == 409) {
        try {
          await _locationRepository.enable(sample);
          _lastUploadTime = DateTime.now();
          _statusMessage = null;
        } on ApiException catch (inner) {
          if (inner.statusCode == 403) {
            _statusMessage = inner.message;
            await _stopPositionStream();
            unawaited(refreshAccount());
          }
        }
      } else {
        await _locationRepository.queueSample(sample);
        _queuedCount = await _locationRepository.queuedCount();
      }
    } catch (_) {
      await _locationRepository.queueSample(sample);
      _queuedCount = await _locationRepository.queuedCount();
    } finally {
      _isUploading = false;
      if (!_disposed) notifyListeners();
    }
  }

  Future<void> _sendHeartbeat() async {
    if (!_trackingActive || _account == null) return;
    try {
      if (_queuedCount > 0) {
        await _locationRepository.flushQueue();
        _queuedCount = 0;
        notifyListeners();
      }
      await _locationRepository.heartbeat();
    } on ApiException catch (e) {
      if (e.statusCode == 403) {
        _statusMessage = e.message;
        await _stopPositionStream();
        unawaited(refreshAccount());
      } else if (e.statusCode == 409 && _currentPosition != null) {
        try {
          await _locationRepository.enable(_toSample(_currentPosition!));
        } catch (_) {
          // Will retry on next GPS fix
        }
      }
    } catch (_) {
      // Offline — next fix will retry
    }
  }

  LocationSample _toSample(Position pos) {
    final platformName = kIsWeb
        ? 'Flutter Web'
        : Platform.isAndroid
            ? 'VahanSpot Flutter Android'
            : Platform.isIOS
                ? 'VahanSpot Flutter iOS'
                : 'VahanSpot Flutter';
    return LocationSample(
      latitude: pos.latitude,
      longitude: pos.longitude,
      accuracy: pos.accuracy,
      speed: pos.speed >= 0 ? pos.speed : null,
      bearing: pos.heading >= 0 ? pos.heading : null,
      altitude: pos.altitude,
      observedAt: pos.timestamp.toUtc().toIso8601String(),
      deviceInfo: platformName,
    );
  }

  @override
  void dispose() {
    _disposed = true;
    _mapPollTimer?.cancel();
    _heartbeatTimer?.cancel();
    unawaited(_positionSub?.cancel());
    super.dispose();
  }
}
