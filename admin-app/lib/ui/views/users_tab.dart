import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';
import '../../core/app_theme.dart';
import '../../core/formatters.dart';
import '../view_models/admin_dashboard_view_model.dart';

class UsersTab extends StatefulWidget {
  const UsersTab({super.key, required this.dashboardViewModel});

  final AdminDashboardViewModel dashboardViewModel;

  @override
  State<UsersTab> createState() => _UsersTabState();
}

class _UsersTabState extends State<UsersTab> {
  final _searchController = TextEditingController();

  @override
  void dispose() {
    _searchController.dispose();
    super.dispose();
  }

  Future<void> _callUser(String phone) async {
    final cleaned = phone.replaceAll(RegExp(r'[^0-9+]'), '');
    if (cleaned.isEmpty) return;
    await launchUrl(Uri(scheme: 'tel', path: cleaned));
  }

  @override
  Widget build(BuildContext context) {
    final vm = widget.dashboardViewModel;
    final users = vm.filteredUsers;
    final stats = vm.stats;

    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 8),
          child: TextField(
            controller: _searchController,
            onChanged: vm.setUserQuery,
            decoration: InputDecoration(
              hintText: 'Search users by name, email or phone...',
              prefixIcon: const Icon(Icons.search_rounded, size: 20),
              suffixIcon: _searchController.text.isEmpty
                  ? null
                  : IconButton(
                      icon: const Icon(Icons.clear_rounded, size: 18),
                      onPressed: () {
                        _searchController.clear();
                        vm.setUserQuery('');
                      },
                    ),
            ),
          ),
        ),
        SizedBox(
          height: 40,
          child: ListView(
            scrollDirection: Axis.horizontal,
            padding: const EdgeInsets.symmetric(horizontal: 16),
            children: [
              _UserChip(
                label: 'All (${vm.users.length})',
                selected: vm.userFilter == UserFilter.all,
                onTap: () => vm.setUserFilter(UserFilter.all),
              ),
              _UserChip(
                label: 'Online (${stats.usersOnline})',
                selected: vm.userFilter == UserFilter.online,
                accent: AppColors.emerald,
                onTap: () => vm.setUserFilter(UserFilter.online),
              ),
              _UserChip(
                label: 'Tracking (${stats.usersTracking})',
                selected: vm.userFilter == UserFilter.tracking,
                accent: AppColors.sky,
                onTap: () => vm.setUserFilter(UserFilter.tracking),
              ),
              _UserChip(
                label: 'Offline (${stats.usersOffline})',
                selected: vm.userFilter == UserFilter.offline,
                onTap: () => vm.setUserFilter(UserFilter.offline),
              ),
            ],
          ),
        ),
        const SizedBox(height: 8),
        Expanded(
          child: vm.loading && vm.users.isEmpty
              ? const Center(
                  child: CircularProgressIndicator(color: AppColors.emerald))
              : RefreshIndicator(
                  color: AppColors.emerald,
                  onRefresh: () => vm.refreshAll(),
                  child: users.isEmpty
                      ? ListView(
                          children: const [
                            SizedBox(height: 100),
                            Center(
                              child: Text(
                                'No users match your filters.',
                                style: TextStyle(color: AppColors.textMuted),
                              ),
                            ),
                          ],
                        )
                      : ListView.separated(
                          padding: const EdgeInsets.fromLTRB(16, 4, 16, 20),
                          itemCount: users.length,
                          separatorBuilder: (_, _) =>
                              const SizedBox(height: 10),
                          itemBuilder: (_, index) {
                            final u = users[index];
                            final badgeColor = u.isOnline
                                ? AppColors.emerald
                                : AppColors.textMuted;
                            return Container(
                              padding: const EdgeInsets.all(14),
                              decoration: BoxDecoration(
                                color: AppColors.card,
                                borderRadius: BorderRadius.circular(14),
                                border: Border.all(color: AppColors.border),
                              ),
                              child: Row(
                                children: [
                                  CircleAvatar(
                                    radius: 20,
                                    backgroundColor:
                                        badgeColor.withValues(alpha: 0.16),
                                    child: Icon(Icons.person_rounded,
                                        color: badgeColor, size: 20),
                                  ),
                                  const SizedBox(width: 12),
                                  Expanded(
                                    child: Column(
                                      crossAxisAlignment:
                                          CrossAxisAlignment.start,
                                      children: [
                                        Text(
                                          u.name,
                                          maxLines: 1,
                                          overflow: TextOverflow.ellipsis,
                                          style: const TextStyle(
                                            fontSize: 15,
                                            fontWeight: FontWeight.w700,
                                            color: AppColors.textPrimary,
                                          ),
                                        ),
                                        Text(
                                          u.activityStatus,
                                          maxLines: 1,
                                          overflow: TextOverflow.ellipsis,
                                          style: TextStyle(
                                            fontSize: 12,
                                            color: u.isOnline
                                                ? AppColors.emeraldLight
                                                : AppColors.textMuted,
                                          ),
                                        ),
                                        const SizedBox(height: 2),
                                        Text(
                                          '${formatCoords(u.latitude, u.longitude)} • ${formatRelativeTime(u.heartbeatAt)}',
                                          maxLines: 1,
                                          overflow: TextOverflow.ellipsis,
                                          style: const TextStyle(
                                            fontSize: 11,
                                            color: AppColors.textMuted,
                                          ),
                                        ),
                                      ],
                                    ),
                                  ),
                                  if (u.phone.isNotEmpty)
                                    IconButton(
                                      onPressed: () => _callUser(u.phone),
                                      icon: const Icon(Icons.call_rounded,
                                          color: AppColors.emeraldLight,
                                          size: 20),
                                    ),
                                ],
                              ),
                            );
                          },
                        ),
                ),
        ),
      ],
    );
  }
}

class _UserChip extends StatelessWidget {
  const _UserChip({
    required this.label,
    required this.selected,
    required this.onTap,
    this.accent,
  });

  final String label;
  final bool selected;
  final VoidCallback onTap;
  final Color? accent;

  @override
  Widget build(BuildContext context) {
    final color = accent ?? AppColors.emerald;
    return Padding(
      padding: const EdgeInsets.only(right: 8),
      child: ChoiceChip(
        label: Text(label),
        selected: selected,
        onSelected: (_) => onTap(),
        selectedColor: color.withValues(alpha: 0.22),
        backgroundColor: AppColors.card,
        side: BorderSide(color: selected ? color : AppColors.border),
        labelStyle: TextStyle(
          fontSize: 12,
          fontWeight: selected ? FontWeight.w700 : FontWeight.w500,
          color: selected ? color : AppColors.textMuted,
        ),
        visualDensity: VisualDensity.compact,
      ),
    );
  }
}
