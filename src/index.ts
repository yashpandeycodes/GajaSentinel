// Public Member 3 Subsystem Exports & Integration Contracts
export * from './config/env';
export * from './config/logger';

export * from './contracts/auth.contract';
export * from './contracts/events.contract';
export * from './contracts/persistence.contract';
export * from './contracts/redis.contract';
export * from './contracts/routing.contract';
export * from './contracts/ai.contract';
export * from './contracts/geo-math';

export * from './adapters/auth/auth-verifier.factory';
export * from './adapters/postgres/pg-client';
export * from './adapters/postgres/pg-persistence.adapter';
export * from './adapters/postgres/postgis-geo.repository';
export * from './adapters/routing/routing-provider';
export * from './adapters/mock/in-memory-adapters';

export * from './redis/redis-keys';
export * from './redis/redis-manager';
export * from './redis/redis-operational-store';
export * from './redis/in-memory-operational-store';

export * from './socket/room-authorizer';
export * from './socket/event-broadcaster';
export * from './socket/socket-server';

export * from './gps/gps-engine';
export * from './geo/geofence-engine';
export * from './geo/spatial-clustering';
export * from './geo/privacy-fuzzing';

export * from './patrol/suitability-engine';
export * from './patrol/reassessment-service';
export * from './services/ai-spatial.service';

export { createMember3Runtime, type Member3Runtime, type Member3RuntimeOptions } from './server';
