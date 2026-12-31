import 'package:flutter/material.dart';
import '../../core/app_theme.dart';
import '../view_models/admin_dashboard_view_model.dart';
import '../view_models/auth_view_model.dart';
import 'devices_tab.dart';
import 'drivers_tab.dart';
import 'live_map_tab.dart';
import 'overview_tab.dart';
import 'users_tab.dart';

class AdminShell extends StatefulWidget {
  const AdminShell({
    super.key,
    required this.authViewModel,
    required this.dashboardViewModel,
  });

  final AuthViewModel authViewModel;
  final AdminDashboardViewModel dashboardViewModel;

  @override
  State<AdminShell> createState() => _AdminShellState();
}

class _AdminShellState extends State<AdminShell> {
  int _selectedIndex = 0;

  @override
  void initState() {
    super.initState();
    widget.dashboardViewModel.start();
  }

  @override
  void dispose() {
    widget.dashboardViewModel.stop();
    super.dispose();
  }

  void _openPendingDrivers() {
    widget.dashboardViewModel.setDriverFilter(DriverFilter.pending);
    setState(() => _selectedIndex = 1);
  }

  void _openTab(int index) {
    setState(() => _selectedIndex = index);
  }

  Future<void> _confirmLogout() async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: AppColors.card,
        title: const Text('Sign out?'),
        content:
            const Text('You will need admin credentials to sign back in.'),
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
            child: const Text('Sign out'),
          ),
        ],
      ),
    );
    if (confirmed == true) {
      widget.dashboardViewModel.stop();
      await widget.authViewModel.logout();
    }
  }

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: widget.dashboardViewModel,
      builder: (context, _) {
        final vm = widget.dashboardViewModel;
        final pending = vm.stats.driversPending;
        final titles = const [
          'VahanSpot Admin',
          'Drivers & KYC',
          'Live Users',
          'Live Fleet Map',
          'Diagnostic Devices',
        ];

        return Scaffold(
          appBar: AppBar(
            title: Row(
              children: [
                Container(
                  width: 8,
                  height: 8,
                  decoration: BoxDecoration(
                    shape: BoxShape.circle,
                    color: vm.error != null
                        ? AppColors.red
                        : (vm.autoRefresh ? AppColors.emerald : AppColors.amber),
                  ),
                ),
                const SizedBox(width: 10),
                Flexible(
                  child: Text(
                    titles[_selectedIndex],
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(
                      fontSize: 18,
                      fontWeight: FontWeight.w800,
                    ),
                  ),
                ),
              ],
            ),
            actions: [
              IconButton(
                tooltip: vm.autoRefresh
                    ? 'Pause live auto-refresh'
                    : 'Resume live auto-refresh',
                onPressed: vm.toggleAutoRefresh,
                icon: Icon(
                  vm.autoRefresh
                      ? Icons.sync_rounded
                      : Icons.sync_disabled_rounded,
                  color:
                      vm.autoRefresh ? AppColors.emeraldLight : AppColors.amber,
                ),
              ),
              IconButton(
                tooltip: 'Refresh now',
                onPressed: () => vm.refreshAll(showLoader: true),
                icon: const Icon(Icons.refresh_rounded),
              ),
              IconButton(
                tooltip: 'Sign out',
                onPressed: _confirmLogout,
                icon: const Icon(Icons.logout_rounded),
              ),
            ],
          ),
          body: IndexedStack(
            index: _selectedIndex,
            children: [
              OverviewTab(
                authViewModel: widget.authViewModel,
                dashboardViewModel: vm,
                onOpenPendingDrivers: _openPendingDrivers,
                onOpenTab: _openTab,
              ),
              DriversTab(dashboardViewModel: vm),
              UsersTab(dashboardViewModel: vm),
              LiveMapTab(dashboardViewModel: vm),
              DevicesTab(dashboardViewModel: vm),
            ],
          ),
          bottomNavigationBar: NavigationBar(
            selectedIndex: _selectedIndex,
            onDestinationSelected: _openTab,
            destinations: [
              const NavigationDestination(
                icon: Icon(Icons.dashboard_outlined),
                selectedIcon: Icon(Icons.dashboard_rounded),
                label: 'Overview',
              ),
              NavigationDestination(
                icon: Badge(
                  isLabelVisible: pending > 0,
                  backgroundColor: AppColors.amber,
                  label: Text(
                    pending > 99 ? '99+' : '$pending',
                    style: const TextStyle(
                      color: Colors.black,
                      fontWeight: FontWeight.w800,
                      fontSize: 10,
                    ),
                  ),
                  child: const Icon(Icons.local_shipping_outlined),
                ),
                selectedIcon: Badge(
                  isLabelVisible: pending > 0,
                  backgroundColor: AppColors.amber,
                  label: Text(
                    pending > 99 ? '99+' : '$pending',
                    style: const TextStyle(
                      color: Colors.black,
                      fontWeight: FontWeight.w800,
                      fontSize: 10,
                    ),
                  ),
                  child: const Icon(Icons.local_shipping_rounded),
                ),
                label: 'Drivers',
              ),
              const NavigationDestination(
                icon: Icon(Icons.people_outline_rounded),
                selectedIcon: Icon(Icons.people_rounded),
                label: 'Users',
              ),
              const NavigationDestination(
                icon: Icon(Icons.map_outlined),
                selectedIcon: Icon(Icons.map_rounded),
                label: 'Map',
              ),
              const NavigationDestination(
                icon: Icon(Icons.devices_outlined),
                selectedIcon: Icon(Icons.devices_rounded),
                label: 'Devices',
              ),
            ],
          ),
        );
      },
    );
  }
}
