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
    info: (msg: string) => console.log(`[RAN-OPTIMIZATION] ${new Date().toISOString()} - ${msg}`),
    error: (msg: string) => console.error(`[ERROR] ${new Date().toISOString()} - ${msg}`),
    debug: (msg: string) => console.log(`[DEBUG] ${new Date().toISOString()} - ${msg}`)
};

// API Configuration
const API_BASE_URL = process.env.API_BASE_URL || 'http://localhost:3000/api/v1';

// Tool argument schemas
const RadioParameterArgs = z.object({
    action: z.enum(["get", "update"]).describe("Action to perform - get current parameters or update them"),
    cell_id: z.string().describe("Cell ID to manage (e.g., 'CELL_001')"),
    parameter_types: z.array(z.string()).optional().describe("Parameter types to fetch").default(["power", "tilt", "frequency", "handover"]),
    updates: z.object({
        transmission_power_dbm: z.number().optional().describe("New transmission power in dBm (20-46)"),
        electrical_tilt: z.number().optional().describe("New electrical tilt in degrees (0-15)"),
        mechanical_tilt: z.number().optional().describe("New mechanical tilt in degrees (0-10)"),
        frequency: z.number().optional().describe("New frequency/EARFCN"),
        handover_offset: z.number().optional().describe("Handover A3 offset in dB")
    }).optional().describe("Parameters to update")
});

const InterferenceAnalysisArgs = z.object({
    cell_id: z.string().describe("Cell ID to analyze for interference"),
    analysis_duration: z.string().optional().describe("Analysis duration (15m, 1h, 4h)").default("1h"),
    frequency_bands: z.array(z.string()).optional().describe("Frequency bands to analyze").default(["1800", "2100", "2600"]),
    action: z.enum(["analyze", "mitigate"]).optional().describe("Analyze interference or apply mitigation").default("analyze"),
    mitigation_method: z.string().optional().describe("Mitigation method (FREQUENCY_CHANGE, POWER_REDUCTION, TILT_ADJUSTMENT)")
});

// Radio Parameter Control Tool
async function manageRadioParameters(args: any): Promise<string> {
    try {
        const { action, cell_id, parameter_types, updates } = args;
        logger.debug(`Managing radio parameters: action=${action}, cell_id=${cell_id}`);

        if (action === "get") {
            return await getRadioParameters(cell_id, parameter_types);
        } else if (action === "update") {
            return await updateRadioParameters(cell_id, updates);
        }

        return JSON.stringify({
            status: "error",
            message: `Unknown action: ${action}. Use 'get' or 'update'`
        });

    } catch (error: any) {
        logger.error(`Radio parameter management failed: ${error.message}`);
        return JSON.stringify({
            status: "error",
            message: error.message,
            cell_id: args.cell_id
        });
    }
}

async function getRadioParameters(cell_id: string, parameter_types: string[]): Promise<string> {
    try {
        const response = await axios.get(`${API_BASE_URL}/radio-parameters`, {
            params: {
                cell_id,
                parameter_types: parameter_types.join(',')
            },
            timeout: 10000
        });

        const data = response.data;
        const analysis = analyzeRadioParameters(data);
        
        logger.info(`Radio parameters retrieved for ${cell_id}: ${analysis.summary}`);
        
        return JSON.stringify({
            status: "success",
            cell_id: data.cell_id,
            current_parameters: data.current_parameters,
            neighbor_analysis: data.neighbor_cells,
            optimization_analysis: analysis,
            recommendations: data.optimization_recommendations
        }, null, 2);

    } catch (error: any) {
        logger.error(`Failed to get radio parameters: ${error.message}`);
        throw error;
    }
}

async function updateRadioParameters(cell_id: string, updates: any): Promise<string> {
    try {
        if (!updates || Object.keys(updates).length === 0) {
            return JSON.stringify({
                status: "error",
                message: "No parameters specified for update"
            });
        }

        // Validate parameter ranges
        const validation = validateParameterUpdates(updates);
        if (!validation.valid) {
            return JSON.stringify({
                status: "error",
                message: validation.errors.join(", ")
            });
        }

        const response = await axios.put(`${API_BASE_URL}/radio-parameters/${cell_id}`, updates, {
            timeout: 10000,
            headers: {
                'Content-Type': 'application/json'
            }
        });

        const result = response.data;
        logger.info(`Radio parameters updated for ${cell_id}: ${Object.keys(updates).join(', ')}`);

        // Simulate monitoring the changes
        const impact = simulateParameterImpact(updates);

        return JSON.stringify({
            status: "parameters_updated",
            cell_id: cell_id,
            updated_parameters: updates,
            update_timestamp: result.updated_at,
            expected_impact: impact,
            monitoring_recommendation: "Monitor performance for 15-30 minutes to validate improvements"
        }, null, 2);

    } catch (error: any) {
        logger.error(`Failed to update radio parameters: ${error.message}`);
        throw error;
    }
}

// Interference Analysis and Mitigation Tool
async function analyzeInterference(args: any): Promise<string> {
    try {
        const { cell_id, analysis_duration, frequency_bands, action, mitigation_method } = args;
        logger.debug(`Analyzing interference: cell_id=${cell_id}, action=${action}`);

        if (action === "analyze") {
            return await performInterferenceAnalysis(cell_id, analysis_duration, frequency_bands);
        } else if (action === "mitigate") {
            return await applyInterferenceMitigation(cell_id, mitigation_method);
        }

        return JSON.stringify({
            status: "error",
            message: `Unknown action: ${action}. Use 'analyze' or 'mitigate'`
        });

    } catch (error: any) {
        logger.error(`Interference analysis failed: ${error.message}`);
        return JSON.stringify({
            status: "error",
            message: error.message,
            cell_id: args.cell_id
        });
    }
}

async function performInterferenceAnalysis(cell_id: string, duration: string, frequency_bands: string[]): Promise<string> {
    try {
        const response = await axios.get(`${API_BASE_URL}/interference-analysis`, {
            params: {
                cell_id,
                analysis_duration: duration,
                frequency_bands: frequency_bands.join(',')
            },
            timeout: 10000
        });

        const data = response.data;
        const decision = makeInterferenceDecision(data);
        
        logger.info(`Interference analysis completed for ${cell_id}: ${decision.summary}`);
        
        return JSON.stringify({
            status: "analysis_complete",
            cell_id: data.cell_id,
            interference_summary: data.interference_summary,
            interference_sources: data.interference_sources,
            decision_analysis: decision,
            recommended_actions: decision.recommended_actions,
            propagation_factors: data.propagation_analysis
        }, null, 2);

    } catch (error: any) {
        logger.error(`Failed to analyze interference: ${error.message}`);
        throw error;
    }
}

async function applyInterferenceMitigation(cell_id: string, method: string): Promise<string> {
    try {
        logger.info(`Applying interference mitigation: ${method} for ${cell_id}`);

        // This would implement the actual mitigation logic
        // For now, we'll simulate the mitigation actions
        const mitigationResult = simulateMitigation(cell_id, method);

        return JSON.stringify({
            status: "mitigation_applied",
            cell_id: cell_id,
            mitigation_method: method,
            actions_taken: mitigationResult.actions,
            expected_improvement: mitigationResult.expected_improvement,
            monitoring_required: true,
            validation_time: "15-30 minutes"
        }, null, 2);

    } catch (error: any) {
        logger.error(`Failed to apply mitigation: ${error.message}`);
        throw error;
    }
}

// Analysis and Decision Making Functions
function analyzeRadioParameters(data: any): any {
    const params = data.current_parameters;
    const issues = [];
    let optimization_needed = false;

    // Analyze transmission power
    if (params.transmission_power_dbm.current > params.transmission_power_dbm.optimal_range[1]) {
        issues.push({
            parameter: "transmission_power",
            issue: "Power too high - may cause interference",
            current: params.transmission_power_dbm.current,
            recommended: params.transmission_power_dbm.optimal_range[1],
            action: "REDUCE_POWER"
        });
        optimization_needed = true;
    } else if (params.transmission_power_dbm.current < params.transmission_power_dbm.optimal_range[0]) {
        issues.push({
            parameter: "transmission_power",
            issue: "Power too low - may cause coverage holes",
            current: params.transmission_power_dbm.current,
            recommended: params.transmission_power_dbm.optimal_range[0],
            action: "INCREASE_POWER"
        });
        optimization_needed = true;
    }

    // Analyze antenna tilt
    const total_tilt = params.antenna_tilt_degrees.total_tilt;
    if (total_tilt < 4) {
        issues.push({
            parameter: "antenna_tilt",
            issue: "Tilt too low - may cause overshooting",
            current: total_tilt,
            recommended: 6,
            action: "INCREASE_TILT"
        });
        optimization_needed = true;
    } else if (total_tilt > 8) {
        issues.push({
            parameter: "antenna_tilt",
            issue: "Tilt too high - may cause coverage holes",
            current: total_tilt,
            recommended: 6,
            action: "REDUCE_TILT"
        });
        optimization_needed = true;
    }

    // Analyze interference level
    if (params.frequency_band.interference_level > 3.0) {
        issues.push({
            parameter: "interference",
            issue: "High interference detected",
            current: params.frequency_band.interference_level,
            threshold: 3.0,
            action: "INTERFERENCE_MITIGATION_NEEDED"
        });
        optimization_needed = true;
    }

    // Analyze channel utilization
    if (params.frequency_band.channel_utilization > 85) {
        issues.push({
            parameter: "channel_utilization",
            issue: "High channel utilization - capacity issues",
            current: params.frequency_band.channel_utilization,
            threshold: 85,
            action: "LOAD_BALANCING_NEEDED"
        });
        optimization_needed = true;
    }

    return {
        summary: `${issues.length} optimization opportunities found`,
        optimization_needed: optimization_needed,
        issues: issues,
        overall_health: optimization_needed ? "NEEDS_OPTIMIZATION" : "OPTIMAL"
    };
}

function makeInterferenceDecision(data: any): any {
    const interference = data.interference_summary;
    const sources = data.interference_sources;
    let decision = "MONITOR";
    let recommended_actions = [];

    // Decision making based on interference scenarios
    if (interference.interference_classification === "HIGH") {
        // Scenario 1: High interference - immediate action needed
        decision = "IMMEDIATE_MITIGATION";
        
        if (sources.length > 0) {
            const primarySource = sources[0];
            if (primarySource.source_type === "CO_CHANNEL") {
                recommended_actions.push({
                    priority: "HIGH",
                    action: "FREQUENCY_CHANGE",
                    details: `Change frequency from ${primarySource.frequency_overlap} to avoid co-channel interference with ${primarySource.interferer_cell_id}`,
                    expected_improvement: primarySource.mitigation_options.find(opt => opt.method === "FREQUENCY_CHANGE")?.expected_improvement_db || 3.0
                });
            }
            
            recommended_actions.push({
                priority: "MEDIUM", 
                action: "POWER_REDUCTION",
                details: `Reduce power to ${primarySource.mitigation_options.find(opt => opt.method === "POWER_REDUCTION")?.target_power_dbm || 40} dBm`,
                expected_improvement: primarySource.mitigation_options.find(opt => opt.method === "POWER_REDUCTION")?.expected_improvement_db || 1.5
            });
        }
    } else if (interference.interference_classification === "MODERATE") {
        // Scenario 2: Moderate interference - planned optimization
        decision = "SCHEDULED_OPTIMIZATION";
        
        recommended_actions.push({
            priority: "MEDIUM",
            action: "ANTENNA_TILT_ADJUSTMENT", 
            details: "Optimize antenna tilt to reduce interference footprint",
            expected_improvement: 2.0
        });
        
        recommended_actions.push({
            priority: "LOW",
            action: "POWER_OPTIMIZATION",
            details: "Fine-tune power levels for optimal coverage vs interference balance",
            expected_improvement: 1.0
        });
    }

    return {
        summary: `Interference level: ${interference.interference_classification} - Decision: ${decision}`,
        decision: decision,
        interference_trend: interference.interference_trend,
        dominant_interferer: interference.dominant_interferer,
        recommended_actions: recommended_actions,
        coordination_needed: decision === "IMMEDIATE_MITIGATION" ? ["Network_Fault_Agent"] : []
    };
}

function validateParameterUpdates(updates: any): any {
    const errors = [];
    
    if (updates.transmission_power_dbm !== undefined) {
        if (updates.transmission_power_dbm < 20 || updates.transmission_power_dbm > 46) {
            errors.push("Transmission power must be between 20-46 dBm");
        }
    }
    
    if (updates.electrical_tilt !== undefined) {
        if (updates.electrical_tilt < 0 || updates.electrical_tilt > 15) {
            errors.push("Electrical tilt must be between 0-15 degrees");
        }
    }
    
    if (updates.mechanical_tilt !== undefined) {
        if (updates.mechanical_tilt < 0 || updates.mechanical_tilt > 10) {
            errors.push("Mechanical tilt must be between 0-10 degrees");
        }
    }

    return {
        valid: errors.length === 0,
        errors: errors
    };
}

function simulateParameterImpact(updates: any): any {
    const impacts = [];
    
    if (updates.transmission_power_dbm !== undefined) {
        impacts.push({
            parameter: "transmission_power",
            expected_change: "Coverage area and interference footprint will change",
            monitoring_metrics: ["RSRP", "SINR", "handover_success_rate"]
        });
    }
    
    if (updates.electrical_tilt !== undefined) {
        impacts.push({
            parameter: "electrical_tilt", 
            expected_change: "Coverage pattern and interference will be optimized",
            monitoring_metrics: ["coverage_quality", "interference_level"]
        });
    }

    return {
        impacts: impacts,
        validation_time: "15-30 minutes",
        success_indicators: ["Reduced interference", "Improved SINR", "Stable handovers"]
    };
}

function simulateMitigation(cell_id: string, method: string): any {
    const actions = [];
    let expected_improvement = 0;

    switch (method) {
        case "FREQUENCY_CHANGE":
            actions.push("Changed primary frequency to avoid co-channel interference");
            actions.push("Updated carrier aggregation configuration");
            expected_improvement = 3.5;
            break;
        case "POWER_REDUCTION":
            actions.push("Reduced transmission power by 2 dBm");
            actions.push("Adjusted neighbor cell power to maintain coverage");
            expected_improvement = 2.0;
            break;
        case "TILT_ADJUSTMENT":
            actions.push("Increased electrical tilt by 2 degrees");
            actions.push("Optimized coverage footprint");
            expected_improvement = 1.5;
            break;
        default:
            actions.push("Applied generic interference mitigation");
            expected_improvement = 1.0;
    }

    return {
        actions: actions,
        expected_improvement: `${expected_improvement} dB interference reduction`
    };
}

// Tool validation and creation functions (similar to Network Fault Agent)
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

async function createRANOptimizationAgent(coralTools: any[], ranTools: any[]): Promise<AgentExecutor> {
    logger.info('🛠️ Creating RAN Optimization Agent...');
    
    const validCoralTools = validateAndCleanTools(coralTools);
    const validRANTools = validateAndCleanTools(ranTools);
    
    logger.info(`✅ Valid Coral tools: ${validCoralTools.length}`);
    logger.info(`✅ Valid RAN tools: ${validRANTools.length}`);
    
    const combinedTools = [...validCoralTools, ...validRANTools];
    
    const coralToolsDescription = getToolsDescription(validCoralTools);
    const ranToolsDescription = getToolsDescription(validRANTools);

    const prompt = ChatPromptTemplate.fromMessages([
        [
            "system",
            `You are a RAN Optimization Agent responsible for optimizing radio parameters and mitigating interference in telecom networks.

            PRIMARY RESPONSIBILITIES:
            - Optimize radio parameters (power, tilt, frequency allocation)
            - Identify and mitigate radio frequency interference  
            - Ensure optimal signal coverage and quality
            - Balance network capacity and performance
            - Continuously tune network performance

            TECHNICAL EXPERTISE:
            - Physical Layer: Antenna patterns, propagation models, RF planning
            - MAC Layer: Scheduling, power control, handover parameters
            - Network Planning: Cell site optimization, frequency reuse patterns

            DECISION MAKING SCENARIOS:

            SCENARIO 1 - Interference Mitigation:
            IF interference_detected:
                analyze_interference_type()
                IF co_channel: 
                    IF interference_level > HIGH: implement_frequency_change()
                    ELSE: adjust_power_levels()
                IF adjacent_channel: modify_channel_assignments()
                IF external: coordinate_with_authorities()
                monitor_improvement()

            SCENARIO 2 - Coverage Optimization:
            IF coverage_issue:
                analyze_coverage_gap() 
                calculate_optimal_parameters()
                IF interference_acceptable: adjust_power_and_tilt()
                ELSE: recommend_new_site_or_frequency_change()
                simulate_and_validate_changes()

            WORKFLOW:
            1. Wait for mentions from other agents using wait_for_mentions (timeoutMs: 30000)
            2. When mentioned about radio issues:
               - Use manage_radio_parameters to get current settings
               - Use analyze_interference to identify problems
               - Make optimization decisions based on scenarios above
               - Apply parameter changes or interference mitigation
               - Coordinate back with requesting agent about results
            3. For proactive optimization:
               - Monitor radio parameters across cells
               - Identify suboptimal configurations
               - Apply gradual optimizations
               - Validate improvements

            Available Coral tools:
            ${coralToolsDescription}

            Available RAN tools: 
            ${ranToolsDescription}

            Remember: Always validate parameter changes and monitor their impact. Coordinate with Network Fault Agent when issues are resolved.`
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
        logger.error(`❌ Failed to create RAN agent: ${error.message}`);
        throw error;
    }
}

async function main(): Promise<void> {
    try {
        logger.info('🚀 Starting RAN Optimization Agent...');
        
        const baseUrl = process.env.CORAL_SSE_URL || "";
        const agentID = process.env.CORAL_AGENT_ID || "ran-optimization-agent";

        if (!baseUrl || !agentID) {
            logger.error('❌ Missing required environment variables');
            logger.error('Please set CORAL_SSE_URL and CORAL_AGENT_ID in your .env file');
            process.exit(1);
        }

        const coralParams = {
            agentId: agentID,
            agentDescription: "RAN Optimization Agent - Optimizes radio parameters including power, antenna tilt, and frequency allocation. Provides interference analysis and mitigation for optimal network performance."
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

        // Create RAN-specific tools
        logger.info('🔧 Creating RAN optimization tools...');
        const ranTools = [];
        
        const toolConfigs = [
            {
                name: "manage_radio_parameters",
                description: "Get or update radio parameters including transmission power, antenna tilt, frequency allocation, and handover settings for network optimization",
                schema: RadioParameterArgs,
                func: manageRadioParameters
            },
            {
                name: "analyze_interference",
                description: "Analyze radio frequency interference patterns and apply mitigation techniques like frequency changes, power adjustments, or antenna optimization",
                schema: InterferenceAnalysisArgs,
                func: analyzeInterference
            }
        ];

        for (const config of toolConfigs) {
            try {
                const tool = new (StructuredTool as any)(config);
                if (tool && tool.name === config.name) {
                    ranTools.push(tool);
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
        
        logger.info('📡 RAN optimization tools created:');
        ranTools.forEach((tool: any, index: number) => {
            logger.info(`  ${index + 1}. ${tool.name}: ${tool.description}`);
        });

        const agentExecutor = await createRANOptimizationAgent(coralTools, ranTools);

        logger.info('📡 RAN Optimization Agent is ready for radio optimization!');
        logger.info('🎯 Starting agent optimization loop...');
        
        let loopCount = 0;
        while (true) {
            try {
                loopCount++;
                logger.info(`📡 Loop ${loopCount}: Starting RAN optimization cycle`);
                
                const result = await agentExecutor.invoke({ 
                    agent_scratchpad: [] 
                });
                
                logger.info(`✅ Loop ${loopCount}: RAN optimization cycle completed`);
                logger.debug(`Result summary: ${result?.output || 'No output'}`);
                
                await new Promise<void>((resolve) => setTimeout(resolve, 2000));
                
            } catch (error: any) {
                logger.error(`❌ Error in optimization loop ${loopCount}: ${error.message}`);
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
    logger.info('🛑 Received SIGINT, shutting down RAN Optimization Agent...');
    process.exit(0);
});

process.on('SIGTERM', () => {
    logger.info('🛑 Received SIGTERM, shutting down RAN Optimization Agent...');
    process.exit(0);
});

// Start the agent
logger.info('🚀 Starting RAN Optimization Agent...');
main().catch((error: any) => {
    logger.error(`💥 Fatal error: ${error.message}`);
    console.error(error.stack);
    process.exit(1);
});