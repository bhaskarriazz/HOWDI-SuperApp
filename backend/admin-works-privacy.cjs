"use strict";

function legacyBookingListSql(whereSql = "") {
  return `SELECT wo.work_code,wo.title,wo.service_name,wo.city,wo.schedule_date,wo.schedule_time,wo.status AS work_status,
                 wo.created_at,wo.updated_at,j.stage AS journey_stage,j.pin_verified,j.accepted_at,j.journey_started_at,
                 j.arrived_at,j.work_started_at,j.completed_at,j.customer_confirmed_at,cc.status AS completion_status,
                 (SELECT COUNT(*)::int FROM works_cases c WHERE c.work_order_id=wo.id AND c.status NOT IN ('resolved','closed')) AS open_case_count
            FROM works_work_orders wo LEFT JOIN works_job_journeys j ON j.work_order_id=wo.id
            LEFT JOIN works_completion_confirmations cc ON cc.work_order_id=wo.id
            ${whereSql} ORDER BY wo.updated_at DESC,wo.id DESC LIMIT 300`;
}

const legacyJourneySql = `SELECT wo.work_code,j.stage,j.pin_verified,j.accepted_at,j.journey_started_at,j.arrived_at,j.work_started_at,j.completed_at,
                                 j.customer_confirmed_at,j.checked_out_at,j.closed_at,j.eta_minutes,j.updated_at
                            FROM works_job_journeys j JOIN works_work_orders wo ON wo.id=j.work_order_id
                           WHERE j.work_order_id=$1 LIMIT 1`;
const legacyLifecycleSql = `SELECT (SELECT COUNT(*)::int FROM works_payments WHERE work_order_id=$1) AS payment_event_count,
                                   EXISTS(SELECT 1 FROM works_reviews WHERE work_order_id=$1) AS has_review,
                                   EXISTS(SELECT 1 FROM works_completion_confirmations WHERE work_order_id=$1) AS has_completion,
                                   (SELECT COUNT(*)::int FROM works_cases WHERE work_order_id=$1) AS case_count`;

// Allowlist projections for the retired legacy Works booking endpoints. Admin Batch B's
// /api/admin/batch-b/work/jobs remains the current list contract; these serializers keep
// old callers from receiving customer contact, internal ids, location detail, or money.
function legacyWorksBooking(row = {}) {
  return {
    workCode: row.work_code || "",
    title: row.title || "",
    serviceName: row.service_name || "",
    city: row.city || "",
    scheduleDate: row.schedule_date ? String(row.schedule_date).slice(0, 10) : "",
    scheduleTime: row.schedule_time ? String(row.schedule_time).slice(0, 5) : "",
    status: row.journey_stage || row.work_status || "open",
    workStatus: row.work_status || "open",
    pinVerified: row.pin_verified === true,
    timestamps: {
      acceptedAt: row.accepted_at || null,
      enRouteAt: row.journey_started_at || null,
      arrivedAt: row.arrived_at || null,
      workStartedAt: row.work_started_at || null,
      completedAt: row.completed_at || null,
      customerConfirmedAt: row.customer_confirmed_at || null,
    },
    completion: { status: row.completion_status || "" },
    openCaseCount: Number(row.open_case_count || 0),
    createdAt: row.created_at || null,
    updatedAt: row.updated_at || null,
  };
}

function legacyWorksJourney(row) {
  if (!row) return null;
  return {
    workCode: row.work_code || "",
    stage: row.stage || "accepted",
    pinVerified: row.pin_verified === true,
    acceptedAt: row.accepted_at || null,
    journeyStartedAt: row.journey_started_at || null,
    arrivedAt: row.arrived_at || null,
    workStartedAt: row.work_started_at || null,
    completedAt: row.completed_at || null,
    customerConfirmedAt: row.customer_confirmed_at || null,
    checkedOutAt: row.checked_out_at || null,
    closedAt: row.closed_at || null,
    etaMinutes: row.eta_minutes == null ? null : Number(row.eta_minutes),
    updatedAt: row.updated_at || null,
  };
}

function legacyWorksLifecycle(value = {}) {
  return {
    paymentEventCount: Number(value.payment_event_count || 0),
    hasReview: value.has_review === true,
    hasCompletion: value.has_completion === true,
    caseCount: Number(value.case_count || 0),
  };
}

module.exports = { legacyBookingListSql, legacyJourneySql, legacyLifecycleSql, legacyWorksBooking, legacyWorksJourney, legacyWorksLifecycle };
