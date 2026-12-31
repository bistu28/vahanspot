import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import '../../core/app_theme.dart';
import '../../core/formatters.dart';
import '../../data/models/vahanspot_models.dart';
import '../view_models/app_view_model.dart';

class AuthSheet extends StatefulWidget {
  const AuthSheet({
    super.key,
    required this.viewModel,
    this.initialRole = 'user',
  });

  final AppViewModel viewModel;
  final String initialRole;

  @override
  State<AuthSheet> createState() => _AuthSheetState();
}

class _AuthSheetState extends State<AuthSheet> {
  final _formKey = GlobalKey<FormState>();
  final _nameCtrl = TextEditingController();
  final _emailCtrl = TextEditingController();
  final _passwordCtrl = TextEditingController();
  final _confirmCtrl = TextEditingController();
  final _regNoCtrl = TextEditingController();
  final _aadhaarCtrl = TextEditingController();

  bool _isRegister = false;
  late String _role;
  String? _vehicleName;
  PickedDocument? _aadhaarDoc;
  String? _localError;
  bool _obscurePassword = true;

  @override
  void initState() {
    super.initState();
    _role = widget.initialRole == 'driver' ? 'driver' : 'user';
    widget.viewModel.clearAuthError();
  }

  @override
  void dispose() {
    _nameCtrl.dispose();
    _emailCtrl.dispose();
    _passwordCtrl.dispose();
    _confirmCtrl.dispose();
    _regNoCtrl.dispose();
    _aadhaarCtrl.dispose();
    super.dispose();
  }

  Future<void> _pickAadhaarDocument() async {
    setState(() => _localError = null);
    try {
      final picked = await FilePicker.pickFile(
        dialogTitle: 'Select Aadhaar Image or PDF',
        type: FileType.custom,
        allowedExtensions: const ['jpg', 'jpeg', 'png', 'webp', 'pdf'],
      );
      if (picked == null) return;

      final bytes = await picked.readAsBytes();
      if (bytes.length > 5 * 1024 * 1024) {
        if (mounted) {
          setState(() =>
              _localError = 'The Aadhaar document must be 5 MB or smaller.');
        }
        return;
      }

      if (mounted) {
        setState(() {
          _aadhaarDoc = PickedDocument(
            name: picked.name,
            bytes: bytes,
            extension: (picked.extension ?? '').toLowerCase(),
          );
        });
      }
    } catch (_) {
      if (mounted) {
        setState(() => _localError = 'Could not open file picker.');
      }
    }
  }

  Future<void> _submit() async {
    setState(() => _localError = null);
    if (!(_formKey.currentState?.validate() ?? false)) return;

    if (!_isRegister) {
      final ok = await widget.viewModel.login(
        email: _emailCtrl.text,
        password: _passwordCtrl.text,
        role: _role,
      );
      if (ok && mounted) Navigator.pop(context, true);
      return;
    }

    String? cleanAadhaar;
    if (_role == 'driver') {
      cleanAadhaar = normalizeAadhaar(_aadhaarCtrl.text);
      if (!RegExp(r'^\d{12}$').hasMatch(cleanAadhaar)) {
        setState(() =>
            _localError = 'Please enter a valid 12-digit Aadhaar number.');
        return;
      }
      if (_aadhaarDoc == null) {
        setState(() => _localError =
            'Please upload your Aadhaar image or PDF document for KYC.');
        return;
      }
    }

    final ok = await widget.viewModel.register(
      name: _nameCtrl.text,
      email: _emailCtrl.text,
      password: _passwordCtrl.text,
      passwordConfirmation: _confirmCtrl.text,
      role: _role,
      vehicleName: _role == 'driver' ? _vehicleName : null,
      vehicleRegNumber: _role == 'driver' ? _regNoCtrl.text : null,
      vehicleType: _role == 'driver' ? 'Public Transport' : null,
      aadhaarNumber: cleanAadhaar,
      aadhaarDocument: _role == 'driver' ? _aadhaarDoc : null,
    );
    if (ok && mounted) Navigator.pop(context, true);
  }

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: widget.viewModel,
      builder: (context, _) {
        final vm = widget.viewModel;
        final error = _localError ?? vm.authError;

        return DraggableScrollableSheet(
          expand: false,
          initialChildSize: _isRegister && _role == 'driver' ? 0.92 : 0.72,
          minChildSize: 0.45,
          maxChildSize: 0.96,
          builder: (_, scrollController) {
            return Container(
              decoration: const BoxDecoration(
                color: Colors.white,
                borderRadius: BorderRadius.vertical(top: Radius.circular(22)),
              ),
              child: ListView(
                controller: scrollController,
                padding: EdgeInsets.fromLTRB(
                  20,
                  12,
                  20,
                  MediaQuery.of(context).viewInsets.bottom + 24,
                ),
                children: [
                  Center(
                    child: Container(
                      width: 40,
                      height: 4,
                      margin: const EdgeInsets.only(bottom: 14),
                      decoration: BoxDecoration(
                        color: AppColors.border,
                        borderRadius: BorderRadius.circular(999),
                      ),
                    ),
                  ),
                  Text(
                    'VAHANSPOT ${_role.toUpperCase()} ACCOUNT',
                    style: const TextStyle(
                      fontSize: 11,
                      fontWeight: FontWeight.w800,
                      letterSpacing: 1,
                      color: AppColors.accent,
                    ),
                  ),
                  const SizedBox(height: 4),
                  Text(
                    _isRegister ? 'Create your account.' : 'Welcome back.',
                    style: const TextStyle(
                      fontSize: 24,
                      fontWeight: FontWeight.w800,
                      color: AppColors.primary,
                    ),
                  ),
                  const SizedBox(height: 14),
                  SegmentedButton<bool>(
                    segments: const [
                      ButtonSegment(value: false, label: Text('Sign in')),
                      ButtonSegment(value: true, label: Text('Register')),
                    ],
                    selected: {_isRegister},
                    onSelectionChanged: (sel) {
                      vm.clearAuthError();
                      setState(() {
                        _isRegister = sel.first;
                        _localError = null;
                      });
                    },
                  ),
                  const SizedBox(height: 12),
                  SegmentedButton<String>(
                    segments: const [
                      ButtonSegment(
                        value: 'user',
                        icon: Icon(Icons.person_outline, size: 18),
                        label: Text('User'),
                      ),
                      ButtonSegment(
                        value: 'driver',
                        icon: Icon(Icons.local_shipping_outlined, size: 18),
                        label: Text('Driver'),
                      ),
                    ],
                    selected: {_role},
                    onSelectionChanged: (sel) => setState(() {
                      _role = sel.first;
                      _localError = null;
                    }),
                  ),
                  const SizedBox(height: 16),
                  Form(
                    key: _formKey,
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        if (_isRegister) ...[
                          TextFormField(
                            controller: _nameCtrl,
                            textCapitalization: TextCapitalization.words,
                            decoration: const InputDecoration(
                              labelText: 'Full Name',
                              prefixIcon: Icon(Icons.person_outline),
                            ),
                            validator: (v) =>
                                (v == null || v.trim().isEmpty)
                                    ? 'Enter your name.'
                                    : null,
                          ),
                          const SizedBox(height: 12),
                        ],
                        TextFormField(
                          controller: _emailCtrl,
                          keyboardType: TextInputType.emailAddress,
                          autocorrect: false,
                          decoration: const InputDecoration(
                            labelText: 'Email',
                            prefixIcon: Icon(Icons.email_outlined),
                          ),
                          validator: (v) =>
                              (v == null || !v.contains('@'))
                                  ? 'Enter a valid email address.'
                                  : null,
                        ),
                        const SizedBox(height: 12),
                        TextFormField(
                          controller: _passwordCtrl,
                          obscureText: _obscurePassword,
                          decoration: InputDecoration(
                            labelText: 'Password',
                            prefixIcon: const Icon(Icons.lock_outline),
                            suffixIcon: IconButton(
                              onPressed: () => setState(
                                  () => _obscurePassword = !_obscurePassword),
                              icon: Icon(_obscurePassword
                                  ? Icons.visibility_outlined
                                  : Icons.visibility_off_outlined),
                            ),
                          ),
                          validator: (v) {
                            if (v == null || v.isEmpty) {
                              return 'Enter your password.';
                            }
                            if (_isRegister && v.length < 10) {
                              return 'Password must be at least 10 characters.';
                            }
                            return null;
                          },
                        ),
                        if (_isRegister) ...[
                          const SizedBox(height: 12),
                          TextFormField(
                            controller: _confirmCtrl,
                            obscureText: _obscurePassword,
                            decoration: const InputDecoration(
                              labelText: 'Confirm Password',
                              prefixIcon: Icon(Icons.lock_reset_outlined),
                            ),
                            validator: (v) => v != _passwordCtrl.text
                                ? 'Passwords do not match.'
                                : null,
                          ),
                        ],
                        if (_isRegister && _role == 'driver') ...[
                          const SizedBox(height: 16),
                          Container(
                            padding: const EdgeInsets.all(14),
                            decoration: BoxDecoration(
                              color: AppColors.surfaceMuted,
                              borderRadius: BorderRadius.circular(12),
                              border: Border.all(color: AppColors.border),
                            ),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.stretch,
                              children: [
                                const Text(
                                  'DRIVER & AADHAAR KYC DETAILS',
                                  style: TextStyle(
                                    fontSize: 11,
                                    fontWeight: FontWeight.w800,
                                    letterSpacing: 0.7,
                                    color: AppColors.primary,
                                  ),
                                ),
                                const SizedBox(height: 12),
                                DropdownButtonFormField<String>(
                                  initialValue: _vehicleName,
                                  decoration: const InputDecoration(
                                    labelText: 'Vehicle Name',
                                    fillColor: Colors.white,
                                  ),
                                  items: const [
                                    DropdownMenuItem(
                                        value: 'maximo', child: Text('maximo')),
                                    DropdownMenuItem(
                                        value: 'tracker',
                                        child: Text('tracker')),
                                    DropdownMenuItem(
                                        value: 'auto', child: Text('auto')),
                                  ],
                                  onChanged: (v) =>
                                      setState(() => _vehicleName = v),
                                ),
                                const SizedBox(height: 10),
                                TextFormField(
                                  controller: _regNoCtrl,
                                  textCapitalization:
                                      TextCapitalization.characters,
                                  decoration: const InputDecoration(
                                    labelText: 'Registration Number',
                                    hintText: 'e.g. AS-11-DC-4821',
                                    fillColor: Colors.white,
                                  ),
                                ),
                                const SizedBox(height: 10),
                                TextFormField(
                                  initialValue: 'Public Transport',
                                  readOnly: true,
                                  decoration: const InputDecoration(
                                    labelText: 'Vehicle Type',
                                    fillColor: Colors.white,
                                  ),
                                ),
                                const SizedBox(height: 10),
                                TextFormField(
                                  controller: _aadhaarCtrl,
                                  keyboardType: TextInputType.number,
                                  maxLength: 14,
                                  decoration: const InputDecoration(
                                    labelText: 'Aadhaar KYC Number',
                                    hintText: '12-digit Aadhaar number',
                                    fillColor: Colors.white,
                                    counterText: '',
                                  ),
                                  validator: (v) {
                                    final digits = normalizeAadhaar(v ?? '');
                                    if (!RegExp(r'^\d{12}$').hasMatch(digits)) {
                                      return 'Enter a valid 12-digit Aadhaar number.';
                                    }
                                    return null;
                                  },
                                ),
                                const SizedBox(height: 12),
                                OutlinedButton.icon(
                                  onPressed: _pickAadhaarDocument,
                                  icon: Icon(
                                    _aadhaarDoc == null
                                        ? Icons.upload_file_rounded
                                        : Icons.check_circle_outline,
                                    color: _aadhaarDoc == null
                                        ? AppColors.primary
                                        : AppColors.emerald,
                                  ),
                                  label: Text(
                                    _aadhaarDoc == null
                                        ? 'Upload Aadhaar Image / PDF'
                                        : '${_aadhaarDoc!.name} (${(_aadhaarDoc!.sizeBytes / 1024).toStringAsFixed(0)} KB)',
                                    overflow: TextOverflow.ellipsis,
                                  ),
                                  style: OutlinedButton.styleFrom(
                                    minimumSize: const Size.fromHeight(46),
                                    side: BorderSide(
                                      color: _aadhaarDoc == null
                                          ? AppColors.border
                                          : AppColors.emerald,
                                    ),
                                  ),
                                ),
                                const SizedBox(height: 4),
                                const Text(
                                  'JPG, PNG, WebP, or PDF (max 5 MB). Admin approval is required before going live.',
                                  style: TextStyle(
                                    fontSize: 11,
                                    color: AppColors.textMuted,
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ],
                        if (error != null) ...[
                          const SizedBox(height: 12),
                          Container(
                            padding: const EdgeInsets.all(10),
                            decoration: BoxDecoration(
                              color: const Color(0xFFFEF2F2),
                              borderRadius: BorderRadius.circular(8),
                              border:
                                  Border.all(color: const Color(0xFFFECACA)),
                            ),
                            child: Text(
                              error,
                              style: const TextStyle(
                                color: AppColors.driverRed,
                                fontSize: 12.5,
                                fontWeight: FontWeight.w600,
                              ),
                            ),
                          ),
                        ],
                        const SizedBox(height: 16),
                        ElevatedButton(
                          onPressed: vm.authSubmitting ? null : _submit,
                          child: vm.authSubmitting
                              ? const SizedBox(
                                  height: 20,
                                  width: 20,
                                  child: CircularProgressIndicator(
                                    strokeWidth: 2,
                                    color: Colors.white,
                                  ),
                                )
                              : Text(_isRegister ? 'Create account' : 'Sign in'),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            );
          },
        );
      },
    );
  }
}
