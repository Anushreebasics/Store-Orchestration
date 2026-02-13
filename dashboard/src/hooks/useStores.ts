import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../services/api";
import type { Store } from "../services/api";

export function useStores() {
  const queryClient = useQueryClient();

  const storesQuery = useQuery({
    queryKey: ["stores"],
    queryFn: api.getStores,
    refetchInterval: 5000,
  });

  const createStore = useMutation({
    mutationFn: ({ name, engine }: { name: string; engine: Store["engine"] }) =>
      api.createStore(name, engine),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["stores"] }),
  });

  const deleteStore = useMutation({
    mutationFn: (id: string) => api.deleteStore(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["stores"] }),
  });

  return {
    storesQuery,
    createStore,
    deleteStore,
  };
}
