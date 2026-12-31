import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';
import '../../core/app_config.dart';
import '../../core/app_theme.dart';
import '../../core/formatters.dart';
import '../view_models/admin_dashboard_view_model.dart';
import '../view_models/auth_view_model.dart';

class OverviewTab extends StatelessWidget {
  const OverviewTab({
    super.key,
    required this.authViewModel,
    required this.dashboardViewModel,
    required this.onOpenPendingDrivers,
    required this.onOpenTab,
  });

  final AuthViewModel authViewModel;
  final AdminDashboardViewModel dashboardViewModel;
  final VoidCallback onOpenPendingDrivers;
  final ValueChanged<int> onOpenTab;

  Future<void> _openWebAdmin(BuildContext context) async {
    final uri = Uri.parse(AppConfig.webAdminUrl(authViewModel.baseUrl));
    final ok = await launchUrl(uri, mode: LaunchMode.externalApplication);
    if (!ok && context.mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Could not open ${uri.toString()}')),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final stats = dashboardViewModel.stats;
    final admin = authViewModel.account;

    return RefreshIndicator(
      color: AppColors.emerald,
      onRefresh: () => dashboardViewModel.refreshAll(),
      child: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          if (dashboardViewModel.error != null) ...[
            Container(
              padding: const EdgeInsets.all(12),
              margin: const EdgeInsets.only(bottom: 12),
              decoration: BoxDecoration(
                color: AppColors.red.withValues(alpha: 0.14),
                borderRadius: BorderRadius.circular(12),
                border:
                    Border.all(color: AppColors.red.withValues(alpha: 0.45)),
              ),
              child: Row(
                children: [
                  const Icon(Icons.error_outline,
                      color: AppColors.red, size: 20),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Text(
                      dashboardViewModel.error!,
                      style: const TextStyle(
                          color: Color(0xFFFCA5A5), fontSize: 13),
                    ),
                  ),
                ],
              ),
            ),
          ],
          Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              gradient: const LinearGradient(
                colors: [Color(0xFF133328), Color(0xFF0E2329)],
                begin: Alignment.topLeft,
                end: Alignment.bottomRight,
              ),
              borderRadius: BorderRadius.circular(16),
              border: Border.all(color: AppColors.border),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'Welcome, ${admin?.name ?? 'Admin'}',
                  style: const TextStyle(
                    fontSize: 18,
                    fontWeight: FontWeight.w800,
                    color: AppColors.textPrimary,
                  ),
                ),
                const SizedBox(height: 4),
                Text(
                  admin?.email ?? '',
                  style:
                      const TextStyle(fontSize: 12, color: AppColors.textMuted),
                ),
                const SizedBox(height: 10),
                Row(
                  children: [
                    const Icon(Icons.schedule_rounded,
                        size: 14, color: AppColors.emeraldLight),
                    const SizedBox(width: 6),
                    Text(
                      dashboardViewModel.lastSyncedAt == null
                          ? 'Syncing with server...'
                          : 'Last synced: ${formatRelativeTime(dashboardViewModel.lastSyncedAt!.toIso8601String())}',
                      style: const TextStyle(
                        fontSize: 12,
                        color: AppColors.emeraldLight,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
          const SizedBox(height: 16),
          if (stats.driversPending > 0) ...[
            InkWell(
              onTap: onOpenPendingDrivers,
              borderRadius: BorderRadius.circular(14),
              child: Container(
                padding: const EdgeInsets.all(14),
                decoration: BoxDecoration(
                  color: AppColors.amber.withValues(alpha: 0.14),
                  borderRadius: BorderRadius.circular(14),
                  border: Border.all(
                      color: AppColors.amber.withValues(alpha: 0.45)),
                ),
                child: Row(
                  children: [
                    const Icon(Icons.pending_actions_rounded,
                        color: AppColors.amber, size: 28),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            '${stats.driversPending} driver${stats.driversPending == 1 ? '' : 's'} awaiting approval',
                            style: const TextStyle(
                              fontWeight: FontWeight.w800,
                              color: AppColors.textPrimary,
                              fontSize: 14,
                            ),
                          ),
                          const Text(
                            'Tap to review Aadhaar KYC & approve to go live',
                            style: TextStyle(
                              color: Color(0xFFFDE68A),
                              fontSize: 12,
                            ),
                          ),
                        ],
                      ),
                    ),
                    const Icon(Icons.arrow_forward_ios_rounded,
                        color: AppColors.amber, size: 16),
                  ],
                ),
              ),
            ),
            const SizedBox(height: 16),
          ],
          const Text(
            'DRIVER FLEET',
            style: TextStyle(
              fontSize: 11,
              fontWeight: FontWeight.w800,
              letterSpacing: 1,
              color: AppColors.textMuted,
            ),
          ),
          const SizedBox(height: 8),
          GridView.count(
            shrinkWrap: true,
            physics: const NeverScrollableScrollPhysics(),
            crossAxisCount: 2,
            crossAxisSpacing: 10,
            mainAxisSpacing: 10,
            childAspectRatio: 1.65,
            children: [
              _StatCard(
                label: 'Total Drivers',
                value: '${stats.driversTotal}',
                icon: Icons.local_shipping_rounded,
                accent: AppColors.sky,
                onTap: () => onOpenTab(1),
              ),
              _StatCard(
                label: 'Pending Approval',
                value: '${stats.driversPending}',
                icon: Icons.hourglass_top_rounded,
                accent: AppColors.amber,
                onTap: onOpenPendingDrivers,
              ),
              _StatCard(
                label: 'Online Live',
                value: '${stats.driversOnline}',
                icon: Icons.wifi_tethering_rounded,
                accent: AppColors.emerald,
                onTap: () {
                  dashboardViewModel.setDriverFilter(DriverFilter.online);
                  onOpenTab(1);
                },
              ),
              _StatCard(
                label: 'Rejected',
                value: '${stats.driversRejected}',
                icon: Icons.block_rounded,
                accent: AppColors.red,
                onTap: () {
                  dashboardViewModel.setDriverFilter(DriverFilter.rejected);
                  onOpenTab(1);
                },
              ),
            ],
          ),
          const SizedBox(height: 18),
          const Text(
            'USERS',
            style: TextStyle(
              fontSize: 11,
              fontWeight: FontWeight.w800,
              letterSpacing: 1,
              color: AppColors.textMuted,
            ),
          ),
          const SizedBox(height: 8),
          GridView.count(
            shrinkWrap: true,
            physics: const NeverScrollableScrollPhysics(),
            crossAxisCount: 2,
            crossAxisSpacing: 10,
            mainAxisSpacing: 10,
            childAspectRatio: 1.65,
            children: [
              _StatCard(
                label: 'Total Users',
                value: '${stats.usersTotal}',
                icon: Icons.people_rounded,
                accent: AppColors.sky,
                onTap: () => onOpenTab(2),
              ),
              _StatCard(
                label: 'Online Users',
                value: '${stats.usersOnline}',
                icon: Icons.location_on_rounded,
                accent: AppColors.emerald,
                onTap: () {
                  dashboardViewModel.setUserFilter(UserFilter.online);
                  onOpenTab(2);
                },
              ),
            ],
          ),
          const SizedBox(height: 20),
          OutlinedButton.icon(
            onPressed: () => _openWebAdmin(context),
            icon: const Icon(Icons.open_in_browser_rounded),
            label: const Text('Open Full Web Admin Portal'),
            style: OutlinedButton.styleFrom(
              foregroundColor: AppColors.emeraldLight,
              side: const BorderSide(color: AppColors.border),
              minimumSize: const Size.fromHeight(46),
              shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(10)),
            ),
          ),
        ],
      ),
    );
  }
}

class _StatCard extends StatelessWidget {
  const _StatCard({
    required this.label,
    required this.value,
    required this.icon,
    required this.accent,
    required this.onTap,
  });

  final String label;
  final String value;
  final IconData icon;
  final Color accent;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(14),
      child: Container(
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(
          color: AppColors.card,
          borderRadius: BorderRadius.circular(14),
          border: Border.all(color: AppColors.border),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Text(
                  value,
                  style: TextStyle(
                    fontSize: 24,
                    fontWeight: FontWeight.w900,
                    color: accent,
                  ),
                ),
                Container(
                  padding: const EdgeInsets.all(7),
                  decoration: BoxDecoration(
                    color: accent.withValues(alpha: 0.14),
                    borderRadius: BorderRadius.circular(8),
                  ),
                  child: Icon(icon, color: accent, size: 18),
                ),
              ],
            ),
            Text(
              label,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: const TextStyle(
                fontSize: 12,
                color: AppColors.textMuted,
                fontWeight: FontWeight.w600,
              ),
            ),
          ],
        ),
      ),
    );
  }
}
