import { queryOptions, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { invalidatePlanning } from "@/hooks/use-plans";
import { fetchJson } from "@/lib/api";
import type { ApplyResult, ProposalView } from "@/lib/queries/proposals";

export const PROPOSALS_KEY = ["proposals"];

// One proposal; `initial` is the copy the page already has.
export const proposalQuery = (id: number, initial?: ProposalView) =>
  queryOptions({
    queryKey: [...PROPOSALS_KEY, id],
    queryFn: () => fetchJson<ProposalView>(`/api/proposals/${id}`),
    initialData: initial,
  });

export function useProposal(id: number, initial?: ProposalView) {
  return useQuery(proposalQuery(id, initial));
}

export const planProposalsQuery = (planId: number) =>
  queryOptions({
    queryKey: [...PROPOSALS_KEY, "plan", planId],
    queryFn: () => fetchJson<ProposalView[]>(`/api/plans/${planId}/proposals`),
  });

export function usePlanProposals(planId: number) {
  return useQuery(planProposalsQuery(planId));
}

function useProposalStatus<R>(id: number, status: "applied" | "dismissed") {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => fetchJson<R>(`/api/proposals/${id}`, { method: "PATCH", body: JSON.stringify({ status }) }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: PROPOSALS_KEY });
      invalidatePlanning(queryClient);
    },
  });
}

export function useApplyProposal(id: number) {
  return useProposalStatus<ApplyResult>(id, "applied");
}

export function useDismissProposal(id: number) {
  return useProposalStatus<unknown>(id, "dismissed");
}
