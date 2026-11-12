# HOWDI Move — Backend API & Schema Contract for Codex Main (P0)

**Document Reference:** `HOWDI-MOVE-BACKEND-CONTRACT-20261112`  
**To:** Codex Main (Backend Owner)  
**From:** Gemini Antigravity (Move Module Owner)  
**Priority:** P0 — Scope Restoration Alignment  
**Frontend Commit Baseline:** `ec255e8` + Move Complete Scope Restoration

---

## 1. Overview & Architectural Boundaries

In response to the Founder P0 Directive rejecting a simple Ride preview as complete Move implementation, the HOWDI Move module has been restored across 10 functional domains.

### Strict Pillar Invariants:
1. **Move owns all transportation & mobility:**
   - Passenger Rides (Auto, Cab, Bike, Women Special)
   - Metro mobility & multimodal connections
   - Courier & Parcel deliveries (up to 10 kg)
   - Intra-city Goods & Freight (Tata Ace, Pickup van, Canter)
   - Farmer/Kisan crop & produce transport (village/field to Mandi or storage)
   - Agricultural machinery flatbed transport (tractor, harvester, implements)
   - Regulated medical patient transfer (with mandatory 108 emergency fallback)
   - Cross-category scheduled transport (30 min to 7 days advance)
   - Unified active service tracking
2. **Work owns machinery & labour hiring:**
   - Hiring a tractor to plough, hiring a harvester, or booking field worker teams belongs exclusively to **Work** (`K03` Tractor/Labour, `AG01`–`AG07`).
   - Move carries machines; Work hires machines and labour.
3. **Emergency Medical Safety Rule:**
   - Strict adherence to `backend/org/org-domains.cjs` emergency specification:
     *"When HOWDI cannot fulfil an emergency request, the product shows the public emergency number (108) and never implies guaranteed availability."*
   - Emergency dispatch is strictly gated and never mocked as operational; all critical scenarios route to **108**.
4. **Financial Safety Invariant:**
   - `MONEY_DISABLED = true` preserved. Payment methods remain `hpay_test` sandbox or `cash` collection test.
   - Database migration `0036` remains on HOLD.

---

## 2. API Contract Extensions (Immediate / Phase 1)

The following extensions to existing `backend/rides-v8.cjs` endpoints provide unified support across transport categories:

### 2.1 `GET /api/v8/rides/config`
**Response Payload:**
```json
{
  "zone": "Bengaluru preview",
  "classes": [
    "Auto",
    "Cab",
    "Bike",
    "Women Special",
    "Mini Truck",
    "Pickup Van",
    "Canter",
    "Crop Transport",
    "Machinery Carrier",
    "Patient Transfer"
  ],
  "preview": true,
  "production_gate": "CLOSED",
  "modes": [
    { "name": "Auto", "enabled": false, "reason": "Preview pilot — live booking disabled on this host" },
    { "name": "Cab", "enabled": false, "reason": "Preview pilot — live booking disabled on this host" },
    { "name": "Bike", "enabled": false, "reason": "Bike operating and safety gates closed." },
    { "name": "Women Special", "enabled": false, "reason": "Eligibility, privacy and operating gates closed. No fallback." },
    { "name": "Mini Truck", "enabled": false, "reason": "Goods freight pilot — preview only." },
    { "name": "Pickup Van", "enabled": false, "reason": "Goods freight pilot — preview only." },
    { "name": "Canter", "enabled": false, "reason": "Heavy freight pilot — preview only." },
    { "name": "Crop Transport", "enabled": false, "reason": "Farm produce transit pilot — preview only." },
    { "name": "Machinery Carrier", "enabled": false, "reason": "Machinery transport carrier pilot — preview only." },
    { "name": "Patient Transfer", "enabled": false, "reason": "Medical transit pilot — call 108 for acute emergencies." }
  ]
}
```

### 2.2 `POST /api/v8/rides/quote`
**Request Payload:**
```json
{
  "mode": "instant" | "scheduled",
  "scheduled_at": "2026-11-13T09:00:00.000Z",
  "zone": "Bengaluru",
  "pickup": "MG Road Metro Station",
  "destination": "Whitefield ITPL",
  "vehicle_class": "Auto" | "Cab" | "Bike" | "Mini Truck" | "Pickup Van" | "Canter" | "Crop Transport" | "Machinery Carrier" | "Patient Transfer",
  "accessibility": "none" | "wheelchair" | "stretcher",
  "payment": "hpay_test" | "cash"
}
```
**Validation:**
- If `mode === "scheduled"`, `scheduled_at` must be between `now + 25 minutes` and `now + 7 days`.
- Return quote code with `expires_at` timestamp.

### 2.3 `POST /api/v8/rides/bookings`
**Request Payload:**
```json
{
  "quote_code": "QTE-20261112-998124",
  "request_key": "uuid-v4",
  "scheduled_at": "2026-11-13T09:00:00.000Z"
}
```

---

## 3. Dedicated Transport Endpoints (Phase 2 Specifications)

### 3.1 Metro Transit Endpoints
- `GET /api/v8/move/metro/stations`: Returns nearby stations with line associations, interchange status, and coordinates.
- `GET /api/v8/move/metro/routes`: Returns lines, headway, frequency, and operating hours.

### 3.2 Courier & Send Items Endpoints
- `POST /api/v8/deliveries/quote`: Computes bike courier fixed fare (base ₹65 + distance).
- `POST /api/v8/deliveries/bookings`: Creates delivery record with `package_kind` (`docs` | `food` | `parcel`), `receiver_name`, `receiver_phone`, and returns `pickup_pin` and `delivery_pin`.

### 3.3 Goods & Freight Endpoints
- `POST /api/v8/transport/goods/quote`: Takes `vehicle_type` (`mini` | `pickup` | `canter`), `helper_count` (0, 1, 2), `has_lift`, and computes fixed fare.
- `POST /api/v8/transport/goods/bookings`: Creates freight booking.

### 3.4 Kisan Crop Transport Endpoints
- `POST /api/v8/transport/crops/quote`: Takes `crop` (e.g. Paddy, Cotton), `quantity`, `unit` (`quintal` | `bags` | `tonnes`), `from_village`, `to_mandi`, and computes transport estimate.
- `POST /api/v8/transport/crops/bookings`: Records farm produce transit request.

### 3.5 Agricultural Machinery Carrier Endpoints
- `POST /api/v8/transport/machinery/quote`: Takes `machine_kind` (Tractor, Harvester, Implement), `weight_kg`, `loading_method` (`owner` | `driver` | `ramp`), route.
- `POST /api/v8/transport/machinery/bookings`: Records heavy machinery transport request.

### 3.6 Medical Patient Transfer Endpoints
- `GET /api/v8/org/:tenant/emergency/eligibility`: Checks whether tenant organisation has verified ambulance provider licence (`ambulance_permit`, `vehicle_fitness`) and verified drivers (`emergency_driver`).
- `POST /api/v8/transport/medical/transfer`: Accepts scheduled non-emergency transfer request with `medically_stable: true` assertion. Returns 108 fallback text if unfulfilled.

---

## 4. Suggested Database Schema Updates

### Table: `howdi_rides`
```sql
ALTER TABLE howdi_rides
  ADD COLUMN IF NOT EXISTS scheduled_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS service_category VARCHAR(32) NOT NULL DEFAULT 'ride';

CREATE INDEX IF NOT EXISTS idx_howdi_rides_scheduled
  ON howdi_rides (scheduled_at)
  WHERE scheduled_at IS NOT NULL;
```

### Table: `howdi_deliveries`
```sql
CREATE TABLE IF NOT EXISTS howdi_deliveries (
  id BIGSERIAL PRIMARY KEY,
  code VARCHAR(32) NOT NULL UNIQUE,
  sender_user_id VARCHAR(64) NOT NULL,
  receiver_name VARCHAR(120),
  receiver_phone_hash VARCHAR(64),
  package_kind VARCHAR(32) NOT NULL, -- 'docs', 'food', 'parcel'
  pickup_address TEXT NOT NULL,
  drop_address TEXT NOT NULL,
  pickup_pin VARCHAR(6) NOT NULL,
  delivery_pin VARCHAR(6) NOT NULL,
  state VARCHAR(32) NOT NULL DEFAULT 'requested',
  scheduled_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
```
