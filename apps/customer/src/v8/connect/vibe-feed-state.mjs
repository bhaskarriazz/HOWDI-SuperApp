// C05 keeps a failed first feed load distinct from a successful empty response.
export function vibeFeedViewState({ loading = false, error = "", hasItems = false } = {}) {
  if (loading) return "loading";
  if (hasItems) return "content";
  if (error) return "error";
  return "empty";
}
