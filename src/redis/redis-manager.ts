import Redis, { type RedisOptions } from 'ioredis';
import type { Logger } from 'pino';
import type { AppEnv } from '../config/env';
import { logger as defaultLogger } from '../config/logger';
import type { RedisHealthStatus } from '../contracts/redis.contract';

export type RedisClientRole = 'command' | 'pub' | 'sub';

export interface RedisManagerOptions {
  env?: Pick<
    AppEnv,
    'REDIS_URL' | 'REDIS_CONNECT_TIMEOUT_MS' | 'REDIS_MAX_RETRIES' | 'REDIS_ENABLE_ADAPTER'
  >;
  redisUrl?: string;
  connectTimeoutMs?: number;
  maxRetries?: number;
  enableAdapter?: boolean;
  logger?: Logger;
}

export interface RedisAdapterClients {
  pubClient: Redis;
  subClient: Redis;
}

const MAX_RETRY_BACKOFF_MS = 5000;
const BASE_RETRY_BACKOFF_MS = 100;
const SHUTDOWN_QUIT_TIMEOUT_MS = 2000;

function sanitizeRedisTarget(redisUrl: string): string {
  try {
    const parsed = new URL(redisUrl);
    const portPart = parsed.port ? `:${parsed.port}` : '';
    return `${parsed.protocol}//${parsed.hostname}${portPart}${parsed.pathname}`;
  } catch {
    return 'redis://<unparseable-url>';
  }
}

export class RedisManager {
  private readonly redisUrl: string;
  private readonly connectTimeoutMs: number;
  private readonly maxRetries: number;
  private readonly enableAdapter: boolean;
  private readonly logger: Logger;

  private commandClient: Redis;
  private pubClient: Redis | null = null;
  private subClient: Redis | null = null;

  private degraded = true;
  private lastError: string | undefined;
  private shuttingDown = false;

  constructor(options: RedisManagerOptions = {}) {
    this.redisUrl = options.redisUrl ?? options.env?.REDIS_URL ?? 'redis://localhost:6379';
    this.connectTimeoutMs =
      options.connectTimeoutMs ?? options.env?.REDIS_CONNECT_TIMEOUT_MS ?? 5000;
    this.maxRetries = options.maxRetries ?? options.env?.REDIS_MAX_RETRIES ?? 10;
    this.enableAdapter =
      options.enableAdapter ?? options.env?.REDIS_ENABLE_ADAPTER ?? true;
    this.logger = (options.logger ?? defaultLogger).child({ component: 'redis-manager' });

    this.commandClient = this.createClient('command');
    if (this.enableAdapter) {
      this.pubClient = this.createClient('pub');
      this.subClient = this.createClient('sub');
    }
  }

  private buildClientOptions(role: RedisClientRole): RedisOptions {
    const isCommand = role === 'command';
    return {
      lazyConnect: true,
      connectTimeout: this.connectTimeoutMs,
      enableReadyCheck: true,
      // Command client fails fast when disconnected so callers can degrade to in-memory store.
      // Adapter pub/sub clients allow unlimited per-request retries during transient blips.
      maxRetriesPerRequest: isCommand ? 1 : null,
      enableOfflineQueue: !isCommand,
      retryStrategy: (times: number) => {
        if (this.shuttingDown) {
          return null;
        }
        if (this.maxRetries >= 0 && times > this.maxRetries) {
          this.degraded = true;
          this.logger.error(
            { role, attempts: times, maxRetries: this.maxRetries },
            'Redis reconnect attempts exhausted; operating in degraded mode',
          );
          return null;
        }
        return Math.min(
          BASE_RETRY_BACKOFF_MS * Math.pow(2, Math.max(0, times - 1)),
          MAX_RETRY_BACKOFF_MS,
        );
      },
    };
  }

  private createClient(role: RedisClientRole): Redis {
    const client = new Redis(this.redisUrl, this.buildClientOptions(role));

    client.on('error', (err: Error) => {
      this.lastError = err.message;
      if (role === 'command') {
        this.degraded = true;
      }
      this.logger.warn(
        {
          role,
          target: sanitizeRedisTarget(this.redisUrl),
          err: err.message,
        },
        'Redis client error (handled without crashing)',
      );
    });

    client.on('reconnecting', (delayMs: number) => {
      if (role === 'command') {
        this.degraded = true;
      }
      this.logger.warn({ role, delayMs }, 'Redis client reconnecting');
    });

    client.on('ready', () => {
      if (role === 'command') {
        this.degraded = false;
        this.lastError = undefined;
      }
      this.logger.info(
        { role, target: sanitizeRedisTarget(this.redisUrl) },
        'Redis client ready',
      );
    });

    client.on('close', () => {
      if (role === 'command' && !this.shuttingDown) {
        this.degraded = true;
      }
      this.logger.debug({ role }, 'Redis client connection closed');
    });

    client.on('end', () => {
      if (role === 'command' && !this.shuttingDown) {
        this.degraded = true;
      }
      this.logger.debug({ role }, 'Redis client ended');
    });

    return client;
  }

  private async connectSingleClient(client: Redis, role: RedisClientRole): Promise<boolean> {
    if (client.status === 'ready') {
      return true;
    }
    if (client.status === 'connecting' || client.status === 'connect') {
      return true;
    }

    try {
      await client.connect();
      return (client.status as string) === 'ready';
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.lastError = message;
      if (role === 'command') {
        this.degraded = true;
      }
      this.logger.warn(
        {
          role,
          target: sanitizeRedisTarget(this.redisUrl),
          err: message,
        },
        'Failed to connect Redis client; continuing in degraded mode',
      );
      return false;
    }
  }

  /**
   * Connects primary command client and (when enabled) dedicated Socket.IO adapter pub/sub clients.
   * Never throws on connection failure; marks the manager degraded instead.
   */
  async connect(): Promise<boolean> {
    this.shuttingDown = false;

    if (this.commandClient.status === 'end') {
      this.commandClient = this.createClient('command');
    }

    const commandOk = await this.connectSingleClient(this.commandClient, 'command');

    if (this.enableAdapter) {
      if (!this.pubClient || this.pubClient.status === 'end') {
        this.pubClient = this.createClient('pub');
      }
      if (!this.subClient || this.subClient.status === 'end') {
        this.subClient = this.createClient('sub');
      }
      await Promise.all([
        this.connectSingleClient(this.pubClient, 'pub'),
        this.connectSingleClient(this.subClient, 'sub'),
      ]);
    }

    this.degraded = !commandOk;
    if (commandOk) {
      this.lastError = undefined;
    }
    return commandOk;
  }

  getCommandClient(): Redis {
    return this.commandClient;
  }

  isReady(): boolean {
    return !this.shuttingDown && this.commandClient.status === 'ready';
  }

  /**
   * Returns dedicated `pubClient` and `subClient` for `@socket.io/redis-adapter`,
   * or `null` when adapter mode is disabled or clients are not connected.
   */
  getAdapterClients(): RedisAdapterClients | null {
    if (!this.enableAdapter || !this.pubClient || !this.subClient) {
      return null;
    }
    if (this.pubClient.status !== 'ready' || this.subClient.status !== 'ready') {
      return null;
    }
    return {
      pubClient: this.pubClient,
      subClient: this.subClient,
    };
  }

  async ping(): Promise<boolean> {
    if (!this.isReady()) {
      return false;
    }

    try {
      const response = await this.commandClient.ping();
      const ok = response === 'PONG';
      this.degraded = !ok;
      if (ok) {
        this.lastError = undefined;
      }
      return ok;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.lastError = message;
      this.degraded = true;
      this.logger.warn({ err: message }, 'Redis PING failed');
      return false;
    }
  }

  async getHealth(): Promise<RedisHealthStatus> {
    const status = this.commandClient.status;
    if (!this.isReady()) {
      return {
        connected: false,
        status,
        degraded: true,
        lastError: this.lastError,
      };
    }

    const pingOk = await this.ping();
    return {
      connected: pingOk,
      status: this.commandClient.status,
      degraded: !pingOk || this.degraded,
      lastError: pingOk ? undefined : this.lastError,
    };
  }

  private async closeClient(client: Redis | null, role: RedisClientRole): Promise<void> {
    if (!client) {
      return;
    }
    if (client.status === 'wait' || client.status === 'end') {
      client.disconnect(false);
      return;
    }

    try {
      await Promise.race([
        client.quit(),
        new Promise<void>((resolve) => {
          const timer = setTimeout(() => {
            client.disconnect(false);
            resolve();
          }, SHUTDOWN_QUIT_TIMEOUT_MS);
          timer.unref?.();
        }),
      ]);
    } catch (err) {
      this.logger.warn(
        { role, err: err instanceof Error ? err.message : String(err) },
        'Redis quit failed during shutdown; forcing disconnect',
      );
      client.disconnect(false);
    }
  }

  async shutdown(): Promise<void> {
    this.shuttingDown = true;
    this.degraded = true;

    await Promise.all([
      this.closeClient(this.commandClient, 'command'),
      this.closeClient(this.pubClient, 'pub'),
      this.closeClient(this.subClient, 'sub'),
    ]);
  }
}
