// lib/pages/login_page.dart
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../auth_provider.dart';
import '../main.dart';

class LoginPage extends StatefulWidget {
  const LoginPage({super.key});

  @override
  State<LoginPage> createState() => _LoginPageState();
}

class _LoginPageState extends State<LoginPage> {
  final TextEditingController _userController = TextEditingController();
  final TextEditingController _urlController = TextEditingController();

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: Container(
        decoration: const BoxDecoration(
          gradient: LinearGradient(
            begin: Alignment.topLeft,
            end: Alignment.bottomRight,
            colors: [Color(0xFF0F172A), Color(0xFF1E293B)],
          ),
        ),
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.symmetric(horizontal: 30),
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Container(
                  padding: const EdgeInsets.all(25),
                  decoration: BoxDecoration(
                    color: Colors.white.withOpacity(0.05),
                    shape: BoxShape.circle,
                    border: Border.all(color: Colors.greenAccent.withOpacity(0.3), width: 2),
                    boxShadow: [
                      BoxShadow(color: Colors.greenAccent.withOpacity(0.2), blurRadius: 20),
                    ],
                  ),
                  child: const Icon(Icons.hub_rounded, size: 80, color: Colors.greenAccent),
                ),
                const SizedBox(height: 50),
                
                _buildModernTextField(_userController, "Nama / NIM", Icons.person_outline),
                const SizedBox(height: 20),
                _buildModernTextField(_urlController, "Server URL", Icons.link, isUrl: true),
                
                const SizedBox(height: 40),

                GestureDetector(
                  onTap: () => _handleLogin(),
                  child: Container(
                    width: double.infinity,
                    height: 55,
                    decoration: BoxDecoration(
                      gradient: const LinearGradient(colors: [Colors.green, Colors.teal]),
                      borderRadius: BorderRadius.circular(15),
                      boxShadow: [BoxShadow(color: Colors.green.withOpacity(0.3), blurRadius: 10, offset: const Offset(0, 5))],
                    ),
                    child: const Center(
                      child: Text("LOGIN", style: TextStyle(color: Colors.white, fontSize: 16, fontWeight: FontWeight.bold)),
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildModernTextField(TextEditingController controller, String label, IconData icon, {bool isUrl = false}) {
    return TextField(
      controller: controller,
      keyboardType: isUrl ? TextInputType.url : TextInputType.text,
      style: const TextStyle(color: Colors.white),
      decoration: InputDecoration(
        labelText: label,
        labelStyle: TextStyle(color: Colors.white.withOpacity(0.6)),
        prefixIcon: Icon(icon, color: Colors.greenAccent),
        filled: true,
        fillColor: Colors.white.withOpacity(0.05),
        enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(15), borderSide: BorderSide.none),
        focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(15), borderSide: const BorderSide(color: Colors.greenAccent)),
      ),
    );
  }

  void _handleLogin() {
    final user = _userController.text.trim();
    final url = _urlController.text.trim();
    if (user.isNotEmpty && url.isNotEmpty) {
      // Mengirimkan token lokal dummy agar lolos validasi tanpa harus memanggil endpoint login server
      Provider.of<AuthProvider>(context, listen: false).login(
        username: user, 
        token: "local_session_token", 
        serverUrl: url,
      );
      Navigator.pushReplacement(context, MaterialPageRoute(builder: (_) => const MainNavigator()));
    }
  }
}