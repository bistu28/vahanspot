import 'package:flutter/material.dart';
import 'core/app_theme.dart';
import 'data/repositories/admin_repository.dart';
import 'data/repositories/auth_repository.dart';
import 'data/services/admin_api_service.dart';
import 'data/services/session_storage.dart';
import 'ui/view_models/admin_dashboard_view_model.dart';
import 'ui/view_models/auth_view_model.dart';
import 'ui/views/admin_shell.dart';
import 'ui/views/login_screen.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  final storage = SessionStorage();
  final apiService = AdminApiService(storage: storage);
  final authRepository = AuthRepository(api: apiService, storage: storage);
  final adminRepository = AdminRepository(api: apiService);

  final authViewModel = AuthViewModel(authRepository: authRepository);
  final dashboardViewModel = AdminDashboardViewModel(
    adminRepository: adminRepository,
    onUnauthorized: authViewModel.handleUnauthorized,
  );

  runApp(
    VahanSpotAdminApp(
      authViewModel: authViewModel,
      dashboardViewModel: dashboardViewModel,
    ),
  );
}

class VahanSpotAdminApp extends StatefulWidget {
  const VahanSpotAdminApp({
    super.key,
    required this.authViewModel,
    required this.dashboardViewModel,
  });

  final AuthViewModel authViewModel;
  final AdminDashboardViewModel dashboardViewModel;

  @override
  State<VahanSpotAdminApp> createState() => _VahanSpotAdminAppState();
}

class _VahanSpotAdminAppState extends State<VahanSpotAdminApp> {
  @override
  void initState() {
    super.initState();
    widget.authViewModel.initialize();
  }

  @override
  void dispose() {
    widget.dashboardViewModel.dispose();
    widget.authViewModel.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'VahanSpot Admin',
      debugShowCheckedModeBanner: false,
      theme: buildAdminTheme(),
      home: ListenableBuilder(
        listenable: widget.authViewModel,
        builder: (context, _) {
          switch (widget.authViewModel.status) {
            case AuthStatus.initializing:
              return const Scaffold(
                body: Center(
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      CircularProgressIndicator(color: AppColors.emerald),
                      SizedBox(height: 14),
                      Text(
                        'Opening VahanSpot Admin...',
                        style: TextStyle(
                          color: AppColors.textMuted,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                    ],
                  ),
                ),
              );
            case AuthStatus.unauthenticated:
              return LoginScreen(authViewModel: widget.authViewModel);
            case AuthStatus.authenticated:
              return AdminShell(
                authViewModel: widget.authViewModel,
                dashboardViewModel: widget.dashboardViewModel,
              );
          }
        },
      ),
    );
  }
}
