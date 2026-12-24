/**
 * Cost planner reads and the estimate call (E07, Docs/api/API.md 5.24).
 * Destinations and options are public and cacheable (60 s, ETag). An estimate is calculated by
 * the server and stores nothing; it is limited to 30 a minute per network, so the page calculates only
 * when the traveller asks.
 */

import type { CompareResult, Estimate, EstimateRequest, PlannerDestination, PlannerOptions } from '../types/planner';
import { ApiError, apiRequest, httpFailureMessage } from './client';

export async function listPlannerDestinations(signal?: AbortSignal): Promise<PlannerDestination[]> {
  const result = await apiRequest<{ items: PlannerDestination[] }>('/api/v1/planner/destinations', { signal, cache: 'no-cache' });
  return result.items;
}

export function getPlannerOptions(destinationId: string, signal?: AbortSignal): Promise<PlannerOptions> {
  return apiRequest<PlannerOptions>(`/api/v1/planner/destinations/${encodeURIComponent(destinationId)}/options`, {
    signal,
    // Prices change through staff maintenance; check with the server (a cheap 304 when unchanged).
    cache: 'no-cache',
  });
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;
const isRange = (value: unknown) => isObject(value) && ['low', 'expected', 'high'].every((k) => value[k] !== undefined && value[k] !== null);

/**
 * #259: the minimum the result screen reads. A response without it (a backend regression or a proxy
 * answering 200 with something else) is reported as a server error instead of crashing the page.
 */
export function isEstimate(value: unknown): value is Estimate {
  if (!isObject(value)) return false;
  const { destination, trip, lines, display_total, display_per_person, confidence } = value;
  return (
    isObject(destination) && typeof destination.id === 'string' &&
    isObject(trip) && typeof trip.days === 'number' &&
    Array.isArray(lines) && lines.every(isObject) &&
    isRange(display_total) && isRange(display_per_person) &&
    isObject(confidence) && typeof confidence.label === 'string' &&
    Array.isArray(value.assumptions) && Array.isArray(value.warnings) && Array.isArray(value.no_data)
  );
}

function badResponse(): ApiError {
  return new ApiError(502, 'INVALID_RESPONSE', httpFailureMessage(500, document.documentElement.lang === 'en' ? 'en' : 'bn'));
}

export async function createEstimate(body: EstimateRequest, signal?: AbortSignal): Promise<Estimate> {
  let result: unknown;
  try {
    result = await apiRequest<unknown>('/api/v1/planner/estimates', { method: 'POST', body, signal, timeoutMs: 30_000 });
  } catch (error) {
    if (error instanceof SyntaxError) throw badResponse(); // 200 with a body that is not JSON
    throw error;
  }
  if (!isEstimate(result)) throw badResponse();
  return result;
}

/** #253: the same trip at the other tiers and with each other option. One request, asked for by the traveller. */
export async function compareEstimate(body: EstimateRequest, signal?: AbortSignal): Promise<CompareResult> {
  const result = await apiRequest<CompareResult>('/api/v1/planner/estimates/compare', { method: 'POST', body, signal, timeoutMs: 30_000 });
  if (!result || !Array.isArray(result.alternatives)) throw badResponse();
  return result;
}
