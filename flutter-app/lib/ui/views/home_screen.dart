import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:latlong2/latlong.dart';
import '../../core/app_theme.dart';
import '../../core/formatters.dart';
import '../../core/map_layers.dart';
import '../../data/models/vahanspot_models.dart';
import '../view_models/app_view_model.dart';
import 'auth_sheet.dart';
import 'control_sheets.dart';

class HomeScreen extends StatefulWidget {
  const HomeScreen({super.key, required this.viewModel});

  final AppViewModel viewModel;

  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> {
  final _mapController = MapController();
  bool _autoCentered = false;
  static const _defaultCenter = LatLng(24.8333, 92.7789);

  void _openAuth(String role) {
    showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (_) => AuthSheet(
        viewModel: widget.viewModel,
        initialRole: role,
      ),
    );
  }

  Future<void> _locateMe() async {
    final pos = await widget.viewModel.locateOnce();
    if (pos != null && mounted) {
      _mapController.move(LatLng(pos.latitude, pos.longitude), 15.5);
    }
  }

  void _showMarkerPopup(LiveMarker marker) {
    showModalBottomSheet<void>(
      context: context,
      backgroundColor: Colors.white,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(18)),
      ),
      builder: (_) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(20),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Container(
                    padding:
                        const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                    decoration: BoxDecoration(
                      color: marker.isDriver
                          ? const Color(0xFFFEF2F2)
                          : const Color(0xFFF0FDFA),
                      borderRadius: BorderRadius.circular(6),
                      border: Border.all(
                        color: marker.isDriver
                            ? const Color(0xFFFECACA)
                            : const Color(0xFF99F6E4),
                      ),
                    ),
                    child: Text(
                      marker.isDriver ? 'Vehicle' : 'User',
                      style: TextStyle(
                        fontSize: 11,
                        fontWeight: FontWeight.w700,
                        color: marker.isDriver
                            ? AppColors.driverRed
                            : AppColors.userTeal,
                      ),
                    ),
                  ),
                  const Spacer(),
                  const Icon(Icons.circle, size: 8, color: AppColors.emerald),
                  const SizedBox(width: 5),
                  Text(
                    'Live • ${formatRelativeTime(marker.observedAt)}',
                    style: const TextStyle(
                      fontSize: 12,
                      color: AppColors.emerald,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 10),
              Text(
                marker.isDriver
                    ? marker.vehicleDisplayName
                    : (marker.name ?? 'User'),
                style: const TextStyle(
                  fontSize: 20,
                  fontWeight: FontWeight.w800,
                  color: AppColors.textDark,
                ),
              ),
              if (marker.isDriver) ...[
                const SizedBox(height: 10),
                if (marker.vehicleRegNumber != null &&
                    marker.vehicleRegNumber!.trim().isNotEmpty)
                  Container(
                    padding:
                        const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                    decoration: BoxDecoration(
                      color: AppColors.plateBg,
                      borderRadius: BorderRadius.circular(5),
                      border: Border.all(color: AppColors.plateBorder),
                    ),
                    child: Text(
                      marker.vehicleRegNumber!.toUpperCase(),
                      style: const TextStyle(
                        fontFamily: 'monospace',
                        fontWeight: FontWeight.w800,
                        fontSize: 13,
                        letterSpacing: 1,
                        color: AppColors.textDark,
                      ),
                    ),
                  ),
                const SizedBox(height: 8),
                if (marker.vehicleType != null)
                  Text(
                    'Type: ${marker.vehicleType}',
                    style: const TextStyle(
                      fontSize: 13,
                      color: AppColors.textMuted,
                    ),
                  ),
                if (marker.name != null)
                  Text(
                    'Driver: ${marker.name}',
                    style: const TextStyle(
                      fontSize: 13,
                      fontWeight: FontWeight.w600,
                      color: AppColors.textDark,
                    ),
                  ),
              ],
            ],
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: widget.viewModel,
      builder: (context, _) {
        final vm = widget.viewModel;
        final layer = findMapLayer(vm.activeLayer);
        final markers = <Marker>[];

        for (final m in vm.markers) {
          final isDriver = m.isDriver;
          markers.add(
            Marker(
              point: LatLng(m.latitude, m.longitude),
              width: 40,
              height: 40,
              child: GestureDetector(
                onTap: () => _showMarkerPopup(m),
                child: Container(
                  decoration: BoxDecoration(
                    color: isDriver ? AppColors.driverRed : AppColors.userTeal,
                    shape: BoxShape.circle,
                    border: Border.all(color: Colors.white, width: 2.5),
                    boxShadow: const [
                      BoxShadow(
                        color: Colors.black38,
                        blurRadius: 6,
                        offset: Offset(0, 2),
                      ),
                    ],
                  ),
                  child: Icon(
                    isDriver
                        ? Icons.local_shipping_rounded
                        : Icons.person_rounded,
                    color: Colors.white,
                    size: 19,
                  ),
                ),
              ),
            ),
          );
        }

        if (vm.currentPosition != null) {
          final myPos =
              LatLng(vm.currentPosition!.latitude, vm.currentPosition!.longitude);
          markers.add(
            Marker(
              point: myPos,
              width: 22,
              height: 22,
              child: Container(
                decoration: BoxDecoration(
                  color: const Color(0xFF2563EB),
                  shape: BoxShape.circle,
                  border: Border.all(color: Colors.white, width: 3),
                  boxShadow: const [
                    BoxShadow(
                      color: Color(0x552563EB),
                      blurRadius: 8,
                      spreadRadius: 3,
                    ),
                  ],
                ),
              ),
            ),
          );
        }

        if (!_autoCentered && vm.markers.isNotEmpty) {
          _autoCentered = true;
          WidgetsBinding.instance.addPostFrameCallback((_) {
            if (!mounted) return;
            final pts =
                vm.markers.map((m) => LatLng(m.latitude, m.longitude)).toList();
            if (pts.length == 1) {
              _mapController.move(pts.first, 14);
            } else {
              _mapController.fitCamera(
                CameraFit.bounds(
                  bounds: LatLngBounds.fromPoints(pts),
                  padding: const EdgeInsets.all(64),
                  maxZoom: 15,
                ),
              );
            }
          });
        }

        final isLive = vm.account?.sharingEnabled == true &&
            vm.account?.isUnapprovedDriver != true;

        return Scaffold(
          body: Stack(
            children: [
              FlutterMap(
                mapController: _mapController,
                options: MapOptions(
                  initialCenter: _defaultCenter,
                  initialZoom: 12,
                  minZoom: 3,
                  maxZoom: layer.maxZoom,
                ),
                children: [
                  for (final url in layer.tileUrls)
                    TileLayer(
                      urlTemplate: url,
                      subdomains: layer.subdomains,
                      maxZoom: layer.maxZoom,
                      userAgentPackageName: 'cloud.gearrent.vahanspot',
                    ),
                  MarkerLayer(markers: markers),
                ],
              ),
              SafeArea(
                child: Padding(
                  padding: const EdgeInsets.fromLTRB(14, 12, 14, 0),
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Row(
                        children: [
                          Container(
                            padding: const EdgeInsets.symmetric(
                                horizontal: 12, vertical: 8),
                            decoration: BoxDecoration(
                              color: Colors.white.withValues(alpha: 0.95),
                              borderRadius: BorderRadius.circular(12),
                              boxShadow: const [
                                BoxShadow(
                                  color: Colors.black12,
                                  blurRadius: 10,
                                  offset: Offset(0, 3),
                                ),
                              ],
                            ),
                            child: const Row(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                Icon(Icons.explore_rounded,
                                    color: AppColors.primary, size: 20),
                                SizedBox(width: 8),
                                Text(
                                  'VAHAN',
                                  style: TextStyle(
                                    fontWeight: FontWeight.w900,
                                    letterSpacing: 0.8,
                                    color: AppColors.primary,
                                    fontSize: 13.5,
                                  ),
                                ),
                                Text(
                                  'SPOT',
                                  style: TextStyle(
                                    fontWeight: FontWeight.w900,
                                    letterSpacing: 0.8,
                                    color: AppColors.accent,
                                    fontSize: 13.5,
                                  ),
                                ),
                              ],
                            ),
                          ),
                          const Spacer(),
                          Container(
                            padding: const EdgeInsets.symmetric(
                                horizontal: 10, vertical: 7),
                            decoration: BoxDecoration(
                              color: Colors.white.withValues(alpha: 0.95),
                              borderRadius: BorderRadius.circular(999),
                              boxShadow: const [
                                BoxShadow(
                                  color: Colors.black12,
                                  blurRadius: 8,
                                ),
                              ],
                            ),
                            child: Row(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                Icon(
                                  Icons.circle,
                                  size: 8,
                                  color: isLive
                                      ? AppColors.emerald
                                      : AppColors.textMuted,
                                ),
                                const SizedBox(width: 6),
                                Text(
                                  '${vm.markers.length} live',
                                  style: const TextStyle(
                                    fontSize: 12,
                                    fontWeight: FontWeight.w700,
                                    color: AppColors.primary,
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ],
                      ),
                      if (vm.statusMessage != null) ...[
                        const SizedBox(height: 8),
                        Container(
                          width: double.infinity,
                          padding: const EdgeInsets.symmetric(
                              horizontal: 12, vertical: 9),
                          decoration: BoxDecoration(
                            color: AppColors.primary.withValues(alpha: 0.95),
                            borderRadius: BorderRadius.circular(10),
                          ),
                          child: Row(
                            children: [
                              Expanded(
                                child: Text(
                                  vm.statusMessage!,
                                  style: const TextStyle(
                                    color: Colors.white,
                                    fontSize: 12,
                                    fontWeight: FontWeight.w500,
                                  ),
                                ),
                              ),
                              IconButton(
                                padding: EdgeInsets.zero,
                                constraints: const BoxConstraints(),
                                icon: const Icon(Icons.close,
                                    color: Colors.white70, size: 16),
                                onPressed: vm.clearStatusMessage,
                              ),
                            ],
                          ),
                        ),
                      ],
                    ],
                  ),
                ),
              ),
              Positioned(
                right: 14,
                bottom: 18,
                child: Column(
                  children: [
                    _MapActionButton(
                      icon: Icons.add,
                      tooltip: 'Zoom in',
                      onTap: () => _mapController.move(
                        _mapController.camera.center,
                        _mapController.camera.zoom + 1,
                      ),
                    ),
                    const SizedBox(height: 8),
                    _MapActionButton(
                      icon: Icons.remove,
                      tooltip: 'Zoom out',
                      onTap: () => _mapController.move(
                        _mapController.camera.center,
                        _mapController.camera.zoom - 1,
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
          bottomNavigationBar: SafeArea(
            child: Container(
              height: 66,
              decoration: const BoxDecoration(
                color: Colors.white,
                border: Border(top: BorderSide(color: AppColors.border)),
              ),
              child: Row(
                mainAxisAlignment: MainAxisAlignment.spaceAround,
                children: [
                  _NavItem(
                    icon: Icons.layers_rounded,
                    label: 'Map',
                    onTap: () => showMapLayersSheet(context, vm),
                  ),
                  _NavItem(
                    icon: Icons.my_location_rounded,
                    label: 'Locate',
                    onTap: () => _locateMe(),
                  ),
                  _NavItem(
                    icon: Icons.share_location_rounded,
                    label: isLive ? 'LIVE' : 'Share',
                    dotColor: isLive
                        ? AppColors.emerald
                        : (vm.account?.isUnapprovedDriver == true
                            ? AppColors.amber
                            : null),
                    onTap: () => showShareControlSheet(
                      context,
                      vm,
                      () => _openAuth('user'),
                    ),
                  ),
                  _NavItem(
                    icon: Icons.speed_rounded,
                    label: 'GPS',
                    dotColor: vm.trackingActive ? AppColors.emerald : null,
                    onTap: () => showGpsTelemetrySheet(context, vm),
                  ),
                  _NavItem(
                    icon: vm.account == null
                        ? Icons.login_rounded
                        : Icons.person_rounded,
                    label: vm.account == null ? 'Sign in' : 'Account',
                    onTap: () => showAccountSheet(context, vm, _openAuth),
                  ),
                ],
              ),
            ),
          ),
        );
      },
    );
  }
}

class _MapActionButton extends StatelessWidget {
  const _MapActionButton({
    required this.icon,
    required this.tooltip,
    required this.onTap,
  });

  final IconData icon;
  final String tooltip;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Material(
      color: Colors.white.withValues(alpha: 0.95),
      elevation: 3,
      borderRadius: BorderRadius.circular(10),
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(10),
        child: SizedBox(
          width: 40,
          height: 40,
          child: Tooltip(
            message: tooltip,
            child: Icon(icon, color: AppColors.primary, size: 22),
          ),
        ),
      ),
    );
  }
}

class _NavItem extends StatelessWidget {
  const _NavItem({
    required this.icon,
    required this.label,
    required this.onTap,
    this.dotColor,
  });

  final IconData icon;
  final String label;
  final VoidCallback onTap;
  final Color? dotColor;

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(10),
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Stack(
              clipBehavior: Clip.none,
              children: [
                Icon(icon, color: AppColors.primary, size: 22),
                if (dotColor != null)
                  Positioned(
                    right: -3,
                    top: -2,
                    child: Container(
                      width: 8,
                      height: 8,
                      decoration: BoxDecoration(
                        color: dotColor,
                        shape: BoxShape.circle,
                        border: Border.all(color: Colors.white, width: 1.2),
                      ),
                    ),
                  ),
              ],
            ),
            const SizedBox(height: 3),
            Text(
              label,
              style: const TextStyle(
                fontSize: 11,
                fontWeight: FontWeight.w700,
                color: AppColors.primary,
              ),
            ),
          ],
        ),
      ),
    );
  }
}
