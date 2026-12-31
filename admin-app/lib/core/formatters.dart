String formatRelativeTime(String? iso) {
  if (iso == null || iso.isEmpty) return 'Never';
  final parsed = DateTime.tryParse(iso);
  if (parsed == null) return iso;
  final diff = DateTime.now().difference(parsed.toLocal());
  if (diff.inSeconds < 5) return 'Just now';
  if (diff.inSeconds < 60) return '${diff.inSeconds}s ago';
  if (diff.inMinutes < 60) return '${diff.inMinutes}m ago';
  if (diff.inHours < 24) return '${diff.inHours}h ago';
  return '${diff.inDays}d ago';
}

String formatCoords(double? lat, double? lng) {
  if (lat == null || lng == null) return 'No GPS fix';
  return '${lat.toStringAsFixed(5)}, ${lng.toStringAsFixed(5)}';
}

String formatDateTimeShort(String? iso) {
  if (iso == null || iso.isEmpty) return 'Never';
  final parsed = DateTime.tryParse(iso)?.toLocal();
  if (parsed == null) return iso;
  String two(int n) => n.toString().padLeft(2, '0');
  return '${parsed.year}-${two(parsed.month)}-${two(parsed.day)} '
      '${two(parsed.hour)}:${two(parsed.minute)}:${two(parsed.second)}';
}
