import '../models/vahanspot_models.dart';
import '../services/api_service.dart';
import '../services/session_storage.dart';

class LocationRepository {
  LocationRepository({required this._api, required this._storage});

  final ApiService _api;
  final SessionStorage _storage;

  Future<List<LiveMarker>> fetchLiveLocations({
    double? west,
    double? east,
    double? south,
    double? north,
  }) async {
    String path = '/locations/live';
    if (west != null && east != null && south != null && north != null) {
      final query = Uri(queryParameters: {
        'west': west.toStringAsFixed(5),
        'east': east.toStringAsFixed(5),
        'south': south.toStringAsFixed(5),
        'north': north.toStringAsFixed(5),
      }).query;
      path = '$path?$query';
    }
    final json = await _api.requestJson('GET', path, requiresAuth: false);
    final list = (json['locations'] as List<dynamic>?) ?? const [];
    return list
        .whereType<Map<String, dynamic>>()
        .map(LiveMarker.fromJson)
        .toList();
  }

  Future<void> enable(LocationSample sample) async {
    await _api.requestJson('POST', '/location/enable', body: sample.toJson());
  }

  Future<void> update(LocationSample sample) async {
    await _api.requestJson('POST', '/location/update', body: sample.toJson());
  }

  Future<void> disable() async {
    await _api.requestJson('POST', '/location/disable', body: {});
  }

  Future<void> heartbeat() async {
    await _api.requestJson('POST', '/location/heartbeat', body: {});
  }

  Future<void> queueSample(LocationSample sample) =>
      _storage.enqueueSample(sample);

  Future<int> flushQueue() async {
    final queued = await _storage.getQueuedSamples();
    if (queued.isEmpty) return 0;

    int sent = 0;
    for (final sample in queued) {
      try {
        await update(sample);
        sent++;
      } on ApiException catch (e) {
        if (e.statusCode == 409) {
          await enable(sample);
          sent++;
        } else {
          rethrow;
        }
      }
    }
    await _storage.clearQueuedSamples();
    return sent;
  }

  Future<int> queuedCount() async => (await _storage.getQueuedSamples()).length;
}
