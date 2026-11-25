export function publishingFields(mode, localTime, now = Date.now()) {
  if (mode === "PUBLISHED" || mode === "DRAFT") return { post_status: mode, scheduled_for: null };
  if (mode !== "SCHEDULED") throw new Error("Choose how to save this post.");
  const parts = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(localTime ?? "");
  if (!parts) throw new Error("Choose a date and time for the schedule.");
  const [year, month, day, hour, minute] = parts.slice(1).map(Number);
  const date = new Date(localTime);
  const actual = [date.getFullYear(), date.getMonth() + 1, date.getDate(), date.getHours(), date.getMinutes()];
  if ([year, month, day, hour, minute].some((part, index) => part !== actual[index])) {
    throw new Error("Choose a valid date and time in your device time zone.");
  }
  if (date.getTime() <= now) throw new Error("Choose a future date and time.");
  return { post_status: mode, scheduled_for: date.toISOString() };
}

// One operation per explicit submit. Keep this function on retry so the
// authenticated transport receives the original request body and operation key.
export function preparePublishingRequest(payload, mode, localTime, operationKey, now) {
  const fields = publishingFields(mode, localTime, now);
  if (!operationKey) throw new Error("A post operation key is required.");
  if (mode !== "PUBLISHED" && (payload.collaborator_username || payload.collaborator_user_id)) {
    throw new Error("Remove the collaborator before saving a draft or schedule. Invitations can be sent immediately.");
  }
  if (payload.post_type === "ARTICLE") throw new Error("Articles use their own publishing flow.");
  const body = JSON.stringify({ ...payload, ...fields, client_operation_id: operationKey });
  return async (api) => {
    const result = await api("/api/connect/posts", {
      method: "POST",
      headers: { "Idempotency-Key": operationKey },
      body,
    });
    if (result?.status !== "success" || result.operation_id !== operationKey
      || result.post?.post_status !== mode
      || (mode === "SCHEDULED" && Date.parse(result.post.scheduled_for) !== Date.parse(fields.scheduled_for))) {
      throw new Error("HOWDI could not confirm the requested post state. Check Post Manager before submitting again.");
    }
    return result.post;
  };
}

export async function updateManagedPost(api, post, action, content) {
  if (!post?.is_mine || !["DRAFT", "SCHEDULED"].includes(post.post_status)
    || !/^[1-9]\d*$/.test(String(post.id))) throw new Error("This post is unavailable for editing.");
  if (post.post_type === "ARTICLE") throw new Error("Edit articles in the article workspace.");
  const path = `/api/connect/posts/${post.id}`;
  if (action === "delete") {
    const result = await api(path, { method: "DELETE" });
    if (result?.status !== "success" || result.deleted !== true) throw new Error("HOWDI did not confirm deletion.");
    return result.post;
  }
  if (action !== "edit") throw new Error("Rescheduling is unavailable.");
  const result = await api(`${path}/edit`, { method: "PATCH", body: JSON.stringify({ content }) });
  if (result?.status !== "success" || result.post?.post_status !== post.post_status) {
    throw new Error("HOWDI did not confirm the edit. Refresh Post Manager.");
  }
  return result.post;
}
