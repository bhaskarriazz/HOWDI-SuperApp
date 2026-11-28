const steps = (rows) => Object.freeze(rows.map(([actor, event, state, note]) => Object.freeze({ actor, event, state, note })));

export const JOURNEYS = Object.freeze([
  { id: "shop-cod", title: "Shop order → delivery · simulated COD", family: "Shop", money: "NON-FINANCIAL DEMO — no COD is collected, no amount or ledger is created.", route: "Shop consumer → seller → delivery partner", grade: "Local-only synthetic state machine", steps: steps([
    ["Customer", "Browse / add to cart", "DRAFT", "Local demonstration only; no cart or order is saved."], ["Customer", "Checkout preview", "PREVIEW", "Checkout remains read-only and `MONEY_DISABLED=true`."], ["Merchant", "Receive demo request", "RECEIVED", "No seller API is called."], ["Merchant", "Accept demo request", "ACCEPTED", "A local timeline event only; no order reservation."], ["Merchant", "Pack / hand to delivery", "PROCESSING", "No inventory or courier state changes."], ["Delivery partner", "Pickup / deliver", "DELIVERED", "No location, dispatch or delivery service is activated."], ["Customer", "Confirm receipt", "CONFIRMED", "Local-only confirmation; simulated COD record only, no money collected."],
  ]) },
  { id: "work-task", title: "Work request → completion", family: "Work", money: "No quote amount, cash settlement or worker earnings are generated.", route: "Customer → worker/service professional", grade: "Local-only synthetic state machine", steps: steps([
    ["Customer", "Describe a service task", "REQUESTED", "Synthetic request stays in component state."], ["Worker", "Receive request", "RECEIVED", "No notification or job dispatch is sent."], ["Worker", "Accept task", "ACCEPTED", "No worker availability is changed."], ["Worker", "Start and complete task", "COMPLETED", "No job record is written."], ["Customer", "Verify completion", "VERIFIED", "No review or settlement is submitted."], ["Both", "Cash settlement demonstration", "DEMO ONLY", "No real cash, payout, fee or ledger entry."],
  ]) },
  { id: "move-trip", title: "Move request → trip lifecycle", family: "Move", money: "No real vehicle availability, booking or fare is simulated.", route: "Customer → driver/partner", grade: "Local-only synthetic state machine", steps: steps([
    ["Customer", "Create ride request preview", "REQUESTED", "No booking API or location is used."], ["Driver", "Receive demo request", "RECEIVED", "No driver is notified."], ["Driver", "Accept preview", "ACCEPTED", "No vehicle is dispatched."], ["Driver", "Pickup confirmation", "PICKED UP", "No GPS, route or emergency response is activated."], ["Driver", "Complete preview trip", "COMPLETED", "No trip record or fare is written."], ["Customer", "Confirm demonstration", "CONFIRMED", "Local-only state; real availability remains blocked."],
  ]) },
  { id: "learn-class", title: "Learn request → teaching activities", family: "Learn", money: "No course purchase or paid enrollment.", route: "Learner → teacher / school", grade: "Local-only synthetic state machine", steps: steps([
    ["Learner", "Request or enroll preview", "REQUESTED", "No enrollment is created."], ["Teacher", "Schedule class preview", "SCHEDULED", "No calendar invitation is sent."], ["Teacher", "Record attendance demo", "ATTENDANCE PREVIEW", "No school attendance record is written."], ["Teacher", "Assign practice", "ASSIGNED", "No live class or paid course."], ["Learner", "Submit practice preview", "SUBMITTED", "No file or homework is uploaded."], ["Teacher", "Score / publish result preview", "REVIEW ONLY", "No grade is saved or published."],
  ]) },
  { id: "creator", title: "Creator post → moderation → collaboration", family: "Connect", money: "No memberships, tips, Boost, or brand payments.", route: "Creator → moderation → audience / brand", grade: "Local-only synthetic state machine", steps: steps([
    ["Creator", "Prepare post preview", "DRAFT", "No media upload or publication."], ["Creator", "Publish demo event", "PUBLISHED IN DEMO", "No Connect post is created."], ["Moderator", "Review / moderation checkpoint", "REVIEWED IN DEMO", "No moderation decision is sent."], ["Audience", "Engagement preview", "SYNTHETIC", "No likes, replies, views or follower count is fabricated."], ["Creator", "Insights preview", "NOT LIVE", "No creator insights request."], ["Brand", "Collaboration inquiry preview", "UNAVAILABLE", "No contract, payment or offer is created."],
  ]) },
  { id: "organization", title: "Organization application → membership", family: "Organization", money: "No subscription, invoice or collection.", route: "Applicant → reviewer → organization member", grade: "Local-only synthetic state machine", steps: steps([
    ["Applicant", "Submit organization application preview", "SUBMITTED", "No application is sent."], ["Reviewer", "Review checkpoint", "UNDER REVIEW", "No reviewer action occurs."], ["Reviewer", "Approval preview", "APPROVED ≠ ENTITLEMENT", "Approval alone does not grant access."], ["Organization", "Membership invitation preview", "INVITED", "No invitation is sent."], ["Member", "Accept membership preview", "MEMBERSHIP PENDING", "Real membership must come from backend."], ["Member", "Open permitted workspace action", "BLOCKED UNTIL SERVER GRANT", "The production screen still checks membership and capability."], ["System", "Audit event preview", "NOT WRITTEN", "No audit record is created."],
  ]) },
  { id: "hospitality", title: "Hospitality availability → reservation", family: "Shop business", money: "No reservation, charge, invoice or settlement.", route: "Guest → host / property operator", grade: "Local-only synthetic state machine", steps: steps([
    ["Host", "Availability preview", "PREVIEW", "No rooms, tables or dates are advertised."], ["Guest", "Reservation request preview", "REQUESTED", "No booking is made."], ["Host", "Accept / reject preview", "REVIEW", "No operator action is sent."], ["Guest", "Check-in / check-out preview", "DEMO ONLY", "No reservation state is changed."], ["Host", "Completion confirmation", "CONFIRMED IN DEMO", "Local state only; backend availability is not acceptance."],
  ]) },
  { id: "showroom", title: "Showroom listing → enquiry / test drive", family: "Shop business", money: "No vehicle sale, deposit or test drive is booked.", route: "Customer → showroom", grade: "Local-only synthetic state machine", steps: steps([
    ["Showroom", "Listing preview", "PREVIEW", "No real vehicle inventory."], ["Customer", "Enquiry preview", "REQUESTED", "No lead is sent."], ["Showroom", "Follow-up preview", "RECEIVED", "No CRM update."], ["Customer", "Test-drive request preview", "NOT BOOKED", "Scheduling is not connected."], ["Showroom", "Purchase decision preview", "BLOCKED", "No vehicle purchase or payment."],
  ]) },
]);

export function advanceJourney(journey, currentIndex) {
  return Math.min(journey.steps.length - 1, Math.max(0, Number(currentIndex) + 1));
}

export function journeyStatus(journey, index) {
  const i = Math.max(0, Math.min(journey.steps.length - 1, Number(index) || 0));
  return journey.steps[i].state;
}
