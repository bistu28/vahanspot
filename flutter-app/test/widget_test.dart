import 'package:flutter_test/flutter_test.dart';
import 'package:vahanspot/core/formatters.dart';
import 'package:vahanspot/data/models/vahanspot_models.dart';

void main() {
  test('Account parses driver KYC and approval status', () {
    final pendingDriver = Account.fromJson({
      'id': 'drv-1',
      'name': 'Test Driver',
      'email': 'driver@vahanspot.in',
      'role': 'driver',
      'sharing_enabled': false,
      'vehicle_name': 'auto',
      'vehicle_reg_number': 'AS-11-DC-4821',
      'aadhaar_masked': 'XXXX-XXXX-9012',
      'has_aadhaar_document': true,
      'driver_approval_status': 'pending',
    });

    expect(pendingDriver.isDriver, true);
    expect(pendingDriver.isUnapprovedDriver, true);
    expect(pendingDriver.isApprovedDriver, false);
    expect(pendingDriver.hasAadhaarDocument, true);
    expect(pendingDriver.aadhaarMasked, 'XXXX-XXXX-9012');

    final approvedDriver = pendingDriver.copyWith(driverApprovalStatus: 'approved');
    expect(approvedDriver.isApprovedDriver, true);
    expect(approvedDriver.isUnapprovedDriver, false);
  });

  test('LiveMarker parses driver vehicle details', () {
    final marker = LiveMarker.fromJson({
      'id': 'drv-2',
      'role': 'driver',
      'name': 'Rajesh',
      'vehicle_name': 'tracker',
      'vehicle_reg_number': 'AS-01-EE-9012',
      'vehicle_type': 'Public Transport',
      'latitude': 26.1445,
      'longitude': 91.7362,
      'observed_at': '2026-12-30T16:30:00Z',
      'sequence': 7,
    });

    expect(marker.isDriver, true);
    expect(marker.vehicleDisplayName, 'tracker');
    expect(marker.sequence, 7);
  });

  test('normalizeAadhaar strips spaces and hyphens', () {
    expect(normalizeAadhaar('1234 5678-9012'), '123456789012');
    expect(normalizeAadhaar(' 987654321098 '), '987654321098');
  });
}
