const express = require('express');
const cors = require('cors');
const { v4: uuidv4 } = require('uuid');

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(express.json());
app.use(cors());
app.use(express.urlencoded({ extended: true }));

// Mock Data Storage
let incidents = [];
let networkData = {};
let radioParameters = {};
let securityThreats = [];

// Utility Functions
const generateTimestamp = () => new Date().toISOString();

const calculateSeverityScore = (packetLoss, callDropRate, throughput, latency) => {
  let score = 0;
  if (packetLoss > 5) score += 4;
  else if (packetLoss > 2) score += 2;
  
  if (callDropRate > 5) score += 3;
  else if (callDropRate > 3) score += 1;
  
  if (throughput < 30) score += 3;
  else if (throughput < 50) score += 1;
  
  if (latency > 150) score += 2;
  else if (latency > 100) score += 1;
  
  return Math.min(score, 10);
};

const getStatus = (currentValue, threshold, isHigherBetter = false) => {
  if (isHigherBetter) {
    if (currentValue < threshold * 0.5) return 'CRITICAL';
    if (currentValue < threshold * 0.7) return 'WARNING';
    if (currentValue < threshold) return 'DEGRADED';
    return 'NORMAL';
  } else {
    if (currentValue > threshold * 2) return 'CRITICAL';
    if (currentValue > threshold * 1.5) return 'WARNING';
    if (currentValue > threshold) return 'DEGRADED';
    return 'NORMAL';
  }
};

// Initialize mock data
const initializeMockData = () => {
  // Initialize network data for sample cells
  const cellIds = ['CELL_001', 'CELL_002', 'CELL_003', 'CELL_004', 'CELL_005'];
  
  cellIds.forEach(cellId => {
    // Random but realistic values
    const packetLoss = Math.random() * 8; // 0-8%
    const callDropRate = Math.random() * 6; // 0-6%
    const throughput = 30 + Math.random() * 70; // 30-100 Mbps
    const latency = 20 + Math.random() * 120; // 20-140 ms
    
    networkData[cellId] = {
      packet_loss: {
        current_value: parseFloat(packetLoss.toFixed(1)),
        baseline: 0.5,
        threshold: 2.0,
        status: getStatus(packetLoss, 2.0),
        trend: Math.random() > 0.5 ? 'INCREASING' : 'STABLE'
      },
      call_drop_rate: {
        current_value: parseFloat(callDropRate.toFixed(1)),
        baseline: 0.8,
        threshold: 3.0,
        status: getStatus(callDropRate, 3.0),
        trend: Math.random() > 0.5 ? 'DECREASING' : 'STABLE'
      },
      throughput_mbps: {
        current_value: parseFloat(throughput.toFixed(1)),
        baseline: 78.5,
        threshold: 50.0,
        status: getStatus(throughput, 50.0, true),
        trend: Math.random() > 0.5 ? 'INCREASING' : 'DECREASING'
      },
      latency_ms: {
        current_value: parseInt(latency),
        baseline: 35,
        threshold: 100,
        status: getStatus(latency, 100),
        trend: Math.random() > 0.5 ? 'INCREASING' : 'STABLE'
      },
      affected_users: Math.floor(Math.random() * 2000) + 500,
      severity_score: calculateSeverityScore(packetLoss, callDropRate, throughput, latency)
    };

    // Initialize radio parameters
    radioParameters[cellId] = {
      transmission_power_dbm: {
        current: 40 + Math.random() * 6,
        min: 20,
        max: 46,
        optimal_range: [38, 44],
        last_modified: generateTimestamp()
      },
      antenna_tilt_degrees: {
        mechanical_tilt: Math.floor(Math.random() * 5),
        electrical_tilt: Math.floor(Math.random() * 8) + 2,
        coverage_impact: Math.random() > 0.7 ? 'OPTIMAL' : 'SUBOPTIMAL'
      },
      frequency_band: {
        primary_earfcn: 1850 + Math.floor(Math.random() * 200),
        carrier_aggregation: [1850, 2300],
        interference_level: Math.random() * 5,
        channel_utilization: 60 + Math.random() * 30
      },
      handover_parameters: {
        a3_offset_db: 2 + Math.random() * 4,
        hysteresis_db: 1 + Math.random() * 3,
        time_to_trigger_ms: 160 + Math.random() * 320,
        handover_success_rate: 92 + Math.random() * 7
      }
    };
  });
};

// ========================================
// NETWORK FAULT AGENT APIs
// ========================================

// Network Performance Monitor API
app.get('/api/v1/network-performance', (req, res) => {
  try {
    const { cell_id, time_range = '1h', metrics = ['packet_loss', 'call_drop_rate', 'throughput', 'latency'] } = req.query;
    
    if (!cell_id) {
      return res.status(400).json({ error: 'cell_id parameter is required' });
    }

    if (!networkData[cell_id]) {
      return res.status(404).json({ error: 'Cell not found' });
    }

    const cellData = networkData[cell_id];
    
    // Generate historical data based on time range
    const generateHistoricalData = (timeRange) => {
      const intervals = timeRange === '1h' ? 12 : timeRange === '6h' ? 24 : 48;
      const historicalData = [];
      
      for (let i = intervals; i > 0; i--) {
        const timestamp = new Date(Date.now() - (i * 5 * 60 * 1000)).toISOString();
        historicalData.push({
          timestamp,
          packet_loss: Math.max(0, cellData.packet_loss.current_value + (Math.random() - 0.5) * 2)
        });
      }
      return historicalData;
    };

    const response = {
      timestamp: generateTimestamp(),
      cell_id,
      metrics: {
        packet_loss: cellData.packet_loss,
        call_drop_rate: cellData.call_drop_rate,
        throughput_mbps: cellData.throughput_mbps,
        latency_ms: cellData.latency_ms
      },
      affected_users: cellData.affected_users,
      severity_score: cellData.severity_score,
      historical_data: generateHistoricalData(time_range)
    };

    res.json(response);
  } catch (error) {
    res.status(500).json({ error: 'Internal server error', details: error.message });
  }
});

// Incident Management API
app.post('/api/v1/incidents', (req, res) => {
  try {
    const {
      incident_type,
      severity,
      affected_cells,
      metrics_impacted,
      description,
      detected_by
    } = req.body;

    // Validate required fields
    if (!incident_type || !severity || !affected_cells || !detected_by) {
      return res.status(400).json({ 
        error: 'Missing required fields: incident_type, severity, affected_cells, detected_by' 
      });
    }

    const incident = {
      incident_id: `INC_${new Date().toISOString().split('T')[0].replace(/-/g, '')}_${String(incidents.length + 1).padStart(3, '0')}`,
      status: 'OPEN',
      created_timestamp: generateTimestamp(),
      priority: severity,
      incident_type,
      affected_cells,
      metrics_impacted: metrics_impacted || [],
      description: description || '',
      detected_by,
      assigned_agents: severity === 'P1' ? 
        ['RAN_Optimization_Agent', 'Security_Monitoring_Agent'] : 
        ['RAN_Optimization_Agent'],
      estimated_resolution: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
      escalation_level: severity === 'P1' ? 2 : 1,
      affected_services: {
        voice_calls: severity === 'P1' ? 'CRITICAL' : 'DEGRADED',
        data_services: severity === 'P1' ? 'CRITICAL' : 'DEGRADED',
        emergency_services: 'NORMAL'
      },
      resolution_steps: [{
        agent: detected_by,
        action: 'INCIDENT_CREATED',
        timestamp: generateTimestamp(),
        status: 'COMPLETED'
      }]
    };

    incidents.push(incident);
    res.status(201).json(incident);
  } catch (error) {
    res.status(500).json({ error: 'Internal server error', details: error.message });
  }
});

// Get incidents
app.get('/api/v1/incidents', (req, res) => {
  try {
    const { status, severity, cell_id } = req.query;
    
    let filteredIncidents = incidents;
    
    if (status) {
      filteredIncidents = filteredIncidents.filter(inc => inc.status === status);
    }
    
    if (severity) {
      filteredIncidents = filteredIncidents.filter(inc => inc.priority === severity);
    }
    
    if (cell_id) {
      filteredIncidents = filteredIncidents.filter(inc => 
        inc.affected_cells.includes(cell_id)
      );
    }

    res.json({
      total_incidents: filteredIncidents.length,
      incidents: filteredIncidents
    });
  } catch (error) {
    res.status(500).json({ error: 'Internal server error', details: error.message });
  }
});

// ========================================
// RAN OPTIMIZATION AGENT APIs
// ========================================

// Radio Parameter Control API
app.get('/api/v1/radio-parameters', (req, res) => {
  try {
    const { cell_id, parameter_types = ['power', 'tilt', 'frequency', 'handover'] } = req.query;
    
    if (!cell_id) {
      return res.status(400).json({ error: 'cell_id parameter is required' });
    }

    if (!radioParameters[cell_id]) {
      return res.status(404).json({ error: 'Cell not found' });
    }

    const params = radioParameters[cell_id];
    params.antenna_tilt_degrees.total_tilt = 
      params.antenna_tilt_degrees.mechanical_tilt + params.antenna_tilt_degrees.electrical_tilt;

    const response = {
      cell_id,
      current_parameters: {
        transmission_power_dbm: {
          ...params.transmission_power_dbm,
          current: parseFloat(params.transmission_power_dbm.current.toFixed(1))
        },
        antenna_tilt_degrees: {
          ...params.antenna_tilt_degrees,
          recommended_range: [4, 8]
        },
        frequency_band: {
          ...params.frequency_band,
          interference_level: parseFloat(params.frequency_band.interference_level.toFixed(1)),
          channel_utilization: parseFloat(params.frequency_band.channel_utilization.toFixed(1))
        },
        handover_parameters: {
          ...params.handover_parameters,
          a3_offset_db: parseFloat(params.handover_parameters.a3_offset_db.toFixed(1)),
          hysteresis_db: parseFloat(params.handover_parameters.hysteresis_db.toFixed(1)),
          time_to_trigger_ms: parseInt(params.handover_parameters.time_to_trigger_ms),
          handover_success_rate: parseFloat(params.handover_parameters.handover_success_rate.toFixed(1))
        }
      },
      neighbor_cells: [
        {
          cell_id: cell_id.replace(/\d+$/, (match) => String(parseInt(match) + 1).padStart(3, '0')),
          distance_meters: 300 + Math.floor(Math.random() * 400),
          interference_level: parseFloat((Math.random() * 3).toFixed(1)),
          overlap_percentage: Math.floor(Math.random() * 25) + 5
        }
      ],
      optimization_recommendations: [{
        parameter: 'electrical_tilt',
        current_value: params.antenna_tilt_degrees.electrical_tilt,
        recommended_value: params.antenna_tilt_degrees.electrical_tilt + 1,
        expected_improvement: 'Reduce interference by 1.2dB',
        confidence: 0.87
      }]
    };

    res.json(response);
  } catch (error) {
    res.status(500).json({ error: 'Internal server error', details: error.message });
  }
});

// Update radio parameters
app.put('/api/v1/radio-parameters/:cell_id', (req, res) => {
  try {
    const { cell_id } = req.params;
    const updates = req.body;
    
    if (!radioParameters[cell_id]) {
      return res.status(404).json({ error: 'Cell not found' });
    }

    // Update parameters
    if (updates.transmission_power_dbm) {
      radioParameters[cell_id].transmission_power_dbm.current = updates.transmission_power_dbm;
      radioParameters[cell_id].transmission_power_dbm.last_modified = generateTimestamp();
    }

    if (updates.electrical_tilt) {
      radioParameters[cell_id].antenna_tilt_degrees.electrical_tilt = updates.electrical_tilt;
    }

    res.json({
      message: 'Parameters updated successfully',
      cell_id,
      updated_at: generateTimestamp(),
      updated_parameters: updates
    });
  } catch (error) {
    res.status(500).json({ error: 'Internal server error', details: error.message });
  }
});

// Interference Analysis API
app.get('/api/v1/interference-analysis', (req, res) => {
  try {
    const { cell_id, analysis_duration = '1h', frequency_bands = ['1800', '2100', '2600'] } = req.query;
    
    if (!cell_id) {
      return res.status(400).json({ error: 'cell_id parameter is required' });
    }

    const interferenceLevel = -80 - Math.random() * 20; // -80 to -100 dB
    const dominantInterferer = cell_id.replace(/\d+$/, (match) => 
      String(parseInt(match) + Math.floor(Math.random() * 3) + 1).padStart(3, '0')
    );

    const response = {
      cell_id,
      analysis_timestamp: generateTimestamp(),
      interference_summary: {
        total_interference_level_db: parseFloat(interferenceLevel.toFixed(1)),
        interference_classification: interferenceLevel > -85 ? 'HIGH' : interferenceLevel > -90 ? 'MODERATE' : 'LOW',
        dominant_interferer: dominantInterferer,
        interference_trend: Math.random() > 0.5 ? 'INCREASING' : 'STABLE'
      },
      interference_sources: [{
        source_type: 'CO_CHANNEL',
        interferer_cell_id: dominantInterferer,
        interference_power_db: parseFloat((interferenceLevel - 3).toFixed(1)),
        frequency_overlap: '1850MHz',
        distance_meters: 800 + Math.floor(Math.random() * 800),
        impact_severity: interferenceLevel > -85 ? 'HIGH' : 'MODERATE',
        mitigation_options: [
          {
            method: 'FREQUENCY_CHANGE',
            target_frequency: '1875MHz',
            expected_improvement_db: 2.5 + Math.random() * 2,
            implementation_complexity: 'LOW'
          },
          {
            method: 'POWER_REDUCTION',
            target_power_dbm: 40,
            expected_improvement_db: 1.5 + Math.random(),
            coverage_impact: 'MINIMAL'
          }
        ]
      }],
      propagation_analysis: {
        terrain_type: 'URBAN',
        building_density: 'HIGH',
        vegetation_loss_db: 1.5 + Math.random() * 2,
        weather_impact: 'NORMAL'
      },
      optimization_recommendations: {
        immediate_actions: [{
          action: 'REDUCE_POWER',
          parameter: 'transmission_power_dbm',
          from_value: 43,
          to_value: 41,
          expected_result: 'Reduce co-channel interference by 1.5dB'
        }],
        long_term_actions: [{
          action: 'FREQUENCY_REPLAN',
          scope: 'SECTOR_GROUP_A',
          timeline: 'MAINTENANCE_WINDOW',
          expected_result: 'Eliminate co-channel interference'
        }]
      }
    };

    res.json(response);
  } catch (error) {
    res.status(500).json({ error: 'Internal server error', details: error.message });
  }
});

// ========================================
// SECURITY MONITORING AGENT APIs
// ========================================

// Threat Detection API
app.get('/api/v1/threat-detection', (req, res) => {
  try {
    const { 
      monitoring_scope = 'CELL_LEVEL', 
      cell_ids, 
      time_window = '1h', 
      threat_types = ['ddos', 'signaling_storm', 'jamming'] 
    } = req.query;

    const targetCells = Array.isArray(cell_ids) ? cell_ids : [cell_ids || 'CELL_001'];
    
    // Generate realistic threat data
    const hasActiveThreat = Math.random() > 0.7; // 30% chance of active threat
    
    const activeThreats = hasActiveThreat ? [{
      threat_id: `THR_${new Date().toISOString().split('T')[0].replace(/-/g, '')}_${String(Math.floor(Math.random() * 999) + 1).padStart(3, '0')}`,
      threat_type: 'SIGNALING_STORM',
      severity: Math.random() > 0.5 ? 'HIGH' : 'MEDIUM',
      detected_timestamp: new Date(Date.now() - Math.random() * 30 * 60 * 1000).toISOString(),
      affected_cells: [targetCells[0]],
      source_analysis: {
        attack_vector: 'ATTACH_DETACH_STORM',
        source_devices: Math.floor(Math.random() * 200) + 50,
        unique_imsis: Math.floor(Math.random() * 20) + 5,
        geographical_distribution: Math.random() > 0.5 ? 'LOCALIZED' : 'DISTRIBUTED',
        attack_pattern: Math.random() > 0.5 ? 'COORDINATED' : 'RANDOM'
      },
      impact_metrics: {
        signaling_load_increase: `${Math.floor(Math.random() * 300) + 200}%`,
        call_setup_delay_ms: Math.floor(Math.random() * 1000) + 500,
        authentication_failures: Math.floor(Math.random() * 100) + 20,
        network_performance_impact: Math.random() > 0.5 ? 'HIGH' : 'MODERATE'
      },
      mitigation_status: {
        auto_mitigation_enabled: true,
        applied_measures: ['RATE_LIMITING', 'DEVICE_BLACKLISTING'],
        effectiveness: Math.random() > 0.5 ? 'REDUCING' : 'STABLE'
      }
    }] : [];

    const response = {
      scan_timestamp: generateTimestamp(),
      monitoring_period: `${new Date(Date.now() - 60 * 60 * 1000).toISOString()} to ${generateTimestamp()}`,
      threat_level: hasActiveThreat ? 'MEDIUM' : 'LOW',
      active_threats: activeThreats,
      traffic_analysis: {
        total_traffic_gb: parseFloat((80 + Math.random() * 100).toFixed(1)),
        baseline_traffic_gb: 98.2,
        traffic_increase: `${parseFloat((Math.random() * 60).toFixed(1))}%`,
        suspicious_flows: hasActiveThreat ? [{
          source_ip_range: `203.0.${Math.floor(Math.random() * 255)}.0/24`,
          destination_ports: [80, 443, 8080],
          packet_rate_pps: Math.floor(Math.random() * 20000) + 5000,
          classification: 'POTENTIAL_DDOS',
          confidence: parseFloat((0.7 + Math.random() * 0.3).toFixed(2))
        }] : []
      },
      security_recommendations: hasActiveThreat ? [{
        priority: 'IMMEDIATE',
        action: 'IMPLEMENT_DEVICE_BLACKLISTING',
        target: 'IMSI_RANGES',
        duration: '24_HOURS',
        expected_impact: 'Reduce signaling load by 60%'
      }] : []
    };

    res.json(response);
  } catch (error) {
    res.status(500).json({ error: 'Internal server error', details: error.message });
  }
});

// Traffic Analysis API
app.get('/api/v1/traffic-analysis', (req, res) => {
  try {
    const { 
      analysis_type = 'SECURITY_FOCUSED', 
      cell_id = 'CELL_001', 
      time_range = '1h', 
      traffic_types = ['signaling', 'user_data', 'management'] 
    } = req.query;

    const signalingMps = 10 + Math.random() * 20;
    const baselineMps = 12.3;
    const anomalyScore = Math.abs(signalingMps - baselineMps) / baselineMps * 10;

    const response = {
      cell_id,
      analysis_period: {
        start_time: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
        end_time: generateTimestamp(),
        duration_minutes: 60
      },
      traffic_statistics: {
        signaling_traffic: {
          total_messages: Math.floor(Math.random() * 50000) + 50000,
          messages_per_second: parseFloat(signalingMps.toFixed(1)),
          baseline_mps: baselineMps,
          anomaly_score: parseFloat(anomalyScore.toFixed(1)),
          message_distribution: {
            attach_requests: Math.floor(Math.random() * 15000) + 10000,
            location_updates: Math.floor(Math.random() * 10000) + 5000,
            authentication_requests: Math.floor(Math.random() * 20000) + 10000,
            handover_requests: Math.floor(Math.random() * 5000) + 2000
          }
        },
        user_data_traffic: {
          total_volume_gb: parseFloat((60 + Math.random() * 40).toFixed(1)),
          average_session_duration_minutes: parseFloat((10 + Math.random() * 15).toFixed(1)),
          top_applications: [
            {
              application: 'HTTP',
              percentage: 45.2,
              volume_gb: parseFloat((30 + Math.random() * 15).toFixed(1))
            },
            {
              application: 'VIDEO_STREAMING',
              percentage: 28.1,
              volume_gb: parseFloat((15 + Math.random() * 15).toFixed(1))
            }
          ]
        }
      },
      anomaly_detection: {
        behavioral_anomalies: anomalyScore > 5 ? [{
          anomaly_type: 'UNUSUAL_DEVICE_BEHAVIOR',
          description: 'Multiple devices with sequential IMSIs',
          device_count: Math.floor(Math.random() * 50) + 20,
          imsi_pattern: 'Sequential numbering',
          risk_level: anomalyScore > 7 ? 'HIGH' : 'MEDIUM',
          recommended_action: 'INVESTIGATE_DEVICE_LEGITIMACY'
        }] : [],
        protocol_anomalies: anomalyScore > 6 ? [{
          protocol: 'GTP',
          anomaly_description: 'Unusual tunnel creation rate',
          normal_rate: '5.2 per second',
          observed_rate: `${parseFloat((15 + Math.random() * 10).toFixed(1))} per second`,
          duration: `${Math.floor(Math.random() * 30) + 10} minutes`,
          potential_cause: 'TUNNELING_ATTACK'
        }] : []
      },
      security_assessment: {
        overall_risk_score: parseFloat(anomalyScore.toFixed(1)),
        risk_factors: [
          {
            factor: 'HIGH_SIGNALING_RATE',
            weight: 0.4,
            score: parseFloat((anomalyScore + Math.random() * 2).toFixed(1))
          },
          {
            factor: 'SUSPICIOUS_DEVICE_PATTERNS',
            weight: 0.3,
            score: parseFloat((anomalyScore - 1 + Math.random() * 2).toFixed(1))
          }
        ],
        correlation_with_performance: {
          performance_impact_detected: anomalyScore > 6,
          correlated_metrics: anomalyScore > 6 ? ['packet_loss', 'call_setup_delay'] : [],
          confidence: parseFloat((0.8 + Math.random() * 0.2).toFixed(2))
        }
      }
    };

    res.json(response);
  } catch (error) {
    res.status(500).json({ error: 'Internal server error', details: error.message });
  }
});

// ========================================
// GENERAL PURPOSE ENDPOINTS
// ========================================

// Health check
app.get('/health', (req, res) => {
  res.json({
    status: 'healthy',
    timestamp: generateTimestamp(),
    version: '1.0.0',
    services: {
      network_fault_agent: 'operational',
      ran_optimization_agent: 'operational',
      security_monitoring_agent: 'operational'
    }
  });
});

// Get all available cells
app.get('/api/v1/cells', (req, res) => {
  try {
    const cells = Object.keys(networkData).map(cellId => ({
      cell_id: cellId,
      status: networkData[cellId].packet_loss.status === 'NORMAL' ? 'OPERATIONAL' : 'DEGRADED',
      current_users: networkData[cellId].affected_users,
      last_updated: generateTimestamp()
    }));

    res.json({
      total_cells: cells.length,
      cells: cells
    });
  } catch (error) {
    res.status(500).json({ error: 'Internal server error', details: error.message });
  }
});

// Error handling middleware
app.use((err, req, res, next) => {
  console.error('Error:', err);
  res.status(500).json({ 
    error: 'Internal server error',
    message: err.message,
    timestamp: generateTimestamp()
  });
});

// Handle 404
app.use('*', (req, res) => {
  res.status(404).json({ 
    error: 'Endpoint not found',
    available_endpoints: [
      'GET /health',
      'GET /api/v1/cells',
      'GET /api/v1/network-performance',
      'POST /api/v1/incidents',
      'GET /api/v1/incidents',
      'GET /api/v1/radio-parameters',
      'PUT /api/v1/radio-parameters/:cell_id',
      'GET /api/v1/interference-analysis',
      'GET /api/v1/threat-detection',
      'GET /api/v1/traffic-analysis'
    ],
    timestamp: generateTimestamp()
  });
});

// Initialize mock data and start server
initializeMockData();

app.listen(PORT, () => {
  console.log(`🚀 Multi-Agent Telecom API Server running on port ${PORT}`);
  console.log(`📊 Health check: http://localhost:${PORT}/health`);
  console.log(`📱 Available cells: http://localhost:${PORT}/api/v1/cells`);
  console.log('');
  console.log('Available API Endpoints:');
  console.log('========================');
  console.log('Network Fault Agent:');
  console.log(`  - GET http://localhost:${PORT}/api/v1/network-performance?cell_id=CELL_001`);
  console.log(`  - POST http://localhost:${PORT}/api/v1/incidents`);
  console.log('');
  console.log('RAN Optimization Agent:');
  console.log(`  - GET http://localhost:${PORT}/api/v1/radio-parameters?cell_id=CELL_001`);
  console.log(`  - GET http://localhost:${PORT}/api/v1/interference-analysis?cell_id=CELL_001`);
  console.log('');
  console.log('Security Monitoring Agent:');
  console.log(`  - GET http://localhost:${PORT}/api/v1/threat-detection?cell_ids=CELL_001`);
  console.log(`  - GET http://localhost:${PORT}/api/v1/traffic-analysis?cell_id=CELL_001`);
});

module.exports = app;