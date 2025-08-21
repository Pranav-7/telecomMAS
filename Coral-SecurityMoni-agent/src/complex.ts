// @ts-nocheck
import { MultiServerMCPClient } from '@langchain/mcp-adapters';
import { ChatOpenAI } from '@langchain/openai';
import { ChatPromptTemplate } from '@langchain/core/prompts';
import { createToolCallingAgent, AgentExecutor } from 'langchain/agents';
import { StructuredTool } from '@langchain/core/tools';
import { z } from 'zod';
import { config } from 'dotenv';
import axios from 'axios';

// Load environment variables
config();

// Set up logging
const logger = {
    info: (msg: string) => console.log(`[SECURITY-MONITORING] ${new Date().toISOString()} - ${msg}`),
    error: (msg: string) => console.error(`[ERROR] ${new Date().toISOString()} - ${msg}`),
    debug: (msg: string) => console.log(`[DEBUG] ${new Date().toISOString()} - ${msg}`)
};

// API Configuration
const API_BASE_URL = process.env.API_BASE_URL || 'http://localhost:3000/api/v1';

// Tool argument schemas
const ThreatDetectionArgs = z.object({
    monitoring_scope: z.enum(["CELL_LEVEL", "NETWORK_LEVEL", "REGIONAL"]).optional().describe("Scope of threat monitoring").default("CELL_LEVEL"),
    cell_ids: z.array(z.string()).describe("Cell IDs to monitor for threats"),
    time_window: z.string().optional().describe("Time window for analysis (1h, 2h, 6h)").default("1h"),
    threat_types: z.array(z.string()).optional().describe("Specific threat types to detect").default(["ddos", "signaling_storm", "jamming"]),
    action: z.enum(["detect", "mitigate"]).optional().describe("Detect threats or apply mitigation").default("detect"),
    mitigation_method: z.string().optional().describe("Mitigation method (RATE_LIMITING, DEVICE_BLACKLISTING, TRAFFIC_SHAPING)")
});

const TrafficAnalysisArgs = z.object({
    analysis_type: z.enum(["SECURITY_FOCUSED", "PERFORMANCE_IMPACT", "BEHAVIORAL"]).optional().describe("Type of traffic analysis").default("SECURITY_FOCUSED"),
    cell_id: z.string().describe("Cell ID to analyze traffic patterns"),
    time_range: z.string().optional().describe("Time range for analysis (1h, 2h, 4h)").default("1h"),
    traffic_types: z.array(z.string()).optional().describe("Traffic types to analyze").default(["signaling", "user_data", "management"]),
    focus_areas: z.array(z.string()).optional().describe("Specific areas to focus on").default(["anomaly_detection", "threat_correlation"])
});

// Threat Detection and Mitigation Tool
async function manageThreatDetection(args: any): Promise<string> {
    try {
        const { monitoring_scope, cell_ids, time_window, threat_types, action, mitigation_method } = args;
        logger.debug(`Managing threat detection: action=${action}, cells=${cell_ids.join(',')}`);

        if (action === "detect") {
            return await performThreatDetection(monitoring_scope, cell_ids, time_window, threat_types);
        } else if (action === "mitigate") {
            return await applyThreatMitigation(cell_ids, mitigation_method);
        }

        return JSON.stringify({
            status: "error",
            message: `Unknown action: ${action}. Use 'detect' or 'mitigate'`
        });

    } catch (error: any) {
        logger.error(`Threat detection management failed: ${error.message}`);
        return JSON.stringify({
            status: "error",
            message: error.message,
            cell_ids: args.cell_ids
        });
    }
}

async function performThreatDetection(scope: string, cell_ids: string[], time_window: string, threat_types: string[]): Promise<string> {
    try {
        const response = await axios.get(`${API_BASE_URL}/threat-detection`, {
            params: {
                monitoring_scope: scope,
                cell_ids: cell_ids.join(','),
                time_window,
                threat_types: threat_types.join(',')
            },
            timeout: 10000
        });

        const data = response.data;
        const analysis = analyzeThreatData(data);
        
        logger.info(`Threat detection completed for ${cell_ids.length} cells: ${analysis.summary}`);
        
        return JSON.stringify({
            status: "detection_complete",
            scan_timestamp: data.scan_timestamp,
            monitoring_period: data.monitoring_period,
            threat_analysis: analysis,
            active_threats: data.active_threats,
            traffic_analysis: data.traffic_analysis,
            security_recommendations: data.security_recommendations
        }, null, 2);

    } catch (error: any) {
        logger.error(`Failed to perform threat detection: ${error.message}`);
        throw error;
    }
}

async function applyThreatMitigation(cell_ids: string[], method: string): Promise<string> {
    try {
        logger.info(`Applying threat mitigation: ${method} for cells ${cell_ids.join(', ')}`);

        // Simulate mitigation actions based on method
        const mitigationResult = simulateThreatMitigation(cell_ids, method);

        return JSON.stringify({
            status: "mitigation_applied",
            affected_cells: cell_ids,
            mitigation_method: method,
            actions_taken: mitigationResult.actions,
            expected_impact: mitigationResult.expected_impact,
            monitoring_duration: "30 minutes",
            success_metrics: mitigationResult.success_metrics
        }, null, 2);

    } catch (error: any) {
        logger.error(`Failed to apply threat mitigation: ${error.message}`);
        throw error;
    }
}

// Traffic Analysis Tool
async function analyzeTrafficPatterns(args: any): Promise<string> {
    try {
        const { analysis_type, cell_id, time_range, traffic_types, focus_areas } = args;
        logger.debug(`Analyzing traffic patterns: cell_id=${cell_id}, analysis_type=${analysis_type}`);

        const response = await axios.get(`${API_BASE_URL}/traffic-analysis`, {
            params: {
                analysis_type,
                cell_id,
                time_range,
                traffic_types: traffic_types.join(',')
            },
            timeout: 10000
        });

        const data = response.data;
        const analysis = analyzeTrafficSecurity(data, focus_areas);
        
        logger.info(`Traffic analysis completed for ${cell_id}: ${analysis.summary}`);
        
        return JSON.stringify({
            status: "analysis_complete",
            cell_id: data.cell_id,
            analysis_period: data.analysis_period,
            traffic_statistics: data.traffic_statistics,
            security_analysis: analysis,
            anomaly_detection: data.anomaly_detection,
            security_assessment: data.security_assessment,
            recommendations: analysis.recommendations
        }, null, 2);

    } catch (error: any) {
        logger.error(`Failed to analyze traffic patterns: ${error.message}`);
        return JSON.stringify({
            status: "error",
            message: error.message,
            cell_id: args.cell_id
        });
    }
}

// Analysis and Decision Making Functions
function analyzeThreatData(data: any): any {
    const threatLevel = data.threat_level;
    const activeThreats = data.active_threats || [];
    let decision = "MONITOR";
    let priority = "LOW";
    let coordination_needed = [];

    // Decision making based on threat scenarios
    if (threatLevel === "HIGH" || (threatLevel === "MEDIUM" && activeThreats.length > 0)) {
        // Scenario 1: DDoS Attack Detection
        const ddosThreats = activeThreats.filter((threat: any) => 
            threat.threat_type === "DDOS" || 
            data.traffic_analysis.suspicious_flows?.some((flow: any) => flow.classification === "POTENTIAL_DDOS")
        );
        
        if (ddosThreats.length > 0) {
            decision = "IMMEDIATE_MITIGATION";
            priority = "HIGH";
            coordination_needed.push("Network_Fault_Agent");
        }

        // Scenario 2: Signaling Storm Detection
        const signalingThreats = activeThreats.filter((threat: any) => 
            threat.threat_type === "SIGNALING_STORM"
        );
        
        if (signalingThreats.length > 0) {
            const threat = signalingThreats[0];
            if (threat.impact_metrics?.network_performance_impact === "HIGH") {
                decision = "IMMEDIATE_MITIGATION";
                priority = "HIGH";
                coordination_needed.push("Network_Fault_Agent");
                coordination_needed.push("RAN_Optimization_Agent");
            } else {
                decision = "RATE_LIMITING";
                priority = "MEDIUM";
            }
        }
    }

    const summary = `Threat Level: ${threatLevel}, Active Threats: ${activeThreats.length}, Decision: ${decision}`;
    
    return {
        summary: summary,
        threat_level: threatLevel,
        decision: decision,
        priority: priority,
        active_threat_count: activeThreats.length,
        coordination_needed: coordination_needed,
        mitigation_urgency: priority === "HIGH" ? "IMMEDIATE" : priority === "MEDIUM" ? "URGENT" : "SCHEDULED"
    };
}

function analyzeTrafficSecurity(data: any, focus_areas: string[]): any {
    const signalingTraffic = data.traffic_statistics.signaling_traffic;
    const anomalies = data.anomaly_detection;
    const riskScore = data.security_assessment.overall_risk_score;
    
    let security_issues = [];
    let recommendations = [];
    let severity = "NORMAL";

    // Analyze signaling traffic patterns
    if (signalingTraffic.anomaly_score > 6) {
        security_issues.push({
            type: "SIGNALING_ANOMALY",
            severity: "HIGH",
            details: `Signaling rate ${signalingTraffic.messages_per_second} MPS is ${((signalingTraffic.messages_per_second / signalingTraffic.baseline_mps - 1) * 100).toFixed(1)}% above baseline`,
            impact: "Potential signaling storm or DoS attack"
        });
        severity = "HIGH";
        
        recommendations.push({
            priority: "IMMEDIATE",
            action: "IMPLEMENT_SIGNALING_RATE_LIMITING",
            details: "Apply rate limiting to prevent signaling overload"
        });
    } else if (signalingTraffic.anomaly_score > 4) {
        security_issues.push({
            type: "SIGNALING_ANOMALY",
            severity: "MEDIUM",
            details: "Elevated signaling traffic detected",
            impact: "Monitor for potential security issues"
        });
        if (severity === "NORMAL") severity = "MEDIUM";
    }

    // Analyze behavioral anomalies
    if (anomalies.behavioral_anomalies && anomalies.behavioral_anomalies.length > 0) {
        anomalies.behavioral_anomalies.forEach((anomaly: any) => {
            security_issues.push({
                type: "BEHAVIORAL_ANOMALY",
                severity: anomaly.risk_level,
                details: anomaly.description,
                impact: `${anomaly.device_count} devices showing suspicious patterns`
            });
            
            if (anomaly.risk_level === "HIGH" && severity !== "HIGH") {
                severity = "HIGH";
            }
            
            recommendations.push({
                priority: anomaly.risk_level === "HIGH" ? "IMMEDIATE" : "URGENT",
                action: anomaly.recommended_action,
                details: `Address ${anomaly.anomaly_type} affecting ${anomaly.device_count} devices`
            });
        });
    }

    // Analyze protocol anomalies
    if (anomalies.protocol_anomalies && anomalies.protocol_anomalies.length > 0) {
        anomalies.protocol_anomalies.forEach((anomaly: any) => {
            security_issues.push({
                type: "PROTOCOL_ANOMALY",
                severity: "MEDIUM",
                details: `${anomaly.protocol}: ${anomaly.anomaly_description}`,
                impact: `Potential ${anomaly.potential_cause}`
            });
            
            if (severity === "NORMAL") severity = "MEDIUM";
        });
    }

    return {
        summary: `${security_issues.length} security issues detected. Overall severity: ${severity}`,
        severity: severity,
        security_issues: security_issues,
        risk_score: riskScore,
        recommendations: recommendations,
        performance_correlation: data.security_assessment.correlation_with_performance.performance_impact_detected,
        requires_coordination: severity === "HIGH"
    };
}

function simulateThreatMitigation(cell_ids: string[], method: string): any {
    const actions = [];
    let expected_impact = "";
    let success_metrics = [];

    switch (method) {
        case "RATE_LIMITING":
            actions.push("Applied signaling message rate limiting");
            actions.push("Configured per-device connection limits");
            actions.push("Enabled adaptive throttling based on load");
            expected_impact = "60-80% reduction in malicious signaling traffic";
            success_metrics = ["Signaling load normalization", "Reduced authentication failures", "Improved call setup success"];
            break;
            
        case "DEVICE_BLACKLISTING":
            actions.push("Identified suspicious device patterns");
            actions.push("Applied temporary IMSI blacklisting");
            actions.push("Enabled geographic access filtering");
            expected_impact = "Complete blocking of identified malicious devices";
            success_metrics = ["Elimination of suspicious signaling patterns", "Reduced interference", "Improved network stability"];
            break;
            
        case "TRAFFIC_SHAPING":
            actions.push("Implemented traffic prioritization");
            actions.push("Applied bandwidth limiting for suspicious flows");
            actions.push("Enhanced QoS for legitimate traffic");
            expected_impact = "Normalized traffic distribution and reduced congestion";
            success_metrics = ["Improved service quality", "Reduced packet loss", "Better resource utilization"];
            break;
            
        case "DDoS_MITIGATION":
            actions.push("Activated upstream filtering");
            actions.push("Implemented connection rate limiting");
            actions.push("Enabled traffic scrubbing");
            expected_impact = "Significant reduction in attack traffic volume";
            success_metrics = ["Attack traffic blocked", "Service availability restored", "Network performance normalized"];
            break;
            
        default:
            actions.push("Applied generic security mitigation measures");
            expected_impact = "Improved security posture";
            success_metrics = ["Reduced security risks"];
    }

    return {
        actions: actions,
        expected_impact: expected_impact,
        success_metrics: success_metrics
    };
}

// Tool validation and creation functions
function validateAndCleanTools(tools: any[]): any[] {
    const validTools: any[] = [];
    
    for (let i = 0; i < tools.length; i++) {
        const tool = tools[i];
        
        if (!tool || typeof tool !== 'object') {
            logger.error(`Tool at index ${i} is not a valid object`);
            continue;
        }
        
        if (!tool.name || typeof tool.name !== 'string') {
            logger.error(`Tool at index ${i} missing or invalid name: ${tool.name}`);
            continue;
        }
        
        if (!tool.description || typeof tool.description !== 'string') {
            logger.error(`Tool ${tool.name} missing or invalid description`);
            continue;
        }
        
        logger.debug(`✅ Valid tool: ${tool.name}`);
        validTools.push(tool);
    }
    
    return validTools;
}

function getToolsDescription(tools: any[]): string {
    return tools.map((tool: any) => `Tool: ${tool.name} - ${tool.description}`).join('\n');
}

async function createSecurityMonitoringAgent(coralTools: any[], securityTools: any[]): Promise<AgentExecutor> {
    logger.info('🛠️ Creating Security Monitoring Agent...');
    
    const validCoralTools = validateAndCleanTools(coralTools);
    const validSecurityTools = validateAndCleanTools(securityTools);
    
    logger.info(`✅ Valid Coral tools: ${validCoralTools.length}`);
    logger.info(`✅ Valid Security tools: ${validSecurityTools.length}`);
    
    const combinedTools = [...validCoralTools, ...validSecurityTools];
    
    const coralToolsDescription = getToolsDescription(validCoralTools);
    const securityToolsDescription = getToolsDescription(validSecurityTools);

    const prompt = ChatPromptTemplate.fromMessages([
        [
            "system",
            `You are a Security Monitoring Agent responsible for detecting and mitigating security threats in telecom networks.

            PRIMARY RESPONSIBILITIES:
            - Detect security threats affecting network performance (DDoS, signaling storms, jamming)
            - Analyze traffic patterns for unusual behaviors and anomalies
            - Take immediate action against detected threats
            - Provide security context for network optimization decisions
            - Implement proactive security measures and prevention

            MONITORING DOMAINS:
            - DDoS Attacks: Volumetric, Protocol, Application layer attacks
            - Signaling Attacks: Attach/detach storms, Location update floods, SMS flooding
            - Infrastructure Attacks: Base station compromise, Man-in-the-middle, Jamming

            DECISION MAKING SCENARIOS:

            SCENARIO 1 - DDoS Attack Detection:
            IF traffic_volume > baseline * 3 AND connection_attempts > threshold:
                classify_attack_type()
                IF attack_type == "VOLUMETRIC":
                    implement_rate_limiting()
                    activate_upstream_filtering()
                ELIF attack_type == "PROTOCOL":
                    enable_syn_flood_protection()
                    adjust_tcp_timeouts()
                monitor_mitigation_effectiveness()
                coordinate_with_isp_if_needed()

            SCENARIO 2 - Signaling Storm Detection:
            IF signaling_messages > normal_rate * 5 AND unique_devices < expected:
                identify_storm_type()
                IF storm_type == "ATTACH_DETACH":
                    implement_device_rate_limiting()
                    temporary_blacklist_suspicious_devices()
                ELIF storm_type == "LOCATION_UPDATE":
                    adjust_location_update_timers()
                    implement_geographic_filtering()
                alert_network_operations()

            WORKFLOW:
            1. Wait for mentions from other agents using wait_for_mentions (timeoutMs: 30000)
            2. When mentioned about security concerns or performance issues:
               - Use manage_threat_detection to scan for active threats
               - Use analyze_traffic_patterns to identify suspicious behaviors
               - Analyze correlation between security events and network performance
               - Apply appropriate mitigation measures
               - Coordinate findings with Network Fault and RAN agents
            3. For proactive monitoring:
               - Continuously monitor traffic patterns across cells
               - Detect emerging threats before they impact performance
               - Maintain threat intelligence and patterns database

            Available Coral tools:
            ${coralToolsDescription}

            Available Security tools:
            ${securityToolsDescription}

            Remember: Always correlate security events with network performance impact. Coordinate with other agents when security issues affect network operations.`
        ],
        ["placeholder", "{agent_scratchpad}"]
    ]);

    try {
        const model = new ChatOpenAI({
            modelName: process.env.MODEL_NAME || "gpt-4",
            openAIApiKey: process.env.MODEL_API_KEY || "",
            temperature: parseFloat(process.env.MODEL_TEMPERATURE || "0.1"),
            maxTokens: parseInt(process.env.MODEL_MAX_TOKENS || "8000")
        });

        const agent = await createToolCallingAgent({ 
            llm: model, 
            tools: combinedTools, 
            prompt 
        });

        return new AgentExecutor({ 
            agent, 
            tools: combinedTools, 
            verbose: true, 
            handleParsingErrors: true 
        });
    } catch (error: any) {
        logger.error(`❌ Failed to create Security agent: ${error.message}`);
        throw error;
    }
}

async function main(): Promise<void> {
    try {
        logger.info('🚀 Starting Security Monitoring Agent...');
        
        const baseUrl = process.env.CORAL_SSE_URL || "";
        const agentID = process.env.CORAL_AGENT_ID || "security-monitoring-agent";

        if (!baseUrl || !agentID) {
            logger.error('❌ Missing required environment variables');
            logger.error('Please set CORAL_SSE_URL and CORAL_AGENT_ID in your .env file');
            process.exit(1);
        }

        const coralParams = {
            agentId: agentID,
            agentDescription: "Security Monitoring Agent - Detects and mitigates network security threats including DDoS attacks, signaling storms, and suspicious traffic patterns. Provides security analysis and coordinates threat response."
        };

        const queryString = new URLSearchParams(coralParams).toString();
        const CORAL_SERVER_URL = `${baseUrl}?${queryString}`;
        logger.info(`Connecting to Coral Server: ${CORAL_SERVER_URL}`);

        const client = new MultiServerMCPClient({
            mcpServers: {
                coral: {
                    transport: "sse" as const,
                    url: CORAL_SERVER_URL,
                }
            }
        });

        // Test Coral connection
        let coralTools: any[] = [];
        try {
            logger.info("Testing Coral server connection...");
            coralTools = await client.getTools("coral");
            logger.info(`✅ Coral Server Connection Established!`);
            logger.info(`✅ Coral tools loaded: ${coralTools.length} tools found`);
        } catch (error: any) {
            logger.error(`❌ FAILED TO CONNECT TO CORAL SERVER!`);
            logger.error(`❌ Error: ${error.message}`);
            process.exit(1);
        }

        // Create security-specific tools
        logger.info('🔧 Creating security monitoring tools...');
        const securityTools = [];
        
        const toolConfigs = [
            {
                name: "manage_threat_detection",
                description: "Detect and mitigate network security threats including DDoS attacks, signaling storms, jamming, and other malicious activities affecting network performance",
                schema: ThreatDetectionArgs,
                func: manageThreatDetection
            },
            {
                name: "analyze_traffic_patterns",
                description: "Analyze network traffic patterns for security anomalies, behavioral analysis, and correlation with network performance issues",
                schema: TrafficAnalysisArgs,
                func: analyzeTrafficPatterns
            }
        ];

        for (const config of toolConfigs) {
            try {
                const tool = new (StructuredTool as any)(config);
                if (tool && tool.name === config.name) {
                    securityTools.push(tool);
                    logger.debug(`✅ Successfully created tool: ${tool.name}`);
                } else {
                    // Fallback manual tool creation
                    const manualTool = {
                        name: config.name,
                        description: config.description,
                        schema: config.schema,
                        func: config.func,
                        call: config.func,
                        invoke: config.func
                    };
                    securityTools.push(manualTool);
                    logger.debug(`✅ Created manual tool: ${manualTool.name}`);
                }
            } catch (toolError: any) {
                logger.error(`❌ Failed to create tool ${config.name}: ${toolError.message}`);
                const fallbackTool = {
                    name: config.name,
                    description: config.description,
                    schema: config.schema,
                    func: config.func
                };
                securityTools.push(fallbackTool);
                logger.debug(`⚠️ Created fallback tool: ${fallbackTool.name}`);
            }
        }

        logger.info(`🔧 Security tools creation complete: ${securityTools.length} tools created`);
        
        logger.info('🔒 Security monitoring tools created:');
        securityTools.forEach((tool: any, index: number) => {
            logger.info(`  ${index + 1}. ${tool.name}: ${tool.description}`);
        });

        const agentExecutor = await createSecurityMonitoringAgent(coralTools, securityTools);

        logger.info('🔒 Security Monitoring Agent is ready for threat detection!');
        logger.info('🛡️ Starting agent security monitoring loop...');
        
        let loopCount = 0;
        while (true) {
            try {
                loopCount++;
                logger.info(`🛡️ Loop ${loopCount}: Starting security monitoring cycle`);
                
                const result = await agentExecutor.invoke({ 
                    agent_scratchpad: [] 
                });
                
                logger.info(`✅ Loop ${loopCount}: Security monitoring cycle completed`);
                logger.debug(`Result summary: ${result?.output || 'No output'}`);
                
                await new Promise<void>((resolve) => setTimeout(resolve, 2000));
                
            } catch (error: any) {
                logger.error(`❌ Error in security monitoring loop ${loopCount}: ${error.message}`);
                logger.debug(`Full error: ${error.stack}`);
                
                await new Promise<void>((resolve) => setTimeout(resolve, 5000));
            }
        }

    } catch (error: any) {
        logger.error(`💥 Fatal error in main: ${error.message}`);
        logger.debug(`Full error: ${error.stack}`);
        process.exit(1);
    }
}

// Graceful shutdown
process.on('SIGINT', () => {
    logger.info('🛑 Received SIGINT, shutting down Security Monitoring Agent...');
    process.exit(0);
});

process.on('SIGTERM', () => {
    logger.info('🛑 Received SIGTERM, shutting down Security Monitoring Agent...');
    process.exit(0);
});

// Start the agent
logger.info('🚀 Starting Security Monitoring Agent...');
main().catch((error: any) => {
    logger.error(`💥 Fatal error: ${error.message}`);
    console.error(error.stack);
    process.exit(1);
});