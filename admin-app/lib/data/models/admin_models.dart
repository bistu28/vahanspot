import 'dart:typed_data';

class ApiException implements Exception {
  ApiException(this.message, {this.statusCode = 0});

  final String message;
  final int statusCode;

  @override
  String toString() => message;
}

class AdminAccount {
  const AdminAccount({
    required this.id,
    required this.name,
    required this.email,
    required this.role,
  });

  final String id;
  final String name;
  final String email;
  final String role;

  factory AdminAccount.fromJson(Map<String, dynamic> json) => AdminAccount(
        id: json['id']?.toString() ?? '',
        name: json['name']?.toString() ?? 'Admin',
        email: json['email']?.toString() ?? '',
        role: json['role']?.toString() ?? '',
      );

  Map<String, dynamic> toJson() => {
        'id': id,
        'name': name,
        'email': email,
        'role': role,
      };
}

class AdminStats {
  const AdminStats({
    required this.usersTotal,
    required this.usersOnline,
    required this.usersTracking,
    required this.usersOffline,
    required this.driversTotal,
    required this.driversOnline,
    required this.driversAvailable,
    required this.driversBusy,
    required this.driversOffline,
    required this.driversPending,
    required this.driversRejected,
    this.serverTime,
  });

  final int usersTotal;
  final int usersOnline;
  final int usersTracking;
  final int usersOffline;
  final int driversTotal;
  final int driversOnline;
  final int driversAvailable;
  final int driversBusy;
  final int driversOffline;
  final int driversPending;
  final int driversRejected;
  final String? serverTime;

  static const empty = AdminStats(
    usersTotal: 0,
    usersOnline: 0,
    usersTracking: 0,
    usersOffline: 0,
    driversTotal: 0,
    driversOnline: 0,
    driversAvailable: 0,
    driversBusy: 0,
    driversOffline: 0,
    driversPending: 0,
    driversRejected: 0,
  );

  factory AdminStats.fromJson(Map<String, dynamic> json) {
    final users = (json['users'] as Map<String, dynamic>?) ?? const {};
    final drivers = (json['drivers'] as Map<String, dynamic>?) ?? const {};
    int readInt(Map<String, dynamic> m, String key) {
      final v = m[key];
      if (v is num) return v.toInt();
      return int.tryParse(v?.toString() ?? '') ?? 0;
    }

    return AdminStats(
      usersTotal: readInt(users, 'total'),
      usersOnline: readInt(users, 'online'),
      usersTracking: readInt(users, 'tracking'),
      usersOffline: readInt(users, 'offline'),
      driversTotal: readInt(drivers, 'total'),
      driversOnline: readInt(drivers, 'online'),
      driversAvailable: readInt(drivers, 'available'),
      driversBusy: readInt(drivers, 'busy'),
      driversOffline: readInt(drivers, 'offline'),
      driversPending: readInt(drivers, 'pending'),
      driversRejected: readInt(drivers, 'rejected'),
      serverTime: json['server_time']?.toString(),
    );
  }
}

class DriverRecord {
  const DriverRecord({
    required this.id,
    required this.name,
    required this.email,
    required this.phone,
    required this.vehicleName,
    required this.vehicleRegNumber,
    required this.vehicleType,
    required this.driverStatus,
    required this.driverApprovalStatus,
    required this.currentTripStatus,
    required this.sharingEnabled,
    required this.isOnline,
    required this.isStale,
    required this.hasLocation,
    required this.hasAadhaarDocument,
    required this.deviceInfo,
    required this.accuracy,
    required this.speed,
    required this.bearing,
    this.aadhaarMasked,
    this.aadhaarDocumentName,
    this.aadhaarDocumentMime,
    this.approvedAt,
    this.rejectionReason,
    this.latitude,
    this.longitude,
    this.observedAt,
    this.heartbeatAt,
  });

  final String id;
  final String name;
  final String email;
  final String phone;
  final String vehicleName;
  final String vehicleRegNumber;
  final String vehicleType;
  final String driverStatus;
  final String driverApprovalStatus;
  final String currentTripStatus;
  final bool sharingEnabled;
  final bool isOnline;
  final bool isStale;
  final bool hasLocation;
  final bool hasAadhaarDocument;
  final String deviceInfo;
  final double accuracy;
  final double speed;
  final double bearing;
  final String? aadhaarMasked;
  final String? aadhaarDocumentName;
  final String? aadhaarDocumentMime;
  final String? approvedAt;
  final String? rejectionReason;
  final double? latitude;
  final double? longitude;
  final String? observedAt;
  final String? heartbeatAt;

  bool get isPending => driverApprovalStatus == 'pending';
  bool get isApproved => driverApprovalStatus == 'approved';
  bool get isRejected => driverApprovalStatus == 'rejected';

  DriverRecord copyWith({
    String? driverApprovalStatus,
    String? approvedAt,
    bool clearApprovedAt = false,
    String? rejectionReason,
    bool clearRejectionReason = false,
    bool? sharingEnabled,
    bool? isOnline,
  }) =>
      DriverRecord(
        id: id,
        name: name,
        email: email,
        phone: phone,
        vehicleName: vehicleName,
        vehicleRegNumber: vehicleRegNumber,
        vehicleType: vehicleType,
        driverStatus: driverStatus,
        driverApprovalStatus:
            driverApprovalStatus ?? this.driverApprovalStatus,
        currentTripStatus: currentTripStatus,
        sharingEnabled: sharingEnabled ?? this.sharingEnabled,
        isOnline: isOnline ?? this.isOnline,
        isStale: isStale,
        hasLocation: hasLocation,
        hasAadhaarDocument: hasAadhaarDocument,
        deviceInfo: deviceInfo,
        accuracy: accuracy,
        speed: speed,
        bearing: bearing,
        aadhaarMasked: aadhaarMasked,
        aadhaarDocumentName: aadhaarDocumentName,
        aadhaarDocumentMime: aadhaarDocumentMime,
        approvedAt: clearApprovedAt ? null : (approvedAt ?? this.approvedAt),
        rejectionReason: clearRejectionReason
            ? null
            : (rejectionReason ?? this.rejectionReason),
        latitude: latitude,
        longitude: longitude,
        observedAt: observedAt,
        heartbeatAt: heartbeatAt,
      );

  factory DriverRecord.fromJson(Map<String, dynamic> json) {
    double? readDouble(String key) {
      final v = json[key];
      if (v is num) return v.toDouble();
      return double.tryParse(v?.toString() ?? '');
    }

    return DriverRecord(
      id: json['id']?.toString() ?? json['driver_id']?.toString() ?? '',
      name: json['name']?.toString() ?? 'Unknown Driver',
      email: json['email']?.toString() ?? '',
      phone: json['phone']?.toString() ?? '',
      vehicleName: json['vehicle_name']?.toString() ?? 'Fleet Vehicle',
      vehicleRegNumber: json['vehicle_reg_number']?.toString() ?? 'N/A',
      vehicleType: json['vehicle_type']?.toString() ?? 'Public Transport',
      driverStatus: json['driver_status']?.toString() ?? 'offline',
      driverApprovalStatus:
          json['driver_approval_status']?.toString() ?? 'pending',
      currentTripStatus: json['current_trip_status']?.toString() ?? 'Standby',
      sharingEnabled: json['sharing_enabled'] == true,
      isOnline: json['is_online'] == true,
      isStale: json['is_stale'] == true,
      hasLocation: json['has_location'] == true,
      hasAadhaarDocument: json['has_aadhaar_document'] == true,
      deviceInfo: json['device_info']?.toString() ?? 'Unknown device',
      accuracy: readDouble('accuracy') ?? 0,
      speed: readDouble('speed') ?? 0,
      bearing: readDouble('bearing') ?? 0,
      aadhaarMasked: json['aadhaar_masked']?.toString(),
      aadhaarDocumentName: json['aadhaar_document_name']?.toString(),
      aadhaarDocumentMime: json['aadhaar_document_mime']?.toString(),
      approvedAt: json['approved_at']?.toString(),
      rejectionReason: json['rejection_reason']?.toString(),
      latitude: readDouble('latitude'),
      longitude: readDouble('longitude'),
      observedAt: json['observed_at']?.toString(),
      heartbeatAt: json['heartbeat_at']?.toString(),
    );
  }
}

class UserRecord {
  const UserRecord({
    required this.id,
    required this.name,
    required this.email,
    required this.phone,
    required this.activityStatus,
    required this.sharingEnabled,
    required this.isOnline,
    required this.isStale,
    required this.hasLocation,
    required this.deviceInfo,
    required this.accuracy,
    required this.speed,
    required this.bearing,
    this.latitude,
    this.longitude,
    this.observedAt,
    this.heartbeatAt,
  });

  final String id;
  final String name;
  final String email;
  final String phone;
  final String activityStatus;
  final bool sharingEnabled;
  final bool isOnline;
  final bool isStale;
  final bool hasLocation;
  final String deviceInfo;
  final double accuracy;
  final double speed;
  final double bearing;
  final double? latitude;
  final double? longitude;
  final String? observedAt;
  final String? heartbeatAt;

  factory UserRecord.fromJson(Map<String, dynamic> json) {
    double? readDouble(String key) {
      final v = json[key];
      if (v is num) return v.toDouble();
      return double.tryParse(v?.toString() ?? '');
    }

    return UserRecord(
      id: json['id']?.toString() ?? json['user_id']?.toString() ?? '',
      name: json['name']?.toString() ?? 'Unknown User',
      email: json['email']?.toString() ?? '',
      phone: json['phone']?.toString() ?? '',
      activityStatus: json['activity_status']?.toString() ?? 'Offline',
      sharingEnabled: json['sharing_enabled'] == true,
      isOnline: json['is_online'] == true,
      isStale: json['is_stale'] == true,
      hasLocation: json['has_location'] == true,
      deviceInfo: json['device_info']?.toString() ?? 'Unknown device',
      accuracy: readDouble('accuracy') ?? 0,
      speed: readDouble('speed') ?? 0,
      bearing: readDouble('bearing') ?? 0,
      latitude: readDouble('latitude'),
      longitude: readDouble('longitude'),
      observedAt: json['observed_at']?.toString(),
      heartbeatAt: json['heartbeat_at']?.toString(),
    );
  }
}

class DiagnosticDevice {
  const DiagnosticDevice({
    required this.id,
    required this.name,
    required this.online,
    this.model,
    this.androidVersion,
    this.appVersion,
    this.lastSeenAt,
  });

  final String id;
  final String name;
  final bool online;
  final String? model;
  final String? androidVersion;
  final String? appVersion;
  final String? lastSeenAt;

  factory DiagnosticDevice.fromJson(Map<String, dynamic> json) =>
      DiagnosticDevice(
        id: json['id']?.toString() ?? '',
        name: json['name']?.toString() ?? 'Unnamed Device',
        online: json['online'] == true,
        model: json['model']?.toString(),
        androidVersion: json['android_version']?.toString(),
        appVersion: json['app_version']?.toString(),
        lastSeenAt: json['last_seen_at']?.toString(),
      );
}

class PairingCode {
  const PairingCode({required this.code, required this.expiresAt});

  final String code;
  final String expiresAt;

  factory PairingCode.fromJson(Map<String, dynamic> json) => PairingCode(
        code: json['code']?.toString() ?? '',
        expiresAt: json['expires_at']?.toString() ?? '',
      );
}

class KycDocumentBytes {
  const KycDocumentBytes({
    required this.bytes,
    required this.contentType,
  });

  final Uint8List bytes;
  final String contentType;

  bool get isImage => contentType.toLowerCase().startsWith('image/');
  bool get isPdf => contentType.toLowerCase().contains('pdf');
}
