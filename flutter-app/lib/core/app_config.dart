class AppConfig {
  const AppConfig._();

  static const String baseUrl = String.fromEnvironment(
    'API_BASE_URL',
    defaultValue: 'https://vahanspot.in',
  );

  static String apiBase([String? override]) {
    final root = (override ?? baseUrl).trim().replaceAll(RegExp(r'/+$'), '');
    return '$root/api/v1';
  }

  static const Duration mapPollInterval = Duration(seconds: 3);
  static const Duration heartbeatInterval = Duration(seconds: 60);
  static const Duration requestTimeout = Duration(seconds: 15);
  static const Duration minUploadInterval = Duration(seconds: 3);
  static const double maxAcceptableAccuracyMeters = 100.0;
}
