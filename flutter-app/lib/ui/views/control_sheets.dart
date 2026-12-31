import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import '../../core/app_theme.dart';
import '../../core/formatters.dart';
import '../../core/map_layers.dart';
import '../view_models/app_view_model.dart';

void showMapLayersSheet(BuildContext context, AppViewModel vm) {
  showModalBottomSheet<void>(
    context: context,
    backgroundColor: Colors.white,
    shape: const RoundedRectangleBorder(
      borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
    ),
    builder: (ctx) => ListenableBuilder(
      listenable: vm,
      builder: (_, _) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(18, 12, 18, 18),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text(
                'Map View',
                style: TextStyle(
                  fontSize: 18,
                  fontWeight: FontWeight.w800,
                  color: AppColors.primary,
                ),
              ),
              const SizedBox(height: 12),
              ...kMapLayers.map((layer) {
                final selected = vm.activeLayer == layer.id;
                return Padding(
                  padding: const EdgeInsets.only(bottom: 8),
                  child: ListTile(
                    onTap: () {
                      vm.setMapLayer(layer.id);
                      Navigator.pop(ctx);
                    },
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(12),
                      side: BorderSide(
                        color: selected
                            ? AppColors.primaryLight
                            : AppColors.border,
                        width: selected ? 1.5 : 1,
                      ),
                    ),
                    tileColor: selected
                        ? AppColors.emerald.withValues(alpha: 0.08)
                        : AppColors.surfaceMuted,
                    leading: Icon(
                      layer.id.name.contains('satellite') ||
                              layer.id == MapLayerId.googleHybrid
                          ? Icons.satellite_alt_rounded
                          : Icons.layers_rounded,
                      color:
                          selected ? AppColors.primaryLight : AppColors.textMuted,
                    ),
                    title: Text(
                      layer.name,
                      style: const TextStyle(
                        fontWeight: FontWeight.w700,
                        fontSize: 14,
                      ),
                    ),
                    subtitle: Text(
                      layer.description,
                      style: const TextStyle(fontSize: 12),
                    ),
                    trailing: selected
                        ? const Icon(Icons.check_circle,
                            color: AppColors.emerald)
                        : null,
                  ),
                );
              }),
            ],
          ),
        ),
      ),
    ),
  );
}

void showShareControlSheet(
  BuildContext context,
  AppViewModel vm,
  VoidCallback onRequestLogin,
) {
  showModalBottomSheet<void>(
    context: context,
    backgroundColor: Colors.white,
    shape: const RoundedRectangleBorder(
      borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
    ),
    builder: (ctx) => ListenableBuilder(
      listenable: vm,
      builder: (_, _) {
        final account = vm.account;
        final isUnapproved = account?.isUnapprovedDriver == true;
        final isRejected = account?.isRejectedDriver == true;
        final isLive = account?.sharingEnabled == true && !isUnapproved;

        return SafeArea(
          child: Padding(
            padding: const EdgeInsets.fromLTRB(20, 14, 20, 22),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                const Text(
                  'Location Sharing',
                  style: TextStyle(
                    fontSize: 19,
                    fontWeight: FontWeight.w800,
                    color: AppColors.primary,
                  ),
                ),
                const SizedBox(height: 12),
                Container(
                  padding: const EdgeInsets.all(14),
                  decoration: BoxDecoration(
                    color: isRejected
                        ? const Color(0xFFFEF2F2)
                        : isUnapproved
                            ? const Color(0xFFFFFBEB)
                            : isLive
                                ? const Color(0xFFECFDF5)
                                : AppColors.surfaceMuted,
                    borderRadius: BorderRadius.circular(12),
                    border: Border.all(
                      color: isRejected
                          ? const Color(0xFFFECACA)
                          : isUnapproved
                              ? const Color(0xFFFDE68A)
                              : isLive
                                  ? const Color(0xFFA7F3D0)
                                  : AppColors.border,
                    ),
                  ),
                  child: Row(
                    children: [
                      Container(
                        width: 10,
                        height: 10,
                        decoration: BoxDecoration(
                          shape: BoxShape.circle,
                          color: isRejected
                              ? AppColors.driverRed
                              : isUnapproved
                                  ? AppColors.amber
                                  : isLive
                                      ? AppColors.emerald
                                      : AppColors.textMuted,
                        ),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: Text(
                          isRejected
                              ? 'Approval rejected'
                              : isUnapproved
                                  ? 'Pending admin approval'
                                  : isLive
                                      ? 'Sharing live'
                                      : 'Location off',
                          style: const TextStyle(
                            fontWeight: FontWeight.w800,
                            fontSize: 14,
                            color: AppColors.textDark,
                          ),
                        ),
                      ),
                      if (account?.isDriver == true)
                        IconButton(
                          tooltip: 'Refresh approval status',
                          onPressed: () => vm.refreshAccount(),
                          icon: const Icon(Icons.refresh_rounded, size: 18),
                        ),
                    ],
                  ),
                ),
                const SizedBox(height: 10),
                Text(
                  isRejected
                      ? 'Your driver account was rejected by an admin.${account?.rejectionReason != null ? ' Reason: ${account!.rejectionReason}' : ''}'
                      : isUnapproved
                          ? 'An admin must review your Aadhaar KYC and approve your driver account before you can go live.'
                          : account != null
                              ? 'Turning LIVE on shares your current GPS coordinates on the public map. Turn sharing off anytime.'
                              : 'Sign in as a User or Driver to share your live GPS location.',
                  style: const TextStyle(
                    fontSize: 13,
                    color: AppColors.textMuted,
                    height: 1.4,
                  ),
                ),
                if (vm.statusMessage != null) ...[
                  const SizedBox(height: 10),
                  Text(
                    vm.statusMessage!,
                    style: const TextStyle(
                      fontSize: 12.5,
                      color: AppColors.driverRed,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                ],
                const SizedBox(height: 16),
                if (account == null)
                  ElevatedButton.icon(
                    onPressed: () {
                      Navigator.pop(ctx);
                      onRequestLogin();
                    },
                    icon: const Icon(Icons.login_rounded),
                    label: const Text('Sign in to Share Location'),
                  )
                else
                  ElevatedButton.icon(
                    onPressed: (vm.sharingBusy || isUnapproved)
                        ? null
                        : () async {
                            if (isLive) {
                              await vm.disableSharing();
                            } else {
                              final needsConsent =
                                  await vm.needsPrivacyConsent();
                              if (needsConsent && ctx.mounted) {
                                final accepted = await showDialog<bool>(
                                  context: ctx,
                                  builder: (dCtx) => AlertDialog(
                                    title: const Text(
                                        'Your location will be public.'),
                                    content: const Text(
                                      'Turning LIVE on shares your current GPS coordinates with map viewers worldwide. '
                                      'Your email, Aadhaar details, and location history are not shown.',
                                    ),
                                    actions: [
                                      TextButton(
                                        onPressed: () =>
                                            Navigator.pop(dCtx, false),
                                        child: const Text('Not now'),
                                      ),
                                      ElevatedButton(
                                        style: ElevatedButton.styleFrom(
                                          minimumSize: const Size(120, 42),
                                        ),
                                        onPressed: () =>
                                            Navigator.pop(dCtx, true),
                                        child: const Text('I understand'),
                                      ),
                                    ],
                                  ),
                                );
                                if (accepted == true) {
                                  await vm.acceptPrivacyAndEnableSharing();
                                }
                              } else {
                                await vm.enableSharing();
                              }
                            }
                          },
                    style: ElevatedButton.styleFrom(
                      backgroundColor:
                          isLive ? AppColors.driverRed : AppColors.emerald,
                    ),
                    icon: Icon(
                      isLive ? Icons.stop_rounded : Icons.share_location_rounded,
                    ),
                    label: Text(
                      isRejected
                          ? 'Not approved'
                          : isUnapproved
                              ? 'Pending approval'
                              : vm.sharingBusy
                                  ? 'Updating...'
                                  : isLive
                                      ? 'Turn sharing off'
                                      : 'Start sharing live',
                    ),
                  ),
              ],
            ),
          ),
        );
      },
    ),
  );
}

void showGpsTelemetrySheet(BuildContext context, AppViewModel vm) {
  showModalBottomSheet<void>(
    context: context,
    backgroundColor: Colors.white,
    shape: const RoundedRectangleBorder(
      borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
    ),
    builder: (ctx) => ListenableBuilder(
      listenable: vm,
      builder: (_, _) {
        final pos = vm.currentPosition;
        final hasFix = pos != null;
        return SafeArea(
          child: Padding(
            padding: const EdgeInsets.fromLTRB(20, 14, 20, 22),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Row(
                  children: [
                    Container(
                      width: 10,
                      height: 10,
                      decoration: BoxDecoration(
                        shape: BoxShape.circle,
                        color: vm.trackingActive
                            ? AppColors.emerald
                            : AppColors.textMuted,
                      ),
                    ),
                    const SizedBox(width: 8),
                    Text(
                      vm.trackingActive ? 'GPS Tracking Active' : 'GPS Standby',
                      style: const TextStyle(
                        fontSize: 18,
                        fontWeight: FontWeight.w800,
                        color: AppColors.primary,
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 14),
                GridView.count(
                  shrinkWrap: true,
                  physics: const NeverScrollableScrollPhysics(),
                  crossAxisCount: 2,
                  crossAxisSpacing: 10,
                  mainAxisSpacing: 10,
                  childAspectRatio: 2.2,
                  children: [
                    _MetricBox('Speed', '${vm.speedKmh.toStringAsFixed(1)} km/h'),
                    _MetricBox('Accuracy', formatAccuracy(pos?.accuracy)),
                    _MetricBox('Heading', formatCompassBearing(pos?.heading)),
                    _MetricBox(
                      'Altitude',
                      hasFix ? '${pos.altitude.round()} m' : '--',
                    ),
                  ],
                ),
                const SizedBox(height: 12),
                Container(
                  padding: const EdgeInsets.all(12),
                  decoration: BoxDecoration(
                    color: AppColors.surfaceMuted,
                    borderRadius: BorderRadius.circular(10),
                    border: Border.all(color: AppColors.border),
                  ),
                  child: Row(
                    children: [
                      Expanded(
                        child: Text(
                          hasFix
                              ? '${pos.latitude.toStringAsFixed(5)}, ${pos.longitude.toStringAsFixed(5)}'
                              : 'Waiting for GPS fix...',
                          style: const TextStyle(
                            fontWeight: FontWeight.w700,
                            fontSize: 13,
                          ),
                        ),
                      ),
                      if (hasFix)
                        IconButton(
                          tooltip: 'Copy coordinates',
                          onPressed: () {
                            Clipboard.setData(ClipboardData(
                              text:
                                  '${pos.latitude.toStringAsFixed(6)}, ${pos.longitude.toStringAsFixed(6)}',
                            ));
                            ScaffoldMessenger.of(ctx).showSnackBar(
                              const SnackBar(
                                  content: Text('Coordinates copied.')),
                            );
                          },
                          icon: const Icon(Icons.copy_rounded, size: 18),
                        ),
                    ],
                  ),
                ),
                if (vm.queuedCount > 0) ...[
                  const SizedBox(height: 8),
                  Text(
                    '${vm.queuedCount} offline GPS update(s) queued to sync.',
                    style: const TextStyle(
                      fontSize: 12,
                      color: AppColors.accent,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                ],
              ],
            ),
          ),
        );
      },
    ),
  );
}

class _MetricBox extends StatelessWidget {
  const _MetricBox(this.label, this.value);

  final String label;
  final String value;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(10),
      decoration: BoxDecoration(
        color: AppColors.surfaceMuted,
        borderRadius: BorderRadius.circular(10),
        border: Border.all(color: AppColors.border),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          Text(
            label,
            style: const TextStyle(fontSize: 11, color: AppColors.textMuted),
          ),
          Text(
            value,
            style: const TextStyle(
              fontSize: 15,
              fontWeight: FontWeight.w800,
              color: AppColors.primary,
            ),
          ),
        ],
      ),
    );
  }
}

void showAccountSheet(
  BuildContext context,
  AppViewModel vm,
  void Function(String role) onOpenAuth,
) {
  showModalBottomSheet<void>(
    context: context,
    backgroundColor: Colors.white,
    shape: const RoundedRectangleBorder(
      borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
    ),
    builder: (ctx) => ListenableBuilder(
      listenable: vm,
      builder: (_, _) {
        final account = vm.account;
        return SafeArea(
          child: Padding(
            padding: const EdgeInsets.fromLTRB(20, 14, 20, 22),
            child: account == null
                ? Column(
                    mainAxisSize: MainAxisSize.min,
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      const Text(
                        'Sign in to VahanSpot',
                        style: TextStyle(
                          fontSize: 19,
                          fontWeight: FontWeight.w800,
                          color: AppColors.primary,
                        ),
                      ),
                      const SizedBox(height: 14),
                      ElevatedButton.icon(
                        onPressed: () {
                          Navigator.pop(ctx);
                          onOpenAuth('user');
                        },
                        icon: const Icon(Icons.person_outline),
                        label: const Text('User Login / Register'),
                      ),
                      const SizedBox(height: 10),
                      OutlinedButton.icon(
                        onPressed: () {
                          Navigator.pop(ctx);
                          onOpenAuth('driver');
                        },
                        style: OutlinedButton.styleFrom(
                          minimumSize: const Size.fromHeight(48),
                          foregroundColor: AppColors.primary,
                          side: const BorderSide(color: AppColors.border),
                        ),
                        icon: const Icon(Icons.local_shipping_outlined),
                        label: const Text('Driver Login / Register (KYC)'),
                      ),
                    ],
                  )
                : Column(
                    mainAxisSize: MainAxisSize.min,
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Text(
                        account.name,
                        style: const TextStyle(
                          fontSize: 20,
                          fontWeight: FontWeight.w800,
                          color: AppColors.primary,
                        ),
                      ),
                      Text(
                        '${account.email} • ${account.role.toUpperCase()}',
                        style: const TextStyle(
                          fontSize: 12.5,
                          color: AppColors.textMuted,
                        ),
                      ),
                      if (account.isDriver) ...[
                        const SizedBox(height: 12),
                        Container(
                          padding: const EdgeInsets.all(12),
                          decoration: BoxDecoration(
                            color: AppColors.surfaceMuted,
                            borderRadius: BorderRadius.circular(10),
                            border: Border.all(color: AppColors.border),
                          ),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              if (account.vehicleName != null ||
                                  account.vehicleRegNumber != null)
                                Text(
                                  '${account.vehicleName ?? 'Vehicle'} • ${account.vehicleRegNumber ?? ''}',
                                  style: const TextStyle(
                                      fontWeight: FontWeight.w700),
                                ),
                              const SizedBox(height: 4),
                              Text(
                                'Aadhaar KYC: ${account.aadhaarMasked ?? 'Not submitted'}'
                                '${account.hasAadhaarDocument ? ' (Document uploaded)' : ''}',
                                style: const TextStyle(fontSize: 12.5),
                              ),
                              const SizedBox(height: 4),
                              Text(
                                'Approval: ${(account.driverApprovalStatus ?? 'pending').toUpperCase()}',
                                style: TextStyle(
                                  fontSize: 12.5,
                                  fontWeight: FontWeight.w700,
                                  color: account.isApprovedDriver
                                      ? AppColors.emerald
                                      : account.isRejectedDriver
                                          ? AppColors.driverRed
                                          : AppColors.amber,
                                ),
                              ),
                            ],
                          ),
                        ),
                      ],
                      const SizedBox(height: 14),
                      ElevatedButton.icon(
                        style: ElevatedButton.styleFrom(
                          backgroundColor: AppColors.driverRed,
                        ),
                        onPressed: () async {
                          Navigator.pop(ctx);
                          await vm.logout();
                        },
                        icon: const Icon(Icons.logout_rounded),
                        label: const Text('Sign out'),
                      ),
                    ],
                  ),
          ),
        );
      },
    ),
  );
}
