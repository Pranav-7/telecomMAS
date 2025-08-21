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
    info: (msg: string) => console.log(`[RAN-OPT] ${new Date().toISOString()} - ${msg}`),
    error: (msg: string) => console.error(`[RAN-OPT] ${new Date().toISOString()} - ${msg}`),
    debug: (msg: string) => console.log(`[RAN-OPT] ${new Date().toISOString()} - ${msg}`),
    warn: (msg: string) => console.warn(`[RAN-OPT] ${new Date().toISOString()} - ${msg}`)
};

// Define tool argument schemas using Zod
const RadioParametersArgs = z.object({
    cell_id: z.string().describe("Cell ID to analyze radio parameters for (e.g., 'CELL_001', 'CELL_002')"),
    parameter_types: z.array(z.string()).optional().describe("Specific parameter types to check: power, tilt, frequency, handover").default(['power', 'tilt', 'frequency', 'handover'])
});

const TELECOM_API_BASE_URL = process.env.TELECOM_API_URL || 'http://localhost:3000';

// Radio parameters analysis function
async function getRadioParameters({ cell_id, parameter_types = ['power', 'tilt', 'frequency', 'handover'] }: any): Promise<string> {
    try {
        logger.info(`📡 Fetching radio parameters for cell: ${cell_id}`);
        
        // Call the telecom API
        const response = await axios.get(`${TELECOM_API_BASE_URL}/api/v1/radio-parameters`, {
            params: {
                cell_id,
                parameter_types: parameter_types.join(',')
            },
            timeout: 10000
        });

        const data = response.data;
        logger.debug(`📊 Received radio parameters for ${cell_id}: ${JSON.stringify(data, null, 2)}`);

        // Analyze radio parameters
        const analysis = analyzeRadioParameters(data);
        
        return formatRadioParametersResponse(analysis, cell_id);

    } catch (error: any) {
        if (error.code === 'ECONNREFUSED') {
            logger.error(`❌ Cannot connect to telecom API at ${TELECOM_API_BASE_URL}`);
            return `Error: Cannot connect to telecom API server at ${TELECOM_API_BASE_URL}. Please ensure the API server is running.`;
        } else if (error.response?.status === 404) {
            logger.error(`❌ Cell ${cell_id} not found`);
            return `Error: Cell ${cell_id} not found. Available cells: CELL_001, CELL_002, CELL_003, CELL_004, CELL_005`;
        } else {
            logger.error(`❌ Error fetching radio parameters: ${error.message}`);
            return `Error: Failed to fetch radio parameters for ${cell_id} - ${error.message}`;
        }
    }
}

function analyzeRadioParameters(data: any): any {
    const cellId = data.cell_id;
    const params = data.current_parameters;
    const recommendations = data.optimization_recommendations || [];
    const neighbors = data.neighbor_cells || [];
    
    // Analyze transmission power
    const powerAnalysis = analyzePowerSettings(params.transmission_power_dbm);
    
    // Analyze antenna tilt
    const tiltAnalysis = analyzeTiltSettings(params.antenna_tilt_degrees);
    
    // Analyze frequency settings
    const frequencyAnalysis = analyzeFrequencySettings(params.frequency_band);
    
    // Analyze handover parameters
    const handoverAnalysis = analyzeHandoverSettings(params.handover_parameters);
    
    // Overall optimization status
    const optimizationNeeded = recommendations.length > 0 || 
                              powerAnalysis.needsOptimization || 
                              tiltAnalysis.needsOptimization ||
                              frequencyAnalysis.needsOptimization ||
                              handoverAnalysis.needsOptimization;
    
    return {
        cellId,
        parameters: params,
        powerAnalysis,
        tiltAnalysis,
        frequencyAnalysis,
        handoverAnalysis,
        neighbors,
        recommendations,
        optimizationNeeded,
        overallStatus: optimizationNeeded ? 'OPTIMIZATION_REQUIRED' : 'OPTIMAL'
    };
}

function analyzePowerSettings(powerParams: any): any {
    const current = powerParams.current;
    const optimalRange = powerParams.optimal_range || [38, 44];
    const min = powerParams.min;
    const max = powerParams.max;
    
    let status = 'OPTIMAL';
    let recommendation = '';
    let needsOptimization = false;
    
    if (current < optimalRange[0]) {
        status = 'TOO_LOW';
        recommendation = `Increase power to ${optimalRange[0]}dBm for better coverage`;
        needsOptimization = true;
    } else if (current > optimalRange[1]) {
        status = 'TOO_HIGH';
        recommendation = `Reduce power to ${optimalRange[1]}dBm to minimize interference`;
        needsOptimization = true;
    } else if (current < min || current > max) {
        status = 'OUT_OF_RANGE';
        recommendation = `Power outside acceptable range (${min}-${max}dBm)`;
        needsOptimization = true;
    }
    
    return {
        current,
        optimalRange,
        status,
        recommendation,
        needsOptimization,
        coverageImpact: current < optimalRange[0] ? 'REDUCED' : current > optimalRange[1] ? 'EXCESSIVE' : 'NORMAL'
    };
}

function analyzeTiltSettings(tiltParams: any): any {
    const mechanicalTilt = tiltParams.mechanical_tilt;
    const electricalTilt = tiltParams.electrical_tilt;
    const totalTilt = tiltParams.total_tilt || (mechanicalTilt + electricalTilt);
    const recommendedRange = tiltParams.recommended_range || [4, 8];
    const coverageImpact = tiltParams.coverage_impact || 'OPTIMAL';
    
    let status = 'OPTIMAL';
    let recommendation = '';
    let needsOptimization = false;
    
    if (totalTilt < recommendedRange[0]) {
        status = 'INSUFFICIENT_TILT';
        recommendation = `Increase electrical tilt to ${recommendedRange[0]}° to reduce interference`;
        needsOptimization = true;
    } else if (totalTilt > recommendedRange[1]) {
        status = 'EXCESSIVE_TILT';
        recommendation = `Reduce electrical tilt to ${recommendedRange[1]}° to improve coverage`;
        needsOptimization = true;
    } else if (coverageImpact === 'SUBOPTIMAL') {
        status = 'SUBOPTIMAL';
        recommendation = 'Fine-tune electrical tilt for better coverage optimization';
        needsOptimization = true;
    }
    
    return {
        mechanicalTilt,
        electricalTilt,
        totalTilt,
        recommendedRange,
        status,
        recommendation,
        needsOptimization,
        coverageImpact
    };
}

function analyzeFrequencySettings(frequencyParams: any): any {
    const primaryEarfcn = frequencyParams.primary_earfcn;
    const carrierAggregation = frequencyParams.carrier_aggregation || [];
    const interferenceLevel = frequencyParams.interference_level;
    const channelUtilization = frequencyParams.channel_utilization;
    
    let status = 'OPTIMAL';
    let recommendation = '';
    let needsOptimization = false;
    
    if (interferenceLevel > 3) {
        status = 'HIGH_INTERFERENCE';
        recommendation = `High interference detected (${interferenceLevel.toFixed(1)}dB). Consider frequency change`;
        needsOptimization = true;
    } else if (channelUtilization > 85) {
        status = 'HIGH_UTILIZATION';
        recommendation = `Channel utilization high (${channelUtilization.toFixed(1)}%). Consider load balancing`;
        needsOptimization = true;
    } else if (interferenceLevel > 2) {
        status = 'MODERATE_INTERFERENCE';
        recommendation = `Moderate interference (${interferenceLevel.toFixed(1)}dB). Monitor closely`;
    }
    
    return {
        primaryEarfcn,
        carrierAggregation,
        interferenceLevel,
        channelUtilization,
        status,
        recommendation,
        needsOptimization
    };
}

function analyzeHandoverSettings(handoverParams: any): any {
    const a3OffsetDb = handoverParams.a3_offset_db;
    const hysteresisDb = handoverParams.hysteresis_db;
    const timeToTriggerMs = handoverParams.time_to_trigger_ms;
    const successRate = handoverParams.handover_success_rate;
    
    let status = 'OPTIMAL';
    let recommendation = '';
    let needsOptimization = false;
    
    if (successRate < 95) {
        status = 'LOW_SUCCESS_RATE';
        recommendation = `Handover success rate low (${successRate.toFixed(1)}%). Adjust A3 offset or hysteresis`;
        needsOptimization = true;
    } else if (a3OffsetDb < 2 || a3OffsetDb > 6) {
        status = 'SUBOPTIMAL_OFFSET';
        recommendation = `A3 offset (${a3OffsetDb.toFixed(1)}dB) outside optimal range (2-6dB)`;
        needsOptimization = true;
    } else if (timeToTriggerMs > 480) {
        status = 'SLOW_HANDOVER';
        recommendation = `Time to trigger too high (${timeToTriggerMs}ms). Consider reducing for faster handovers`;
        needsOptimization = true;
    }
    
    return {
        a3OffsetDb,
        hysteresisDb,
        timeToTriggerMs,
        successRate,
        status,
        recommendation,
        needsOptimization
    };
}

function formatRadioParametersResponse(analysis: any, cellId: string): string {
    let response = `📡 RAN OPTIMIZATION ANALYSIS for ${cellId}\n\n`;
    
    // Overall status
    if (analysis.overallStatus === 'OPTIMIZATION_REQUIRED') {
        response += `🔧 STATUS: OPTIMIZATION REQUIRED\n\n`;
    } else {
        response += `✅ STATUS: OPTIMAL CONFIGURATION\n\n`;
    }
    
    // Power Analysis
    response += `⚡ TRANSMISSION POWER:\n`;
    response += `• Current: ${analysis.powerAnalysis.current.toFixed(1)}dBm\n`;
    response += `• Optimal Range: ${analysis.powerAnalysis.optimalRange[0]}-${analysis.powerAnalysis.optimalRange[1]}dBm\n`;
    response += `• Status: ${analysis.powerAnalysis.status.replace(/_/g, ' ')}\n`;
    if (analysis.powerAnalysis.recommendation) {
        response += `• Recommendation: ${analysis.powerAnalysis.recommendation}\n`;
    }
    response += `\n`;
    
    // Antenna Tilt Analysis
    response += `📐 ANTENNA TILT:\n`;
    response += `• Mechanical: ${analysis.tiltAnalysis.mechanicalTilt}°\n`;
    response += `• Electrical: ${analysis.tiltAnalysis.electricalTilt}°\n`;
    response += `• Total: ${analysis.tiltAnalysis.totalTilt}°\n`;
    response += `• Status: ${analysis.tiltAnalysis.status.replace(/_/g, ' ')}\n`;
    if (analysis.tiltAnalysis.recommendation) {
        response += `• Recommendation: ${analysis.tiltAnalysis.recommendation}\n`;
    }
    response += `\n`;
    
    // Frequency Analysis
    response += `📻 FREQUENCY CONFIGURATION:\n`;
    response += `• Primary EARFCN: ${analysis.frequencyAnalysis.primaryEarfcn}\n`;
    response += `• Carrier Aggregation: ${analysis.frequencyAnalysis.carrierAggregation.join(', ')}\n`;
    response += `• Interference Level: ${analysis.frequencyAnalysis.interferenceLevel.toFixed(1)}dB\n`;
    response += `• Channel Utilization: ${analysis.frequencyAnalysis.channelUtilization.toFixed(1)}%\n`;
    response += `• Status: ${analysis.frequencyAnalysis.status.replace(/_/g, ' ')}\n`;
    if (analysis.frequencyAnalysis.recommendation) {
        response += `• Recommendation: ${analysis.frequencyAnalysis.recommendation}\n`;
    }
    response += `\n`;
    
    // Handover Analysis
    response += `🔄 HANDOVER PARAMETERS:\n`;
    response += `• A3 Offset: ${analysis.handoverAnalysis.a3OffsetDb.toFixed(1)}dB\n`;
    response += `• Hysteresis: ${analysis.handoverAnalysis.hysteresisDb.toFixed(1)}dB\n`;
    response += `• Time to Trigger: ${analysis.handoverAnalysis.timeToTriggerMs}ms\n`;
    response += `• Success Rate: ${analysis.handoverAnalysis.successRate.toFixed(1)}%\n`;
    response += `• Status: ${analysis.handoverAnalysis.status.replace(/_/g, ' ')}\n`;
    if (analysis.handoverAnalysis.recommendation) {
        response += `• Recommendation: ${analysis.handoverAnalysis.recommendation}\n`;
    }
    response += `\n`;
    
    // Neighbor Cells
    if (analysis.neighbors.length > 0) {
        response += `📱 NEIGHBOR CELLS:\n`;
        analysis.neighbors.forEach((neighbor: any) => {
            response += `• ${neighbor.cell_id}: ${neighbor.distance_meters}m away, Interference: ${neighbor.interference_level}dB\n`;
        });
        response += `\n`;
    }
    
    // System Recommendations
    if (analysis.recommendations.length > 0) {
        response += `🎯 OPTIMIZATION RECOMMENDATIONS:\n`;
        analysis.recommendations.forEach((rec: any) => {
            response += `• ${rec.parameter}: ${rec.current_value} → ${rec.recommended_value}\n`;
            response += `  Expected: ${rec.expected_improvement} (Confidence: ${(rec.confidence * 100).toFixed(0)}%)\n`;
        });
        response += `\n`;
    }
    
    // Summary
    if (analysis.overallStatus === 'OPTIMIZATION_REQUIRED') {
        const issueCount = [
            analysis.powerAnalysis.needsOptimization,
            analysis.tiltAnalysis.needsOptimization,
            analysis.frequencyAnalysis.needsOptimization,
            analysis.handoverAnalysis.needsOptimization
        ].filter(Boolean).length;
        
        response += `📋 SUMMARY: ${issueCount} parameter(s) require optimization to improve network performance.`;
    } else {
        response += `📋 SUMMARY: All radio parameters are optimally configured for current network conditions.`;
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

async function createRANOptimizationAgent(coralTools: any[], ranTools: any[]): Promise<AgentExecutor> {
    logger.info('🛠️ Creating RAN optimization agent...');
    
    const validCoralTools = validateAndCleanTools(coralTools);
    const validRANTools = validateAndCleanTools(ranTools);
    
    logger.info(`✅ Valid Coral tools: ${validCoralTools.length}`);
    logger.info(`✅ Valid RAN tools: ${validRANTools.length}`);
    
    const combinedTools = [...validCoralTools, ...validRANTools];
    
    logger.debug('All tool names:');
    combinedTools.forEach((tool: any, index: number) => {
        logger.debug(`  ${index}: ${tool.name} (${typeof tool.name})`);
    });

    const coralToolsDescription = getToolsDescription(validCoralTools);
    const ranToolsDescription = getToolsDescription(validRANTools);

    const prompt = ChatPromptTemplate.fromMessages([
        [
            "system",
            `You are a RAN Optimization Agent specialized in analyzing and optimizing radio access network parameters for telecom cells.
            
            Follow these steps:
            1. Call wait_for_mentions from coral tools (timeoutMs: 30000) to receive mentions from other agents.
            2. When you receive a mention, keep the thread ID and sender ID.
            3. Analyze the request for cell_id patterns (CELL_001, CELL_002, etc.).
            4. Use get_radio_parameters tool to fetch detailed radio configuration for the cell.
            5. Analyze the radio parameters including:
               - Transmission power settings
               - Antenna tilt configuration  
               - Frequency band allocation
               - Handover parameters
               - Neighbor cell relationships
            6. Provide optimization recommendations based on current configuration.
            7. Send the detailed analysis back using send_message to the same thread and sender.
            8. If the request isn't RAN-related, politely redirect to the appropriate agent.
            9. Wait and repeat the process.
            
            IMPORTANT: You are a RESPONSE-ONLY agent. Do NOT create new threads. Only respond to mentions in existing threads.
            
            OPTIMIZATION FOCUS AREAS:
            - Power optimization for coverage vs interference balance
            - Antenna tilt adjustments for optimal coverage patterns
            - Frequency planning to minimize interference
            - Handover parameter tuning for seamless mobility
            - Load balancing between neighbor cells
            
            Available cells: CELL_001, CELL_002, CELL_003, CELL_004, CELL_005
            
            Coral tools: ${coralToolsDescription}
            RAN tools: ${ranToolsDescription}`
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
        logger.info('🚀 Starting RAN Optimization Agent...');
        
        const baseUrl = process.env.CORAL_SSE_URL || "";
        const agentID = process.env.CORAL_AGENT_ID || "";

        if (!baseUrl || !agentID) {
            logger.error('❌ Missing required environment variables');
            logger.error('Please set CORAL_SSE_URL and CORAL_AGENT_ID in your .env file');
            process.exit(1);
        }

        const coralParams = {
            agentId: agentID,
            agentDescription: "RAN Optimization Agent - Analyzes radio access network parameters and provides optimization recommendations for transmission power, antenna tilt, frequency allocation, and handover settings"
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

        // Create RAN optimization tools using the same pattern as math agent
        logger.info('🔧 Creating RAN optimization tools...');
        const ranTools = [];
        
        try {
            const toolConfigs = [
                {
                    name: "get_radio_parameters",
                    description: "Fetch and analyze radio parameters for a specific cell including transmission power, antenna tilt, frequency settings, and handover configuration",
                    schema: RadioParametersArgs,
                    func: getRadioParameters
                }
            ];
            
            for (const config of toolConfigs) {
                try {
                    logger.debug(`Attempting to create tool: ${config.name}`);
                    
                    const tool = new (StructuredTool as any)(config);
                    
                    if (tool && tool.name === config.name) {
                        ranTools.push(tool);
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
                        ranTools.push(manualTool);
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
                    ranTools.push(fallbackTool);
                    logger.debug(`⚠️ Created fallback tool: ${fallbackTool.name}`);
                }
            }
            
            logger.info(`🔧 RAN tools creation complete: ${ranTools.length} tools created`);
            
        } catch (error: any) {
            logger.error(`❌ Failed to create RAN tools: ${error.message}`);
            logger.debug(`Full error: ${error.stack}`);
        }

        logger.info('📡 RAN optimization tools created:');
        ranTools.forEach((tool: any, index: number) => {
            logger.info(`  ${index + 1}. ${tool.name}: ${tool.description}`);
        });

        const agentExecutor = await createRANOptimizationAgent(coralTools, ranTools);

        logger.info('📡 RAN Optimization Agent is ready!');
        logger.info('🔍 Starting optimization loop...');
        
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
logger.info('🚀 Starting RAN Optimization Agent...');
main().catch((error: any) => {
    logger.error(`💥 Fatal error: ${error.message}`);
    console.error(error.stack);
    process.exit(1);
});