class AppConfig {
  const AppConfig._();

  static const String defaultBaseUrl = String.fromEnvironment(
    'API_BASE_URL',
    defaultValue: 'https://vahanspot.in',
  );

  static String apiBase(String baseUrl) {
    final trimmed = baseUrl.trim().replaceAll(RegExp(r'/+$'), '');
    return '$trimmed/api/v1';
  }

  static String webAdminUrl(String baseUrl) {
    final trimmed = baseUrl.trim().replaceAll(RegExp(r'/+$'), '');
    return '$trimmed/admin/live-drivers';
  }

  static const Duration pollInterval = Duration(seconds: 5);
  static const Duration requestTimeout = Duration(seconds: 15);
}
