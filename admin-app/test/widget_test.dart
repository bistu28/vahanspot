import 'package:flutter_test/flutter_test.dart';
import 'package:vahanspot_admin/data/models/admin_models.dart';
import 'package:vahanspot_admin/data/repositories/admin_repository.dart';
import 'package:vahanspot_admin/data/services/admin_api_service.dart';
import 'package:vahanspot_admin/data/services/session_storage.dart';
import 'package:vahanspot_admin/ui/view_models/admin_dashboard_view_model.dart';

class _FakeAdminRepository extends AdminRepository {
  _FakeAdminRepository(this._drivers)
      : super(api: AdminApiService(storage: SessionStorage()));

  final List<DriverRecord> _drivers;

  @override
  Future<AdminStats> fetchStats() async => AdminStats.fromJson({
        'users': {'total': 5, 'online': 2, 'tracking': 2, 'offline': 3},
        'drivers': {
          'total': _drivers.length,
          'online': 1,
          'available': 1,
          'busy': 0,
          'offline': 1,
          'pending': 1,
          'rejected': 0,
        },
      });

  @override
  Future<List<DriverRecord>> fetchLiveDrivers() async => _drivers;

  @override
  Future<List<UserRecord>> fetchLiveUsers() async => const [];

  @override
  Future<List<DiagnosticDevice>> fetchDiagnosticDevices() async => const [];
}

void main() {
  test('AdminStats parses pending and rejected counts', () {
    final stats = AdminStats.fromJson({
      'users': {'total': 10, 'online': 3, 'tracking': 4, 'offline': 7},
      'drivers': {
        'total': 15,
        'online': 2,
        'available': 1,
        'busy': 1,
        'offline': 13,
        'pending': 9,
        'rejected': 1,
      },
      'server_time': '2026-12-28T13:55:00Z',
    });

    expect(stats.driversTotal, 15);
    expect(stats.driversPending, 9);
    expect(stats.driversRejected, 1);
    expect(stats.usersOnline, 3);
  });

  test('DriverRecord parses KYC and approval metadata', () {
    final driver = DriverRecord.fromJson({
      'id': 'drv-1',
      'name': 'Test Driver',
      'email': 'drv@example.test',
      'phone': '+91 90000 00000',
      'vehicle_name': 'auto',
      'vehicle_reg_number': 'AS-11-DC-4821',
      'vehicle_type': 'Public Transport',
      'driver_status': 'available',
      'driver_approval_status': 'pending',
      'aadhaar_masked': 'XXXX-XXXX-9012',
      'has_aadhaar_document': true,
      'aadhaar_document_name': 'aadhaar.png',
      'sharing_enabled': false,
      'is_online': false,
      'has_location': false,
      'speed': 0,
      'accuracy': 6,
      'bearing': 0,
    });

    expect(driver.isPending, true);
    expect(driver.isApproved, false);
    expect(driver.aadhaarMasked, 'XXXX-XXXX-9012');
    expect(driver.hasAadhaarDocument, true);
  });

  test('Dashboard ViewModel filters pending drivers and search query', () async {
    final repo = _FakeAdminRepository([
      DriverRecord.fromJson({
        'id': 'd1',
        'name': 'Pending Rajesh',
        'vehicle_reg_number': 'AS-01-AA-1111',
        'driver_approval_status': 'pending',
      }),
      DriverRecord.fromJson({
        'id': 'd2',
        'name': 'Approved Bikram',
        'vehicle_reg_number': 'AS-02-BB-2222',
        'driver_approval_status': 'approved',
        'is_online': true,
      }),
    ]);

    final vm = AdminDashboardViewModel(
      adminRepository: repo,
      onUnauthorized: () {},
    );
    await vm.refreshAll();

    expect(vm.filteredDrivers.length, 2);

    vm.setDriverFilter(DriverFilter.pending);
    expect(vm.filteredDrivers.map((d) => d.id), ['d1']);

    vm.setDriverFilter(DriverFilter.all);
    vm.setDriverQuery('AS-02');
    expect(vm.filteredDrivers.map((d) => d.id), ['d2']);

    vm.dispose();
  });
}
