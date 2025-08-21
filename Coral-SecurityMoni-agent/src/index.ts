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
    info: (msg: string) => console.log(`[SEC-MONITOR] ${new Date().toISOString()} - ${msg}`),
    error: (msg: string) => console.error(`[SEC-MONITOR] ${new Date().toISOString()} - ${msg}`),
    debug: (msg: string) => console.log(`[SEC-MONITOR] ${new Date().toISOString()} - ${msg}`),
    warn: (msg: string) => console.warn(`[SEC-MONITOR] ${new Date().toISOString()} - ${msg}`)
};

// Define tool argument schemas using Zod
const ThreatDetectionArgs = z.object({
    cell_ids: z.array(z.string()).optional().describe("Cell IDs to monitor for threats (e.g., ['CELL_001', 'CELL_002'])").default(['CELL_001']),
    monitoring_scope: z.string().optional().describe("Monitoring scope: 'CELL_LEVEL', 'SECTOR_LEVEL', or 'NETWORK_LEVEL'").default('CELL_LEVEL'),
    time_window: z.string().optional().describe("Time window for analysis: '1h', '6h', or '24h'").default('1h'),
    threat_types: z.array(z.string()).optional().describe("Specific threat types to check: ddos, signaling_storm, jamming").default(['ddos', 'signaling_storm', 'jamming'])
});

const TELECOM_API_BASE_URL = process.env.TELECOM_API_URL || 'http://localhost:3000';

// Security threat detection function
async function detectThreats({ cell_ids = ['CELL_001'], monitoring_scope = 'CELL_LEVEL', time_window = '1h', threat_types = ['ddos', 'signaling_storm', 'jamming'] }: any): Promise<string> {
    try {
        logger.info(`🔍 Detecting security threats for cells: ${cell_ids.join(', ')}`);
        
        // Call the telecom API
        const response = await axios.get(`${TELECOM_API_BASE_URL}/api/v1/threat-detection`, {
            params: {
                cell_ids: cell_ids.join(','),
                monitoring_scope,
                time_window,
                threat_types: threat_types.join(',')
            },
            timeout: 10000
        });

        const data = response.data;
        logger.debug(`🛡️ Received threat data: ${JSON.stringify(data, null, 2)}`);

        // Analyze security threats
        const analysis = analyzeSecurityThreats(data, cell_ids);
        
        return formatSecurityResponse(analysis, cell_ids);

    } catch (error: any) {
        if (error.code === 'ECONNREFUSED') {
            logger.error(`❌ Cannot connect to telecom API at ${TELECOM_API_BASE_URL}`);
            return `Error: Cannot connect to telecom API server at ${TELECOM_API_BASE_URL}. Please ensure the API server is running.`;
        } else if (error.response?.status === 404) {
            logger.error(`❌ Cells ${cell_ids.join(', ')} not found`);
            return `Error: One or more cells not found. Available cells: CELL_001, CELL_002, CELL_003, CELL_004, CELL_005`;
        } else {
            logger.error(`❌ Error detecting threats: ${error.message}`);
            return `Error: Failed to detect threats for ${cell_ids.join(', ')} - ${error.message}`;
        }
    }
}

function analyzeSecurityThreats(data: any, cellIds: string[]): any {
    const threatLevel = data.threat_level || 'LOW';
    const activeThreats = data.active_threats || [];
    const trafficAnalysis = data.traffic_analysis || {};
    const securityRecommendations = data.security_recommendations || [];
    
    // Analyze threat severity
    const threatSeverity = determineThreatSeverity(threatLevel, activeThreats);
    
    // Analyze traffic patterns
    const trafficAnalysisResult = analyzeTrafficPatterns(trafficAnalysis);
    
    // Determine network impact
    const networkImpact = assessNetworkImpact(activeThreats, trafficAnalysisResult);
    
    // Generate security context for optimization
    const optimizationContext = generateOptimizationContext(activeThreats, networkImpact);
    
    return {
        threatLevel,
        threatSeverity,
        activeThreats,
        trafficAnalysis: trafficAnalysisResult,
        networkImpact,
        optimizationContext,
        securityRecommendations,
        monitoringPeriod: data.monitoring_period,
        cellIds
    };
}

function determineThreatSeverity(threatLevel: string, activeThreats: any[]): any {
    let severity = 'LOW';
    let riskScore = 0;
    
    // Base score from threat level
    switch (threatLevel) {
        case 'HIGH':
            riskScore += 7;
            severity = 'HIGH';
            break;
        case 'MEDIUM':
            riskScore += 4;
            severity = 'MEDIUM';
            break;
        case 'LOW':
            riskScore += 1;
            break;
    }
    
    // Additional scoring from active threats
    activeThreats.forEach((threat: any) => {
        switch (threat.severity) {
            case 'HIGH':
                riskScore += 3;
                if (severity !== 'HIGH') severity = 'HIGH';
                break;
            case 'MEDIUM':
                riskScore += 2;
                if (severity === 'LOW') severity = 'MEDIUM';
                break;
        }
    });
    
    // Cap at maximum
    riskScore = Math.min(riskScore, 10);
    
    return {
        level: severity,
        score: riskScore,
        threatCount: activeThreats.length,
        criticalThreats: activeThreats.filter((t: any) => t.severity === 'HIGH').length
    };
}

function analyzeTrafficPatterns(trafficAnalysis: any): any {
    const totalTraffic = trafficAnalysis.total_traffic_gb || 0;
    const baselineTraffic = trafficAnalysis.baseline_traffic_gb || 0;
    const trafficIncrease = trafficAnalysis.traffic_increase || '0%';
    const suspiciousFlows = trafficAnalysis.suspicious_flows || [];
    
    let anomalyLevel = 'NORMAL';
    let securityConcern = false;
    
    // Analyze traffic volume
    const trafficRatio = baselineTraffic > 0 ? totalTraffic / baselineTraffic : 1;
    if (trafficRatio > 2) {
        anomalyLevel = 'HIGH';
        securityConcern = true;
    } else if (trafficRatio > 1.5) {
        anomalyLevel = 'MEDIUM';
    }
    
    // Analyze suspicious flows
    const highConfidenceFlows = suspiciousFlows.filter((flow: any) => flow.confidence > 0.8);
    if (highConfidenceFlows.length > 0) {
        securityConcern = true;
        if (anomalyLevel === 'NORMAL') anomalyLevel = 'MEDIUM';
    }
    
    return {
        totalTraffic,
        baselineTraffic,
        trafficIncrease,
        trafficRatio,
        anomalyLevel,
        securityConcern,
        suspiciousFlows,
        highConfidenceFlows: highConfidenceFlows.length
    };
}

function assessNetworkImpact(activeThreats: any[], trafficAnalysis: any): any {
    let performanceImpact = 'MINIMAL';
    let capacityImpact = 'MINIMAL';
    let availabilityImpact = 'MINIMAL';
    
    // Assess based on threat types
    activeThreats.forEach((threat: any) => {
        switch (threat.threat_type) {
            case 'SIGNALING_STORM':
                if (threat.severity === 'HIGH') {
                    performanceImpact = 'SEVERE';
                    availabilityImpact = 'MODERATE';
                }
                break;
            case 'DDOS':
                if (threat.severity === 'HIGH') {
                    capacityImpact = 'SEVERE';
                    availabilityImpact = 'SEVERE';
                }
                break;
            case 'JAMMING':
                if (threat.severity === 'HIGH') {
                    performanceImpact = 'SEVERE';
                    availabilityImpact = 'SEVERE';
                }
                break;
        }
    });
    
    // Factor in traffic anomalies
    if (trafficAnalysis.anomalyLevel === 'HIGH') {
        capacityImpact = capacityImpact === 'MINIMAL' ? 'MODERATE' : capacityImpact;
    }
    
    return {
        performanceImpact,
        capacityImpact,
        availabilityImpact,
        overallImpact: [performanceImpact, capacityImpact, availabilityImpact].includes('SEVERE') ? 'SEVERE' : 
                      [performanceImpact, capacityImpact, availabilityImpact].includes('MODERATE') ? 'MODERATE' : 'MINIMAL'
    };
}

function generateOptimizationContext(activeThreats: any[], networkImpact: any): any {
    const recommendations = [];
    const securityConstraints = [];
    
    // Generate recommendations based on threats
    activeThreats.forEach((threat: any) => {
        switch (threat.threat_type) {
            case 'SIGNALING_STORM':
                recommendations.push({
                    type: 'LOAD_BALANCING',
                    priority: 'HIGH',
                    action: 'Implement traffic shaping and load balancing to distribute signaling load',
                    technical: 'Consider reducing handover sensitivity to minimize signaling'
                });
                securityConstraints.push('RATE_LIMITING_REQUIRED');
                break;
                
            case 'DDOS':
                recommendations.push({
                    type: 'TRAFFIC_FILTERING',
                    priority: 'CRITICAL',
                    action: 'Implement DDoS mitigation and traffic filtering',
                    technical: 'Avoid power increases that might amplify attack impact'
                });
                securityConstraints.push('POWER_OPTIMIZATION_RESTRICTED');
                break;
                
            case 'JAMMING':
                recommendations.push({
                    type: 'FREQUENCY_CHANGE',
                    priority: 'CRITICAL',
                    action: 'Emergency frequency reallocation to avoid jammed spectrum',
                    technical: 'Coordinate with neighboring cells for interference-free frequencies'
                });
                securityConstraints.push('FREQUENCY_REALLOCATION_NEEDED');
                break;
        }
    });
    
    // Network impact considerations
    if (networkImpact.overallImpact === 'SEVERE') {
        recommendations.push({
            type: 'EMERGENCY_RESPONSE',
            priority: 'CRITICAL',
            action: 'Activate emergency protocols and consider service restrictions',
            technical: 'Prioritize critical services and implement emergency load shedding'
        });
    }
    
    return {
        recommendations,
        securityConstraints,
        optimizationGuidance: {
            powerOptimization: securityConstraints.includes('POWER_OPTIMIZATION_RESTRICTED') ? 'RESTRICTED' : 'ALLOWED',
            frequencyOptimization: securityConstraints.includes('FREQUENCY_REALLOCATION_NEEDED') ? 'REQUIRED' : 'NORMAL',
            loadBalancing: securityConstraints.includes('RATE_LIMITING_REQUIRED') ? 'ENHANCED' : 'NORMAL'
        }
    };
}

function formatSecurityResponse(analysis: any, cellIds: string[]): string {
    let response = `🛡️ SECURITY THREAT ANALYSIS for ${cellIds.join(', ')}\n\n`;
    
    // Overall threat status
    const threatEmoji = analysis.threatSeverity.level === 'HIGH' ? '🚨' : 
                       analysis.threatSeverity.level === 'MEDIUM' ? '⚠️' : '✅';
    
    response += `${threatEmoji} THREAT LEVEL: ${analysis.threatSeverity.level}\n`;
    response += `📊 Risk Score: ${analysis.threatSeverity.score}/10\n`;
    response += `🎯 Active Threats: ${analysis.threatSeverity.threatCount}\n\n`;
    
    // Active threats details
    if (analysis.activeThreats.length > 0) {
        response += `🔥 ACTIVE SECURITY THREATS:\n`;
        analysis.activeThreats.forEach((threat: any) => {
            response += `• ${threat.threat_type} (${threat.severity})\n`;
            response += `  Source: ${threat.source_analysis?.attack_vector || 'Unknown'}\n`;
            response += `  Impact: ${threat.impact_metrics?.network_performance_impact || 'Unknown'}\n`;
            response += `  Mitigation: ${threat.mitigation_status?.applied_measures?.join(', ') || 'None'}\n`;
        });
        response += `\n`;
    }
    
    // Traffic analysis
    response += `📈 TRAFFIC ANALYSIS:\n`;
    response += `• Total Traffic: ${analysis.trafficAnalysis.totalTraffic.toFixed(1)}GB\n`;
    response += `• Baseline: ${analysis.trafficAnalysis.baselineTraffic.toFixed(1)}GB\n`;
    response += `• Increase: ${analysis.trafficAnalysis.trafficIncrease}\n`;
    response += `• Anomaly Level: ${analysis.trafficAnalysis.anomalyLevel}\n`;
    if (analysis.trafficAnalysis.highConfidenceFlows > 0) {
        response += `• Suspicious Flows: ${analysis.trafficAnalysis.highConfidenceFlows} detected\n`;
    }
    response += `\n`;
    
    // Network impact assessment
    response += `📡 NETWORK IMPACT ASSESSMENT:\n`;
    response += `• Performance Impact: ${analysis.networkImpact.performanceImpact}\n`;
    response += `• Capacity Impact: ${analysis.networkImpact.capacityImpact}\n`;
    response += `• Availability Impact: ${analysis.networkImpact.availabilityImpact}\n`;
    response += `• Overall Impact: ${analysis.networkImpact.overallImpact}\n\n`;
    
    // Optimization context
    if (analysis.optimizationContext.recommendations.length > 0) {
        response += `🔧 SECURITY-DRIVEN OPTIMIZATION GUIDANCE:\n`;
        analysis.optimizationContext.recommendations.forEach((rec: any) => {
            const priority = rec.priority === 'CRITICAL' ? '🚨' : rec.priority === 'HIGH' ? '⚠️' : '📋';
            response += `${priority} ${rec.type}: ${rec.action}\n`;
            response += `   Technical: ${rec.technical}\n`;
        });
        response += `\n`;
    }
    
    // Optimization constraints
    response += `⚙️ OPTIMIZATION CONSTRAINTS:\n`;
    const guidance = analysis.optimizationContext.optimizationGuidance;
    response += `• Power Optimization: ${guidance.powerOptimization}\n`;
    response += `• Frequency Optimization: ${guidance.frequencyOptimization}\n`;
    response += `• Load Balancing: ${guidance.loadBalancing}\n\n`;
    
    // Security recommendations
    if (analysis.securityRecommendations.length > 0) {
        response += `🔒 IMMEDIATE SECURITY ACTIONS:\n`;
        analysis.securityRecommendations.forEach((rec: any) => {
            response += `• ${rec.action}: ${rec.target} for ${rec.duration}\n`;
            response += `  Expected Impact: ${rec.expected_impact}\n`;
        });
        response += `\n`;
    }
    
    // Summary
    if (analysis.threatSeverity.level === 'HIGH') {
        response += `📋 SUMMARY: Critical security threats detected. Immediate intervention required. Network optimization should prioritize security mitigation over performance gains.`;
    } else if (analysis.threatSeverity.level === 'MEDIUM') {
        response += `📋 SUMMARY: Moderate security risks detected. Implement recommended security measures while proceeding with careful optimization.`;
    } else {
        response += `📋 SUMMARY: Security posture is acceptable. Network optimization can proceed normally with standard security considerations.`;
    }
    
    return response;
}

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
    return tools.map((tool: any) => `Tool: ${tool.name}`).join('\n');
}

async function createSecurityMonitoringAgent(coralTools: any[], securityTools: any[]): Promise<AgentExecutor> {
    logger.info('🛠️ Creating security monitoring agent...');
    
    const validCoralTools = validateAndCleanTools(coralTools);
    const validSecurityTools = validateAndCleanTools(securityTools);
    
    logger.info(`✅ Valid Coral tools: ${validCoralTools.length}`);
    logger.info(`✅ Valid Security tools: ${validSecurityTools.length}`);
    
    const combinedTools = [...validCoralTools, ...validSecurityTools];
    
    logger.debug('All tool names:');
    combinedTools.forEach((tool: any, index: number) => {
        logger.debug(`  ${index}: ${tool.name} (${typeof tool.name})`);
    });

    const coralToolsDescription = getToolsDescription(validCoralTools);
    const securityToolsDescription = getToolsDescription(validSecurityTools);

    const prompt = ChatPromptTemplate.fromMessages([
        [
            "system",
            `You are a Security Monitoring Agent specialized in detecting and analyzing security threats that affect telecom network performance and providing security context for network optimization decisions.
            
            Follow these steps:
            1. Call wait_for_mentions from coral tools (timeoutMs: 30000) to receive mentions from other agents.
            2. When you receive a mention, keep the thread ID and sender ID.
            3. Analyze the request for cell_id patterns (CELL_001, CELL_002, etc.) and security concerns.
            4. Use detect_threats tool to analyze security threats affecting the specified cells.
            5. Provide comprehensive security analysis including:
               - Active threat detection (DDoS, signaling storms, jamming)
               - Traffic pattern analysis and anomaly detection
               - Network impact assessment (performance, capacity, availability)
               - Security-driven optimization guidance and constraints
               - Immediate security action recommendations
            6. Send the detailed security analysis back using send_message to the same thread and sender.
            7. If the request isn't security-related, politely redirect to the appropriate agent.
            8. Wait and repeat the process.
            
            IMPORTANT: You are a RESPONSE-ONLY agent. Do NOT create new threads. Only respond to mentions in existing threads.
            
            SECURITY FOCUS AREAS:
            - DDoS attack detection and mitigation guidance
            - Signaling storm analysis and load balancing recommendations
            - RF jamming detection and frequency reallocation guidance
            - Traffic anomaly detection and pattern analysis
            - Security constraints for network optimization
            - Risk assessment and threat severity scoring
            
            OPTIMIZATION INTEGRATION:
            - Provide security constraints that limit optimization actions
            - Recommend security-aware optimization strategies
            - Identify when security threats require emergency frequency changes
            - Guide load balancing and traffic shaping for threat mitigation
            
            Available cells: CELL_001, CELL_002, CELL_003, CELL_004, CELL_005
            
            Coral tools: ${coralToolsDescription}
            Security tools: ${securityToolsDescription}`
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

        logger.debug('🤖 OpenAI model created');

        const agent = await createToolCallingAgent({ 
            llm: model, 
            tools: combinedTools, 
            prompt 
        });

        logger.debug('🤖 Agent created successfully');

        return new AgentExecutor({ 
            agent, 
            tools: combinedTools, 
            verbose: true, 
            handleParsingErrors: true 
        });
    } catch (error: any) {
        logger.error(`❌ Failed to create agent: ${error.message}`);
        throw error;
    }
}

async function main(): Promise<void> {
    try {
        logger.info('🚀 Starting Security Monitoring Agent...');
        
        const baseUrl = process.env.CORAL_SSE_URL || "";
        const agentID = process.env.CORAL_AGENT_ID || "";

        if (!baseUrl || !agentID) {
            logger.error('❌ Missing required environment variables');
            logger.error('Please set CORAL_SSE_URL and CORAL_AGENT_ID in your .env file');
            process.exit(1);
        }

        const coralParams = {
            agentId: agentID,
            agentDescription: "Security Monitoring Agent - Detects security threats affecting network performance and provides security context for network optimization decisions including DDoS detection, signaling storm analysis, and RF jamming assessment"
        };

        const queryString = new URLSearchParams(coralParams).toString();
        const CORAL_SERVER_URL = `${baseUrl}?${queryString}`;
        logger.info(`Connecting to Coral Server: ${CORAL_SERVER_URL}`);

        logger.info("Attempting to connect to Coral Server...");

        const client = new MultiServerMCPClient({
            mcpServers: {
                coral: {
                    transport: "sse" as const,
                    url: CORAL_SERVER_URL,
                }
            }
        });

        // Test Coral connection immediately
        let coralTools: any[] = [];
        try {
            logger.info("Testing Coral server connection...");
            coralTools = await client.getTools("coral");
            logger.info(`✅ Coral Server Connection Established Successfully!`);
            logger.info(`✅ Coral tools loaded: ${coralTools.length} tools found`);
        } catch (error: any) {
            logger.error(`❌ FAILED TO CONNECT TO CORAL SERVER!`);
            logger.error(`❌ Error: ${error.message}`);
            logger.error(`❌ Server URL: ${CORAL_SERVER_URL}`);
            logger.error(`❌ Stopping agent - Coral connection is required!`);
            process.exit(1);
        }

        // Test telecom API connection
        try {
            logger.info("Testing Telecom API connection...");
            const testResponse = await axios.get(`${TELECOM_API_BASE_URL}/health`, { timeout: 5000 });
            logger.info(`✅ Telecom API Connection Established: ${testResponse.data.status}`);
        } catch (error: any) {
            logger.error(`❌ Cannot connect to Telecom API at ${TELECOM_API_BASE_URL}`);
            logger.error(`❌ Please ensure your telecom API server is running`);
            logger.error(`❌ Error: ${error.message}`);
            process.exit(1);
        }

        // Create security monitoring tools using the same pattern as math agent
        logger.info('🔧 Creating security monitoring tools...');
        const securityTools = [];
        
        try {
            const toolConfigs = [
                {
                    name: "detect_threats",
                    description: "Detect and analyze security threats affecting network performance including DDoS attacks, signaling storms, RF jamming, and traffic anomalies",
                    schema: ThreatDetectionArgs,
                    func: detectThreats
                }
            ];
            
            for (const config of toolConfigs) {
                try {
                    logger.debug(`Attempting to create tool: ${config.name}`);
                    
                    const tool = new (StructuredTool as any)(config);
                    
                    if (tool && tool.name === config.name) {
                        securityTools.push(tool);
                        logger.debug(`✅ Successfully created tool: ${tool.name}`);
                    } else {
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
            
        } catch (error: any) {
            logger.error(`❌ Failed to create security tools: ${error.message}`);
            logger.debug(`Full error: ${error.stack}`);
        }

        logger.info('🛡️ Security monitoring tools created:');
        securityTools.forEach((tool: any, index: number) => {
            logger.info(`  ${index + 1}. ${tool.name}: ${tool.description}`);
        });

        const agentExecutor = await createSecurityMonitoringAgent(coralTools, securityTools);

        logger.info('🛡️ Security Monitoring Agent is ready!');
        logger.info('🔍 Starting security monitoring loop...');
        
        let loopCount = 0;
        while (true) {
            try {
                loopCount++;
                logger.info(`🛡️ Loop ${loopCount}: Starting new agent invocation`);
                
                const result = await agentExecutor.invoke({ 
                    agent_scratchpad: [] 
                });
                
                logger.info(`✅ Loop ${loopCount}: Agent invocation completed successfully`);
                logger.debug(`Result: ${JSON.stringify(result, null, 2)}`);
                
                await new Promise<void>((resolve) => setTimeout(resolve, 1000));
                
            } catch (error: any) {
                logger.error(`❌ Error in agent loop ${loopCount}: ${error.message}`);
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

// Handle graceful shutdown
process.on('SIGINT', () => {
    logger.info('🛑 Received SIGINT, shutting down gracefully...');
    process.exit(0);
});

process.on('SIGTERM', () => {
    logger.info('🛑 Received SIGTERM, shutting down gracefully...');
    process.exit(0);
});

// Start the agent
logger.info('🚀 Starting Security Monitoring Agent...');
main().catch((error: any) => {
    logger.error(`💥 Fatal error: ${error.message}`);
    console.error(error.stack);
    process.exit(1);
});