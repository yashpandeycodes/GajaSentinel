import assert from "node:assert/strict";
import { z } from "zod";
import {
  createCommanderToolRegistry,
  createMockOperationalDataAdapter,
  createToolRegistry,
  type ToolExecutionResult,
} from "../lib/commander";

function expectSuccess(result: ToolExecutionResult): unknown {
  if (!result.ok) {
    assert.fail(
      `Expected tool "${result.toolName}" to succeed, got ${result.error.code}: ${result.error.message}`,
    );
  }
  return result.output;
}

function expectFailure(
  result: ToolExecutionResult,
  expectedCode: "UNKNOWN_TOOL" | "INVALID_INPUT" | "INVALID_OUTPUT" | "EXECUTION_ERROR",
): void {
  if (result.ok) {
    assert.fail(`Expected tool "${result.toolName}" to fail with ${expectedCode}`);
  }
  assert.equal(result.error.code, expectedCode);
}

async function main() {
  const operationalData = createMockOperationalDataAdapter();
  const registry = createCommanderToolRegistry(operationalData);

  // 1. Provider tool definitions check
  const providerTools = registry.listProviderTools();
  assert.equal(providerTools.length, 11, "Expected 11 registered tools");
  for (const def of providerTools) {
    assert.ok(def.name.length > 0);
    assert.ok(def.description.length > 0);
    assert.equal(typeof def.parametersSchema, "object");
  }

  // 2. Successful execution of read-only operational tools
  const activeIncidents = expectSuccess(
    await registry.executeTool("get_active_incidents", {}),
  ) as { count: number };
  assert.equal(
    activeIncidents.count,
    3,
    "Resolved inc-004 should be excluded from active incidents",
  );

  const sightings = expectSuccess(
    await registry.executeTool("get_related_sightings", {
      incidentId: "inc-001",
    }),
  ) as { incidentFound: boolean; count: number };
  assert.equal(sightings.incidentFound, true);
  assert.equal(sightings.count, 2);

  const villages = expectSuccess(
    await registry.executeTool("get_nearby_villages", {
      center: { lat: 21.842, lng: 86.318 },
      radiusKm: 10,
    }),
  ) as { count: number };
  assert.ok(villages.count >= 2);

  const availableTeams = expectSuccess(
    await registry.executeTool("get_available_teams", {}),
  ) as { count: number };
  assert.equal(availableTeams.count, 2);

  const teamLocations = expectSuccess(
    await registry.executeTool("get_team_locations", {}),
  ) as { locations: Array<{ teamId: string }> };
  assert.equal(
    teamLocations.locations.some((loc) => loc.teamId === "team-delta"),
    false,
    "OFF_DUTY team-delta location must not be exposed",
  );

  const routes = expectSuccess(
    await registry.executeTool("get_route_information", {
      origin: { lat: 21.828, lng: 86.302 },
      destination: { lat: 21.842, lng: 86.318 },
    }),
  ) as { count: number };
  assert.ok(routes.count >= 2);

  const obstructions = expectSuccess(
    await registry.executeTool("get_route_obstructions", {
      routeId: "route-river-bridge",
    }),
  ) as { count: number };
  assert.equal(obstructions.count, 1);

  const timeline = expectSuccess(
    await registry.executeTool("get_incident_timeline", {
      incidentId: "inc-001",
    }),
  ) as { count: number };
  assert.equal(timeline.count, 4);

  // 3. Deterministic exposure calculation
  const exposureA = expectSuccess(
    await registry.executeTool("calculate_exposure", {
      incidentId: "inc-001",
      radiusKm: 10,
    }),
  ) as { highestExposureLevel: string };
  const exposureB = expectSuccess(
    await registry.executeTool("calculate_exposure", {
      incidentId: "inc-001",
      radiusKm: 10,
    }),
  ) as { highestExposureLevel: string };
  assert.deepEqual(
    exposureA,
    exposureB,
    "Exposure calculation must be deterministic",
  );
  assert.equal(exposureA.highestExposureLevel, "CRITICAL");

  // 4. Draft tools preserve requiresOfficerApproval: true and do not mutate records
  const patrolDraft = expectSuccess(
    await registry.executeTool("recommend_patrol_assignment", {
      teamId: "team-alpha",
      objective: "Intercept herd before Salbari paddy boundary",
      rationale: "Nearest AVAILABLE team with NIGHT_THERMAL capability",
      recommendedRouteId: "route-north-corridor",
      estimatedEtaMinutes: 14,
    }),
  ) as { draftOnly: boolean; proposal: { requiresOfficerApproval: boolean } };
  assert.equal(patrolDraft.draftOnly, true);
  assert.equal(patrolDraft.proposal.requiresOfficerApproval, true);

  const alertDraft = expectSuccess(
    await registry.executeTool("generate_alert_draft", {
      targetVillageIds: ["vil-001"],
      severity: "CRITICAL",
      headline: "Elephant herd near Salbari boundary",
      messageBody: "Stay indoors after dusk and keep livestock secured.",
      safetyInstructions: [
        "Avoid northern paddy tracks",
        "Do not approach or use firecrackers",
      ],
    }),
  ) as { draftOnly: boolean; alertDraft: { requiresOfficerApproval: boolean } };
  assert.equal(alertDraft.draftOnly, true);
  assert.equal(alertDraft.alertDraft.requiresOfficerApproval, true);

  // Verify mock data was not mutated by draft tools or caller mutations
  const teamsAfter = await operationalData.patrols.listPatrolTeams({
    status: "AVAILABLE",
  });
  assert.equal(teamsAfter.length, 2);
  teamsAfter[0].status = "OFF_DUTY";
  const teamsFresh = await operationalData.patrols.listPatrolTeams({
    status: "AVAILABLE",
  });
  assert.equal(
    teamsFresh.length,
    2,
    "Caller mutation of returned array must not affect adapter state",
  );

  // 5. Unknown tool name
  expectFailure(
    await registry.executeTool("assign_patrol_now", {}),
    "UNKNOWN_TOOL",
  );

  // 6. Invalid tool input
  expectFailure(
    await registry.executeTool("get_nearby_villages", {
      center: { lat: 999, lng: 86.3 },
      radiusKm: -5,
    }),
    "INVALID_INPUT",
  );

  // 7. Missing incident / team IDs
  const missingSightings = expectSuccess(
    await registry.executeTool("get_related_sightings", {
      incidentId: "inc-nonexistent",
    }),
  ) as { incidentFound: boolean; count: number };
  assert.equal(missingSightings.incidentFound, false);
  assert.equal(missingSightings.count, 0);

  expectFailure(
    await registry.executeTool("calculate_exposure", {
      incidentId: "inc-nonexistent",
    }),
    "EXECUTION_ERROR",
  );

  expectFailure(
    await registry.executeTool("recommend_patrol_assignment", {
      teamId: "team-nonexistent",
      objective: "Test",
      rationale: "Test",
    }),
    "EXECUTION_ERROR",
  );

  // 8. Output validation check
  const testRegistry = createToolRegistry([
    {
      name: "broken_output_tool",
      description: "Returns invalid output for testing",
      inputSchema: z.object({}),
      outputSchema: z.object({ requiredNumber: z.number() }),
      async execute() {
        return { requiredNumber: "not-a-number" } as unknown as {
          requiredNumber: number;
        };
      },
    },
  ]);
  expectFailure(
    await testRegistry.executeTool("broken_output_tool", {}),
    "INVALID_OUTPUT",
  );

  console.log("Milestone 2 verification: ALL 8 CHECKS PASSED");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
