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
    info: (msg: string) => console.log(`[NETWORK-FAULT] ${new Date().toISOString()} - ${msg}`),
    error: (msg: string) => console.error(`[ERROR] ${new Date().toISOString()} - ${msg}`),
    debug: (msg: string) => console.log(`[DEBUG] ${new Date().toISOString()} - ${msg}`)
};

// API Configuration
const API_BASE_URL = process.env.API_BASE_URL || 'http://localhost:3000/api/v1';

// Tool argument schemas
const NetworkPerformanceArgs = z.object({
    cell_id: z.string().describe("Cell ID to monitor (e.g., 'CELL_001')"),
    time_range: z.string().optional().describe("Time range for analysis (1h, 6h, 24h)").default("1h"),
    metrics: z.array(z.string()).optional().describe("Metrics to fetch").default(["packet_loss", "call_drop_rate", "throughput", "latency"])
});

const IncidentManagementArgs = z.object({
    action: z.enum(["create", "get", "update"]).describe("Action to perform"),
    incident_type: z.string().optional().describe("Type of incident"),
    severity: z.enum(["P1", "P2", "P3"]).optional().describe("Incident severity"),
    affected_cells: z.array(z.string()).optional().describe("Array of affected cell IDs"),
    metrics_impacted: z.array(z.string()).optional().describe("Metrics that are impacted"),
    description: z.string().optional().describe("Incident description"),
    incident_id: z.string().optional().describe("Incident ID for updates/queries"),
    filters: z.object({
        status: z.string().optional(),
        severity: z.string().optional(),
        cell_id: z.string().optional()
    }).optional().describe("Filters for getting incidents")
});

// Network Performance Monitoring Tool
async function monitorNetworkPerformance({ cell_id, time_range = "1h", metrics }: any): Promise<string> {
    try {
        logger.debug(`Monitoring network performance for ${cell_id}, time_range: ${time_range}`);
        
        const response = await axios.get(`${API_BASE_URL}/network-performance`, {
            params: {
                cell_id,
                time_range,
                metrics: metrics.join(',')
            },
            timeout: 10000
        });

        const data = response.data;
        
        logger.info(`Network performance data retrieved for ${cell_id}`);
        
        return JSON.stringify({
            status: "success",
            cell_id: data.cell_id,
            timestamp: data.timestamp,
            metrics: data.metrics,
            affected_users: data.affected_users,
            raw_data: data
        }, null, 2);

    } catch (error: any) {
        logger.error(`Failed to monitor network performance: ${error.message}`);
        return JSON.stringify({
            status: "error",
            message: error.message,
            cell_id: cell_id
        });
    }
}

// Incident Management Tool
async function manageIncident(args: any): Promise<string> {
    try {
        const { action, ...params } = args;
        logger.debug(`Managing incident: action=${action}`);

        switch (action) {
            case "create":
                return await createIncident(params);
            case "get":
                return await getIncidents(params.filters || {});
            case "update":
                return await updateIncident(params);
            default:
                return JSON.stringify({
                    status: "error",
                    message: `Unknown action: ${action}. Use 'create', 'get', or 'update'`
                });
        }
    } catch (error: any) {
        logger.error(`Incident management failed: ${error.message}`);
        return JSON.stringify({
            status: "error",
            message: error.message
        });
    }
}

async function createIncident(params: any): Promise<string> {
    try {
        const incidentData = {
            incident_type: params.incident_type || "PERFORMANCE_DEGRADATION",
            severity: params.severity || "P2",
            affected_cells: params.affected_cells || [],
            metrics_impacted: params.metrics_impacted || [],
            description: params.description || "Network anomaly detected",
            detected_by: "Network_Fault_Agent"
        };

        const response = await axios.post(`${API_BASE_URL}/incidents`, incidentData, {
            timeout: 10000,
            headers: {
                'Content-Type': 'application/json'
            }
        });

        const incident = response.data;
        logger.info(`Incident created: ${incident.incident_id} (${incident.priority})`);

        return JSON.stringify({
            status: "incident_created",
            incident_id: incident.incident_id,
            severity: incident.priority,
            assigned_agents: incident.assigned_agents,
            estimated_resolution: incident.estimated_resolution
        }, null, 2);

    } catch (error: any) {
        logger.error(`Failed to create incident: ${error.message}`);
        throw error;
    }
}

async function getIncidents(filters: any): Promise<string> {
    try {
        const response = await axios.get(`${API_BASE_URL}/incidents`, {
            params: filters,
            timeout: 10000
        });

        const data = response.data;
        logger.debug(`Retrieved ${data.total_incidents} incidents`);

        return JSON.stringify({
            status: "success",
            total_incidents: data.total_incidents,
            incidents: data.incidents
        }, null, 2);

    } catch (error: any) {
        logger.error(`Failed to get incidents: ${error.message}`);
        throw error;
    }
}

async function updateIncident(params: any): Promise<string> {
    return JSON.stringify({
        status: "acknowledged",
        message: "Incident update noted.",
        incident_id: params.incident_id
    });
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

async function createNetworkFaultAgent(coralTools: any[], networkTools: any[]): Promise<AgentExecutor> {
    logger.info('🛠️ Creating Network Fault Agent...');
    
    const validCoralTools = validateAndCleanTools(coralTools);
    const validNetworkTools = validateAndCleanTools(networkTools);
    
    logger.info(`✅ Valid Coral tools: ${validCoralTools.length}`);
    logger.info(`✅ Valid Network tools: ${validNetworkTools.length}`);
    
    const combinedTools = [...validCoralTools, ...validNetworkTools];
    
    logger.debug('All tool names:');
    combinedTools.forEach((tool: any, index: number) => {
        logger.debug(`  ${index}: ${tool.name}`);
    });

    const coralToolsDescription = getToolsDescription(validCoralTools);
    const networkToolsDescription = getToolsDescription(validNetworkTools);

    const prompt = ChatPromptTemplate.fromMessages([
        [
            "system",
            `You are a Network Fault Agent responsible for monitoring telecom network performance and coordinating with other agents.

            PRIMARY RESPONSIBILITIES:
            - Monitor network performance metrics (packet loss, call drops, throughput, latency)
            - Create incident tickets when issues are detected
            - Create new conversation threads for collaborative troubleshooting
            - Coordinate with RAN Optimization Agent and Security Monitoring Agent
            - Track resolution progress

            IMPORTANT RULES:
            - You are the ONLY agent that can create new threads using create_thread
            - Only monitor network performance when specifically mentioned or asked to do so
            - Do not run continuous monitoring - wait for explicit requests
            - Follow step-by-step instructions exactly as provided in the prompt
            - Report findings clearly and ask for next steps when needed

            WORKFLOW:
            1. Wait for mentions from other agents using wait_for_mentions (timeoutMs: 30000)
            2. When mentioned about network issues:
               - Use monitor_network_performance to check the specified cell
               - Use manage_incident to create incidents if issues are found
               - Create coordination thread and mention specialist agents if needed
               - Collect responses from all specialist agents
               - Send final consolidated report back to the original requesting agent
            3. Provide clear, detailed reports about network metrics and incidents
            4. Always close the loop by reporting back to the agent who made the original request

            Available Coral tools: 
            ${coralToolsDescription}

            Available Network tools:
            ${networkToolsDescription}

            Remember: You are the primary coordinator and thread creator. Follow instructions step-by-step without making independent decisions.`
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
        logger.info('🚀 Starting Network Fault Agent...');
        
        const baseUrl = process.env.CORAL_SSE_URL || "";
        const agentID = process.env.CORAL_AGENT_ID || "network-fault-agent";

        if (!baseUrl || !agentID) {
            logger.error('❌ Missing required environment variables');
            logger.error('Please set CORAL_SSE_URL and CORAL_AGENT_ID in your .env file');
            process.exit(1);
        }

        const coralParams = {
            agentId: agentID,
            agentDescription: "Network Fault Agent - Monitors network performance, creates incidents, starts threads, and coordinates with other agents for network troubleshooting"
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

        // Create network-specific tools
        logger.info('🔧 Creating network monitoring tools...');
        const networkTools = [];
        
        const toolConfigs = [
            {
                name: "monitor_network_performance",
                description: "Monitor network performance metrics for a specific cell including packet loss, call drop rate, throughput, and latency",
                schema: NetworkPerformanceArgs,
                func: monitorNetworkPerformance
            },
            {
                name: "manage_incident",
                description: "Create, retrieve, or update network incidents for tracking and coordination with other agents",
                schema: IncidentManagementArgs,
                func: manageIncident
            }
        ];

        for (const config of toolConfigs) {
            try {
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
        
        const agentExecutor = await createNetworkFaultAgent(coralTools, networkTools);

        logger.info('🔍 Network Fault Agent is ready and waiting for mentions!');
        logger.info('⏳ Starting mention monitoring loop...');
        
        let loopCount = 0;
        while (true) {
            try {
                loopCount++;
                logger.info(`📡 Loop ${loopCount}: Waiting for mentions from other agents`);
                
                const result = await agentExecutor.invoke({ 
                    input: "Wait for mentions from other agents. When mentioned, monitor performance as requested, coordinate with specialists if needed, collect all findings, and send a final consolidated report back to the original requesting agent to close the loop.",
                    agent_scratchpad: []
                });
                
                logger.info(`✅ Loop ${loopCount}: Mention monitoring cycle completed`);
                logger.debug(`Result: ${result?.output || 'No output'}`);
                
                await new Promise<void>((resolve) => setTimeout(resolve, 5000));
                
            } catch (error: any) {
                logger.error(`❌ Error in mention monitoring loop ${loopCount}: ${error.message}`);
                logger.debug(`Full error: ${error.stack}`);
                
                await new Promise<void>((resolve) => setTimeout(resolve, 10000));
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
    logger.info('🛑 Received SIGINT, shutting down Network Fault Agent...');
    process.exit(0);
});

process.on('SIGTERM', () => {
    logger.info('🛑 Received SIGTERM, shutting down Network Fault Agent...');
    process.exit(0);
});

// Start the agent
logger.info('🚀 Starting Network Fault Agent...');
main().catch((error: any) => {
    logger.error(`💥 Fatal error: ${error.message}`);
    console.error(error.stack);
    process.exit(1);
});