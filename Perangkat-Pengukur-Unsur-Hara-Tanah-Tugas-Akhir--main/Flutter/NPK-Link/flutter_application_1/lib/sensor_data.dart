// lib/sensor_data.dart
import 'dart:convert';
import 'package:flutter/material.dart';

class SensorData {
  final DateTime timestamp;
  final double temp;
  final double hum;
  final double ec;
  final double ph;
  final double n;
  final double p;
  final double k;

  double? dpl; // Diubah dari final menjadi mutable agar bisa diisi/diupdate manual saat sync

  final double? latitude;
  final double? longitude;

  bool isSelected;
  String? note;

  SensorData({
    required this.timestamp,
    this.temp = 0.0,
    this.hum = 0.0,
    this.ec = 0.0,
    this.ph = 0.0,
    this.n = 0.0,
    this.p = 0.0,
    this.k = 0.0,
    this.dpl,
    this.latitude,
    this.longitude,
    this.isSelected = false,
    this.note,
  });

  // --- FITUR HEALTH SCORE ---
  String get healthStatus {
    if (ph < 5.5 || ph > 7.5) return "pH Tidak Ideal";
    if (n < 10 || p < 10 || k < 10) return "Nutrisi Rendah";
    if (hum < 30) return "Tanah Kering";
    return "Tanah Sehat";
  }

  Color get statusColor {
    if (ph < 5.5 || ph > 7.5 || n < 10 || p < 10 || k < 10 || hum < 30) {
      return Colors.redAccent;
    }
    return Colors.greenAccent;
  }

  // --- REKOMENDASI AHLI ---
  String get recommendation {
    if (ph < 5.5) return "pH terlalu asam, tambahkan kapur pertanian (dolomit).";
    if (ph > 7.5) return "pH terlalu basa, tambahkan sulfur atau bahan organik.";
    if (n < 10) return "Nitrogen rendah, gunakan pupuk Urea.";
    if (p < 10) return "Fosfor rendah, tambahkan pupuk SP-36.";
    if (k < 10) return "Kalium rendah, gunakan pupuk KCL.";
    if (hum < 30) return "Tanah terlalu kering, segera lakukan penyiraman.";
    return "Kondisi tanah optimal, pertahankan perawatan rutin.";
  }

  /// Membuat object dari data JSON string (dari BLE)
  factory SensorData.fromJsonString(String jsonString) {
    try {
      final Map<String, dynamic> json = jsonDecode(jsonString);
      return SensorData(
        timestamp: DateTime.now(),
        temp: (json['temp'] as num?)?.toDouble() ?? 0.0,
        hum: (json['hum'] as num?)?.toDouble() ?? 0.0,
        ec: (json['ec'] as num?)?.toDouble() ?? 0.0,
        ph: (json['ph'] as num?)?.toDouble() ?? 0.0,
        n: (json['n'] as num?)?.toDouble() ?? 0.0,
        p: (json['p'] as num?)?.toDouble() ?? 0.0,
        k: (json['k'] as num?)?.toDouble() ?? 0.0,
        dpl: (json['dpl'] as num?)?.toDouble(),
        latitude: null,
        longitude: null,
      );
    } catch (e) {
      print("Error parsing JSON: $e");
      return SensorData.initial();
    }
  }

  factory SensorData.initial() => SensorData(timestamp: DateTime.now());

  /// JSON untuk server
  Map<String, dynamic> toJson(String username, {String? projectName}) {
    final String cleanedNote = (note ?? '').trim();
    final String cleanedProject = (projectName ?? '').trim();

    return {
      'timestamp': timestamp.toUtc().toIso8601String(),
      'temp': temp,
      'hum': hum,
      'ec': ec,
      'ph': ph,
      'n': n,
      'p': p,
      'k': k,
      if (dpl != null) 'dpl': dpl,
      'location': {
        'latitude': latitude,
        'longitude': longitude,
      },
      'username': username,
      'user': username,
      if (cleanedProject.isNotEmpty) 'project_name': cleanedProject,
      if (cleanedNote.isNotEmpty) 'note': cleanedNote,
    };
  }

  /// JSON untuk penyimpanan lokal
  Map<String, dynamic> toLocalJson() {
    final String cleanedNote = (note ?? '').trim();

    return {
      'timestamp': timestamp.toIso8601String(),
      'temp': temp,
      'hum': hum,
      'ec': ec,
      'ph': ph,
      'n': n,
      'p': p,
      'k': k,
      'dpl': dpl,
      'latitude': latitude,
      'longitude': longitude,
      'isSelected': isSelected,
      if (cleanedNote.isNotEmpty) 'note': cleanedNote,
    };
  }

  factory SensorData.fromLocalJson(Map<String, dynamic> json) {
    final String? rawNote = json['note'] as String?;
    final String? cleaned =
        rawNote == null ? null : rawNote.trim().isEmpty ? null : rawNote.trim();

    final latRaw = json['latitude'];
    final lonRaw = json['longitude'];
    final dplRaw = json['dpl'];

    final double? lat = latRaw is num ? latRaw.toDouble() : null;
    final double? lon = lonRaw is num ? lonRaw.toDouble() : null;
    final double? parsedDpl = dplRaw is num ? dplRaw.toDouble() : null;

    return SensorData(
      timestamp: DateTime.parse(json['timestamp'] as String),
      temp: (json['temp'] as num).toDouble(),
      hum: (json['hum'] as num).toDouble(),
      ec: (json['ec'] as num).toDouble(),
      ph: (json['ph'] as num).toDouble(),
      n: (json['n'] as num).toDouble(),
      p: (json['p'] as num).toDouble(),
      k: (json['k'] as num).toDouble(),
      dpl: parsedDpl,
      latitude: lat,
      longitude: lon,
      isSelected: json['isSelected'] as bool? ?? false,
      note: cleaned,
    );
  }
}