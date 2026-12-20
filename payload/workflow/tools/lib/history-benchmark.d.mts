export interface BenchmarkScenarioResult {
  name: string;
  passed: boolean;
  reviewMs: number;
}

export interface HistoryBenchmarkResult {
  totalScenarios: number;
  missedDecisions: number;
  falseAlarms: number;
  benignRefactorFalseAlarms: number;
  reviewLatencyMs: number;
  scenarios: BenchmarkScenarioResult[];
}

export function runHistoryBenchmark(): HistoryBenchmarkResult;
