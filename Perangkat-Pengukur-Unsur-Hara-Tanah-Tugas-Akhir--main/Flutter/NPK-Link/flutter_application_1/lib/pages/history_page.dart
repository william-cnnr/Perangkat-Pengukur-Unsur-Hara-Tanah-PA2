// --- history_page.dart (final) ---
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:intl/intl.dart';
import 'package:geolocator/geolocator.dart';

import '../auth_provider.dart';
import '../ble_provider.dart';
import '../sensor_data.dart';
import '../widgets/note_dialog.dart';
import '../widgets/sync_dialog.dart';
import 'dashboard_page.dart';

class HistoryPage extends StatefulWidget {
  const HistoryPage({super.key});

  @override
  State<HistoryPage> createState() => _HistoryPageState();
}

class _HistoryPageState extends State<HistoryPage> {
  final TextEditingController _searchController = TextEditingController();

  @override
  void dispose() {
    _searchController.dispose();
    super.dispose();
  }

  List<SensorData> _filterHistory(List<SensorData> list, String query) {
    final q = query.trim().toLowerCase();
    if (q.isEmpty) return list;
    final df = DateFormat.yMd().add_Hms();
    return list.where((d) {
      final ts = df.format(d.timestamp);
      final note = (d.note ?? '').trim();
      final haystack = <String>[
        ts,
        'n ${d.n}',
        'p ${d.p}',
        'k ${d.k}',
        'ph ${d.ph}',
        'ec ${d.ec}',
        'temp ${d.temp}',
        'hum ${d.hum}',
        note
      ].join(' ').toLowerCase();
      return haystack.contains(q);
    }).toList();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: const Color(0xFF0F172A),
      appBar: _buildCustomAppBar(),
      body: Consumer<BleProvider>(
        builder: (context, provider, child) {
          final allHistory = provider.historyList;
          final filtered = _filterHistory(allHistory, _searchController.text);
          final selectedCount = allHistory.where((d) => d.isSelected).length;

          return Column(
            children: [
              _buildModernSearchBar(),
              _buildSyncButtonArea(provider, selectedCount),
              _buildHistoryList(filtered, allHistory, provider),
            ],
          );
        },
      ),
      floatingActionButtonLocation: FloatingActionButtonLocation.centerDocked,
      floatingActionButton: FloatingActionButton(
        backgroundColor: Colors.blueAccent,
        onPressed: () {},
        child: const Icon(Icons.history_edu, color: Colors.white),
      ),
      bottomNavigationBar: BottomAppBar(
        shape: const CircularNotchedRectangle(),
        color: Colors.white.withOpacity(0.05),
        child: Row(
          mainAxisAlignment: MainAxisAlignment.spaceAround,
          children: [
            IconButton(
              icon: const Icon(Icons.dashboard, color: Colors.white60),
              onPressed: () => Navigator.pushReplacement(
                context,
                MaterialPageRoute(builder: (_) => const DashboardPage()),
              ),
            ),
            const SizedBox(width: 40),
            IconButton(
              icon: const Icon(Icons.history, color: Colors.white),
              onPressed: () {},
            ),
          ],
        ),
      ),
    );
  }

  PreferredSizeWidget _buildCustomAppBar() {
    return AppBar(
      title: const Text("History Data", style: TextStyle(fontWeight: FontWeight.bold, color: Colors.white)),
      backgroundColor: Colors.transparent,
      elevation: 0,
      centerTitle: true,
      iconTheme: const IconThemeData(color: Colors.white),
    );
  }

  Widget _buildModernSearchBar() {
    return Container(
      margin: const EdgeInsets.fromLTRB(16, 16, 16, 8),
      decoration: BoxDecoration(
        color: Colors.white.withOpacity(0.05),
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: Colors.white.withOpacity(0.1)),
      ),
      child: TextField(
        controller: _searchController,
        onChanged: (_) => setState(() {}),
        style: const TextStyle(color: Colors.white),
        decoration: InputDecoration(
          hintText: 'Cari data...',
          hintStyle: TextStyle(color: Colors.white.withOpacity(0.3)),
          prefixIcon: const Icon(Icons.search, color: Colors.greenAccent),
          suffixIcon: _searchController.text.isNotEmpty
              ? IconButton(
                  icon: const Icon(Icons.clear, color: Colors.white),
                  onPressed: () => setState(() => _searchController.clear()),
                )
              : null,
          border: InputBorder.none,
          contentPadding: const EdgeInsets.symmetric(horizontal: 20, vertical: 15),
        ),
      ),
    );
  }

  Widget _buildSyncButtonArea(BleProvider provider, int selectedCount) {
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
      child: ElevatedButton.icon(
        style: ElevatedButton.styleFrom(
          backgroundColor: selectedCount > 0 ? Colors.greenAccent : Colors.grey.withOpacity(0.2),
          foregroundColor: Colors.black,
          minimumSize: const Size(double.infinity, 50),
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(15)),
        ),
        icon: provider.isSyncing
            ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(color: Colors.black, strokeWidth: 2))
            : const Icon(Icons.cloud_upload),
        label: Text(provider.isSyncing ? "Mengirim ke Server..." : "Sync Selected ($selectedCount)"),
        onPressed: (selectedCount == 0 || provider.isSyncing) ? null : () => _handleSync(provider),
      ),
    );
  }

  Widget _buildHistoryList(List<SensorData> filtered, List<SensorData> allHistory, BleProvider provider) {
    return Expanded(
      child: filtered.isEmpty
          ? const Center(child: Text("Data tidak ditemukan", style: TextStyle(color: Colors.white30)))
          : ListView.builder(
              padding: const EdgeInsets.only(bottom: 20),
              itemCount: filtered.length,
              itemBuilder: (ctx, i) => _buildHistoryCard(filtered[i], allHistory.indexOf(filtered[i]), provider),
            ),
    );
  }

  Widget _buildHistoryCard(SensorData data, int index, BleProvider provider) {
    return Container(
      margin: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
      decoration: BoxDecoration(
        color: Colors.white.withOpacity(0.03),
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: Colors.white.withOpacity(0.05)),
      ),
      child: ListTile(
        leading: Checkbox(
          value: data.isSelected,
          activeColor: Colors.greenAccent,
          onChanged: (_) => provider.toggleItemSelection(index),
        ),
        title: Text(
          "N:${data.n.toInt()} P:${data.p.toInt()} K:${data.k.toInt()}",
          style: const TextStyle(color: Colors.white, fontWeight: FontWeight.bold),
        ),
        subtitle: Text(
          "${DateFormat.yMd().add_Hms().format(data.timestamp)}\npH: ${data.ph} | T: ${data.temp}°C",
          style: TextStyle(color: Colors.white.withOpacity(0.5)),
        ),
        trailing: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            IconButton(
              icon: const Icon(Icons.edit_note, color: Colors.blueAccent),
              onPressed: () => _editNote(index, data),
            ),
            IconButton(
              icon: const Icon(Icons.delete, color: Colors.redAccent),
              onPressed: () => provider.deleteByIndex(index),
            ),
          ],
        ),
      ),
    );
  }

  // ---------- SYNC ----------
  void _handleSync(BleProvider ble) async {
    final auth = context.read<AuthProvider>();

    final selectedData = ble.historyList.where((d) => d.isSelected).toList();
    if (selectedData.isEmpty) return;

    final missingLocation = selectedData.where((d) => d.latitude == null || d.longitude == null).toList();

    String? locationInput;

    if (missingLocation.isNotEmpty) {
      locationInput = await _showLocationDialog(
        context,
        missingLocation.length,
        ble,
        missingLocation,
      );
      if (locationInput == null) return;
    }

    final result = await showDialog<Map<String, String>?>(
      context: context,
      builder: (_) => const SyncDialog(),
    );

    if (result == null || auth.serverUrl == null) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Sinkronisasi dibatalkan atau server tidak diatur.')),
        );
      }
      return;
    }

    final projectName = result['projectName']?.trim();
    if (projectName == null || projectName.isEmpty) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Nama projek tidak boleh kosong.')),
        );
      }
      return;
    }

    if (locationInput != null && locationInput.isNotEmpty && locationInput != 'skip') {
      final parts = locationInput.split(',').map((s) => s.trim()).toList();
      if (parts.length == 2) {
        final lat = double.tryParse(parts[0]);
        final lng = double.tryParse(parts[1]);
        if (lat != null && lng != null) {
          for (var data in missingLocation) {
            ble.updateLocationForData(data, lat, lng);
          }
        }
      }
    }

    final msg = await ble.syncDataToServer(
      auth.username ?? "Unknown",
      auth.serverUrl!,
      projectName,
      auth.token ?? "local_session_token",
    );

    if (mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(msg)),
      );
    }
  }

  // ---------- DIALOG LOKASI ----------
  Future<String?> _showLocationDialog(
    BuildContext context,
    int count,
    BleProvider _,
    List<SensorData> __,
  ) async {
    final controller = TextEditingController();

    return showDialog<String>(
      context: context,
      barrierDismissible: false,
      builder: (_) => AlertDialog(
        title: Text('⚠️ $count data tidak punya lokasi'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text(
              'Isi koordinat (Latitude, Longitude) atau deteksi otomatis.',
              style: TextStyle(fontSize: 14),
            ),
            const SizedBox(height: 10),
            TextField(
              controller: controller,
              decoration: const InputDecoration(
                hintText: 'Contoh: -6.1234, 106.5678',
                border: OutlineInputBorder(),
                prefixIcon: Icon(Icons.location_on),
              ),
            ),
            const SizedBox(height: 10),
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                TextButton.icon(
                  onPressed: () async {
                    try {
                      LocationPermission permission = await Geolocator.checkPermission();
                      if (permission == LocationPermission.denied) {
                        permission = await Geolocator.requestPermission();
                      }
                      if (permission == LocationPermission.deniedForever) {
                        ScaffoldMessenger.of(context).showSnackBar(
                          const SnackBar(content: Text('Izin lokasi ditolak permanen.')),
                        );
                        return;
                      }
                      Position pos = await Geolocator.getCurrentPosition(
                        desiredAccuracy: LocationAccuracy.high,
                      );
                      controller.text = '${pos.latitude}, ${pos.longitude}';
                    } catch (e) {
                      ScaffoldMessenger.of(context).showSnackBar(
                        SnackBar(content: Text('Gagal deteksi: $e')),
                      );
                    }
                  },
                  icon: const Icon(Icons.gps_fixed),
                  label: const Text('Deteksi Otomatis'),
                ),
              ],
            ),
          ],
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, null),
            child: const Text('Batal'),
          ),
          TextButton(
            onPressed: () {
              final text = controller.text.trim();
              if (text.isNotEmpty) {
                Navigator.pop(context, text);
              } else {
                Navigator.pop(context, 'skip');
              }
            },
            child: const Text('Gunakan'),
          ),
        ],
      ),
    );
  }

  // ---------- EDIT NOTE ----------
  void _editNote(int index, SensorData data) async {
    final updated = await showDialog<String?>(
      context: context,
      builder: (_) => NoteDialog(
        title: 'Edit Note',
        initialValue: data.note,
        helperText: 'Simpan catatan untuk data ini',
      ),
    );
    if (updated != null && mounted) {
      context.read<BleProvider>().updateNoteByIndex(index, updated);
    }
  }
}