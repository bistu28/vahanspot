import 'dart:typed_data';

class ApiException implements Exception {
  ApiException(this.message, {this.statusCode = 0});

  final String message;
  final int statusCode;

  @override
  String toString() => message;
}

class Account {
  const Account({
    required this.id,
    required this.name,
    required this.email,
    required this.role,
    required this.sharingEnabled,
    this.vehicleName,
    this.vehicleRegNumber,
    this.vehicleType,
    this.aadhaarMasked,
    this.hasAadhaarDocument = false,
    this.driverApprovalStatus,
    this.approvedAt,
    this.rejectionReason,
  });

  final String id;
  final String name;
  final String email;
  final String role;
  final bool sharingEnabled;
  final String? vehicleName;
  final String? vehicleRegNumber;
  final String? vehicleType;
  final String? aadhaarMasked;
  final bool hasAadhaarDocument;
  final String? driverApprovalStatus;
  final String? approvedAt;
  final String? rejectionReason;

  bool get isDriver => role == 'driver';
  bool get isAdmin => role == 'admin';
  bool get isApprovedDriver => isDriver && driverApprovalStatus == 'approved';
  bool get isUnapprovedDriver => isDriver && driverApprovalStatus != 'approved';
  bool get isRejectedDriver => isDriver && driverApprovalStatus == 'rejected';

  Account copyWith({
    bool? sharingEnabled,
    String? driverApprovalStatus,
    String? rejectionReason,
  }) =>
      Account(
        id: id,
        name: name,
        email: email,
        role: role,
        sharingEnabled: sharingEnabled ?? this.sharingEnabled,
        vehicleName: vehicleName,
        vehicleRegNumber: vehicleRegNumber,
        vehicleType: vehicleType,
        aadhaarMasked: aadhaarMasked,
        hasAadhaarDocument: hasAadhaarDocument,
        driverApprovalStatus: driverApprovalStatus ?? this.driverApprovalStatus,
        approvedAt: approvedAt,
        rejectionReason: rejectionReason ?? this.rejectionReason,
      );

  factory Account.fromJson(Map<String, dynamic> json) => Account(
        id: json['id']?.toString() ?? '',
        name: json['name']?.toString() ?? 'User',
        email: json['email']?.toString() ?? '',
        role: json['role']?.toString() ?? 'user',
        sharingEnabled: json['sharing_enabled'] == true,
        vehicleName: json['vehicle_name']?.toString(),
        vehicleRegNumber: json['vehicle_reg_number']?.toString(),
        vehicleType: json['vehicle_type']?.toString(),
        aadhaarMasked: json['aadhaar_masked']?.toString(),
        hasAadhaarDocument: json['has_aadhaar_document'] == true,
        driverApprovalStatus: json['driver_approval_status']?.toString(),
        approvedAt: json['approved_at']?.toString(),
        rejectionReason: json['rejection_reason']?.toString(),
      );

  Map<String, dynamic> toJson() => {
        'id': id,
        'name': name,
        'email': email,
        'role': role,
        'sharing_enabled': sharingEnabled,
        'vehicle_name': vehicleName,
        'vehicle_reg_number': vehicleRegNumber,
        'vehicle_type': vehicleType,
        'aadhaar_masked': aadhaarMasked,
        'has_aadhaar_document': hasAadhaarDocument,
        'driver_approval_status': driverApprovalStatus,
        'approved_at': approvedAt,
        'rejection_reason': rejectionReason,
      };
}

class LiveMarker {
  const LiveMarker({
    required this.id,
    required this.role,
    required this.latitude,
    required this.longitude,
    required this.observedAt,
    required this.sequence,
    this.name,
    this.vehicleName,
    this.vehicleRegNumber,
    this.vehicleType,
  });

  final String id;
  final String role;
  final double latitude;
  final double longitude;
  final String observedAt;
  final int sequence;
  final String? name;
  final String? vehicleName;
  final String? vehicleRegNumber;
  final String? vehicleType;

  bool get isDriver => role == 'driver';

  String get vehicleDisplayName {
    final nameTrimmed = vehicleName?.trim() ?? '';
    if (nameTrimmed.isNotEmpty) return nameTrimmed;
    final regTrimmed = vehicleRegNumber?.trim() ?? '';
    if (regTrimmed.isNotEmpty) return regTrimmed;
    return 'Vehicle';
  }

  factory LiveMarker.fromJson(Map<String, dynamic> json) {
    double readDouble(String key) {
      final v = json[key];
      if (v is num) return v.toDouble();
      return double.tryParse(v?.toString() ?? '') ?? 0;
    }

    int readInt(String key) {
      final v = json[key];
      if (v is num) return v.toInt();
      return int.tryParse(v?.toString() ?? '') ?? 0;
    }

    return LiveMarker(
      id: json['id']?.toString() ?? '',
      role: json['role']?.toString() ?? 'user',
      latitude: readDouble('latitude'),
      longitude: readDouble('longitude'),
      observedAt: json['observed_at']?.toString() ?? '',
      sequence: readInt('sequence'),
      name: json['name']?.toString(),
      vehicleName: json['vehicle_name']?.toString(),
      vehicleRegNumber: json['vehicle_reg_number']?.toString(),
      vehicleType: json['vehicle_type']?.toString(),
    );
  }
}

class LocationSample {
  const LocationSample({
    required this.latitude,
    required this.longitude,
    required this.observedAt,
    this.accuracy,
    this.speed,
    this.bearing,
    this.altitude,
    this.deviceInfo,
    this.trackingSessionId,
  });

  final double latitude;
  final double longitude;
  final String observedAt;
  final double? accuracy;
  final double? speed;
  final double? bearing;
  final double? altitude;
  final String? deviceInfo;
  final String? trackingSessionId;

  Map<String, dynamic> toJson() => {
        'latitude': latitude,
        'longitude': longitude,
        'observed_at': observedAt,
        if (accuracy != null) 'accuracy': accuracy,
        if (speed != null) 'speed': speed,
        if (bearing != null) 'bearing': bearing,
        if (altitude != null) 'altitude': altitude,
        if (deviceInfo != null) 'device_info': deviceInfo,
        if (trackingSessionId != null) 'tracking_session_id': trackingSessionId,
      };

  factory LocationSample.fromJson(Map<String, dynamic> json) {
    double? optDouble(String key) {
      final v = json[key];
      if (v == null) return null;
      if (v is num) return v.toDouble();
      return double.tryParse(v.toString());
    }

    return LocationSample(
      latitude: optDouble('latitude') ?? 0,
      longitude: optDouble('longitude') ?? 0,
      observedAt: json['observed_at']?.toString() ?? '',
      accuracy: optDouble('accuracy'),
      speed: optDouble('speed'),
      bearing: optDouble('bearing'),
      altitude: optDouble('altitude'),
      deviceInfo: json['device_info']?.toString(),
      trackingSessionId: json['tracking_session_id']?.toString(),
    );
  }
}

class PickedDocument {
  const PickedDocument({
    required this.name,
    required this.bytes,
    required this.extension,
  });

  final String name;
  final Uint8List bytes;
  final String extension;

  int get sizeBytes => bytes.length;
}
