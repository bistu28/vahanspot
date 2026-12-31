import 'package:flutter/foundation.dart';
import '../../data/models/admin_models.dart';
import '../../data/repositories/auth_repository.dart';

enum AuthStatus { initializing, unauthenticated, authenticated }

class AuthViewModel extends ChangeNotifier {
  AuthViewModel({required this._authRepository});

  final AuthRepository _authRepository;

  AuthStatus _status = AuthStatus.initializing;
  AdminAccount? _account;
  String _baseUrl = '';
  bool _submitting = false;
  String? _error;

  AuthStatus get status => _status;
  AdminAccount? get account => _account;
  String get baseUrl => _baseUrl;
  bool get submitting => _submitting;
  String? get error => _error;

  Future<void> initialize() async {
    _status = AuthStatus.initializing;
    notifyListeners();

    _baseUrl = await _authRepository.getBaseUrl();
    final restored = await _authRepository.restoreSession();
    if (restored != null) {
      _account = restored;
      _status = AuthStatus.authenticated;
    } else {
      _account = null;
      _status = AuthStatus.unauthenticated;
    }
    notifyListeners();
  }

  Future<bool> login({
    required String email,
    required String password,
    String? baseUrl,
  }) async {
    _submitting = true;
    _error = null;
    notifyListeners();

    try {
      final account = await _authRepository.login(
        email: email,
        password: password,
        baseUrl: baseUrl,
      );
      if (baseUrl != null && baseUrl.trim().isNotEmpty) {
        _baseUrl = baseUrl.trim();
      }
      _account = account;
      _status = AuthStatus.authenticated;
      return true;
    } catch (e) {
      _error = e.toString();
      return false;
    } finally {
      _submitting = false;
      notifyListeners();
    }
  }

  Future<void> logout() async {
    await _authRepository.logout();
    _account = null;
    _status = AuthStatus.unauthenticated;
    _error = null;
    notifyListeners();
  }

  void handleUnauthorized() {
    if (_status == AuthStatus.unauthenticated) return;
    _account = null;
    _status = AuthStatus.unauthenticated;
    _error = 'Session expired. Please sign in again.';
    notifyListeners();
  }

  void clearError() {
    if (_error == null) return;
    _error = null;
    notifyListeners();
  }
}
