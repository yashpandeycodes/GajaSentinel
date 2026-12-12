"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import {
  AlertCircle,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  FileDown,
  FilterX,
  Plus,
  Search,
} from "lucide-react";
import {
  INCIDENT_PRIORITY_CONFIG,
  INCIDENT_SOURCE_LABELS,
  OFFICER_VERIFICATION_CONFIG,
  OPERATIONAL_STATUS_CONFIG,
} from "@/config/officer-statuses";
import { SampleDataNotice } from "@/components/shared/sample-data-notice";
import { SurfaceCard } from "@/components/shared/surface-card";
import { useAuth } from "@/hooks/use-auth";
import { useOperations } from "@/hooks/use-operations";
import { useShell } from "@/hooks/use-shell";
import { downloadIncidentBriefFile } from "@/lib/operations/export-brief";
import {
  DEFAULT_INCIDENT_FILTERS,
  filterAndSortIncidents,
  formatShortTimestamp,
} from "@/lib/operations/lifecycle";
import type {
  IncidentDateRangeFilter,
  IncidentFilters,
  IncidentPriority,
  IncidentSortOption,
  OfficerVerificationStatus,
  OperationalStatus,
} from "@/types";
import {
  OfficerVerificationBadge,
  OperationalStatusBadge,
  PriorityBadge,
} from "./incident-badges";
import { LogIncidentModal } from "./log-incident-modal";

const PAGE_SIZE = 6;

export function IncidentManagementView() {
  const { session } = useAuth();
  const { state: shellState, setSearchQuery } = useShell();
  const {
    incidents,
    loading,
    error,
    isDemoData,
    createOfficerIncident,
  } = useOperations();

  const [filters, setFilters] = useState<IncidentFilters>(
    DEFAULT_INCIDENT_FILTERS,
  );
  const [currentPage, setCurrentPage] = useState(1);
  const [logModalOpen, setLogModalOpen] = useState(false);

  const effectiveQuery = filters.query || shellState.searchQuery;

  const districtOptions = useMemo(() => {
    const unique = new Set<string>();
    incidents.forEach((inc) => {
      if (inc.districtOrArea) unique.add(inc.districtOrArea);
    });
    return Array.from(unique).sort();
  }, [incidents]);

  const activeFilters: IncidentFilters = useMemo(
    () => ({
      ...filters,
      query: effectiveQuery,
    }),
    [effectiveQuery, filters],
  );

  const filteredIncidents = useMemo(
    () => filterAndSortIncidents(incidents, activeFilters),
    [activeFilters, incidents],
  );

  const totalPages = Math.max(
    1,
    Math.ceil(filteredIncidents.length / PAGE_SIZE),
  );
  const safePage = Math.min(currentPage, totalPages);
  const pagedIncidents = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredIncidents.slice(start, start + PAGE_SIZE);
  }, [filteredIncidents, safePage]);

  const hasActiveFilters =
    Boolean(effectiveQuery.trim()) ||
    filters.priority !== "ALL" ||
    filters.verificationStatus !== "ALL" ||
    filters.operationalStatus !== "ALL" ||
    filters.assignmentFilter !== "ALL" ||
    filters.districtOrArea !== "ALL" ||
    filters.dateRange !== "ALL";

  const clearAllFilters = () => {
    setFilters(DEFAULT_INCIDENT_FILTERS);
    if (shellState.searchQuery) {
      setSearchQuery("");
    }
    setCurrentPage(1);
  };

  const summary = useMemo(() => {
    const activeCount = incidents.filter(
      (i) => i.operationalStatus !== "RESOLVED",
    ).length;
    const pendingVerification = incidents.filter(
      (i) =>
        i.verificationStatus === "PENDING_REVIEW" ||
        i.verificationStatus === "UNDER_REVIEW",
    ).length;
    const unassigned = incidents.filter(
      (i) => !i.assignedResponderId && i.operationalStatus !== "RESOLVED",
    ).length;
    return {
      total: incidents.length,
      activeCount,
      pendingVerification,
      unassigned,
    };
  }, [incidents]);

  const handleExportBrief = () => {
    downloadIncidentBriefFile({
      incidents: filteredIncidents,
      isDemo: isDemoData,
      generatedBy: session?.user.fullName ?? "Forest Officer",
    });
  };

  return (
    <div className="space-y-5">
      {/* Editorial Page Header */}
      <header className="flex flex-col gap-4 border-b border-border pb-5 xl:flex-row xl:items-end xl:justify-between">
        <div className="min-w-0">
          <p className="text-[13px] font-medium text-primary">
            Forest Officer · Command & Triage
          </p>
          <h1 className="mt-1 text-[28px] sm:text-[30px] font-semibold tracking-[-0.02em] leading-tight text-foreground">
            Incident Management
          </h1>
          <p className="mt-1.5 text-[14px] text-text-secondary max-w-2xl">
            Verify citizen sightings, inspect multimodal evidence, associate
            related reports, and coordinate field responder assignments.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 xl:shrink-0">
          {isDemoData && (
            <SampleDataNotice label="Demonstration workflow · Local session state" />
          )}
          <button
            type="button"
            disabled={filteredIncidents.length === 0}
            onClick={handleExportBrief}
            className="gs-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-[13px] font-medium disabled:opacity-50"
          >
            <FileDown className="h-4 w-4 text-text-secondary" aria-hidden="true" />
            <span>Export Brief</span>
          </button>
          <button
            type="button"
            disabled={Boolean(error)}
            onClick={() => setLogModalOpen(true)}
            className="gs-btn-primary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-[13px] font-medium disabled:opacity-50"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Log Incident</span>
          </button>
        </div>
      </header>

      {/* Compact Summary Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <SurfaceCard elevation="raised" padding="sm">
          <p className="text-[12px] text-text-secondary">Total incidents</p>
          <p className="mt-1 text-[22px] font-medium text-foreground gs-tabular">
            {summary.total}
          </p>
        </SurfaceCard>
        <SurfaceCard elevation="raised" padding="sm">
          <p className="text-[12px] text-text-secondary">Active queue</p>
          <p className="mt-1 text-[22px] font-medium text-foreground gs-tabular">
            {summary.activeCount}
          </p>
        </SurfaceCard>
        <SurfaceCard elevation="raised" padding="sm">
          <p className="text-[12px] text-text-secondary">Awaiting verification</p>
          <p className="mt-1 text-[22px] font-medium text-warning gs-tabular">
            {summary.pendingVerification}
          </p>
        </SurfaceCard>
        <SurfaceCard elevation="raised" padding="sm">
          <p className="text-[12px] text-text-secondary">Unassigned active</p>
          <p className="mt-1 text-[22px] font-medium text-foreground gs-tabular">
            {summary.unassigned}
          </p>
        </SurfaceCard>
      </div>

      {/* Filter & Search Bar */}
      <SurfaceCard elevation="raised" padding="md" className="space-y-3">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted"
              aria-hidden="true"
            />
            <input
              type="search"
              value={effectiveQuery}
              onChange={(event) => {
                const value = event.target.value;
                setFilters((prev) => ({ ...prev, query: value }));
                if (shellState.searchQuery && value !== shellState.searchQuery) {
                  setSearchQuery("");
                }
                setCurrentPage(1);
              }}
              placeholder="Search by incident ID, report ID, village, location, or title..."
              aria-label="Search incidents"
              className="gs-surface-recessed h-10 w-full rounded-xl pl-9 pr-3.5 text-[13px] text-foreground placeholder:text-text-muted"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Sort incidents"
              value={filters.sortBy}
              onChange={(event) => {
                setFilters((prev) => ({
                  ...prev,
                  sortBy: event.target.value as IncidentSortOption,
                }));
                setCurrentPage(1);
              }}
              className="gs-surface-recessed h-10 rounded-xl px-3 text-[12px] font-medium text-foreground"
            >
              <option value="MOST_RECENT">Sort: Most recent</option>
              <option value="HIGHEST_PRIORITY">Sort: Highest priority</option>
              <option value="RECENTLY_UPDATED">Sort: Recently updated</option>
              <option value="OLDEST">Sort: Oldest first</option>
            </select>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={clearAllFilters}
                className="gs-btn-secondary inline-flex h-10 items-center gap-1.5 rounded-xl px-3 text-[12px] font-medium"
              >
                <FilterX className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Clear filters</span>
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-6">
          <select
            aria-label="Filter by priority"
            value={filters.priority}
            onChange={(event) => {
              setFilters((prev) => ({
                ...prev,
                priority: event.target.value as IncidentPriority | "ALL",
              }));
              setCurrentPage(1);
            }}
            className="gs-surface-recessed h-9 w-full min-w-0 rounded-xl px-2.5 text-[12px] text-foreground"
          >
            <option value="ALL">All priorities</option>
            {(Object.keys(INCIDENT_PRIORITY_CONFIG) as IncidentPriority[]).map(
              (key) => (
                <option key={key} value={key}>
                  {INCIDENT_PRIORITY_CONFIG[key].label}
                </option>
              ),
            )}
          </select>

          <select
            aria-label="Filter by verification status"
            value={filters.verificationStatus}
            onChange={(event) => {
              setFilters((prev) => ({
                ...prev,
                verificationStatus: event.target.value as
                  | OfficerVerificationStatus
                  | "ALL",
              }));
              setCurrentPage(1);
            }}
            className="gs-surface-recessed h-9 w-full min-w-0 rounded-xl px-2.5 text-[12px] text-foreground"
          >
            <option value="ALL">All verification</option>
            {(
              Object.keys(
                OFFICER_VERIFICATION_CONFIG,
              ) as OfficerVerificationStatus[]
            ).map((key) => (
              <option key={key} value={key}>
                {OFFICER_VERIFICATION_CONFIG[key].label}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by operational status"
            value={filters.operationalStatus}
            onChange={(event) => {
              setFilters((prev) => ({
                ...prev,
                operationalStatus: event.target.value as
                  | OperationalStatus
                  | "ALL",
              }));
              setCurrentPage(1);
            }}
            className="gs-surface-recessed h-9 w-full min-w-0 rounded-xl px-2.5 text-[12px] text-foreground"
          >
            <option value="ALL">All operations</option>
            {(Object.keys(OPERATIONAL_STATUS_CONFIG) as OperationalStatus[]).map(
              (key) => (
                <option key={key} value={key}>
                  {OPERATIONAL_STATUS_CONFIG[key].label}
                </option>
              ),
            )}
          </select>

          <select
            aria-label="Filter by responder assignment"
            value={filters.assignmentFilter}
            onChange={(event) => {
              setFilters((prev) => ({
                ...prev,
                assignmentFilter: event.target.value as
                  | "ALL"
                  | "ASSIGNED"
                  | "UNASSIGNED",
              }));
              setCurrentPage(1);
            }}
            className="gs-surface-recessed h-9 w-full min-w-0 rounded-xl px-2.5 text-[12px] text-foreground"
          >
            <option value="ALL">All assignments</option>
            <option value="ASSIGNED">Assigned only</option>
            <option value="UNASSIGNED">Unassigned only</option>
          </select>

          <select
            aria-label="Filter by district or area"
            value={filters.districtOrArea}
            onChange={(event) => {
              setFilters((prev) => ({
                ...prev,
                districtOrArea: event.target.value,
              }));
              setCurrentPage(1);
            }}
            className="gs-surface-recessed h-9 w-full min-w-0 rounded-xl px-2.5 text-[12px] text-foreground"
          >
            <option value="ALL">All areas</option>
            {districtOptions.map((area) => (
              <option key={area} value={area}>
                {area}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by observation date range"
            value={filters.dateRange}
            onChange={(event) => {
              setFilters((prev) => ({
                ...prev,
                dateRange: event.target.value as IncidentDateRangeFilter,
              }));
              setCurrentPage(1);
            }}
            className="gs-surface-recessed h-9 w-full min-w-0 rounded-xl px-2.5 text-[12px] text-foreground"
          >
            <option value="ALL">Any time</option>
            <option value="LAST_24H">Last 24 hours</option>
            <option value="LAST_7D">Last 7 days</option>
          </select>
        </div>
      </SurfaceCard>

      {/* Error State */}
      {error && (
        <SurfaceCard elevation="raised" padding="lg">
          <div className="flex items-start gap-3">
            <AlertCircle
              className="h-5 w-5 text-warning shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <div>
              <h2 className="text-[16px] font-semibold text-foreground">
                Operations backend unavailable
              </h2>
              <p className="mt-1 text-[13px] text-text-secondary">
                {error.message}
              </p>
            </div>
          </div>
        </SurfaceCard>
      )}

      {/* Loading State */}
      {!error && loading && (
        <SurfaceCard elevation="raised" padding="lg">
          <p className="text-[13px] text-text-secondary">
            Loading officer incident queue...
          </p>
        </SurfaceCard>
      )}

      {/* Empty State */}
      {!error && !loading && filteredIncidents.length === 0 && (
        <SurfaceCard elevation="raised" padding="lg" className="text-center">
          <p className="text-[15px] font-semibold text-foreground">
            {incidents.length === 0
              ? "No incidents recorded yet"
              : "No incidents match the selected filters"}
          </p>
          <p className="mt-1 text-[13px] text-text-secondary">
            {incidents.length === 0
              ? "New citizen sighting reports or officer logs will appear here."
              : "Try broadening your search terms or clearing active filters."}
          </p>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearAllFilters}
              className="gs-btn-secondary mt-4 inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-[13px] font-medium"
            >
              <FilterX className="h-4 w-4" aria-hidden="true" />
              <span>Clear filters</span>
            </button>
          )}
        </SurfaceCard>
      )}

      {/* Incident Table (Desktop) + Card Alternative (Mobile) */}
      {!error && !loading && filteredIncidents.length > 0 && (
        <>
          <SurfaceCard
            elevation="raised"
            padding="sm"
            className="hidden lg:block overflow-hidden min-w-0"
          >
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-[13px]">
                <thead>
                  <tr className="border-b border-border text-[12px] font-medium text-text-secondary">
                    <th scope="col" className="px-4 py-3">
                      Incident
                    </th>
                    <th scope="col" className="px-3 py-3">
                      Location
                    </th>
                    <th scope="col" className="px-3 py-3">
                      Reported
                    </th>
                    <th scope="col" className="px-3 py-3">
                      Priority
                    </th>
                    <th scope="col" className="px-3 py-3">
                      Verification
                    </th>
                    <th scope="col" className="px-3 py-3">
                      Status
                    </th>
                    <th scope="col" className="px-3 py-3 text-center">
                      Reports
                    </th>
                    <th scope="col" className="px-3 py-3">
                      Responder
                    </th>
                    <th scope="col" className="px-4 py-3 text-right">
                      Action
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-subtle">
                  {pagedIncidents.map((inc) => (
                    <tr
                      key={inc.id}
                      className="hover:bg-surface-secondary/60 transition-colors"
                    >
                      <td className="px-4 py-3 align-top">
                        <div className="font-mono text-[12px] font-semibold text-foreground">
                          {inc.code}
                        </div>
                        <div className="mt-0.5 font-medium text-foreground max-w-[230px] leading-snug">
                          {inc.title}
                        </div>
                        <div className="mt-0.5 text-[11px] text-text-muted">
                          {INCIDENT_SOURCE_LABELS[inc.sourceType]}
                        </div>
                      </td>
                      <td className="px-3 py-3 align-top text-text-secondary">
                        <div className="font-medium text-foreground">
                          {inc.generalLocation}
                        </div>
                        <div className="mt-0.5 text-[11px] text-text-muted">
                          {inc.districtOrArea}
                        </div>
                      </td>
                      <td className="px-3 py-3 align-top font-mono text-[11px] text-text-secondary gs-tabular whitespace-nowrap">
                        {formatShortTimestamp(inc.reportedAtIso)}
                      </td>
                      <td className="px-3 py-3 align-top whitespace-nowrap">
                        <PriorityBadge priority={inc.priority} />
                      </td>
                      <td className="px-3 py-3 align-top whitespace-nowrap">
                        <OfficerVerificationBadge
                          status={inc.verificationStatus}
                          compact
                        />
                      </td>
                      <td className="px-3 py-3 align-top whitespace-nowrap">
                        <OperationalStatusBadge
                          status={inc.operationalStatus}
                          compact
                        />
                      </td>
                      <td className="px-3 py-3 align-top text-center font-mono text-[12px] text-foreground gs-tabular">
                        {inc.associatedReportIds.length}
                      </td>
                      <td className="px-3 py-3 align-top text-[12px]">
                        {inc.activeAssignment ? (
                          <span className="font-mono font-medium text-primary">
                            {inc.activeAssignment.unitCode}
                          </span>
                        ) : (
                          <span className="text-text-muted">Unassigned</span>
                        )}
                      </td>
                      <td className="px-4 py-3 align-top text-right whitespace-nowrap">
                        <Link
                          href={`/officer/incidents/${inc.id}`}
                          className="gs-btn-secondary inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[12px] font-medium text-primary"
                        >
                          <span>View details</span>
                          <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </SurfaceCard>

          {/* Mobile & Tablet Responsive Card View */}
          <div className="space-y-3 lg:hidden">
            {pagedIncidents.map((inc) => (
              <SurfaceCard
                key={inc.id}
                elevation="raised"
                padding="md"
                className="space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="font-mono text-[12px] font-semibold text-foreground">
                      {inc.code}
                    </span>
                    <h2 className="mt-0.5 text-[15px] font-semibold text-foreground leading-snug">
                      {inc.title}
                    </h2>
                  </div>
                  <PriorityBadge priority={inc.priority} />
                </div>

                <div className="text-[12px] text-text-secondary space-y-1">
                  <p>
                    {inc.generalLocation} · {inc.districtOrArea}
                  </p>
                  <p className="font-mono text-[11px] text-text-muted gs-tabular">
                    Reported {formatShortTimestamp(inc.reportedAtIso)} ·{" "}
                    {inc.associatedReportIds.length} report(s)
                    {inc.activeAssignment
                      ? ` · Unit ${inc.activeAssignment.unitCode}`
                      : " · Unassigned"}
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-border-subtle">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <OfficerVerificationBadge
                      status={inc.verificationStatus}
                      compact
                    />
                    <OperationalStatusBadge
                      status={inc.operationalStatus}
                      compact
                    />
                  </div>
                  <Link
                    href={`/officer/incidents/${inc.id}`}
                    className="gs-btn-secondary inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-[12px] font-medium text-primary"
                  >
                    <span>View details</span>
                    <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </div>
              </SurfaceCard>
            ))}
          </div>

          {/* Pagination Footer */}
          <div className="flex flex-wrap items-center justify-between gap-3 text-[12px] text-text-secondary">
            <span>
              Showing {(safePage - 1) * PAGE_SIZE + 1}–
              {Math.min(safePage * PAGE_SIZE, filteredIncidents.length)} of{" "}
              {filteredIncidents.length} incidents
            </span>

            {totalPages > 1 && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  aria-label="Previous page"
                  className="gs-btn-secondary flex h-8 w-8 items-center justify-center rounded-lg disabled:opacity-45"
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                </button>
                <span className="font-mono px-2 gs-tabular">
                  Page {safePage} of {totalPages}
                </span>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() =>
                    setCurrentPage((p) => Math.min(totalPages, p + 1))
                  }
                  aria-label="Next page"
                  className="gs-btn-secondary flex h-8 w-8 items-center justify-center rounded-lg disabled:opacity-45"
                >
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            )}
          </div>
        </>
      )}

      <LogIncidentModal
        open={logModalOpen}
        isDemo={isDemoData}
        onClose={() => setLogModalOpen(false)}
        onCreateIncident={async (draft) => {
          const res = await createOfficerIncident(draft);
          if (!res.ok) {
            return { ok: false, errorMessage: res.error.message };
          }
          return { ok: true, incident: res.data };
        }}
      />
    </div>
  );
}
