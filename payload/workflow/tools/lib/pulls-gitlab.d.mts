import type { PullReview } from './protect.mjs';
export interface MergeRequest {
  iid: number; web_url: string; title: string; state: string; draft?: boolean; sha: string; updated_at?: string; detailed_merge_status?: string; author?: { username: string };
  head_pipeline?: { sha: string; ref: string; status: string; created_at?: string; web_url?: string } | null;
}
export function approvalsIn(mr: MergeRequest, said: { approved_by?: { user?: { username?: string }; approved_at: string }[] }, versions: { head_commit_sha: string; created_at: string }[]): PullReview[];
export function decisionIn(mr: MergeRequest): string;
export function pipelineIn(mr: MergeRequest, versions?: { head_commit_sha: string; created_at: string }[]): NonNullable<MergeRequest['head_pipeline']> | null;
