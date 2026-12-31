String formatRelativeTime(String? iso) {
  if (iso == null || iso.isEmpty) return 'Recently';
  final parsed = DateTime.tryParse(iso)?.toLocal();
  if (parsed == null) return 'Recently';
  final diff = DateTime.now().difference(parsed);
  if (diff.inSeconds < 6) return 'Just now';
  if (diff.inSeconds < 60) return '${diff.inSeconds}s ago';
  if (diff.inMinutes < 60) return '${diff.inMinutes}m ago';
  if (diff.inHours < 24) return '${diff.inHours}h ago';
  return '${diff.inDays}d ago';
}

String formatCompassBearing(double? heading) {
  if (heading == null || heading.isNaN || heading < 0) return '--';
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  final idx = ((heading % 360) / 45).round() % 8;
  return '${heading.round()}° ${dirs[idx]}';
}

String formatAccuracy(double? meters) {
  if (meters == null || meters.isNaN || meters < 0) return '--';
  return '±${meters.round()} m';
}

String normalizeAadhaar(String input) =>
    input.replaceAll(RegExp(r'[\s-]+'), '').trim();
