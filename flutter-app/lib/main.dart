import 'package:flutter/material.dart';
import 'core/app_theme.dart';
import 'data/repositories/auth_repository.dart';
import 'data/repositories/location_repository.dart';
import 'data/services/api_service.dart';
import 'data/services/session_storage.dart';
import 'ui/view_models/app_view_model.dart';
import 'ui/views/home_screen.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  final storage = SessionStorage();
  final apiService = ApiService(storage: storage);
  final authRepo = AuthRepository(api: apiService, storage: storage);
  final locationRepo = LocationRepository(api: apiService, storage: storage);
  final viewModel = AppViewModel(
    authRepository: authRepo,
    locationRepository: locationRepo,
    storage: storage,
  );

  runApp(VahanSpotApp(viewModel: viewModel));
}

class VahanSpotApp extends StatefulWidget {
  const VahanSpotApp({super.key, required this.viewModel});

  final AppViewModel viewModel;

  @override
  State<VahanSpotApp> createState() => _VahanSpotAppState();
}

class _VahanSpotAppState extends State<VahanSpotApp> {
  @override
  void initState() {
    super.initState();
    widget.viewModel.initialize();
  }

  @override
  void dispose() {
    widget.viewModel.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'VahanSpot',
      debugShowCheckedModeBanner: false,
      theme: buildVahanSpotTheme(),
      home: ListenableBuilder(
        listenable: widget.viewModel,
        builder: (context, _) {
          if (widget.viewModel.initializing) {
            return const Scaffold(
              backgroundColor: AppColors.primary,
              body: Center(
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    CircularProgressIndicator(color: AppColors.emerald),
                    SizedBox(height: 14),
                    Text(
                      'Loading VahanSpot...',
                      style: TextStyle(
                        color: Colors.white,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ],
                ),
              ),
            );
          }
          return HomeScreen(viewModel: widget.viewModel);
        },
      ),
    );
  }
}
