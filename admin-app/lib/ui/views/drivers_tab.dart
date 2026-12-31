import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';
import '../../core/app_theme.dart';
import '../../core/formatters.dart';
import '../../data/models/admin_models.dart';
import '../view_models/admin_dashboard_view_model.dart';

class DriversTab extends StatefulWidget {
  const DriversTab({super.key, required this.dashboardViewModel});

  final AdminDashboardViewModel dashboardViewModel;

  @override
  State<DriversTab> createState() => _DriversTabState();
}

class _DriversTabState extends State<DriversTab> {
  final _searchController = TextEditingController();

  @override
  void dispose() {
    _searchController.dispose();
    super.dispose();
  }

  void _openDriverSheet(DriverRecord driver) {
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: AppColors.card,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (_) => _DriverDetailSheet(
        driverId: driver.id,
        viewModel: widget.dashboardViewModel,
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final vm = widget.dashboardViewModel;
    final drivers = vm.filteredDrivers;
    final stats = vm.stats;

    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 8),
          child: TextField(
            controller: _searchController,
            onChanged: vm.setDriverQuery,
            decoration: InputDecoration(
              hintText: 'Search driver, phone, vehicle or plate...',
              prefixIcon: const Icon(Icons.search_rounded, size: 20),
              suffixIcon: _searchController.text.isEmpty
                  ? null
                  : IconButton(
                      icon: const Icon(Icons.clear_rounded, size: 18),
                      onPressed: () {
                        _searchController.clear();
                        vm.setDriverQuery('');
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
              _FilterChipItem(
                label: 'All (${vm.drivers.length})',
                selected: vm.driverFilter == DriverFilter.all,
                onTap: () => vm.setDriverFilter(DriverFilter.all),
              ),
              _FilterChipItem(
                label: 'Pending (${stats.driversPending})',
                selected: vm.driverFilter == DriverFilter.pending,
                accent: AppColors.amber,
                onTap: () => vm.setDriverFilter(DriverFilter.pending),
              ),
              _FilterChipItem(
                label: 'Online (${stats.driversOnline})',
                selected: vm.driverFilter == DriverFilter.online,
                accent: AppColors.emerald,
                onTap: () => vm.setDriverFilter(DriverFilter.online),
              ),
              _FilterChipItem(
                label: 'Approved',
                selected: vm.driverFilter == DriverFilter.approved,
                accent: AppColors.emeraldLight,
                onTap: () => vm.setDriverFilter(DriverFilter.approved),
              ),
              _FilterChipItem(
                label: 'Rejected (${stats.driversRejected})',
                selected: vm.driverFilter == DriverFilter.rejected,
                accent: AppColors.red,
                onTap: () => vm.setDriverFilter(DriverFilter.rejected),
              ),
              _FilterChipItem(
                label: 'Busy (${stats.driversBusy})',
                selected: vm.driverFilter == DriverFilter.busy,
                accent: AppColors.amber,
                onTap: () => vm.setDriverFilter(DriverFilter.busy),
              ),
              _FilterChipItem(
                label: 'Offline (${stats.driversOffline})',
                selected: vm.driverFilter == DriverFilter.offline,
                onTap: () => vm.setDriverFilter(DriverFilter.offline),
              ),
            ],
          ),
        ),
        const SizedBox(height: 8),
        Expanded(
          child: vm.loading && vm.drivers.isEmpty
              ? const Center(
                  child: CircularProgressIndicator(color: AppColors.emerald))
              : RefreshIndicator(
                  color: AppColors.emerald,
                  onRefresh: () => vm.refreshAll(),
                  child: drivers.isEmpty
                      ? ListView(
                          children: const [
                            SizedBox(height: 100),
                            Center(
                              child: Column(
                                children: [
                                  Icon(Icons.local_shipping_outlined,
                                      size: 40, color: AppColors.textMuted),
                                  SizedBox(height: 10),
                                  Text(
                                    'No drivers match your filters.',
                                    style: TextStyle(color: AppColors.textMuted),
                                  ),
                                ],
                              ),
                            ),
                          ],
                        )
                      : ListView.separated(
                          padding: const EdgeInsets.fromLTRB(16, 4, 16, 20),
                          itemCount: drivers.length,
                          separatorBuilder: (_, _) =>
                              const SizedBox(height: 10),
                          itemBuilder: (_, index) {
                            final d = drivers[index];
                            return _DriverCard(
                              driver: d,
                              onTap: () => _openDriverSheet(d),
                            );
                          },
                        ),
                ),
        ),
      ],
    );
  }
}

class _FilterChipItem extends StatelessWidget {
  const _FilterChipItem({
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
        side: BorderSide(
          color: selected ? color : AppColors.border,
        ),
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

class _DriverCard extends StatelessWidget {
  const _DriverCard({required this.driver, required this.onTap});

  final DriverRecord driver;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final Color badgeColor;
    final String badgeText;
    if (driver.isRejected) {
      badgeColor = AppColors.red;
      badgeText = 'REJECTED';
    } else if (driver.isPending) {
      badgeColor = AppColors.amber;
      badgeText = 'PENDING';
    } else if (driver.isOnline) {
      badgeColor =
          driver.driverStatus == 'busy' ? AppColors.amber : AppColors.emerald;
      badgeText = driver.driverStatus == 'busy' ? 'BUSY' : 'LIVE';
    } else {
      badgeColor = AppColors.textMuted;
      badgeText = 'OFFLINE';
    }

    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(14),
      child: Container(
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(
          color: AppColors.card,
          borderRadius: BorderRadius.circular(14),
          border: Border.all(
            color: driver.isPending
                ? AppColors.amber.withValues(alpha: 0.45)
                : AppColors.border,
          ),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                CircleAvatar(
                  radius: 20,
                  backgroundColor: badgeColor.withValues(alpha: 0.16),
                  child: Icon(Icons.local_shipping_rounded,
                      color: badgeColor, size: 20),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        driver.name,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(
                          fontSize: 15,
                          fontWeight: FontWeight.w700,
                          color: AppColors.textPrimary,
                        ),
                      ),
                      Text(
                        '${driver.vehicleRegNumber} • ${driver.vehicleName}',
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(
                          fontSize: 12,
                          color: AppColors.sky,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                    ],
                  ),
                ),
                Container(
                  padding:
                      const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                  decoration: BoxDecoration(
                    color: badgeColor.withValues(alpha: 0.16),
                    borderRadius: BorderRadius.circular(999),
                    border:
                        Border.all(color: badgeColor.withValues(alpha: 0.45)),
                  ),
                  child: Text(
                    badgeText,
                    style: TextStyle(
                      fontSize: 10,
                      fontWeight: FontWeight.w800,
                      color: badgeColor,
                      letterSpacing: 0.4,
                    ),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 10),
            Row(
              children: [
                Icon(
                  Icons.verified_user_outlined,
                  size: 14,
                  color: driver.aadhaarMasked != null
                      ? AppColors.emeraldLight
                      : AppColors.textMuted,
                ),
                const SizedBox(width: 6),
                Expanded(
                  child: Text(
                    driver.aadhaarMasked != null
                        ? 'KYC: ${driver.aadhaarMasked}${driver.hasAadhaarDocument ? ' • Doc attached' : ''}'
                        : 'KYC: Not submitted',
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(
                      fontSize: 12,
                      color: AppColors.textMuted,
                    ),
                  ),
                ),
                if (driver.isOnline)
                  Text(
                    '${driver.speed.toStringAsFixed(0)} km/h',
                    style: const TextStyle(
                      fontSize: 12,
                      fontWeight: FontWeight.w700,
                      color: AppColors.emeraldLight,
                    ),
                  ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

class _DriverDetailSheet extends StatefulWidget {
  const _DriverDetailSheet({
    required this.driverId,
    required this.viewModel,
  });

  final String driverId;
  final AdminDashboardViewModel viewModel;

  @override
  State<_DriverDetailSheet> createState() => _DriverDetailSheetState();
}

class _DriverDetailSheetState extends State<_DriverDetailSheet> {
  final _reasonController = TextEditingController();
  bool _loadingDoc = false;
  String? _docError;
  KycDocumentBytes? _docBytes;
  String? _actionMessage;
  bool _actionIsError = false;

  @override
  void dispose() {
    _reasonController.dispose();
    super.dispose();
  }

  Future<void> _loadDocument() async {
    setState(() {
      _loadingDoc = true;
      _docError = null;
    });
    try {
      final bytes =
          await widget.viewModel.loadAadhaarDocument(widget.driverId);
      if (mounted) setState(() => _docBytes = bytes);
    } catch (e) {
      if (mounted) setState(() => _docError = e.toString());
    } finally {
      if (mounted) setState(() => _loadingDoc = false);
    }
  }

  Future<void> _callDriver(String phone) async {
    final cleaned = phone.replaceAll(RegExp(r'[^0-9+]'), '');
    if (cleaned.isEmpty) return;
    await launchUrl(Uri(scheme: 'tel', path: cleaned));
  }

  Future<void> _approve() async {
    setState(() {
      _actionMessage = null;
      _actionIsError = false;
    });
    try {
      final msg = await widget.viewModel.approveDriver(widget.driverId);
      if (mounted) setState(() => _actionMessage = msg);
    } catch (e) {
      if (mounted) {
        setState(() {
          _actionMessage = e.toString();
          _actionIsError = true;
        });
      }
    }
  }

  Future<void> _reject() async {
    setState(() {
      _actionMessage = null;
      _actionIsError = false;
    });
    try {
      final msg = await widget.viewModel.rejectDriver(
        widget.driverId,
        reason: _reasonController.text,
      );
      if (mounted) {
        _reasonController.clear();
        setState(() => _actionMessage = msg);
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          _actionMessage = e.toString();
          _actionIsError = true;
        });
      }
    }
  }

  void _openFullImage(KycDocumentBytes doc) {
    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => Scaffold(
          backgroundColor: Colors.black,
          appBar: AppBar(
            backgroundColor: Colors.black,
            title: const Text('Aadhaar KYC Document'),
          ),
          body: InteractiveViewer(
            minScale: 0.8,
            maxScale: 5,
            child: Center(child: Image.memory(doc.bytes)),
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
        final matches = widget.viewModel.drivers
            .where((d) => d.id == widget.driverId)
            .toList();
        if (matches.isEmpty) {
          return const Padding(
            padding: EdgeInsets.all(24),
            child: Text('Driver record is no longer available.'),
          );
        }
        final driver = matches.first;
        final busy = widget.viewModel.isDriverBusy(driver.id);

        return DraggableScrollableSheet(
          expand: false,
          initialChildSize: 0.82,
          minChildSize: 0.45,
          maxChildSize: 0.95,
          builder: (context, scrollController) {
            return ListView(
              controller: scrollController,
              padding: EdgeInsets.fromLTRB(
                18,
                10,
                18,
                MediaQuery.of(context).viewInsets.bottom + 24,
              ),
              children: [
                Center(
                  child: Container(
                    width: 42,
                    height: 4,
                    margin: const EdgeInsets.only(bottom: 14),
                    decoration: BoxDecoration(
                      color: AppColors.border,
                      borderRadius: BorderRadius.circular(999),
                    ),
                  ),
                ),
                Row(
                  children: [
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            driver.name,
                            style: const TextStyle(
                              fontSize: 20,
                              fontWeight: FontWeight.w800,
                              color: AppColors.textPrimary,
                            ),
                          ),
                          Text(
                            driver.email,
                            style: const TextStyle(
                              fontSize: 12.5,
                              color: AppColors.textMuted,
                            ),
                          ),
                        ],
                      ),
                    ),
                    if (driver.phone.isNotEmpty)
                      IconButton.filledTonal(
                        onPressed: () => _callDriver(driver.phone),
                        style: IconButton.styleFrom(
                          backgroundColor:
                              AppColors.emerald.withValues(alpha: 0.16),
                          foregroundColor: AppColors.emeraldLight,
                        ),
                        icon: const Icon(Icons.call_rounded),
                        tooltip: 'Call driver',
                      ),
                  ],
                ),
                const SizedBox(height: 16),
                _SectionCard(
                  title: 'VEHICLE & CONTACT',
                  children: [
                    _InfoRow('Vehicle', driver.vehicleName),
                    _InfoRow('Plate', driver.vehicleRegNumber,
                        valueColor: AppColors.sky),
                    _InfoRow('Type', driver.vehicleType),
                    _InfoRow('Phone', driver.phone.isEmpty ? 'N/A' : driver.phone),
                    _InfoRow('GPS', formatCoords(driver.latitude, driver.longitude)),
                    _InfoRow('Speed', '${driver.speed.toStringAsFixed(1)} km/h'),
                    _InfoRow('Last Seen', formatRelativeTime(driver.heartbeatAt)),
                  ],
                ),
                const SizedBox(height: 12),
                _SectionCard(
                  title: 'AADHAAR KYC VERIFICATION',
                  children: [
                    _InfoRow(
                      'Aadhaar Number',
                      driver.aadhaarMasked ?? 'Not submitted',
                      valueColor: driver.aadhaarMasked != null
                          ? AppColors.emeraldLight
                          : AppColors.amber,
                    ),
                    const SizedBox(height: 8),
                    if (driver.hasAadhaarDocument) ...[
                      OutlinedButton.icon(
                        onPressed: _loadingDoc ? null : _loadDocument,
                        icon: _loadingDoc
                            ? const SizedBox(
                                width: 16,
                                height: 16,
                                child: CircularProgressIndicator(
                                    strokeWidth: 2, color: AppColors.sky),
                              )
                            : const Icon(Icons.badge_outlined, size: 18),
                        label: Text(
                          _docBytes == null
                              ? 'Load Aadhaar Document'
                              : 'Reload Document',
                        ),
                        style: OutlinedButton.styleFrom(
                          foregroundColor: AppColors.sky,
                          side: BorderSide(
                              color: AppColors.sky.withValues(alpha: 0.45)),
                          minimumSize: const Size.fromHeight(42),
                        ),
                      ),
                      if (_docError != null) ...[
                        const SizedBox(height: 8),
                        Text(
                          _docError!,
                          style: const TextStyle(
                              color: Color(0xFFFCA5A5), fontSize: 12),
                        ),
                      ],
                      if (_docBytes != null) ...[
                        const SizedBox(height: 10),
                        if (_docBytes!.isImage)
                          GestureDetector(
                            onTap: () => _openFullImage(_docBytes!),
                            child: ClipRRect(
                              borderRadius: BorderRadius.circular(10),
                              child: Stack(
                                children: [
                                  Image.memory(
                                    _docBytes!.bytes,
                                    width: double.infinity,
                                    height: 210,
                                    fit: BoxFit.contain,
                                    errorBuilder: (_, _, _) => const Padding(
                                      padding: EdgeInsets.all(16),
                                      child: Text(
                                          'Could not render image preview.'),
                                    ),
                                  ),
                                  Positioned(
                                    right: 8,
                                    bottom: 8,
                                    child: Container(
                                      padding: const EdgeInsets.symmetric(
                                          horizontal: 8, vertical: 4),
                                      decoration: BoxDecoration(
                                        color: Colors.black54,
                                        borderRadius: BorderRadius.circular(6),
                                      ),
                                      child: const Text(
                                        'Tap to zoom',
                                        style: TextStyle(
                                            fontSize: 11, color: Colors.white),
                                      ),
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          )
                        else
                          Container(
                            padding: const EdgeInsets.all(12),
                            decoration: BoxDecoration(
                              color: AppColors.bg,
                              borderRadius: BorderRadius.circular(8),
                              border: Border.all(color: AppColors.border),
                            ),
                            child: Text(
                              'PDF Document loaded (${driver.aadhaarDocumentName ?? 'aadhaar.pdf'}, '
                              '${(_docBytes!.bytes.length / 1024).toStringAsFixed(0)} KB).',
                              style: const TextStyle(
                                  fontSize: 12, color: AppColors.emeraldLight),
                            ),
                          ),
                      ],
                    ] else
                      const Text(
                        'No Aadhaar image/document uploaded yet.',
                        style: TextStyle(
                            fontSize: 12.5, color: AppColors.textMuted),
                      ),
                  ],
                ),
                const SizedBox(height: 12),
                _SectionCard(
                  title: 'ADMIN APPROVAL CONTROL',
                  children: [
                    _InfoRow(
                      'Approval Status',
                      driver.driverApprovalStatus.toUpperCase(),
                      valueColor: driver.isApproved
                          ? AppColors.emeraldLight
                          : driver.isRejected
                              ? AppColors.red
                              : AppColors.amber,
                    ),
                    if (driver.approvedAt != null)
                      _InfoRow('Approved At',
                          formatDateTimeShort(driver.approvedAt)),
                    if (driver.rejectionReason != null &&
                        driver.rejectionReason!.isNotEmpty)
                      _InfoRow('Rejection Reason', driver.rejectionReason!,
                          valueColor: const Color(0xFFFCA5A5)),
                    const SizedBox(height: 10),
                    TextField(
                      controller: _reasonController,
                      maxLength: 255,
                      decoration: const InputDecoration(
                        hintText: 'Optional rejection reason...',
                        counterText: '',
                      ),
                    ),
                    const SizedBox(height: 10),
                    Row(
                      children: [
                        Expanded(
                          child: ElevatedButton.icon(
                            onPressed:
                                busy || driver.isApproved ? null : _approve,
                            icon: const Icon(Icons.check_circle_outline,
                                size: 18),
                            label: Text(
                              driver.isApproved ? 'Approved' : 'Approve',
                            ),
                            style: ElevatedButton.styleFrom(
                              backgroundColor: AppColors.emerald,
                              disabledBackgroundColor:
                                  AppColors.emerald.withValues(alpha: 0.25),
                            ),
                          ),
                        ),
                        const SizedBox(width: 10),
                        Expanded(
                          child: OutlinedButton.icon(
                            onPressed: busy ? null : _reject,
                            icon: const Icon(Icons.block_rounded, size: 18),
                            label: Text(
                              driver.isApproved ? 'Revoke' : 'Reject',
                            ),
                            style: OutlinedButton.styleFrom(
                              foregroundColor: const Color(0xFFFCA5A5),
                              side: BorderSide(
                                  color: AppColors.red.withValues(alpha: 0.6)),
                              minimumSize: const Size.fromHeight(46),
                              shape: RoundedRectangleBorder(
                                  borderRadius: BorderRadius.circular(10)),
                            ),
                          ),
                        ),
                      ],
                    ),
                    if (_actionMessage != null) ...[
                      const SizedBox(height: 10),
                      Text(
                        _actionMessage!,
                        style: TextStyle(
                          fontSize: 12.5,
                          fontWeight: FontWeight.w600,
                          color: _actionIsError
                              ? const Color(0xFFFCA5A5)
                              : AppColors.emeraldLight,
                        ),
                      ),
                    ],
                  ],
                ),
              ],
            );
          },
        );
      },
    );
  }
}

class _SectionCard extends StatelessWidget {
  const _SectionCard({required this.title, required this.children});

  final String title;
  final List<Widget> children;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: AppColors.surface,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: AppColors.border),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            title,
            style: const TextStyle(
              fontSize: 11,
              fontWeight: FontWeight.w800,
              letterSpacing: 0.9,
              color: AppColors.textMuted,
            ),
          ),
          const SizedBox(height: 10),
          ...children,
        ],
      ),
    );
  }
}

class _InfoRow extends StatelessWidget {
  const _InfoRow(this.label, this.value, {this.valueColor});

  final String label;
  final String value;
  final Color? valueColor;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 3),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          SizedBox(
            width: 112,
            child: Text(
              label,
              style: const TextStyle(fontSize: 12.5, color: AppColors.textMuted),
            ),
          ),
          Expanded(
            child: Text(
              value,
              style: TextStyle(
                fontSize: 12.5,
                fontWeight: FontWeight.w600,
                color: valueColor ?? AppColors.textPrimary,
              ),
            ),
          ),
        ],
      ),
    );
  }
}
