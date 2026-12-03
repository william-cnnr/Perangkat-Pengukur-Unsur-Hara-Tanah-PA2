import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:fl_chart/fl_chart.dart';

import '../ble_provider.dart';
import '../sensor_data.dart';
import '../widgets/stat_card.dart';
import 'history_page.dart';

class DashboardPage extends StatelessWidget {
  const DashboardPage({super.key});

  @override
  Widget build(BuildContext context) {
    return Consumer<BleProvider>(
      builder: (context, provider, child) {
        final data = provider.currentData;
        final history = provider.historyList;
        final isConnected = provider.connectedDevice != null;
        final isSaving = provider.isSaving;
        final isScanning = provider.isScanning;
        final foundDevices = provider.foundDevices;

        // ==========================================
        // STATUS TANAH
        // ==========================================

        final bool isHealthy =
            data.ph >= 5.5 &&
            data.ph <= 7.5 &&
            data.n > 10 &&
            data.p > 10 &&
            data.k > 10;

        final Color statusColor =
            isHealthy ? Colors.greenAccent : Colors.redAccent;

        final String statusText =
            isHealthy ? "Tanah Sehat" : "Butuh Perhatian";

        return Scaffold(
          backgroundColor: const Color(0xFF0F172A),

          // ==========================================
          // APP BAR
          // ==========================================

          appBar: AppBar(
            title: const Text(
              "Dashboard",
              style: TextStyle(
                color: Colors.white,
                fontWeight: FontWeight.bold,
              ),
            ),
            backgroundColor: const Color(0xFF172036),
            elevation: 0,

            actions: [
              // Status Bluetooth
              Padding(
                padding: const EdgeInsets.only(right: 4),
                child: Icon(
                  isConnected
                      ? Icons.bluetooth_connected
                      : Icons.bluetooth_disabled,
                  color: isConnected
                      ? Colors.greenAccent
                      : Colors.redAccent,
                ),
              ),

              // Tombol Scan
              IconButton(
                icon: isScanning
                    ? const SizedBox(
                        width: 22,
                        height: 22,
                        child: CircularProgressIndicator(
                          strokeWidth: 2,
                          color: Colors.white,
                        ),
                      )
                    : const Icon(
                        Icons.search,
                        color: Colors.white,
                      ),
                onPressed: isScanning
                    ? null
                    : () async {
                        await provider.startScan();
                      },
                tooltip: "Scan perangkat",
              ),

              const SizedBox(width: 4),
            ],
          ),

          // ==========================================
          // BODY
          // ==========================================

          body: Container(
            decoration: const BoxDecoration(
              gradient: LinearGradient(
                begin: Alignment.topCenter,
                end: Alignment.bottomCenter,
                colors: [
                  Color(0xFF1E293B),
                  Color(0xFF0F172A),
                ],
              ),
            ),

            // IMPORTANT:
            // SingleChildScrollView membuat SELURUH halaman
            // bisa discroll.
            child: SafeArea(
              child: SingleChildScrollView(
                physics: const BouncingScrollPhysics(),
                padding: const EdgeInsets.only(
                  top: 8,
                  bottom: 100,
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [

                    // ======================================
                    // STATUS TANAH
                    // ======================================

                    Container(
                      margin: const EdgeInsets.symmetric(
                        horizontal: 16,
                        vertical: 8,
                      ),
                      padding: const EdgeInsets.all(16),
                      decoration: BoxDecoration(
                        color: Colors.white.withOpacity(0.05),
                        borderRadius: BorderRadius.circular(20),
                        border: Border.all(
                          color: statusColor.withOpacity(0.3),
                        ),
                      ),
                      child: Row(
                        children: [

                          // ICON
                          Container(
                            width: 48,
                            height: 48,
                            decoration: BoxDecoration(
                              color: statusColor.withOpacity(0.12),
                              borderRadius: BorderRadius.circular(14),
                            ),
                            child: Icon(
                              Icons.monitor_heart,
                              color: statusColor,
                              size: 28,
                            ),
                          ),

                          const SizedBox(width: 12),

                          // STATUS TANAH
                          Expanded(
                            child: Column(
                              crossAxisAlignment:
                                  CrossAxisAlignment.start,
                              children: [
                                const Text(
                                  "Status Tanah",
                                  maxLines: 1,
                                  overflow:
                                      TextOverflow.ellipsis,
                                  style: TextStyle(
                                    color: Colors.white60,
                                    fontSize: 12,
                                  ),
                                ),

                                const SizedBox(height: 3),

                                Text(
                                  statusText,
                                  maxLines: 1,
                                  overflow:
                                      TextOverflow.ellipsis,
                                  style: TextStyle(
                                    color: statusColor,
                                    fontWeight: FontWeight.bold,
                                    fontSize: 18,
                                  ),
                                ),
                              ],
                            ),
                          ),

                          const SizedBox(width: 10),

                          // KONEKSI
                          Flexible(
                            child: Column(
                              crossAxisAlignment:
                                  CrossAxisAlignment.end,
                              children: [
                                const Text(
                                  "Koneksi",
                                  maxLines: 1,
                                  overflow:
                                      TextOverflow.ellipsis,
                                  style: TextStyle(
                                    color: Colors.white60,
                                    fontSize: 10,
                                  ),
                                ),

                                const SizedBox(height: 3),

                                Text(
                                  provider.connectionStatus,
                                  maxLines: 1,
                                  overflow:
                                      TextOverflow.ellipsis,
                                  textAlign: TextAlign.right,
                                  style: TextStyle(
                                    color: isConnected
                                        ? Colors.greenAccent
                                        : Colors.white54,
                                    fontSize: 11,
                                    fontWeight: FontWeight.bold,
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ],
                      ),
                    ),

                    // ======================================
                    // BLUETOOTH DEVICE
                    // ======================================

                    _BluetoothPanel(
                      provider: provider,
                      isScanning: isScanning,
                      foundDevices: foundDevices,
                    ),

                    // ======================================
                    // GRAFIK
                    // ======================================

                    if (history.isNotEmpty)
                      _buildTrendChart(history),

                    // ======================================
                    // DATA SENSOR
                    // ======================================

                    Padding(
                      padding: const EdgeInsets.fromLTRB(
                        16,
                        8,
                        16,
                        8,
                      ),
                      child: GridView.count(
                        crossAxisCount: 2,
                        crossAxisSpacing: 12,
                        mainAxisSpacing: 12,

                        // Karena berada di dalam
                        // SingleChildScrollView
                        // maka shrinkWrap wajib true.
                        shrinkWrap: true,
                        physics:
                            const NeverScrollableScrollPhysics(),

                        childAspectRatio: 1.15,

                        children: [
                          StatCard(
                            title: "Temp",
                            value:
                                "${data.temp.toStringAsFixed(1)}°C",
                            icon: Icons.thermostat,
                            color: Colors.orange,
                          ),

                          StatCard(
                            title: "Humidity",
                            value:
                                "${data.hum.toStringAsFixed(1)}%",
                            icon: Icons.water_drop,
                            color: Colors.blue,
                          ),

                          StatCard(
                            title: "EC",
                            value:
                                data.ec.toStringAsFixed(0),
                            icon: Icons.bolt,
                            color: Colors.green,
                          ),

                          StatCard(
                            title: "pH",
                            value:
                                data.ph.toStringAsFixed(1),
                            icon: Icons.science,
                            color: Colors.pink,
                          ),

                          StatCard(
                            title: "Nitrogen",
                            value:
                                data.n.toStringAsFixed(0),
                            icon: Icons.grass,
                            color: Colors.red,
                          ),

                          StatCard(
                            title: "Phosphorus",
                            value:
                                data.p.toStringAsFixed(0),
                            icon: Icons.local_florist,
                            color: Colors.indigo,
                          ),

                          StatCard(
                            title: "Potassium",
                            value:
                                data.k.toStringAsFixed(0),
                            icon: Icons.eco,
                            color: Colors.purple,
                          ),

                          StatCard(
                            title: "Lokasi",
                            value:
                                (data.latitude != null &&
                                        data.longitude != null)
                                    ? "${data.latitude!.toStringAsFixed(4)}, "
                                      "${data.longitude!.toStringAsFixed(4)}"
                                    : "-",
                            icon: Icons.location_on,
                            color: Colors.amber,
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),

          // ==========================================
          // TOMBOL SIMPAN
          // ==========================================

          floatingActionButtonLocation:
              FloatingActionButtonLocation.centerDocked,

          floatingActionButton: FloatingActionButton(
            backgroundColor:
                isConnected ? Colors.green.shade600 : Colors.grey,

            onPressed:
                (!isConnected || isSaving)
                    ? null
                    : () async {
                        final result =
                            await provider.saveCurrentDataToHistory();

                        if (!context.mounted) return;

                        ScaffoldMessenger.of(context)
                            .showSnackBar(
                          SnackBar(
                            content: Text(result),
                            duration:
                                const Duration(seconds: 5),
                            backgroundColor:
                                result.contains('✅')
                                    ? Colors.green
                                    : Colors.red,
                          ),
                        );
                      },

            child: isSaving
                ? const SizedBox(
                    width: 20,
                    height: 20,
                    child: CircularProgressIndicator(
                      color: Colors.white,
                      strokeWidth: 2,
                    ),
                  )
                : const Icon(
                    Icons.save_alt,
                    color: Colors.white,
                  ),
          ),

          // ==========================================
          // BOTTOM NAVIGATION
          // ==========================================

          bottomNavigationBar: BottomAppBar(
            shape: const CircularNotchedRectangle(),
            color: const Color(0xFF172036),
            child: SizedBox(
              height: 60,
              child: Row(
                mainAxisAlignment:
                    MainAxisAlignment.spaceAround,
                children: [

                  IconButton(
                    icon: const Icon(
                      Icons.dashboard,
                      color: Colors.white,
                    ),
                    onPressed: () {},
                  ),

                  const SizedBox(width: 40),

                  IconButton(
                    icon: const Icon(
                      Icons.history,
                      color: Colors.white60,
                    ),
                    onPressed: () {
                      Navigator.pushReplacement(
                        context,
                        MaterialPageRoute(
                          builder: (_) =>
                              const HistoryPage(),
                        ),
                      );
                    },
                  ),
                ],
              ),
            ),
          ),
        );
      },
    );
  }

  // ======================================================
  // GRAFIK TREND PH
  // ======================================================

  Widget _buildTrendChart(
    List<SensorData> history,
  ) {
    if (history.isEmpty) {
      return const SizedBox.shrink();
    }

    final List<SensorData> recent = history
        .reversed
        .take(7)
        .toList()
        .reversed
        .toList();

    if (recent.isEmpty) {
      return const SizedBox.shrink();
    }

    final List<FlSpot> spots = [];

    for (int i = 0; i < recent.length; i++) {
      spots.add(
        FlSpot(
          i.toDouble(),
          recent[i].ph,
        ),
      );
    }

    return Container(
      height: 150,
      margin: const EdgeInsets.symmetric(
        horizontal: 16,
        vertical: 8,
      ),
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: Colors.white.withOpacity(0.04),
        borderRadius: BorderRadius.circular(20),
        border: Border.all(
          color: Colors.white.withOpacity(0.05),
        ),
      ),
      child: LineChart(
        LineChartData(
          minY: 0,
          maxY: 14,

          gridData: const FlGridData(
            show: false,
          ),

          titlesData: const FlTitlesData(
            show: false,
          ),

          borderData: FlBorderData(
            show: false,
          ),

          lineBarsData: [
            LineChartBarData(
              spots: spots,
              isCurved: true,
              color: Colors.pinkAccent,
              barWidth: 3,
              dotData: const FlDotData(
                show: true,
              ),
              belowBarData: BarAreaData(
                show: true,
                color: Colors.pinkAccent
                    .withOpacity(0.10),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

// ==========================================================
// BLUETOOTH PANEL
// ==========================================================

class _BluetoothPanel extends StatefulWidget {
  final BleProvider provider;
  final bool isScanning;
  final List<dynamic> foundDevices;

  const _BluetoothPanel({
    required this.provider,
    required this.isScanning,
    required this.foundDevices,
  });

  @override
  State<_BluetoothPanel> createState() =>
      _BluetoothPanelState();
}

class _BluetoothPanelState
    extends State<_BluetoothPanel> {

  // TRUE = terbuka
  // FALSE = minimize
  bool _isExpanded = true;

  @override
  Widget build(BuildContext context) {
    final provider = widget.provider;
    final foundDevices = widget.foundDevices;

    return Container(
      width: double.infinity,
      margin: const EdgeInsets.symmetric(
        horizontal: 16,
        vertical: 8,
      ),
      decoration: BoxDecoration(
        color: Colors.white.withOpacity(0.05),
        borderRadius: BorderRadius.circular(20),
        border: Border.all(
          color: Colors.white.withOpacity(0.06),
        ),
      ),

      child: Column(
        children: [

          // ==========================================
          // HEADER
          // ==========================================

          InkWell(
            borderRadius: BorderRadius.circular(20),
            onTap: () {
              setState(() {
                _isExpanded = !_isExpanded;
              });
            },

            child: Padding(
              padding: const EdgeInsets.symmetric(
                horizontal: 16,
                vertical: 14,
              ),

              child: Row(
                children: [

                  Container(
                    width: 44,
                    height: 44,
                    decoration: BoxDecoration(
                      color: Colors.blueAccent
                          .withOpacity(0.12),
                      borderRadius:
                          BorderRadius.circular(13),
                    ),
                    child: const Icon(
                      Icons.bluetooth,
                      color: Colors.lightBlueAccent,
                      size: 24,
                    ),
                  ),

                  const SizedBox(width: 12),

                  Expanded(
                    child: Column(
                      crossAxisAlignment:
                          CrossAxisAlignment.start,
                      children: [

                        const Text(
                          "Perangkat Bluetooth",
                          maxLines: 1,
                          overflow:
                              TextOverflow.ellipsis,
                          style: TextStyle(
                            color: Colors.white,
                            fontWeight: FontWeight.bold,
                            fontSize: 15,
                          ),
                        ),

                        const SizedBox(height: 3),

                        Text(
                          _isExpanded
                              ? "Kelola koneksi sensor"
                              : provider.connectedDevice != null
                                  ? "Terhubung ke perangkat"
                                  : "Panel diminimalkan",

                          maxLines: 1,
                          overflow:
                              TextOverflow.ellipsis,

                          style: const TextStyle(
                            color: Colors.white54,
                            fontSize: 12,
                          ),
                        ),
                      ],
                    ),
                  ),

                  const SizedBox(width: 8),

                  // TOMBOL MINIMIZE
                  Container(
                    width: 42,
                    height: 42,
                    decoration: BoxDecoration(
                      color: Colors.white
                          .withOpacity(0.05),
                      borderRadius:
                          BorderRadius.circular(14),
                    ),
                    child: Icon(
                      _isExpanded
                          ? Icons.keyboard_arrow_up
                          : Icons.keyboard_arrow_down,
                      color: Colors.white70,
                    ),
                  ),
                ],
              ),
            ),
          ),

          // ==========================================
          // ISI PANEL
          // ==========================================

          if (_isExpanded)
            Padding(
              padding: const EdgeInsets.fromLTRB(
                16,
                0,
                16,
                16,
              ),
              child: Column(
                children: [

                  const Divider(
                    color: Colors.white12,
                    height: 1,
                  ),

                  const SizedBox(height: 12),

                  // SCANNING
                  if (widget.isScanning)
                    Container(
                      width: double.infinity,
                      padding:
                          const EdgeInsets.all(14),
                      decoration: BoxDecoration(
                        color: Colors.blueAccent
                            .withOpacity(0.08),
                        borderRadius:
                            BorderRadius.circular(14),
                      ),
                      child: const Row(
                        children: [

                          SizedBox(
                            width: 18,
                            height: 18,
                            child:
                                CircularProgressIndicator(
                              strokeWidth: 2,
                              color:
                                  Colors.lightBlueAccent,
                            ),
                          ),

                          SizedBox(width: 12),

                          Expanded(
                            child: Text(
                              "Mencari perangkat...",
                              maxLines: 1,
                              overflow:
                                  TextOverflow.ellipsis,
                              style: TextStyle(
                                color: Colors.white70,
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),

                  // TIDAK ADA DEVICE
                  if (!widget.isScanning &&
                      foundDevices.isEmpty)
                    Container(
                      width: double.infinity,
                      padding:
                          const EdgeInsets.all(14),
                      decoration: BoxDecoration(
                        color: Colors.white
                            .withOpacity(0.03),
                        borderRadius:
                            BorderRadius.circular(14),
                      ),
                      child: const Row(
                        children: [

                          Icon(
                            Icons.bluetooth_disabled,
                            color: Colors.white38,
                          ),

                          SizedBox(width: 12),

                          Expanded(
                            child: Text(
                              "Tidak ada perangkat ditemukan.\n"
                              "Tekan ikon 🔍 di bagian atas untuk scan.",
                              style: TextStyle(
                                color: Colors.white54,
                                fontSize: 12,
                                height: 1.4,
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),

                  // DAFTAR DEVICE
                  if (foundDevices.isNotEmpty)
                    ...foundDevices.map(
                      (device) {

                        final isThisConnected =
                            provider.connectedDevice?.id ==
                                device.id;

                        final deviceName =
                            device.platformName
                                    .toString()
                                    .trim()
                                    .isNotEmpty
                                ? device.platformName
                                    .toString()
                                : device.id.toString();

                        return Container(
                          width: double.infinity,
                          margin:
                              const EdgeInsets.only(
                            top: 8,
                          ),
                          padding:
                              const EdgeInsets.all(12),
                          decoration:
                              BoxDecoration(
                            color: isThisConnected
                                ? Colors.greenAccent
                                    .withOpacity(0.08)
                                : Colors.white
                                    .withOpacity(0.03),
                            borderRadius:
                                BorderRadius.circular(
                                    14),
                            border: Border.all(
                              color: isThisConnected
                                  ? Colors.greenAccent
                                      .withOpacity(0.25)
                                  : Colors.white
                                      .withOpacity(
                                          0.05),
                            ),
                          ),

                          child: Row(
                            children: [

                              // BLUETOOTH ICON
                              Container(
                                width: 40,
                                height: 40,
                                decoration:
                                    BoxDecoration(
                                  color: isThisConnected
                                      ? Colors.greenAccent
                                          .withOpacity(
                                              0.12)
                                      : Colors.blueAccent
                                          .withOpacity(
                                              0.10),
                                  borderRadius:
                                      BorderRadius
                                          .circular(12),
                                ),
                                child: Icon(
                                  isThisConnected
                                      ? Icons
                                          .bluetooth_connected
                                      : Icons.bluetooth,
                                  color: isThisConnected
                                      ? Colors.greenAccent
                                      : Colors
                                          .lightBlueAccent,
                                ),
                              ),

                              const SizedBox(width: 10),

                              // NAMA DEVICE
                              Expanded(
                                child: Column(
                                  crossAxisAlignment:
                                      CrossAxisAlignment
                                          .start,
                                  children: [

                                    Text(
                                      deviceName,
                                      maxLines: 1,
                                      overflow:
                                          TextOverflow
                                              .ellipsis,
                                      style: TextStyle(
                                        color:
                                            isThisConnected
                                                ? Colors
                                                    .greenAccent
                                                : Colors
                                                    .white,
                                        fontWeight:
                                            isThisConnected
                                                ? FontWeight
                                                    .bold
                                                : FontWeight
                                                    .normal,
                                      ),
                                    ),

                                    const SizedBox(
                                      height: 3,
                                    ),

                                    Text(
                                      device.id.toString(),
                                      maxLines: 1,
                                      overflow:
                                          TextOverflow
                                              .ellipsis,
                                      style:
                                          const TextStyle(
                                        color:
                                            Colors.white38,
                                        fontSize: 10,
                                      ),
                                    ),
                                  ],
                                ),
                              ),

                              const SizedBox(width: 8),

                              // BUTTON
                              isThisConnected
                                  ? TextButton(
                                      onPressed: () async {
                                        await provider
                                            .disconnectDevice();
                                      },
                                      child:
                                          const Text(
                                        "Putus",
                                        style: TextStyle(
                                          color:
                                              Colors.redAccent,
                                          fontWeight:
                                              FontWeight.bold,
                                        ),
                                      ),
                                    )
                                  : TextButton(
                                      onPressed: () async {
                                        await provider
                                            .connectToDevice(
                                                device);
                                      },
                                      child:
                                          const Text(
                                        "Sambung",
                                        style: TextStyle(
                                          color: Colors
                                              .lightBlueAccent,
                                          fontWeight:
                                              FontWeight.bold,
                                        ),
                                      ),
                                    ),
                            ],
                          ),
                        );
                      },
                    ),
                ],
              ),
            ),
        ],
      ),
    );
  }
}