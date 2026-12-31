import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:latlong2/latlong.dart';
import '../../core/app_theme.dart';
import '../../core/formatters.dart';
import '../../data/models/admin_models.dart';
import '../view_models/admin_dashboard_view_model.dart';

class LiveMapTab extends StatefulWidget {
  const LiveMapTab({super.key, required this.dashboardViewModel});

  final AdminDashboardViewModel dashboardViewModel;

  @override
  State<LiveMapTab> createState() => _LiveMapTabState();
}

class _LiveMapTabState extends State<LiveMapTab> {
  final _mapController = MapController();
  bool _showDrivers = true;
  bool _showUsers = true;
  bool _autoFitted = false;

  static const _defaultCenter = LatLng(26.1445, 91.7362);

  void _fitAll(List<LatLng> points) {
    if (points.isEmpty) return;
    if (points.length == 1) {
      _mapController.move(points.first, 15);
      return;
    }
    final bounds = LatLngBounds.fromPoints(points);
    _mapController.fitCamera(
      CameraFit.bounds(
        bounds: bounds,
        padding: const EdgeInsets.all(48),
        maxZoom: 16,
      ),
    );
  }

  void _showDriverPopup(DriverRecord d) {
    showModalBottomSheet<void>(
      context: context,
      backgroundColor: AppColors.card,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(18)),
      ),
      builder: (_) => Padding(
        padding: const EdgeInsets.all(18),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              d.name,
              style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w800),
            ),
            const SizedBox(height: 2),
            Text(
              '${d.vehicleName} • ${d.vehicleRegNumber}',
              style: const TextStyle(
                  color: AppColors.sky, fontWeight: FontWeight.w600),
            ),
            const SizedBox(height: 10),
            Text(
              'Approval: ${d.driverApprovalStatus.toUpperCase()}  •  '
              'Speed: ${d.speed.toStringAsFixed(1)} km/h  •  '
              'Seen: ${formatRelativeTime(d.heartbeatAt)}',
              style: const TextStyle(fontSize: 12, color: AppColors.textMuted),
            ),
            const SizedBox(height: 6),
            Text(
              formatCoords(d.latitude, d.longitude),
              style: const TextStyle(fontSize: 12, color: AppColors.emeraldLight),
            ),
          ],
        ),
      ),
    );
  }

  void _showUserPopup(UserRecord u) {
    showModalBottomSheet<void>(
      context: context,
      backgroundColor: AppColors.card,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(18)),
      ),
      builder: (_) => Padding(
        padding: const EdgeInsets.all(18),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              u.name,
              style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w800),
            ),
            const SizedBox(height: 4),
            Text(
              '${u.activityStatus}  •  Seen: ${formatRelativeTime(u.heartbeatAt)}',
              style: const TextStyle(fontSize: 12, color: AppColors.textMuted),
            ),
            const SizedBox(height: 6),
            Text(
              formatCoords(u.latitude, u.longitude),
              style: const TextStyle(fontSize: 12, color: AppColors.sky),
            ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final vm = widget.dashboardViewModel;
    final markers = <Marker>[];
    final points = <LatLng>[];

    if (_showDrivers) {
      for (final d in vm.drivers) {
        if (d.latitude == null || d.longitude == null) continue;
        final pos = LatLng(d.latitude!, d.longitude!);
        points.add(pos);
        final color = !d.isOnline
            ? AppColors.textMuted
            : d.driverStatus == 'busy'
                ? AppColors.amber
                : AppColors.emerald;
        markers.add(
          Marker(
            point: pos,
            width: 40,
            height: 40,
            child: GestureDetector(
              onTap: () => _showDriverPopup(d),
              child: Container(
                decoration: BoxDecoration(
                  color: color,
                  shape: BoxShape.circle,
                  border: Border.all(color: Colors.white, width: 2.5),
                  boxShadow: const [
                    BoxShadow(
                      color: Colors.black45,
                      blurRadius: 6,
                      offset: Offset(0, 2),
                    ),
                  ],
                ),
                child: const Icon(Icons.local_shipping_rounded,
                    color: Colors.white, size: 18),
              ),
            ),
          ),
        );
      }
    }

    if (_showUsers) {
      for (final u in vm.users) {
        if (u.latitude == null || u.longitude == null) continue;
        final pos = LatLng(u.latitude!, u.longitude!);
        points.add(pos);
        markers.add(
          Marker(
            point: pos,
            width: 34,
            height: 34,
            child: GestureDetector(
              onTap: () => _showUserPopup(u),
              child: Container(
                decoration: BoxDecoration(
                  color: u.isOnline ? AppColors.sky : AppColors.textMuted,
                  shape: BoxShape.circle,
                  border: Border.all(color: Colors.white, width: 2),
                  boxShadow: const [
                    BoxShadow(
                      color: Colors.black38,
                      blurRadius: 5,
                      offset: Offset(0, 2),
                    ),
                  ],
                ),
                child: const Icon(Icons.person_rounded,
                    color: Colors.white, size: 16),
              ),
            ),
          ),
        );
      }
    }

    if (!_autoFitted && points.isNotEmpty) {
      _autoFitted = true;
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) _fitAll(points);
      });
    }

    return Stack(
      children: [
        FlutterMap(
          mapController: _mapController,
          options: const MapOptions(
            initialCenter: _defaultCenter,
            initialZoom: 12,
            minZoom: 3,
            maxZoom: 19,
          ),
          children: [
            TileLayer(
              urlTemplate: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
              userAgentPackageName: 'cloud.gearrent.vahanspot.vahanspot_admin',
            ),
            MarkerLayer(markers: markers),
          ],
        ),
        Positioned(
          top: 12,
          left: 12,
          right: 12,
          child: Row(
            children: [
              FilterChip(
                label: const Text('Drivers'),
                selected: _showDrivers,
                onSelected: (v) => setState(() => _showDrivers = v),
                backgroundColor: AppColors.surface.withValues(alpha: 0.92),
                selectedColor: AppColors.emerald.withValues(alpha: 0.85),
                labelStyle: const TextStyle(
                  color: Colors.white,
                  fontSize: 12,
                  fontWeight: FontWeight.w700,
                ),
              ),
              const SizedBox(width: 8),
              FilterChip(
                label: const Text('Users'),
                selected: _showUsers,
                onSelected: (v) => setState(() => _showUsers = v),
                backgroundColor: AppColors.surface.withValues(alpha: 0.92),
                selectedColor: AppColors.sky.withValues(alpha: 0.85),
                labelStyle: const TextStyle(
                  color: Colors.white,
                  fontSize: 12,
                  fontWeight: FontWeight.w700,
                ),
              ),
              const Spacer(),
              Container(
                padding:
                    const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                decoration: BoxDecoration(
                  color: AppColors.surface.withValues(alpha: 0.92),
                  borderRadius: BorderRadius.circular(999),
                  border: Border.all(color: AppColors.border),
                ),
                child: Text(
                  '${markers.length} pins',
                  style: const TextStyle(
                    fontSize: 11,
                    fontWeight: FontWeight.w700,
                    color: AppColors.emeraldLight,
                  ),
                ),
              ),
            ],
          ),
        ),
        Positioned(
          right: 14,
          bottom: 16,
          child: FloatingActionButton.small(
            heroTag: 'fit-all-map',
            backgroundColor: AppColors.card,
            foregroundColor: AppColors.emeraldLight,
            onPressed: () => _fitAll(points),
            tooltip: 'Fit all markers',
            child: const Icon(Icons.my_location_rounded),
          ),
        ),
      ],
    );
  }
}
