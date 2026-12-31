import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import '../../core/app_theme.dart';
import '../../core/formatters.dart';
import '../../data/models/admin_models.dart';
import '../view_models/admin_dashboard_view_model.dart';

class DevicesTab extends StatefulWidget {
  const DevicesTab({super.key, required this.dashboardViewModel});

  final AdminDashboardViewModel dashboardViewModel;

  @override
  State<DevicesTab> createState() => _DevicesTabState();
}

class _DevicesTabState extends State<DevicesTab> {
  bool _generating = false;
  PairingCode? _pairingCode;

  Future<void> _generateCode() async {
    setState(() => _generating = true);
    try {
      final code = await widget.dashboardViewModel.createPairingCode();
      if (mounted) setState(() => _pairingCode = code);
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(e.toString())),
        );
      }
    } finally {
      if (mounted) setState(() => _generating = false);
    }
  }

  Future<void> _revoke(DiagnosticDevice device) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: AppColors.card,
        title: const Text('Revoke device?'),
        content: Text('Disconnect "${device.name}" from diagnostics?'),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('Cancel'),
          ),
          ElevatedButton(
            style: ElevatedButton.styleFrom(
              backgroundColor: AppColors.red,
              minimumSize: const Size(96, 40),
            ),
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Revoke'),
          ),
        ],
      ),
    );
    if (confirmed != true) return;
    try {
      await widget.dashboardViewModel.revokeDevice(device.id);
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(e.toString())),
        );
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final vm = widget.dashboardViewModel;
    final devices = vm.devices;

    return RefreshIndicator(
      color: AppColors.emerald,
      onRefresh: () => vm.refreshAll(),
      child: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          ElevatedButton.icon(
            onPressed: _generating ? null : _generateCode,
            icon: _generating
                ? const SizedBox(
                    width: 18,
                    height: 18,
                    child: CircularProgressIndicator(
                        strokeWidth: 2, color: Colors.white),
                  )
                : const Icon(Icons.qr_code_2_rounded),
            label: const Text('Generate Diagnostic Pairing Code'),
          ),
          if (_pairingCode != null) ...[
            const SizedBox(height: 12),
            Container(
              padding: const EdgeInsets.all(16),
              decoration: BoxDecoration(
                color: AppColors.emerald.withValues(alpha: 0.14),
                borderRadius: BorderRadius.circular(14),
                border:
                    Border.all(color: AppColors.emerald.withValues(alpha: 0.5)),
              ),
              child: Row(
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const Text(
                          'ONE-TIME PAIRING CODE',
                          style: TextStyle(
                            fontSize: 10,
                            fontWeight: FontWeight.w800,
                            letterSpacing: 1,
                            color: AppColors.emeraldLight,
                          ),
                        ),
                        const SizedBox(height: 4),
                        Text(
                          _pairingCode!.code,
                          style: const TextStyle(
                            fontSize: 28,
                            fontWeight: FontWeight.w900,
                            letterSpacing: 4,
                            color: Colors.white,
                          ),
                        ),
                        Text(
                          'Expires: ${formatDateTimeShort(_pairingCode!.expiresAt)}',
                          style: const TextStyle(
                              fontSize: 11, color: AppColors.textMuted),
                        ),
                      ],
                    ),
                  ),
                  IconButton.filledTonal(
                    onPressed: () {
                      Clipboard.setData(
                          ClipboardData(text: _pairingCode!.code));
                      ScaffoldMessenger.of(context).showSnackBar(
                        const SnackBar(content: Text('Pairing code copied.')),
                      );
                    },
                    icon: const Icon(Icons.copy_rounded),
                  ),
                ],
              ),
            ),
          ],
          const SizedBox(height: 18),
          const Text(
            'PAIRED DEVICES',
            style: TextStyle(
              fontSize: 11,
              fontWeight: FontWeight.w800,
              letterSpacing: 1,
              color: AppColors.textMuted,
            ),
          ),
          const SizedBox(height: 8),
          if (devices.isEmpty)
            Container(
              padding: const EdgeInsets.all(24),
              decoration: BoxDecoration(
                color: AppColors.card,
                borderRadius: BorderRadius.circular(14),
                border: Border.all(color: AppColors.border),
              ),
              child: const Center(
                child: Text(
                  'No diagnostic devices paired yet.',
                  style: TextStyle(color: AppColors.textMuted),
                ),
              ),
            )
          else
            ...devices.map(
              (device) => Container(
                margin: const EdgeInsets.only(bottom: 10),
                padding: const EdgeInsets.all(14),
                decoration: BoxDecoration(
                  color: AppColors.card,
                  borderRadius: BorderRadius.circular(14),
                  border: Border.all(color: AppColors.border),
                ),
                child: Row(
                  children: [
                    Icon(
                      Icons.phone_android_rounded,
                      color: device.online
                          ? AppColors.emerald
                          : AppColors.textMuted,
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            device.name,
                            style: const TextStyle(
                              fontWeight: FontWeight.w700,
                              color: AppColors.textPrimary,
                            ),
                          ),
                          Text(
                            '${device.model ?? 'Android'} • Android ${device.androidVersion ?? '?'} • App ${device.appVersion ?? '?'}',
                            style: const TextStyle(
                              fontSize: 11.5,
                              color: AppColors.textMuted,
                            ),
                          ),
                          Text(
                            '${device.online ? 'Online' : 'Offline'} • Seen ${formatRelativeTime(device.lastSeenAt)}',
                            style: TextStyle(
                              fontSize: 11,
                              color: device.online
                                  ? AppColors.emeraldLight
                                  : AppColors.textMuted,
                            ),
                          ),
                        ],
                      ),
                    ),
                    IconButton(
                      onPressed: () => _revoke(device),
                      icon: const Icon(Icons.delete_outline_rounded,
                          color: Color(0xFFFCA5A5)),
                      tooltip: 'Revoke device',
                    ),
                  ],
                ),
              ),
            ),
        ],
      ),
    );
  }
}
