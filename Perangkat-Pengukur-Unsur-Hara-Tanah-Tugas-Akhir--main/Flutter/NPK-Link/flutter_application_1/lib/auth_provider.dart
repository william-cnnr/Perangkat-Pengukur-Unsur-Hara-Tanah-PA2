// lib/auth_provider.dart
import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';

class AuthProvider extends ChangeNotifier {
  String? _username;
  String? _token;
  String? _serverUrl;

  String? get username => _username;
  String? get token => _token;
  String? get serverUrl => _serverUrl;

  bool get isLoggedIn => (_username != null && _username!.trim().isNotEmpty && _serverUrl != null && _serverUrl!.trim().isNotEmpty);

  AuthProvider() {
    _load();
  }

  Future<void> _load() async {
    final prefs = await SharedPreferences.getInstance();
    _username = prefs.getString('username');
    _token = prefs.getString('nutrisync_token');
    _serverUrl = prefs.getString('server_url');
    notifyListeners();
  }

  Future<void> login({
    required String username,
    String? token,
    required String serverUrl,
  }) async {
    final u = username.trim();
    final t = (token != null && token.trim().isNotEmpty) ? token.trim() : "local_device_token";
    final s = serverUrl.trim();

    final prefs = await SharedPreferences.getInstance();
    await prefs.setString('username', u);
    await prefs.setString('nutrisync_token', t);
    await prefs.setString('server_url', s);

    _username = u;
    _token = t;
    _serverUrl = s;
    notifyListeners();
  }

  Future<void> logout() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.remove('username');
    await prefs.remove('nutrisync_token');
    await prefs.remove('server_url');

    _username = null;
    _token = null;
    _serverUrl = null;
    notifyListeners();
  }
}