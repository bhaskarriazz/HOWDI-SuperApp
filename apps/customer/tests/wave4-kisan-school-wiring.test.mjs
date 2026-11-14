import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ZEN_DIR = path.resolve(__dirname, "../src/v8/zen");

test("ZenKisan K01 and K03 pass profile location_text as area to Work and Move", () => {
  const kisanSrc = fs.readFileSync(path.join(ZEN_DIR, "roles/ZenKisan.jsx"), "utf8");

  // K01 quick action tiles pass area
  assert.ok(
    kisanSrc.includes('go("K03", { tab: t, area: area || profile?.location_text })'),
    "K01 must pass area to K03 when tapping quick action buttons"
  );

  // K03 reads profile and extracts area
  assert.ok(
    kisanSrc.includes("const { profile } = useKisanProfile(ctx);"),
    "K03 must read profile via useKisanProfile(ctx)"
  );
  assert.ok(
    kisanSrc.includes('const area = params?.area || profile?.location_text || "";'),
    "K03 must extract area with fallback to profile.location_text"
  );

  // K03 navWork passes area
  assert.ok(
    kisanSrc.includes('ctx.openZen("work", "W02", { svcName, q, area })'),
    "K03 navWork must pass area to W02 via openZen"
  );
  assert.ok(
    kisanSrc.includes('ctx.openArea("work", sub, { area })'),
    "K03 navWork must pass area to openArea"
  );

  // K03 navMove passes area
  assert.ok(
    kisanSrc.includes('ctx.openZen("move", screen, { from: area, area })'),
    "K03 navMove must pass from: area and area to Move screens via openZen"
  );
  assert.ok(
    kisanSrc.includes('ctx.openArea("move", sub, { area })'),
    "K03 navMove must pass area to openArea"
  );

  // K03 calls navWork for tractor and farm-labour
  assert.ok(
    kisanSrc.includes('navWork("tractor", "Tractor & machinery hire", "tractor")'),
    "K03 must route tractor hire via navWork with area"
  );
  assert.ok(
    kisanSrc.includes('navWork("farm-labour", "Farm labour", "farm labour")'),
    "K03 must route farm labour via navWork with area"
  );

  // K03 calls navMove for crops and machinery
  assert.ok(
    kisanSrc.includes('navMove("crops", "CROP01")'),
    "K03 must route crop transport via navMove with area"
  );
  assert.ok(
    kisanSrc.includes('navMove("machinery", "MACH01")'),
    "K03 must route machinery transport via navMove with area"
  );
});

test("ZenWorkBook W02 consumes params.area and preserves it across the booking flow", () => {
  const workSrc = fs.readFileSync(path.join(ZEN_DIR, "work/ZenWorkBook.jsx"), "utf8");

  // W02 initializes area from params.area
  assert.ok(
    workSrc.includes('const initialArea = params.area || params.location_text || params.location || "";'),
    "W02 must initialize initialArea from params.area or location aliases"
  );
  assert.ok(
    workSrc.includes("const [area, setArea] = useState(initialArea);"),
    "W02 must initialize area state with initialArea"
  );

  // W02 syncs area state if params.area updates
  assert.ok(
    workSrc.includes("setArea(loc);") && workSrc.includes("setDraft(loc);"),
    "W02 must synchronize area and draft states when location parameter is present"
  );

  // W02 passes area forward to W03
  assert.ok(
    workSrc.includes('go("W03", { svcName: params.svcName, q: params.svcName ? "" : summary.trim(), summary: summary.trim(), when: whenK, price, area });'),
    "W02 must pass area forward to W03 when proceeding to See workers"
  );

  // W02 dirty guard respects initialArea
  assert.ok(
    workSrc.includes('area !== (initialArea || params.area || "")'),
    "W02 useDirtyGuard must compare against initialArea to avoid false dirty warnings on prefills"
  );
});

test("SchoolScreens CA05 and AdmissionSheet implement non-money Record Application modal with tenant scoping", () => {
  const schoolSrc = fs.readFileSync(path.join(ZEN_DIR, "learn/SchoolScreens.jsx"), "utf8");

  // CA05 has Records only badge
  assert.ok(
    schoolSrc.includes('<SchoolGate id="CA05" title="Admissions" onBack={back} s={s} ctx={ctx} go={go} right={<ZPreview>Records only</ZPreview>}>'),
    "CA05 must display Records only badge to reflect MONEY_DISABLED=true"
  );

  // Admissions renders Record Application button
  assert.ok(
    schoolSrc.includes("Record Application"),
    "Admissions screen must render Record Application button"
  );

  // AdmissionSheet includes non-money record-keeping disclaimer
  assert.ok(
    schoolSrc.includes("MONEY_NOTE") && schoolSrc.includes("MONEY_DISABLED=true"),
    "AdmissionSheet must display MONEY_NOTE and MONEY_DISABLED=true disclaimer"
  );

  // Tenant scoping check
  assert.ok(
    schoolSrc.includes("!api?.space"),
    "AdmissionSheet must verify active school space tenant scoping before submission"
  );

  // Field validations
  assert.ok(
    schoolSrc.includes("name.length < 2"),
    "AdmissionSheet must validate child applicant name minimum length"
  );
  assert.ok(
    schoolSrc.includes("!cls"),
    "AdmissionSheet must validate class applied for is provided"
  );
  assert.ok(
    schoolSrc.includes("gName.length < 2"),
    "AdmissionSheet must validate guardian name minimum length"
  );
  assert.ok(
    schoolSrc.includes("phone.length < 10"),
    "AdmissionSheet must validate guardian contact 10-digit phone number"
  );

  // Wires to api.recordAdmission
  assert.ok(
    schoolSrc.includes("await api.recordAdmission({"),
    "AdmissionSheet must wire submission to api.recordAdmission"
  );
  assert.ok(
    schoolSrc.includes("applicant_name: name") &&
    schoolSrc.includes("class: cls") &&
    schoolSrc.includes("guardian_name: gName") &&
    schoolSrc.includes("guardian_contact: f.guardian_contact.trim()"),
    "AdmissionSheet must pass normalized fields to api.recordAdmission"
  );

  // Loading, error, and retry states
  assert.ok(
    schoolSrc.includes("Recording application…"),
    "AdmissionSheet must show busy loading indicator during submission"
  );
  assert.ok(
    schoolSrc.includes("Try again ↺"),
    "AdmissionSheet must provide a Try again retry trigger on error"
  );
});

test("Wave 4 safety invariants remain strictly locked", () => {
  const toolsSrc = fs.readFileSync(path.join(ZEN_DIR, "learn/SchoolTools.jsx"), "utf8");
  const workerSrc = fs.readFileSync(path.join(ZEN_DIR, "work/ZenWorkWorker.jsx"), "utf8");
  const ambSrc = fs.readFileSync(path.join(ZEN_DIR, "move/AmbulanceScreen.jsx"), "utf8");

  // SC04 Notices Composer remains unmounted
  assert.ok(
    toolsSrc.includes("The Notice Composer (SC04) remains unmounted per active founder visual HOLD"),
    "SC04 must remain unmounted under active visual HOLD"
  );

  // Worker portfolio upload remains disabled in read-only preview
  assert.ok(
    workerSrc.includes("Work portfolio") && workerSrc.includes("Coming soon"),
    "Worker portfolio section must remain in read-only / coming-soon preview"
  );
  assert.ok(
    !workerSrc.includes("/api/v8/studio/portfolio"),
    "Worker portfolio upload API must not be called"
  );

  // Ambulance direct dialer
  assert.ok(
    ambSrc.includes('href="tel:108"'),
    "Ambulance emergency dialer must maintain direct href='tel:108'"
  );
});
