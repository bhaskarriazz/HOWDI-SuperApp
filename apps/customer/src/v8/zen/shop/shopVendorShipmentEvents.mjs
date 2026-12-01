const isRecord = value => value !== null && typeof value === "object" && !Array.isArray(value);

/** Parse the authenticated vendor GET /api/vendor/shipments/:id/events DTO. */
export function parseVendorShipmentEvents(response) {
  if (response?.status !== "success" || !Array.isArray(response.events)) {
    throw new Error("The server returned an incomplete shipment event response.");
  }
  return response.events.map((event, index) => {
    if (!isRecord(event) || typeof event.status !== "string" || !event.status.trim() ||
        typeof event.created_at !== "string" || !Number.isFinite(Date.parse(event.created_at)) ||
        (event.note != null && typeof event.note !== "string")) {
      throw new Error("The server returned an invalid shipment event. Refresh the order before continuing.");
    }
    const note = String(event.note || "").replace(/\s*\[provider_record:\d+\]/g, "").trim();
    return {
      id: typeof event.id === "string" && event.id ? event.id : `event-${index}`,
      status: event.status.trim(),
      note,
      createdAt: event.created_at,
    };
  });
}
