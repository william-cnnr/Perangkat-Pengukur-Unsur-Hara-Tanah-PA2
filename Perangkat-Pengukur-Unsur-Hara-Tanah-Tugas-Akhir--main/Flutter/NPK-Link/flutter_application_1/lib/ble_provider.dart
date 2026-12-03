import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_blue_plus/flutter_blue_plus.dart';
import 'package:permission_handler/permission_handler.dart';
import 'package:http/http.dart' as http;
import 'package:geolocator/geolocator.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'sensor_data.dart';

// ============================================================
// KONFIGURASI ESP32
// ============================================================

const String DEVICE_NAME = "ESP32_NPK_DUMMY";

const String SERVICE_UUID =
    "4fafc201-1fb5-459e-8fcc-c2c68c192200";

const String CHARACTERISTIC_UUID =
    "beb5483e-36e1-4688-b7f5-ea07361b26a8";

// ============================================================
// BLE PROVIDER
// ============================================================

class BleProvider extends ChangeNotifier {
  // ==========================================================
  // STATE
  // ==========================================================

  BluetoothDevice? _connectedDevice;

  SensorData _currentData = SensorData.initial();

  final List<SensorData> _historyList = [];

  // Semua perangkat BLE yang ditemukan
  final List<BluetoothDevice> _foundDevices = [];

  String _connectionStatus = "Bluetooth belum dipindai";

  bool _isScanning = false;

  bool _isSaving = false;

  bool _isSyncing = false;

  String? _scanError;

  // ==========================================================
  // STREAM SUBSCRIPTION
  // ==========================================================

  StreamSubscription<List<ScanResult>>? _scanSub;

  StreamSubscription<List<int>>? _dataSubscription;

  StreamSubscription<BluetoothConnectionState>? _connSub;

  StreamSubscription<BluetoothAdapterState>? _adapterSub;

  // ==========================================================
  // STORAGE
  // ==========================================================

  static const String _historyPrefsKey = 'sensor_history';

  // ==========================================================
  // GETTER
  // ==========================================================

  BluetoothDevice? get connectedDevice => _connectedDevice;

  SensorData get currentData => _currentData;

  List<SensorData> get historyList => _historyList;

  List<BluetoothDevice> get foundDevices => _foundDevices;

  String get connectionStatus => _connectionStatus;

  bool get isScanning => _isScanning;

  bool get isSaving => _isSaving;

  bool get isSyncing => _isSyncing;

  String? get scanError => _scanError;

  // ==========================================================
  // INIT
  // ==========================================================

  Future<void> init() async {
    try {
      await _requestPermissions();

      await _loadHistoryFromStorage();

      // Dengarkan perubahan status Bluetooth
      await _adapterSub?.cancel();

      _adapterSub =
          FlutterBluePlus.adapterState.listen((BluetoothAdapterState state) {
        if (state == BluetoothAdapterState.on) {
          _updateStatus("Bluetooth aktif");
        } else if (state == BluetoothAdapterState.off) {
          _updateStatus("Bluetooth mati");
        } else {
          _updateStatus("Bluetooth: ${state.name}");
        }
      });

      // Cek status awal
      final state = await FlutterBluePlus.adapterState.first;

      if (state == BluetoothAdapterState.on) {
        _updateStatus("Bluetooth aktif");
      } else {
        _updateStatus("Bluetooth mati");
      }
    } catch (e) {
      _updateStatus("Gagal inisialisasi Bluetooth");
      debugPrint("BLE INIT ERROR: $e");
    }
  }

  // ==========================================================
  // PERMISSION
  // ==========================================================

  Future<bool> _requestPermissions() async {
    try {
      // Android 12+
      if (Platform.isAndroid) {
        final statuses = await [
          Permission.bluetoothScan,
          Permission.bluetoothConnect,
        ].request();

        final scanPermission = statuses[Permission.bluetoothScan];

        final connectPermission =
            statuses[Permission.bluetoothConnect];

        if (scanPermission != PermissionStatus.granted ||
            connectPermission != PermissionStatus.granted) {
          _scanError =
              "Izin Bluetooth belum diberikan. "
              "Aktifkan izin Perangkat Terdekat.";

          _updateStatus("Izin Bluetooth ditolak");

          return false;
        }
      }

      // Android versi lama membutuhkan lokasi untuk BLE scan
      if (Platform.isAndroid) {
        final locationStatus = await Permission.locationWhenInUse.request();

        if (locationStatus.isDenied) {
          _scanError =
              "Izin lokasi diperlukan pada beberapa versi Android "
              "untuk melakukan Bluetooth BLE scan.";

          _updateStatus("Izin lokasi ditolak");

          return false;
        }
      }

      return true;
    } catch (e) {
      _scanError = "Gagal meminta izin: $e";
      debugPrint("BLE PERMISSION ERROR: $e");

      return false;
    }
  }

  // ==========================================================
  // CEK BLUETOOTH
  // ==========================================================

  Future<bool> _checkBluetooth() async {
    try {
      final supported = await FlutterBluePlus.isSupported;

      if (!supported) {
        _scanError =
            "Perangkat ini tidak mendukung Bluetooth Low Energy (BLE).";

        _updateStatus("BLE tidak didukung");

        return false;
      }

      final state = await FlutterBluePlus.adapterState.first;

      if (state != BluetoothAdapterState.on) {
        _scanError =
            "Bluetooth HP sedang mati. Aktifkan Bluetooth terlebih dahulu.";

        _updateStatus("Bluetooth mati");

        // Android dapat mencoba membuka Bluetooth
        if (Platform.isAndroid) {
          try {
            await FlutterBluePlus.turnOn();
          } catch (e) {
            debugPrint("Tidak bisa menyalakan Bluetooth: $e");
          }
        }

        return false;
      }

      return true;
    } catch (e) {
      _scanError = "Gagal mengecek Bluetooth: $e";

      _updateStatus("Bluetooth error");

      debugPrint("CHECK BLUETOOTH ERROR: $e");

      return false;
    }
  }

  // ==========================================================
  // SCAN SEMUA BLE DEVICE
  // ==========================================================

  Future<void> startScan() async {
    _scanError = null;

    // --------------------------------------------------------
    // Permission
    // --------------------------------------------------------

    final permissionGranted = await _requestPermissions();

    if (!permissionGranted) {
      notifyListeners();
      return;
    }

    // --------------------------------------------------------
    // Cek Bluetooth
    // --------------------------------------------------------

    final bluetoothReady = await _checkBluetooth();

    if (!bluetoothReady) {
      notifyListeners();
      return;
    }

    // --------------------------------------------------------
    // Kalau masih scan, hentikan dulu
    // --------------------------------------------------------

    try {
      if (FlutterBluePlus.isScanningNow) {
        await FlutterBluePlus.stopScan();
      }
    } catch (e) {
      debugPrint("STOP PREVIOUS SCAN ERROR: $e");
    }

    // --------------------------------------------------------
    // Reset hasil scan
    // --------------------------------------------------------

    _foundDevices.clear();

    _isScanning = true;

    _updateStatus("Mencari semua perangkat BLE...");

    notifyListeners();

    // --------------------------------------------------------
    // Cancel listener lama
    // --------------------------------------------------------

    await _scanSub?.cancel();

    _scanSub = null;

    try {
      // ======================================================
      // PENTING:
      // LISTENER DIPASANG SEBELUM startScan()
      // ======================================================

      _scanSub = FlutterBluePlus.scanResults.listen(
        (List<ScanResult> results) {
          bool changed = false;

          for (final result in results) {
            final device = result.device;

            // Jangan masukkan device yang sama dua kali
            final alreadyExists = _foundDevices.any(
              (existing) => existing.remoteId == device.remoteId,
            );

            if (!alreadyExists) {
              _foundDevices.add(device);
              changed = true;

              debugPrint(
                "BLE FOUND: "
                "name=${_getDeviceName(result)}, "
                "id=${device.remoteId}, "
                "rssi=${result.rssi}",
              );
            }
          }

          if (changed) {
            notifyListeners();
          }
        },
        onError: (error) {
          _scanError = "Scan error: $error";

          _isScanning = false;

          _updateStatus("Scan error");

          debugPrint("BLE SCAN STREAM ERROR: $error");

          notifyListeners();
        },
      );

      // ======================================================
      // SCAN TANPA FILTER SERVICE
      //
      // Dengan ini semua BLE advertising device akan dicari.
      // ======================================================

      await FlutterBluePlus.startScan(
        timeout: const Duration(seconds: 10),
      );

      // Scan selesai
      _isScanning = false;

      _updateStatus(
        _foundDevices.isEmpty
            ? "Tidak ada perangkat BLE ditemukan"
            : "${_foundDevices.length} perangkat BLE ditemukan",
      );

      notifyListeners();
    } catch (e) {
      _isScanning = false;

      _scanError = _friendlyBluetoothError(e);

      _updateStatus("Scan gagal");

      debugPrint("BLE START SCAN ERROR: $e");

      notifyListeners();
    }
  }

  // ==========================================================
  // NAMA DEVICE
  // ==========================================================

  String _getDeviceName(ScanResult result) {
    final platformName = result.device.platformName.trim();

    if (platformName.isNotEmpty) {
      return platformName;
    }

    final advName = result.advertisementData.advName.trim();

    if (advName.isNotEmpty) {
      return advName;
    }

    return "Perangkat BLE";
  }

  // ==========================================================
  // STOP SCAN
  // ==========================================================

  Future<void> stopScan() async {
    try {
      if (FlutterBluePlus.isScanningNow) {
        await FlutterBluePlus.stopScan();
      }
    } catch (e) {
      debugPrint("STOP SCAN ERROR: $e");
    }

    _isScanning = false;

    _updateStatus(
      _foundDevices.isEmpty
          ? "Scan dihentikan"
          : "${_foundDevices.length} perangkat ditemukan",
    );

    notifyListeners();
  }

  // ==========================================================
  // SCAN + AUTO CONNECT ESP32
  //
  // Tetap disediakan supaya kode lama tidak rusak.
  // ==========================================================

  Future<void> scanAndConnect() async {
    _scanError = null;

    final permissionGranted = await _requestPermissions();

    if (!permissionGranted) {
      notifyListeners();
      return;
    }

    final bluetoothReady = await _checkBluetooth();

    if (!bluetoothReady) {
      notifyListeners();
      return;
    }

    try {
      if (FlutterBluePlus.isScanningNow) {
        await FlutterBluePlus.stopScan();
      }

      await _scanSub?.cancel();

      _isScanning = true;

      _updateStatus("Mencari $DEVICE_NAME...");

      notifyListeners();

      _scanSub = FlutterBluePlus.scanResults.listen(
        (results) async {
          for (final result in results) {
            final device = result.device;

            final name = _getDeviceName(result);

            // Tetap tampilkan semua device
            if (!_foundDevices.any(
              (d) => d.remoteId == device.remoteId,
            )) {
              _foundDevices.add(device);
              notifyListeners();
            }

            // Auto connect hanya jika nama cocok
            if (name == DEVICE_NAME ||
                device.platformName == DEVICE_NAME) {
              try {
                await FlutterBluePlus.stopScan();
              } catch (_) {}

              await _scanSub?.cancel();

              _scanSub = null;

              _isScanning = false;

              notifyListeners();

              await _connectToDevice(device);

              return;
            }
          }
        },
        onError: (error) {
          _isScanning = false;

          _scanError = "Scan error: $error";

          _updateStatus("Scan error");

          notifyListeners();
        },
      );

      await FlutterBluePlus.startScan(
        timeout: const Duration(seconds: 10),
      );

      _isScanning = false;

      if (_connectedDevice == null) {
        _updateStatus(
          "ESP32 belum ditemukan. "
          "Perangkat BLE ditemukan: ${_foundDevices.length}",
        );
      }

      notifyListeners();
    } catch (e) {
      _isScanning = false;

      _scanError = _friendlyBluetoothError(e);

      _updateStatus("Scan gagal");

      debugPrint("AUTO CONNECT SCAN ERROR: $e");

      notifyListeners();
    }
  }

  // ==========================================================
  // CONNECT DEVICE
  // ==========================================================

  Future<void> connectToDevice(BluetoothDevice device) async {
    await _connectToDevice(device);
  }

  Future<void> _connectToDevice(BluetoothDevice device) async {
    try {
      _scanError = null;

      // Kalau ada device lain
      if (_connectedDevice != null &&
          _connectedDevice!.remoteId != device.remoteId) {
        await disconnectDevice();
      }

      _updateStatus("Menghubungkan ke perangkat...");

      notifyListeners();

      await _connSub?.cancel();

      _connSub = null;

      // ------------------------------------------------------
      // Connection listener
      // ------------------------------------------------------

      _connSub = device.connectionState.listen(
        (BluetoothConnectionState state) async {
          debugPrint(
            "BLE CONNECTION STATE: ${state.name}",
          );

          if (state == BluetoothConnectionState.connected) {
            _connectedDevice = device;

            _updateStatus(
              "Terhubung: ${device.platformName.isNotEmpty ? device.platformName : device.remoteId}",
            );

            notifyListeners();

            await _discoverServices();
          }

          if (state == BluetoothConnectionState.disconnected) {
            _connectedDevice = null;

            _currentData = SensorData.initial();

            await _dataSubscription?.cancel();

            _dataSubscription = null;

            _updateStatus("Terputus");

            notifyListeners();
          }
        },
        onError: (error) {
          _scanError = "Connection error: $error";

          _updateStatus("Koneksi gagal");

          notifyListeners();
        },
      );

      // ------------------------------------------------------
      // Connect
      // ------------------------------------------------------

      await device.connect(
        autoConnect: false,
        timeout: const Duration(seconds: 15),
      );
    } catch (e) {
      final msg = e.toString().toLowerCase();

      if (msg.contains("already connected")) {
        _connectedDevice = device;

        _updateStatus("Terhubung");

        await _discoverServices();

        notifyListeners();

        return;
      }

      _scanError = _friendlyBluetoothError(e);

      _updateStatus("Koneksi gagal");

      debugPrint("BLE CONNECT ERROR: $e");

      notifyListeners();
    }
  }

  // ==========================================================
  // DISCONNECT
  // ==========================================================

  Future<void> disconnectDevice() async {
    try {
      await _dataSubscription?.cancel();

      _dataSubscription = null;

      await _connSub?.cancel();

      _connSub = null;

      if (_connectedDevice != null) {
        await _connectedDevice!.disconnect();
      }
    } catch (e) {
      debugPrint("DISCONNECT ERROR: $e");
    }

    _connectedDevice = null;

    _currentData = SensorData.initial();

    _updateStatus("Disconnected");

    notifyListeners();
  }

  // ==========================================================
  // DISCOVER SERVICE
  // ==========================================================

  Future<void> _discoverServices() async {
    final device = _connectedDevice;

    if (device == null) {
      return;
    }

    try {
      _updateStatus("Mencari service sensor...");

      notifyListeners();

      final services = await device.discoverServices();

      debugPrint(
        "FOUND ${services.length} BLE SERVICES",
      );

      BluetoothCharacteristic? targetCharacteristic;

      for (final service in services) {
        debugPrint(
          "SERVICE: ${service.uuid}",
        );

        for (final characteristic in service.characteristics) {
          debugPrint(
            "CHARACTERISTIC: ${characteristic.uuid}",
          );

          // Cari characteristic sesuai konfigurasi ESP32
          if (characteristic.uuid.toString().toLowerCase() ==
              CHARACTERISTIC_UUID.toLowerCase()) {
            targetCharacteristic = characteristic;
            break;
          }
        }

        if (targetCharacteristic != null) {
          break;
        }
      }

      // ------------------------------------------------------
      // Characteristic tidak ditemukan
      // ------------------------------------------------------

      if (targetCharacteristic == null) {
        _updateStatus(
          "Terhubung, tetapi characteristic sensor tidak ditemukan",
        );

        notifyListeners();

        return;
      }

      _updateStatus("Sensor terhubung");

      notifyListeners();

      // ------------------------------------------------------
      // Subscribe notification
      // ------------------------------------------------------

      await _subscribeToCharacteristic(
        targetCharacteristic,
      );

      // ------------------------------------------------------
      // Coba read data awal
      // ------------------------------------------------------

      try {
        final initialValue =
            await targetCharacteristic.read();

        if (initialValue.isNotEmpty) {
          _onDataReceived(initialValue);
        }
      } catch (e) {
        debugPrint(
          "Initial characteristic read gagal: $e",
        );
      }
    } catch (e) {
      _scanError = "Service discovery error: $e";

      _updateStatus("Gagal membaca service sensor");

      debugPrint(
        "SERVICE DISCOVERY ERROR: $e",
      );

      notifyListeners();
    }
  }

  // ==========================================================
  // SUBSCRIBE CHARACTERISTIC
  // ==========================================================

  Future<void> _subscribeToCharacteristic(
    BluetoothCharacteristic characteristic,
  ) async {
    try {
      await _dataSubscription?.cancel();

      _dataSubscription = null;

      // Aktifkan notification
      await characteristic.setNotifyValue(true);

      _dataSubscription =
          characteristic.lastValueStream.listen(
        _onDataReceived,
        onError: (error) {
          debugPrint(
            "BLE DATA STREAM ERROR: $error",
          );
        },
      );

      debugPrint(
        "BLE notification berhasil diaktifkan",
      );
    } catch (e) {
      debugPrint(
        "SUBSCRIBE CHARACTERISTIC ERROR: $e",
      );

      _updateStatus(
        "Gagal menerima data sensor",
      );

      notifyListeners();
    }
  }

  // ==========================================================
  // DATA SENSOR
  // ==========================================================

  void _onDataReceived(List<int> value) {
    try {
      if (value.isEmpty) {
        return;
      }

      final jsonString =
          utf8.decode(
        value,
        allowMalformed: true,
      ).trim();

      if (jsonString.isEmpty) {
        return;
      }

      debugPrint(
        "BLE DATA: $jsonString",
      );

      final parsed =
          SensorData.fromJsonString(
        jsonString,
      );

      _currentData = parsed;

      _updateStatus("Data sensor diterima");

      notifyListeners();
    } catch (e) {
      debugPrint(
        "ERROR DECODE BLE DATA: $e",
      );

      debugPrint(
        "RAW DATA: $value",
      );
    }
  }

  // ==========================================================
  // LOCATION
  // ==========================================================

  Future<Map<String, dynamic>> _getCurrentLocation() async {
    try {
      final serviceEnabled =
          await Geolocator.isLocationServiceEnabled();

      if (!serviceEnabled) {
        return {
          'latitude': null,
          'longitude': null,
          'error':
              'Layanan GPS/Lokasi mati. Nyalakan GPS di pengaturan.',
        };
      }

      LocationPermission permission =
          await Geolocator.checkPermission();

      if (permission == LocationPermission.denied) {
        permission =
            await Geolocator.requestPermission();

        if (permission == LocationPermission.denied) {
          return {
            'latitude': null,
            'longitude': null,
            'error':
                'Izin lokasi ditolak. Berikan izin di pengaturan ponsel.',
          };
        }
      }

      if (permission ==
          LocationPermission.deniedForever) {
        return {
          'latitude': null,
          'longitude': null,
          'error':
              'Izin lokasi ditolak permanen. '
              'Buka pengaturan ponsel dan aktifkan.',
        };
      }

      try {
        final position =
            await Geolocator.getCurrentPosition(
          desiredAccuracy:
              LocationAccuracy.high,
          timeLimit:
              const Duration(seconds: 15),
        );

        return {
          'latitude': position.latitude,
          'longitude': position.longitude,
          'error': null,
        };
      } on TimeoutException {
        try {
          final last =
              await Geolocator.getLastKnownPosition();

          if (last != null) {
            return {
              'latitude': last.latitude,
              'longitude': last.longitude,
              'error': null,
            };
          }
        } catch (_) {}

        return {
          'latitude': null,
          'longitude': null,
          'error':
              'Timeout mendapatkan lokasi dan tidak ada lokasi terakhir.',
        };
      }
    } catch (e) {
      return {
        'latitude': null,
        'longitude': null,
        'error': 'Error tidak terduga: $e',
      };
    }
  }

  // ==========================================================
  // CHECK DATA KOSONG
  // ==========================================================

  bool _isCurrentDataEmpty() {
    return _currentData.temp == 0.0 &&
        _currentData.n == 0.0 &&
        _currentData.ec == 0.0;
  }

  // ==========================================================
  // SAVE DATA
  // ==========================================================

  Future<String> saveCurrentDataToHistory() async {
    if (_isCurrentDataEmpty()) {
      return "Data kosong, tidak disimpan.";
    }

    if (_isSaving) {
      return "Sedang menyimpan...";
    }

    _isSaving = true;

    notifyListeners();

    SensorData snapshot;

    String message;

    try {
      final status =
          await Permission.location.request();

      if (status.isDenied ||
          status.isPermanentlyDenied) {
        _isSaving = false;

        notifyListeners();

        return "❌ Izin lokasi ditolak. "
            "Aktifkan di pengaturan ponsel.";
      }

      final loc =
          await _getCurrentLocation();

      final lat =
          loc['latitude'] as double?;

      final lon =
          loc['longitude'] as double?;

      final error =
          loc['error'] as String?;

      snapshot = SensorData(
        timestamp: DateTime.now(),
        temp: _currentData.temp,
        hum: _currentData.hum,
        ec: _currentData.ec,
        ph: _currentData.ph,
        n: _currentData.n,
        p: _currentData.p,
        k: _currentData.k,
        latitude: lat,
        longitude: lon,
        isSelected: false,
        note: _currentData.note,
      );

      if (lat != null && lon != null) {
        message =
            "✅ Data disimpan dengan lokasi:\n"
            "Lat: $lat, Lng: $lon";
      } else {
        message =
            "⚠️ Data disimpan TANPA lokasi.\n"
            "Penyebab: ${error ?? 'Tidak diketahui'}";
      }
    } catch (e) {
      snapshot = SensorData(
        timestamp: DateTime.now(),
        temp: _currentData.temp,
        hum: _currentData.hum,
        ec: _currentData.ec,
        ph: _currentData.ph,
        n: _currentData.n,
        p: _currentData.p,
        k: _currentData.k,
        latitude: null,
        longitude: null,
        isSelected: false,
        note: _currentData.note,
      );

      message =
          "❌ Gagal menyimpan lokasi: $e";
    }

    _historyList.insert(
      0,
      snapshot,
    );

    await _saveHistoryToStorage();

    _isSaving = false;

    notifyListeners();

    return message;
  }

  // ==========================================================
  // SYNC SERVER
  // ==========================================================

  Future<String> syncDataToServer(
    String username,
    String baseUrl,
    String projectName,
    String token,
  ) async {
    final selectedItems =
        _historyList
            .where((d) => d.isSelected)
            .toList();

    if (selectedItems.isEmpty) {
      return "Tidak ada data yang dipilih.";
    }

    if (baseUrl.isEmpty) {
      return "URL Server belum diatur. Silakan login ulang.";
    }

    _isSyncing = true;

    notifyListeners();

    try {
      final payloadList =
          selectedItems
              .map(
                (d) => d.toJson(
                  username,
                  projectName: projectName,
                ),
              )
              .toList();

      final jsonBody =
          jsonEncode(payloadList);

      final targetUrl = baseUrl.endsWith('/api/data') ? baseUrl : '$baseUrl/api/data';
      final uri = Uri.parse(targetUrl);

      final response =
          await http.post(
        uri,
        headers: {
          'Content-Type': 'application/json',
          'ngrok-skip-browser-warning': 'true',
          'Authorization': 'Bearer $token',
          'X-Username': username,
        },
        body: jsonBody,
      );

      if (response.statusCode == 200 ||
          response.statusCode == 201) {
        _historyList.removeWhere(
          (d) => d.isSelected,
        );

        await _saveHistoryToStorage();

        notifyListeners();

        return "Berhasil membuat projek "
            "'$projectName' dengan "
            "${selectedItems.length} data!";
      }

      return "Gagal mengirim: "
          "${response.statusCode} "
          "${response.body}";
    } on SocketException catch (e) {
      return "Tidak bisa terhubung ke server "
          "($baseUrl): $e";
    } on FormatException catch (e) {
      return "Error format data/URL: $e";
    } catch (e) {
      return "Error saat sync: $e";
    } finally {
      _isSyncing = false;

      notifyListeners();
    }
  }

  // ==========================================================
  // HISTORY
  // ==========================================================

  void clearHistoryOnLogout() {
    _historyList.clear();
    _saveHistoryToStorage();
    notifyListeners();
  }

  void toggleItemSelection(int index) {
    if (index < 0 ||
        index >= _historyList.length) {
      return;
    }

    _historyList[index].isSelected =
        !_historyList[index].isSelected;

    _saveHistoryToStorage();

    notifyListeners();
  }

  void deleteSelectedHistory() {
    _historyList.removeWhere(
      (d) => d.isSelected,
    );

    _saveHistoryToStorage();

    notifyListeners();
  }

  void deleteByIndex(int index) {
    if (index < 0 ||
        index >= _historyList.length) {
      return;
    }

    _historyList.removeAt(index);

    _saveHistoryToStorage();

    notifyListeners();
  }

  void updateNoteByIndex(
    int index,
    String? note,
  ) {
    if (index < 0 ||
        index >= _historyList.length) {
      return;
    }

    final cleaned =
        note?.trim();

    _historyList[index].note =
        (cleaned == null ||
                cleaned.isEmpty)
            ? null
            : cleaned;

    _saveHistoryToStorage();

    notifyListeners();
  }

  void setNoteForSelected(
    String? note,
  ) {
    final cleaned =
        (note ?? '').trim();

    if (cleaned.isEmpty) {
      return;
    }

    bool changed = false;

    for (final d in _historyList) {
      if (d.isSelected) {
        d.note = cleaned;
        changed = true;
      }
    }

    if (changed) {
      _saveHistoryToStorage();

      notifyListeners();
    }
  }

  void updateLocationForData(
    SensorData data,
    double lat,
    double lng,
  ) {
    final index =
        _historyList.indexOf(data);

    if (index == -1) {
      return;
    }

    final updated = SensorData(
      timestamp: data.timestamp,
      temp: data.temp,
      hum: data.hum,
      ec: data.ec,
      ph: data.ph,
      n: data.n,
      p: data.p,
      k: data.k,
      latitude: lat,
      longitude: lng,
      isSelected: data.isSelected,
      note: data.note,
    );

    _historyList[index] =
        updated;

    _saveHistoryToStorage();

    notifyListeners();
  }

  // ==========================================================
  // STORAGE
  // ==========================================================

  Future<void> _loadHistoryFromStorage() async {
    try {
      final prefs =
          await SharedPreferences.getInstance();

      final raw =
          prefs.getString(
        _historyPrefsKey,
      );

      if (raw == null) {
        return;
      }

      final decoded =
          jsonDecode(raw) as List;

      _historyList
        ..clear()
        ..addAll(
          decoded.map(
            (e) =>
                SensorData.fromLocalJson(
              e as Map<String, dynamic>,
            ),
          ),
        );

      notifyListeners();
    } catch (e) {
      debugPrint(
        "Gagal load history: $e",
      );
    }
  }

  Future<void> _saveHistoryToStorage() async {
    try {
      final prefs =
          await SharedPreferences.getInstance();

      final raw =
          jsonEncode(
        _historyList
            .map(
              (d) => d.toLocalJson(),
            )
            .toList(),
      );

      await prefs.setString(
        _historyPrefsKey,
        raw,
      );
    } catch (e) {
      debugPrint(
        "Gagal save history: $e",
      );
    }
  }

  // ==========================================================
  // ERROR MESSAGE
  // ==========================================================

  String _friendlyBluetoothError(
    Object error,
  ) {
    final text =
        error.toString();

    final lower =
        text.toLowerCase();

    if (lower.contains(
      "permission",
    )) {
      return "Izin Bluetooth belum diberikan. "
          "Buka Pengaturan > Aplikasi > NutriSync > "
          "Perangkat terdekat.";
    }

    if (lower.contains(
      "bluetooth",
    ) &&
        lower.contains(
          "off",
        )) {
      return "Bluetooth HP sedang mati.";
    }

    if (lower.contains(
      "location",
    )) {
      return "Izin lokasi diperlukan untuk scan "
          "Bluetooth pada Android tertentu.";
    }

    if (lower.contains(
      "unsupported",
    )) {
      return "HP tidak mendukung Bluetooth BLE.";
    }

    return "Scan gagal: $text";
  }

  // ==========================================================
  // STATUS
  // ==========================================================

  void _updateStatus(
    String status,
  ) {
    _connectionStatus =
        status;
  }

  // ==========================================================
  // DISPOSE
  // ==========================================================

  @override
  void dispose() {
    _dataSubscription?.cancel();

    _scanSub?.cancel();

    _connSub?.cancel();

    _adapterSub?.cancel();

    _connectedDevice?.disconnect();

    super.dispose();
  }
}