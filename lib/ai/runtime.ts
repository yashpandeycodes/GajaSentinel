import {
  createMockOperationalDataAdapter,
  createMockRecommendationStoreAdapter,
  type OperationalDataPort,
  type RecommendationStorePort,
} from "@/lib/commander";
import { createLiveOperationalDataAdapter } from "@/lib/commander/adapters/live-operational-data-adapter";
import { publishRealtimeDomainEvent } from "@/lib/realtime-bridge";
import type { AIProvider } from "@/lib/commander/providers/types";
import type { AiCommanderSpatialContract } from "@/src/contracts/ai.contract";
import type { GeospatialRepositoryPort } from "@/src/contracts/persistence.contract";
import { RedisManager } from "@/src/redis/redis-manager";
import { assertServerSide } from "./config";
import { PgAIAuditStore, PgForestCommanderStore } from "./adapters/pg-ai-store";
import { PrismaAIAnalysisAdapter } from "./adapters/prisma-analysis.adapter";
import type { EvidenceAnalysisNotifier } from "./evidence/analysis-notifier";
import { SightingVoiceAnalysisPipeline, type SightingVoiceWorkflowStorePort } from "./evidence/audio-analysis-pipeline";
import { SightingImageAnalysisPipeline, type SightingImageWorkflowStorePort } from "./evidence/image-analysis-pipeline";
import {
  InMemoryEvidenceHashStore,
  RedisEvidenceHashStore,
  type EvidenceHashStorePort,
} from "./evidence/image-hash";
import type { EvidenceStoragePort } from "./evidence/image-ingestion";
import { PgEvidenceStorageAdapter } from "./evidence/pg-media-storage";
import {
  InMemoryAIAnalysisStore,
  InMemoryAIAuditStore,
  InMemoryForestCommanderStore,
  type AIAnalysisStorePort,
  type AIAuditStorePort,
  type CorrelationDecisionStorePort,
  type DuplicateScreeningStorePort,
  type ForestCommanderStorePort,
  type IncidentSummaryStorePort,
  type UnifiedExtractionStorePort,
} from "./ports/ai-store.port";
import { InMemoryAIJobQueue, RedisAIJobQueue } from "./queue/ai-job-queue";
import type { AIJobQueuePort } from "./queue/ai-job.types";
import { AIJobWorker } from "./queue/ai-worker";
import { AIAuditService } from "./services/ai-audit.service";
import { AICommanderService } from "./services/ai-commander.service";
import { AIPlanningService } from "./services/ai-planning.service";
import { ControlledToolExecutorService } from "./services/controlled-tool-executor.service";
import { ForestCommanderService } from "./services/forest-commander.service";
import { ControlledToolRegistry } from "./tools/controlled-tool-registry";
import { createControlledOperationalToolRegistry } from "./tools/operational-tools";
import { DuplicateDetectionService } from "./services/duplicate-detection.service";
import { GeminiClientService, type GeminiClientServiceOptions } from "./services/gemini-client.service";
import { ImageIntelligenceService } from "./services/image-intelligence.service";
import { IncidentCorrelationService } from "./services/incident-correlation.service";
import { IncidentSummarizationService } from "./services/incident-summarization.service";
import { SituationBriefingService } from "./services/situation-briefing.service";
import { StructuredExtractionService } from "./services/structured-extraction.service";
import { UnifiedIntelligenceService } from "./services/unified-extraction.service";
import { VoiceIntelligenceService } from "./services/voice-intelligence.service";

export interface AIRuntimeOptions {
  geminiOptions?: GeminiClientServiceOptions;
  geminiClient?: GeminiClientService;
  auditStore?: AIAuditStorePort;
  analysisStore?: AIAnalysisStorePort;
  extractionStore?: UnifiedExtractionStorePort;
  duplicateScreeningStore?: DuplicateScreeningStorePort;
  summaryStore?: IncidentSummaryStorePort;
  correlationDecisionStore?: CorrelationDecisionStorePort;
  forestCommanderStore?: ForestCommanderStorePort;
  operationalData?: OperationalDataPort;
  recommendationStore?: RecommendationStorePort;
  spatialContract?: AiCommanderSpatialContract;
  geospatialRepo?: GeospatialRepositoryPort;
  commanderProviderOverride?: AIProvider;
  jobQueue?: AIJobQueuePort;
  redisManager?: RedisManager;
  disableRedis?: boolean;
  evidenceStorage?: EvidenceStoragePort;
  evidenceHashStore?: EvidenceHashStorePort;
  evidenceWorkflowStore?: SightingImageWorkflowStorePort;
  voiceWorkflowStore?: SightingVoiceWorkflowStorePort;
  evidenceNotifier?: EvidenceAnalysisNotifier;
}

export interface AIServerRuntime {
  geminiClient: GeminiClientService;
  auditService: AIAuditService;
  imageIntelligence: ImageIntelligenceService;
  sightingImagePipeline: SightingImageAnalysisPipeline;
  voiceIntelligence: VoiceIntelligenceService;
  sightingVoicePipeline: SightingVoiceAnalysisPipeline;
  structuredExtraction: StructuredExtractionService;
  unifiedIntelligence: UnifiedIntelligenceService;
  duplicateDetection: DuplicateDetectionService;
  incidentCorrelation: IncidentCorrelationService;
  incidentSummarization: IncidentSummarizationService;
  aiCommander: AICommanderService;
  aiPlanning: AIPlanningService;
  situationBriefing: SituationBriefingService;
  controlledToolRegistry: ControlledToolRegistry;
  controlledToolExecutor: ControlledToolExecutorService;
  forestCommander: ForestCommanderService;
  jobQueue: AIJobQueuePort;
  worker: AIJobWorker;
  analysisStore: AIAnalysisStorePort;
  operationalData: OperationalDataPort;
  recommendationStore: RecommendationStorePort;
  ensureQueueConnected(): Promise<boolean>;
}

export function createAIRuntime(options: AIRuntimeOptions = {}): AIServerRuntime {
  assertServerSide("AIServerRuntime");

  const geminiClient =
    options.geminiClient ?? new GeminiClientService(options.geminiOptions);
  const usePgStores = Boolean(process.env.DATABASE_URL?.trim()) && process.env.VITEST !== "true";
  const auditStore =
    options.auditStore ??
    (usePgStores ? new PgAIAuditStore() : new InMemoryAIAuditStore());
  const forestCommanderStore =
    options.forestCommanderStore ??
    (usePgStores ? new PgForestCommanderStore() : new InMemoryForestCommanderStore());
  const inMemoryAnalysisStore = new InMemoryAIAnalysisStore();
  const prismaAnalysisStore = process.env.DATABASE_URL?.trim()
    ? new PrismaAIAnalysisAdapter()
    : null;
  const analysisStore: AIAnalysisStorePort =
    options.analysisStore ??
    (prismaAnalysisStore
      ? {
          async saveAnalysis(input) {
            const isUuid =
              /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
                input.reportId,
              );
            if (!isUuid) {
              return inMemoryAnalysisStore.saveAnalysis(input);
            }
            try {
              return await prismaAnalysisStore.saveAnalysis(input);
            } catch {
              return inMemoryAnalysisStore.saveAnalysis(input);
            }
          },
          async listByReportId(reportId) {
            const mem = await inMemoryAnalysisStore.listByReportId(reportId);
            const isUuid =
              /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
                reportId,
              );
            if (!isUuid) return mem;
            try {
              const db = await prismaAnalysisStore.listByReportId(reportId);
              return db.length > 0 ? db : mem;
            } catch {
              return mem;
            }
          },
        }
      : inMemoryAnalysisStore);
  const auditService = new AIAuditService({ store: auditStore });
  const operationalData =
    options.operationalData ??
    (process.env.DATABASE_URL?.trim()
      ? createLiveOperationalDataAdapter()
      : createMockOperationalDataAdapter());
  const recommendationStore =
    options.recommendationStore ?? createMockRecommendationStoreAdapter();

  const baseDeps = { geminiClient, auditService };

  const imageIntelligence = new ImageIntelligenceService({
    ...baseDeps,
    analysisStore,
  });
  const voiceIntelligence = new VoiceIntelligenceService({
    ...baseDeps,
    analysisStore,
  });
  let redisManager = options.redisManager;
  if (!options.disableRedis && !redisManager) {
    redisManager = new RedisManager({
      redisUrl: process.env.REDIS_URL,
      enableAdapter: false,
    });
  }

  const evidenceHashStore =
    options.evidenceHashStore ??
    (options.disableRedis
      ? new InMemoryEvidenceHashStore()
      : new RedisEvidenceHashStore({
          redisManager,
          keyPrefix: process.env.REDIS_KEY_PREFIX,
        }));

  const structuredExtraction = new StructuredExtractionService(baseDeps);
  const unifiedIntelligence = new UnifiedIntelligenceService({
    ...baseDeps,
    extractionStore: options.extractionStore,
    analysisStore,
  });
  const duplicateDetection = new DuplicateDetectionService({
    ...baseDeps,
    hashStore: evidenceHashStore,
    screeningStore: options.duplicateScreeningStore,
  });
  const incidentCorrelation = new IncidentCorrelationService({
    ...baseDeps,
    spatialContract: options.spatialContract,
    geospatialRepo: options.geospatialRepo,
    decisionStore: options.correlationDecisionStore,
    notifier: options.evidenceNotifier,
  });
  const incidentSummarization = new IncidentSummarizationService({
    ...baseDeps,
    summaryStore: options.summaryStore,
    spatialContract: options.spatialContract,
  });
  const aiCommander = new AICommanderService({
    ...baseDeps,
    operationalData,
    recommendationStore,
    spatialContract: options.spatialContract,
    providerOverride: options.commanderProviderOverride,
  });
  const aiPlanning = new AIPlanningService({
    ...baseDeps,
    spatialContract: options.spatialContract,
  });
  const situationBriefing = new SituationBriefingService(baseDeps);

  const controlledToolRegistry = createControlledOperationalToolRegistry({
    operationalData,
    recommendationStore,
    listPreviousPlans: (incidentId) => forestCommanderStore.listPlansByIncident(incidentId),
    spatialContract: options.spatialContract,
  });

  const controlledToolExecutor = new ControlledToolExecutorService({
    geminiClient,
    auditService,
    registry: controlledToolRegistry,
  });

  const evidenceNotifier: EvidenceAnalysisNotifier =
    options.evidenceNotifier ?? {
      async notifyImageAnalysisFinished() {},
      async notifyVoiceAnalysisFinished() {},
      async notifyCorrelationUpdated() {},
      async notifyCommanderPlanEvent(eventName, payload) {
        await publishRealtimeDomainEvent({
          eventName,
          divisionId: payload.divisionId,
          payload: payload as unknown as Record<string, unknown>,
        });
      },
    };

  const forestCommander = new ForestCommanderService({
    toolExecutor: controlledToolExecutor,
    operationalData,
    spatialContract: options.spatialContract,
    incidentSummarization,
    store: forestCommanderStore,
    notifier: evidenceNotifier,
  });

  let jobQueue: AIJobQueuePort;
  if (options.jobQueue) {
    jobQueue = options.jobQueue;
  } else if (options.disableRedis) {
    jobQueue = new InMemoryAIJobQueue();
  } else {
    jobQueue = new RedisAIJobQueue({
      redisManager,
      keyPrefix: process.env.REDIS_KEY_PREFIX,
      fallbackQueue: new InMemoryAIJobQueue(),
    });
  }

  const sharedEvidenceStorage =
    options.evidenceStorage ??
    (usePgStores ? new PgEvidenceStorageAdapter() : undefined);

  const sightingImagePipeline = new SightingImageAnalysisPipeline({
    storage: sharedEvidenceStorage,
    hashStore: evidenceHashStore,
    workflowStore: options.evidenceWorkflowStore,
    analysisStore,
    imageIntelligence,
    duplicateDetection,
    notifier: evidenceNotifier,
  });

  const sightingVoicePipeline = new SightingVoiceAnalysisPipeline({
    storage: sightingImagePipeline.storage,
    hashStore: sightingImagePipeline.hashStore,
    workflowStore: options.voiceWorkflowStore,
    analysisStore,
    voiceIntelligence,
    duplicateDetection,
    notifier: evidenceNotifier,
  });

  const worker = new AIJobWorker(jobQueue, {
    imageIntelligence,
    sightingImagePipeline,
    voiceIntelligence,
    sightingVoicePipeline,
    structuredExtraction,
    unifiedIntelligence,
    duplicateDetection,
    incidentCorrelation,
    incidentSummarization,
    aiCommander,
    aiPlanning,
    situationBriefing,
  });

  return {
    geminiClient,
    auditService,
    imageIntelligence,
    sightingImagePipeline,
    voiceIntelligence,
    sightingVoicePipeline,
    structuredExtraction,
    unifiedIntelligence,
    duplicateDetection,
    incidentCorrelation,
    incidentSummarization,
    aiCommander,
    aiPlanning,
    situationBriefing,
    controlledToolRegistry,
    controlledToolExecutor,
    forestCommander,
    jobQueue,
    worker,
    analysisStore,
    operationalData,
    recommendationStore,
    async ensureQueueConnected(): Promise<boolean> {
      if (!redisManager || options.disableRedis) return false;
      if (redisManager.isReady()) return true;
      return redisManager.connect();
    },
  };
}

let sharedAIRuntime: AIServerRuntime | null = null;

export function getAIRuntime(): AIServerRuntime {
  assertServerSide("getAIRuntime");
  if (!sharedAIRuntime) {
    sharedAIRuntime = createAIRuntime();
  }
  return sharedAIRuntime;
}

export function setAIRuntimeForTesting(runtime: AIServerRuntime | null): void {
  assertServerSide("setAIRuntimeForTesting");
  sharedAIRuntime = runtime;
}

