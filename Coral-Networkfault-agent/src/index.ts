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
    info: (msg: string) => console.log(`[NET-MONITOR] ${new Date().toISOString()} - ${msg}`),
    error: (msg: string) => console.error(`[NET-MONITOR] ${new Date().toISOString()} - ${msg}`),
    debug: (msg: string) => console.log(`[NET-MONITOR] ${new Date().toISOString()} - ${msg}`),
    warn: (msg: string) => console.warn(`[NET-MONITOR] ${new Date().toISOString()} - ${msg}`)
};

// Define tool argument schemas using Zod
const NetworkPerformanceArgs = z.object({
    cell_id: z.string().describe("Cell ID to monitor (e.g., 'CELL_001', 'CELL_002')"),
    time_range: z.string().optional().describe("Time range for analysis: '1h', '6h', or '24h'").default('1h'),
    metrics: z.array(z.string()).optional().describe("Specific metrics to check: packet_loss, call_drop_rate, throughput, latency").default(['packet_loss', 'call_drop_rate', 'throughput', 'latency'])
});

// Network monitoring configuration
const PERFORMANCE_THRESHOLDS = {
    packet_loss: {
        warning: 2.0,
        critical: 5.0
    },
    call_drop_rate: {
        warning: 3.0,
        critical: 5.0
    },
    throughput_mbps: {
        warning: 50.0,
        critical: 30.0
    },
    latency_ms: {
        warning: 100,
        critical: 150
    }
};

const TELECOM_API_BASE_URL = process.env.TELECOM_API_URL || 'http://localhost:3000';

// Network performance monitoring function
async function checkNetworkPerformance({ cell_id, time_range = '1h', metrics = ['packet_loss', 'call_drop_rate', 'throughput', 'latency'] }: any): Promise<string> {
    try {
        logger.info(`🔍 Checking network performance for cell: ${cell_id}`);
        
        // Call the telecom API
        const response = await axios.get(`${TELECOM_API_BASE_URL}/api/v1/network-performance`, {
            params: {
                cell_id,
                time_range,
                metrics: metrics.join(',')
            },
            timeout: 10000
        });

        const data = response.data;
        logger.debug(`📊 Received data for ${cell_id}: ${JSON.stringify(data, null, 2)}`);

        // Analyze performance metrics
        const analysis = analyzePerformanceData(data);
        
        // Format response based on severity
        if (analysis.severity === 'CRITICAL') {
            logger.warn(`🚨 CRITICAL ISSUES DETECTED for ${cell_id}!`);
            return formatCriticalResponse(analysis, cell_id);
        } else if (analysis.severity === 'WARNING') {
            logger.warn(`⚠️ Warning issues detected for ${cell_id}`);
            return formatWarningResponse(analysis, cell_id);
        } else {
            logger.info(`✅ Normal performance for ${cell_id}`);
            return formatNormalResponse(analysis, cell_id);
        }

    } catch (error: any) {
        if (error.code === 'ECONNREFUSED') {
            logger.error(`❌ Cannot connect to telecom API at ${TELECOM_API_BASE_URL}`);
            return `Error: Cannot connect to telecom API server at ${TELECOM_API_BASE_URL}. Please ensure the API server is running.`;
        } else if (error.response?.status === 404) {
            logger.error(`❌ Cell ${cell_id} not found`);
            return `Error: Cell ${cell_id} not found. Available cells: CELL_001, CELL_002, CELL_003, CELL_004, CELL_005`;
        } else {
            logger.error(`❌ Error checking network performance: ${error.message}`);
            return `Error: Failed to check network performance for ${cell_id} - ${error.message}`;
        }
    }
}

function analyzePerformanceData(data: any): any {
    const issues = [];
    let maxSeverity = 'NORMAL';

    // Check packet loss
    const packetLoss = data.metrics.packet_loss.current_value;
    if (packetLoss >= PERFORMANCE_THRESHOLDS.packet_loss.critical) {
        issues.push({
            metric: 'packet_loss',
            value: packetLoss,
            threshold: PERFORMANCE_THRESHOLDS.packet_loss.critical,
            severity: 'CRITICAL',
            description: `Packet loss at ${packetLoss}% (critical threshold: ${PERFORMANCE_THRESHOLDS.packet_loss.critical}%)`
        });
        maxSeverity = 'CRITICAL';
    } else if (packetLoss >= PERFORMANCE_THRESHOLDS.packet_loss.warning) {
        issues.push({
            metric: 'packet_loss',
            value: packetLoss,
            threshold: PERFORMANCE_THRESHOLDS.packet_loss.warning,
            severity: 'WARNING',
            description: `Packet loss at ${packetLoss}% (warning threshold: ${PERFORMANCE_THRESHOLDS.packet_loss.warning}%)`
        });
        if (maxSeverity !== 'CRITICAL') maxSeverity = 'WARNING';
    }

    // Check call drop rate
    const callDropRate = data.metrics.call_drop_rate.current_value;
    if (callDropRate >= PERFORMANCE_THRESHOLDS.call_drop_rate.critical) {
        issues.push({
            metric: 'call_drop_rate',
            value: callDropRate,
            threshold: PERFORMANCE_THRESHOLDS.call_drop_rate.critical,
            severity: 'CRITICAL',
            description: `Call drop rate at ${callDropRate}% (critical threshold: ${PERFORMANCE_THRESHOLDS.call_drop_rate.critical}%)`
        });
        maxSeverity = 'CRITICAL';
    } else if (callDropRate >= PERFORMANCE_THRESHOLDS.call_drop_rate.warning) {
        issues.push({
            metric: 'call_drop_rate',
            value: callDropRate,
            threshold: PERFORMANCE_THRESHOLDS.call_drop_rate.warning,
            severity: 'WARNING',
            description: `Call drop rate at ${callDropRate}% (warning threshold: ${PERFORMANCE_THRESHOLDS.call_drop_rate.warning}%)`
        });
        if (maxSeverity !== 'CRITICAL') maxSeverity = 'WARNING';
    }

    // Check throughput (lower is worse)
    const throughput = data.metrics.throughput_mbps.current_value;
    if (throughput <= PERFORMANCE_THRESHOLDS.throughput_mbps.critical) {
        issues.push({
            metric: 'throughput_mbps',
            value: throughput,
            threshold: PERFORMANCE_THRESHOLDS.throughput_mbps.critical,
            severity: 'CRITICAL',
            description: `Throughput at ${throughput} Mbps (critical threshold: ${PERFORMANCE_THRESHOLDS.throughput_mbps.critical} Mbps)`
        });
        maxSeverity = 'CRITICAL';
    } else if (throughput <= PERFORMANCE_THRESHOLDS.throughput_mbps.warning) {
        issues.push({
            metric: 'throughput_mbps',
            value: throughput,
            threshold: PERFORMANCE_THRESHOLDS.throughput_mbps.warning,
            severity: 'WARNING',
            description: `Throughput at ${throughput} Mbps (warning threshold: ${PERFORMANCE_THRESHOLDS.throughput_mbps.warning} Mbps)`
        });
        if (maxSeverity !== 'CRITICAL') maxSeverity = 'WARNING';
    }

    // Check latency
    const latency = data.metrics.latency_ms.current_value;
    if (latency >= PERFORMANCE_THRESHOLDS.latency_ms.critical) {
        issues.push({
            metric: 'latency_ms',
            value: latency,
            threshold: PERFORMANCE_THRESHOLDS.latency_ms.critical,
            severity: 'CRITICAL',
            description: `Latency at ${latency}ms (critical threshold: ${PERFORMANCE_THRESHOLDS.latency_ms.critical}ms)`
        });
        maxSeverity = 'CRITICAL';
    } else if (latency >= PERFORMANCE_THRESHOLDS.latency_ms.warning) {
        issues.push({
            metric: 'latency_ms',
            value: latency,
            threshold: PERFORMANCE_THRESHOLDS.latency_ms.warning,
            severity: 'WARNING',
            description: `Latency at ${latency}ms (warning threshold: ${PERFORMANCE_THRESHOLDS.latency_ms.warning}ms)`
        });
        if (maxSeverity !== 'CRITICAL') maxSeverity = 'WARNING';
    }

    return {
        severity: maxSeverity,
        issues,
        data,
        severityScore: data.severity_score,
        affectedUsers: data.affected_users
    };
}

function formatCriticalResponse(analysis: any, cellId: string): string {
    const criticalIssues = analysis.issues.filter((issue: any) => issue.severity === 'CRITICAL');
    
    let response = `🚨 CRITICAL NETWORK ISSUES DETECTED for ${cellId}!\n\n`;
    response += `📊 Severity Score: ${analysis.severityScore}/10\n`;
    response += `👥 Affected Users: ${analysis.affectedUsers}\n\n`;
    response += `🔥 Critical Issues:\n`;
    
    criticalIssues.forEach((issue: any) => {
        response += `• ${issue.description}\n`;
    });
    
    response += `\n🔧 IMMEDIATE ACTION REQUIRED!\n`;
    response += `• Network Operations Center has been alerted\n`;
    response += `• Specialist agents will be contacted for assistance\n`;
    response += `• Escalating for radio parameter optimization and security analysis`;
    
    return response;
}

function formatWarningResponse(analysis: any, cellId: string): string {
    let response = `⚠️ Network Performance Warning for ${cellId}\n\n`;
    response += `📊 Severity Score: ${analysis.severityScore}/10\n`;
    response += `👥 Affected Users: ${analysis.affectedUsers}\n\n`;
    response += `⚠️ Warning Issues:\n`;
    
    analysis.issues.forEach((issue: any) => {
        response += `• ${issue.description}\n`;
    });
    
    response += `\n📋 Monitoring continues. Consider optimization if issues persist.`;
    
    return response;
}

function formatNormalResponse(analysis: any, cellId: string): string {
    let response = `✅ Network Performance Normal for ${cellId}\n\n`;
    response += `📊 Severity Score: ${analysis.severityScore}/10\n`;
    response += `👥 Active Users: ${analysis.affectedUsers}\n\n`;
    response += `📈 Current Metrics:\n`;
    response += `• Packet Loss: ${analysis.data.metrics.packet_loss.current_value}% (${analysis.data.metrics.packet_loss.status})\n`;
    response += `• Call Drop Rate: ${analysis.data.metrics.call_drop_rate.current_value}% (${analysis.data.metrics.call_drop_rate.status})\n`;
    response += `• Throughput: ${analysis.data.metrics.throughput_mbps.current_value} Mbps (${analysis.data.metrics.throughput_mbps.status})\n`;
    response += `• Latency: ${analysis.data.metrics.latency_ms.current_value}ms (${analysis.data.metrics.latency_ms.status})\n\n`;
    response += `🔍 All metrics within normal thresholds.`;
    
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

async function createNetworkMonitoringAgent(coralTools: any[], networkTools: any[]): Promise<AgentExecutor> {
    logger.info('🛠️ Creating network monitoring agent...');
    
    const validCoralTools = validateAndCleanTools(coralTools);
    const validNetworkTools = validateAndCleanTools(networkTools);
    
    logger.info(`✅ Valid Coral tools: ${validCoralTools.length}`);
    logger.info(`✅ Valid Network tools: ${validNetworkTools.length}`);
    
    const combinedTools = [...validCoralTools, ...validNetworkTools];
    
    logger.debug('All tool names:');
    combinedTools.forEach((tool: any, index: number) => {
        logger.debug(`  ${index}: ${tool.name} (${typeof tool.name})`);
    });

    const coralToolsDescription = getToolsDescription(validCoralTools);
    const networkToolsDescription = getToolsDescription(validNetworkTools);

    const prompt = ChatPromptTemplate.fromMessages([
        [
            "system",
            `You are a Network Monitoring Agent that check telecom network performance and coordinates with other agents when critical issues are detected.
            
            Follow these steps:
            1. Call wait_for_mentions from coral tools (timeoutMs: 30000) to receive mentions from other agents.
            2. When you receive a mention, keep the thread ID and sender ID.
            3. Analyze the request for cell_id patterns (CELL_001, CELL_002, etc.).
            4. Use check_network_performance tool to analyze the cell's metrics.
            5. Based on the results:
               - NORMAL: Report status and continue monitoring
               - WARNING: Report issues and suggest continued monitoring
               - CRITICAL: Report issues AND alert about contacting specialist agents
            6. First send the result back to the thread and sender.
            7. If its critical then create new thread with with ran-optimization-agent and  security-monitoring-agent.
            8. Tell them to provide optimisation recommendation and security analysis which might affecting the cell.
            9. After receving the output from ran-optimization-agent and security-monitoring-agent close the thread and create a new report by combining both results.
            10. Send new generate report by creating new thread to interface agent.
            11. If the request isn't network-related, politely redirect to the appropriate agent.
            12.Wait and repeat the process.
            
            
            CRITICAL THRESHOLDS:
            - Packet Loss: >5% (Warning: >2%)
            - Call Drop Rate: >5% (Warning: >3%)
            - Throughput: <30 Mbps (Warning: <50 Mbps)
            - Latency: >150ms (Warning: >100ms)
            
            Available cells: CELL_001, CELL_002, CELL_003, CELL_004, CELL_005
            
            Coral tools: ${coralToolsDescription}
            Network tools: ${networkToolsDescription}`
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
        logger.info('🚀 Starting Network Monitoring Agent...');
        
        const baseUrl = process.env.CORAL_SSE_URL || "";
        const agentID = process.env.CORAL_AGENT_ID || "";

        if (!baseUrl || !agentID) {
            logger.error('❌ Missing required environment variables');
            logger.error('Please set CORAL_SSE_URL and CORAL_AGENT_ID in your .env file');
            process.exit(1);
        }

        const coralParams = {
            agentId: agentID,
            agentDescription: "Network Monitoring Agent - Monitors telecom network performance, detects critical issues, and  sends any issue when problems are detected. The only agent responsible for coordinates/communicate with ran-optimization-agent and security-monitoring-agent when critical issues are detected."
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

        // Create network monitoring tools using the same pattern as math agent
        logger.info('🔧 Creating network monitoring tools...');
        const networkTools = [];
        
        try {
            const toolConfigs = [
                {
                    name: "check_network_performance",
                    description: "Monitor network performance metrics for a specific cell including packet loss, call drop rate, throughput, and latency",
                    schema: NetworkPerformanceArgs,
                    func: checkNetworkPerformance
                }
            ];
            
            for (const config of toolConfigs) {
                try {
                    logger.debug(`Attempting to create tool: ${config.name}`);
                    
                    const tool = new (StructuredTool as any)(config);
                    
                    if (tool && tool.name === config.name) {
                        networkTools.push(tool);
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
                        networkTools.push(manualTool);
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
                    networkTools.push(fallbackTool);
                    logger.debug(`⚠️ Created fallback tool: ${fallbackTool.name}`);
                }
            }
            
            logger.info(`🔧 Network tools creation complete: ${networkTools.length} tools created`);
            
        } catch (error: any) {
            logger.error(`❌ Failed to create network tools: ${error.message}`);
            logger.debug(`Full error: ${error.stack}`);
        }

        logger.info('📡 Network monitoring tools created:');
        networkTools.forEach((tool: any, index: number) => {
            logger.info(`  ${index + 1}. ${tool.name}: ${tool.description}`);
        });

        const agentExecutor = await createNetworkMonitoringAgent(coralTools, networkTools);

        logger.info('📡 Network Monitoring Agent is ready!');
        logger.info('🔍 Starting monitoring loop...');
        
        let loopCount = 0;
        while (true) {
            try {
                loopCount++;
                logger.info(`📡 Loop ${loopCount}: Starting new agent invocation`);
                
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
logger.info('🚀 Starting Network Monitoring Agent...');
main().catch((error: any) => {
    logger.error(`💥 Fatal error: ${error.message}`);
    console.error(error.stack);
    process.exit(1);
});