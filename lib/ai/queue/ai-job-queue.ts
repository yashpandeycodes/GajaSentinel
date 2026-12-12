import crypto from "node:crypto";
import type Redis from "ioredis";
import type { Logger } from "pino";
import { createLogger } from "@/src/config/logger";
import { normalizeKeyPrefix } from "@/src/redis/redis-keys";
import type { RedisManager } from "@/src/redis/redis-manager";
import { loadAIConfig } from "../config";
import { AIServiceError } from "../errors";
import {
  createAIErrorResponse,
  createAISuccessResponse,
  generateAIRequestId,
} from "../response";
import type { AIErrorDetail, AIResponse, AIServiceRequestContext } from "../types";
import {
  EnqueueAIJobInputSchema,
  type AIJobQueuePort,
  type AIJobQueueStats,
  type AIJobRecord,
  type EnqueueAIJobInput,
} from "./ai-job.types";

export class InMemoryAIJobQueue implements AIJobQueuePort {
  private readonly jobs = new Map<string, AIJobRecord>();
  private readonly dedupeMap = new Map<string, string>();
  private readonly pending: string[] = [];
  private readonly deadLetter: string[] = [];

  async enqueue(
    input: EnqueueAIJobInput,
    context?: AIServiceRequestContext,
  ): Promise<AIResponse<AIJobRecord>> {
    const startedAt = Date.now();
    const requestId = context?.requestId ?? generateAIRequestId("job");
    const config = loadAIConfig();

    const parsed = EnqueueAIJobInputSchema.safeParse(input);
    if (!parsed.success) {
      return createAIErrorResponse<AIJobRecord>({
        error: new AIServiceError({
          code: "VALIDATION_ERROR",
          message: "Invalid AI background job payload.",
          retryable: false,
          statusCode: 400,
          details: parsed.error.issues,
        }).toDetail(),
        model: config.defaultModel,
        processingTime: Date.now() - startedAt,
        requestId,
      });
    }

    const valid = parsed.data;
    if (valid.dedupeKey) {
      const existingId = this.dedupeMap.get(valid.dedupeKey);
      if (existingId && this.jobs.has(existingId)) {
        const existing = structuredClone(this.jobs.get(existingId)!);
        return createAISuccessResponse({
          data: existing,
          model: config.defaultModel,
          processingTime: Date.now() - startedAt,
          requestId: existing.requestId,
          status: existing.status === "FAILED" ? "QUEUED" : existing.status,
        });
      }
    }

    const now = new Date().toISOString();
    const job: AIJobRecord = {
      jobId: `aijob-${crypto.randomUUID()}`,
      requestId,
      jobType: valid.jobType,
      status: "QUEUED",
      payload: valid.payload as Record<string, unknown>,
      context,
      attempts: 0,
      maxAttempts: valid.maxAttempts ?? config.jobMaxAttempts,
      createdAt: now,
      updatedAt: now,
    };

    this.jobs.set(job.jobId, structuredClone(job));
    this.pending.push(job.jobId);
    if (valid.dedupeKey) {
      this.dedupeMap.set(valid.dedupeKey, job.jobId);
    }

    return createAISuccessResponse({
      data: structuredClone(job),
      model: config.defaultModel,
      processingTime: Date.now() - startedAt,
      requestId,
      status: "QUEUED",
    });
  }

  async getJobStatus(jobId: string): Promise<AIResponse<AIJobRecord>> {
    const startedAt = Date.now();
    const config = loadAIConfig();
    const found = this.jobs.get(jobId);

    if (!found) {
      return createAIErrorResponse<AIJobRecord>({
        error: new AIServiceError({
          code: "VALIDATION_ERROR",
          message: `AI job "${jobId}" was not found.`,
          retryable: false,
          statusCode: 404,
        }).toDetail(),
        model: config.defaultModel,
        processingTime: Date.now() - startedAt,
        requestId: generateAIRequestId("job-status"),
      });
    }

    const cloned = structuredClone(found);
    return {
      success: cloned.status !== "FAILED",
      status: cloned.status,
      data: cloned,
      error: cloned.error ?? null,
      model: cloned.result?.model ?? config.defaultModel,
      processingTime: Date.now() - startedAt,
      requestId: cloned.requestId,
    };
  }

  async dequeue(): Promise<AIJobRecord | null> {
    const jobId = this.pending.shift();
    if (!jobId) return null;
    const job = this.jobs.get(jobId);
    if (!job) return null;

    job.status = "PROCESSING";
    job.attempts += 1;
    job.updatedAt = new Date().toISOString();
    this.jobs.set(jobId, job);
    return structuredClone(job);
  }

  async markSucceeded(
    jobId: string,
    result: AIResponse<unknown>,
  ): Promise<AIJobRecord | null> {
    const job = this.jobs.get(jobId);
    if (!job) return null;
    const now = new Date().toISOString();
    job.status = result.status === "REQUIRES_REVIEW" ? "REQUIRES_REVIEW" : "COMPLETED";
    job.result = structuredClone(result);
    job.error = undefined;
    job.updatedAt = now;
    job.completedAt = now;
    this.jobs.set(jobId, job);
    return structuredClone(job);
  }

  async markFailed(
    jobId: string,
    error: AIErrorDetail,
    retryable: boolean,
  ): Promise<{ job: AIJobRecord | null; requeued: boolean }> {
    const job = this.jobs.get(jobId);
    if (!job) return { job: null, requeued: false };

    const now = new Date().toISOString();
    if (retryable && job.attempts < job.maxAttempts) {
      job.status = "QUEUED";
      job.error = error;
      job.updatedAt = now;
      this.jobs.set(jobId, job);
      this.pending.push(jobId);
      return { job: structuredClone(job), requeued: true };
    }

    job.status = "FAILED";
    job.error = error;
    job.updatedAt = now;
    job.completedAt = now;
    this.jobs.set(jobId, job);
    this.deadLetter.push(jobId);
    return { job: structuredClone(job), requeued: false };
  }

  async getStats(): Promise<AIJobQueueStats> {
    return {
      backend: "memory",
      pendingCount: this.pending.length,
      deadLetterCount: this.deadLetter.length,
    };
  }
}

export interface RedisAIJobQueueOptions {
  redisManager?: RedisManager;
  redisClient?: Redis;
  keyPrefix?: string;
  jobTtlSeconds?: number;
  fallbackQueue?: InMemoryAIJobQueue;
  logger?: Logger;
}

/**
 * Redis-backed AI job queue reusing the existing `RedisManager` / `ioredis` infrastructure.
 * Gracefully degrades to `InMemoryAIJobQueue` when Redis is disconnected.
 */
export class RedisAIJobQueue implements AIJobQueuePort {
  private readonly redisManager?: RedisManager;
  private readonly redisClient?: Redis;
  private readonly prefix: string;
  private readonly jobTtlSeconds: number;
  private readonly fallback: InMemoryAIJobQueue;
  private readonly logger: Logger;

  constructor(options: RedisAIJobQueueOptions = {}) {
    const config = loadAIConfig();
    this.redisManager = options.redisManager;
    this.redisClient = options.redisClient;
    this.prefix = normalizeKeyPrefix(
      options.keyPrefix ?? process.env.REDIS_KEY_PREFIX,
    );
    this.jobTtlSeconds = options.jobTtlSeconds ?? config.jobTtlSeconds;
    this.fallback = options.fallbackQueue ?? new InMemoryAIJobQueue();
    this.logger = (options.logger ?? createLogger()).child({
      component: "redis-ai-job-queue",
    });
  }

  private get pendingListKey(): string {
    return `${this.prefix}:ai:queue:pending`;
  }

  private get deadLetterListKey(): string {
    return `${this.prefix}:ai:queue:deadletter`;
  }

  private jobKey(jobId: string): string {
    return `${this.prefix}:ai:job:${jobId}`;
  }

  private dedupeKey(key: string): string {
    return `${this.prefix}:ai:dedupe:${key}`;
  }

  private getReadyClient(): Redis | null {
    if (this.redisClient && this.redisClient.status === "ready") {
      return this.redisClient;
    }
    if (this.redisManager?.isReady()) {
      return this.redisManager.getCommandClient();
    }
    return null;
  }

  async enqueue(
    input: EnqueueAIJobInput,
    context?: AIServiceRequestContext,
  ): Promise<AIResponse<AIJobRecord>> {
    const startedAt = Date.now();
    const requestId = context?.requestId ?? generateAIRequestId("job");
    const config = loadAIConfig();

    const parsed = EnqueueAIJobInputSchema.safeParse(input);
    if (!parsed.success) {
      return createAIErrorResponse<AIJobRecord>({
        error: new AIServiceError({
          code: "VALIDATION_ERROR",
          message: "Invalid AI background job payload.",
          retryable: false,
          statusCode: 400,
          details: parsed.error.issues,
        }).toDetail(),
        model: config.defaultModel,
        processingTime: Date.now() - startedAt,
        requestId,
      });
    }

    const client = this.getReadyClient();
    if (!client) {
      return this.fallback.enqueue(parsed.data, { ...context, requestId });
    }

    try {
      const valid = parsed.data;
      if (valid.dedupeKey) {
        const existingJobId = await client.get(this.dedupeKey(valid.dedupeKey));
        if (existingJobId) {
          const existingRaw = await client.get(this.jobKey(existingJobId));
          if (existingRaw) {
            const existing = JSON.parse(existingRaw) as AIJobRecord;
            return createAISuccessResponse({
              data: existing,
              model: config.defaultModel,
              processingTime: Date.now() - startedAt,
              requestId: existing.requestId,
              status: existing.status === "FAILED" ? "QUEUED" : existing.status,
            });
          }
        }
      }

      const now = new Date().toISOString();
      const job: AIJobRecord = {
        jobId: `aijob-${crypto.randomUUID()}`,
        requestId,
        jobType: valid.jobType,
        status: "QUEUED",
        payload: valid.payload as Record<string, unknown>,
        context,
        attempts: 0,
        maxAttempts: valid.maxAttempts ?? config.jobMaxAttempts,
        createdAt: now,
        updatedAt: now,
      };

      const tx = client.multi();
      tx.set(this.jobKey(job.jobId), JSON.stringify(job), "EX", this.jobTtlSeconds);
      tx.rpush(this.pendingListKey, job.jobId);
      if (valid.dedupeKey) {
        tx.set(this.dedupeKey(valid.dedupeKey), job.jobId, "EX", this.jobTtlSeconds);
      }
      await tx.exec();

      return createAISuccessResponse({
        data: job,
        model: config.defaultModel,
        processingTime: Date.now() - startedAt,
        requestId,
        status: "QUEUED",
      });
    } catch (err) {
      this.logger.warn(
        { err: err instanceof Error ? err.message : String(err) },
        "Redis enqueue failed; falling back to in-memory AI queue",
      );
      return this.fallback.enqueue(parsed.data, { ...context, requestId });
    }
  }

  async getJobStatus(jobId: string): Promise<AIResponse<AIJobRecord>> {
    const startedAt = Date.now();
    const config = loadAIConfig();
    const client = this.getReadyClient();
    if (!client) {
      return this.fallback.getJobStatus(jobId);
    }

    try {
      const raw = await client.get(this.jobKey(jobId));
      if (!raw) {
        return this.fallback.getJobStatus(jobId);
      }
      const job = JSON.parse(raw) as AIJobRecord;
      return {
        success: job.status !== "FAILED",
        status: job.status,
        data: job,
        error: job.error ?? null,
        model: job.result?.model ?? config.defaultModel,
        processingTime: Date.now() - startedAt,
        requestId: job.requestId,
      };
    } catch (err) {
      this.logger.warn(
        { jobId, err: err instanceof Error ? err.message : String(err) },
        "Redis getJobStatus failed; checking in-memory AI queue",
      );
      return this.fallback.getJobStatus(jobId);
    }
  }

  async dequeue(): Promise<AIJobRecord | null> {
    const client = this.getReadyClient();
    if (!client) {
      return this.fallback.dequeue();
    }

    try {
      const jobId = await client.lpop(this.pendingListKey);
      if (!jobId) {
        return this.fallback.dequeue();
      }
      const raw = await client.get(this.jobKey(jobId));
      if (!raw) return null;

      const job = JSON.parse(raw) as AIJobRecord;
      job.status = "PROCESSING";
      job.attempts += 1;
      job.updatedAt = new Date().toISOString();

      await client.set(
        this.jobKey(jobId),
        JSON.stringify(job),
        "EX",
        this.jobTtlSeconds,
      );
      return job;
    } catch (err) {
      this.logger.warn(
        { err: err instanceof Error ? err.message : String(err) },
        "Redis dequeue failed; falling back to in-memory AI queue",
      );
      return this.fallback.dequeue();
    }
  }

  async markSucceeded(
    jobId: string,
    result: AIResponse<unknown>,
  ): Promise<AIJobRecord | null> {
    const client = this.getReadyClient();
    if (!client) {
      return this.fallback.markSucceeded(jobId, result);
    }

    try {
      const raw = await client.get(this.jobKey(jobId));
      if (!raw) return this.fallback.markSucceeded(jobId, result);

      const job = JSON.parse(raw) as AIJobRecord;
      const now = new Date().toISOString();
      job.status = result.status === "REQUIRES_REVIEW" ? "REQUIRES_REVIEW" : "COMPLETED";
      job.result = result;
      job.error = undefined;
      job.updatedAt = now;
      job.completedAt = now;

      await client.set(
        this.jobKey(jobId),
        JSON.stringify(job),
        "EX",
        this.jobTtlSeconds,
      );
      return job;
    } catch {
      return this.fallback.markSucceeded(jobId, result);
    }
  }

  async markFailed(
    jobId: string,
    error: AIErrorDetail,
    retryable: boolean,
  ): Promise<{ job: AIJobRecord | null; requeued: boolean }> {
    const client = this.getReadyClient();
    if (!client) {
      return this.fallback.markFailed(jobId, error, retryable);
    }

    try {
      const raw = await client.get(this.jobKey(jobId));
      if (!raw) return this.fallback.markFailed(jobId, error, retryable);

      const job = JSON.parse(raw) as AIJobRecord;
      const now = new Date().toISOString();

      if (retryable && job.attempts < job.maxAttempts) {
        job.status = "QUEUED";
        job.error = error;
        job.updatedAt = now;
        const tx = client.multi();
        tx.set(this.jobKey(jobId), JSON.stringify(job), "EX", this.jobTtlSeconds);
        tx.rpush(this.pendingListKey, jobId);
        await tx.exec();
        return { job, requeued: true };
      }

      job.status = "FAILED";
      job.error = error;
      job.updatedAt = now;
      job.completedAt = now;
      const tx = client.multi();
      tx.set(this.jobKey(jobId), JSON.stringify(job), "EX", this.jobTtlSeconds);
      tx.rpush(this.deadLetterListKey, jobId);
      await tx.exec();
      return { job, requeued: false };
    } catch {
      return this.fallback.markFailed(jobId, error, retryable);
    }
  }

  async getStats(): Promise<AIJobQueueStats> {
    const client = this.getReadyClient();
    if (!client) {
      return this.fallback.getStats();
    }

    try {
      const [pendingCount, deadLetterCount] = await Promise.all([
        client.llen(this.pendingListKey),
        client.llen(this.deadLetterListKey),
      ]);
      return {
        backend: "redis",
        pendingCount,
        deadLetterCount,
      };
    } catch {
      return this.fallback.getStats();
    }
  }
}

