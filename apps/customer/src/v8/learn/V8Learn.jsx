// HOWDI V8 LEARN & EARN — Zen V2 Architecture
//
// 1. Learner: Course discovery (L01/L02/L07) → Course details (L04) → Join/Enroll (free or HPay) →
//    Interactive Lesson player (L03) with Grandma tips, step checklist, video demo, and practice task submission (L05) →
//    Verified Certificate (L08 with printable download) → Student Dashboard & Living Skill Passport (L06).
// 2. Teacher: Dedicated Teacher workspace (TCH004/TCH005/TCH007/TCH012) → Course builder & curriculum editor →
//    Learner work review (TCHWK1 / Batch 21) → Live batches schedule → Doubts inbox & mentorship.
// 3. Institute / School OS: Zen V2 School Console (CA04/CAD1) → Classes and Sections setup with Class & Subject
//    teacher assignment (EDU006 / PR #29) → Daily attendance roster (SC02/CA03) → Homework & assignments (EDU016) →
//    Exam results (SC03) → Notices (SC04) → Weekly Timetable builder (INS003).
// 4. Role Applications: Verified Teacher, Institute & Startup applications with full review audit trail.
//
// Privacy compliance: Never exposes internal user IDs, master IDs, or database keys. Only @public_username and public refs (CRS/LSN/RAP).
import React, { useCallback, useEffect, useRef, useState } from "react";
import { V8Icon } from "../V8Shell";
import { useV8Ui } from "../V8System";
import { useApi, SignInCard } from "../connect/common";
import { createLearnClient } from "./learnApi";
import { settleIfCurrent } from "../connect/connect-request-gate.mjs";
import { LearnDiscovery } from "./LearnDiscovery";
import { CourseDetail } from "./CourseDetail";
import { LessonPlayer } from "./LessonPlayer";
import { StudentDashboard, CertificateView } from "./StudentDashboard";
import { TeacherWorkspace, TeacherCourseDetail } from "./TeacherWorkspace";
import { SchoolPortal } from "./SchoolPortal";
import { RoleApply } from "./RoleApply";
import { LessonDownload } from "./LessonDownload";
import { CourseComplete } from "./CourseComplete";
import { LiveClassRoom } from "./LiveClassRoom";
import "../works/works.css";
import "../shop/shop.css";
import "./learn.css";

// The legacy mount supplies user props, not the host's authoritative sessionScope.
// A render-observed account/logout transition gets a fresh instance and cannot retain
// the previous account's forms/data. No credentials are captured or duplicated here.
export default function V8Learn(props) {
  // The host's opaque session boundary, never an internal account/database ID, owns private state.
  const owner = props.sessionScope?.boundary || null;
  const live = useRef({ owner, epoch: 0 });
  if (live.current.owner !== owner) live.current = { owner, epoch: live.current.epoch + 1 };
  return <LearnSession key={live.current.epoch} {...props} origin={live.current} liveOrigin={live} />;
}

function LearnSession({
  apiBase,
  getAuthHeaders,
  user,
  path = "",
  onNavigate,
  onRequireLogin,
  catalogQuery = "",
  origin,
  liveOrigin,
  sessionScope,
}) {
  const rawApi = useApi(apiBase, getAuthHeaders);
  const mounted = useRef(true), route = useRef(path), pending = useRef(new Set());
  const scopeRef = useRef(sessionScope);
  scopeRef.current = sessionScope;
  route.current = path;
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; for (const c of pending.current) c.abort(); pending.current.clear(); };
  }, [path]);
  const scopedApi = useCallback((method, endpoint, body, options = {}) => {
    const requestRoute = route.current;
    const requestScope = scopeRef.current;
    const boundary = requestScope?.boundary ?? null;
    const publicRequest = method === "GET" && (/^\/api\/v8\/learn\/courses(?:\?.*)?$/.test(endpoint) || /^\/api\/v8\/learn\/courses\/[^/?]+$/.test(endpoint) || /^\/api\/v8\/learn\/certificates\/[^/?]+$/.test(endpoint));
    const scopeCurrent = () => {
      const liveScope = scopeRef.current;
      if (publicRequest && !requestScope?.phase?.includes("signed_in")) return !liveScope?.phase?.includes("signed_in");
      return Boolean(boundary && liveScope?.boundary === boundary && requestScope?.isCurrent?.() && liveScope?.isCurrent?.());
    };
    const current = () => mounted.current && liveOrigin.current === origin && route.current === requestRoute && scopeCurrent();
    if (!current()) return Promise.resolve({ ok: false, status: 401, json: { code: "SESSION_CHANGED", message: "Your session changed. Reopen Learn." } });
    const controller = new AbortController();
    const abort = () => controller.abort();
    if (options.signal?.aborted) controller.abort();
    else options.signal?.addEventListener("abort", abort, { once: true });
    pending.current.add(controller);
    // Snapshot BEFORE dispatch. Abort is best effort; even transports which resolve
    // after abort cannot settle into state, toasts or refresh callbacks for a new owner.
    const snapshot = boundary;
    const request = rawApi(method, endpoint, body, { ...options, signal: controller.signal })
      .finally(() => { pending.current.delete(controller); options.signal?.removeEventListener("abort", abort); });
    return settleIfCurrent(snapshot, () => current() && !controller.signal.aborted ? boundary : null, request);
  }, [rawApi, origin, liveOrigin]);
  const client = createLearnClient(scopedApi);
  const ui = useV8Ui();

  const p = String(path || "");
  let m;

  const isLive = p === "live" || p === "live-classes" || p === "/learn/live";

  // Active sub-tab state for the top navigation bar
  const activeTopTab = p.startsWith("teach")
    ? "teach"
    : p === "mine"
    ? "mine"
    : p === "passport"
    ? "passport"
    : p === "school"
    ? "school"
    : isLive
    ? "live"
    : p.startsWith("apply")
    ? "apply"
    : "courses";

  // Auth gate helper
  const needAuth = (element) =>
    user ? (
      element
    ) : (
      <SignInCard
        title="Sign in to HOWDI Learn"
        message="Your courses, lesson progress, certificates, and teacher tools are safely saved to your account."
        onSignIn={onRequireLogin}
      />
    );

  // ---------------- Course Discovery State ----------------
  const [coursesData, setCoursesData] = useState({ categories: [], items: [] });
  const [coursesLoading, setCoursesLoading] = useState(false);
  const [coursesError, setCoursesError] = useState("");
  const [searchQuery, setSearchQuery] = useState(catalogQuery);

  const loadCourses = useCallback(async () => {
    setCoursesLoading(true);
    setCoursesError("");
    const res = await client.getCourses(searchQuery);
    setCoursesLoading(false);
    if (!res.ok) setCoursesError(res.message || res.error || "Failed to load courses");
    else setCoursesData(res.data || { categories: [], items: [] });
  }, [client, searchQuery]);

  useEffect(() => {
    if (p === "" || p === "courses") {
      const t = setTimeout(loadCourses, 200);
      return () => clearTimeout(t);
    }
  }, [loadCourses, p]);

  // ---------------- Course Detail State ----------------
  const courseCodeMatch = p.match(/^courses\/(CRS-[0-9A-F]{12})$/);
  const courseCompleteMatch = p.match(/^courses\/(CRS-[0-9A-F]{12})\/complete$/);
  const currentCourseCode = courseCodeMatch ? courseCodeMatch[1] : courseCompleteMatch ? courseCompleteMatch[1] : null;
  const [courseDetail, setCourseDetail] = useState(null);
  const [courseLoading, setCourseLoading] = useState(false);
  const [courseError, setCourseError] = useState("");

  const loadCourseDetail = useCallback(async (code) => {
    setCourseLoading(true);
    setCourseError("");
    const res = await client.getCourse(code);
    setCourseLoading(false);
    if (!res.ok) setCourseError(res.message || res.error || "Course not available");
    else setCourseDetail(res.data);
  }, [client]);

  useEffect(() => {
    if (currentCourseCode) loadCourseDetail(currentCourseCode);
  }, [currentCourseCode, loadCourseDetail]);

  // ---------------- Lesson Player State ----------------
  const lessonCodeMatch = p.match(/^lessons\/(LSN-[0-9A-F]{12})$/);
  const lessonDownloadMatch = p.match(/^lessons\/(LSN-[0-9A-F]{12})\/download$/);
  const currentLessonCode = lessonCodeMatch ? lessonCodeMatch[1] : lessonDownloadMatch ? lessonDownloadMatch[1] : null;
  const [lessonDetail, setLessonDetail] = useState(null);
  const [lessonLoading, setLessonLoading] = useState(false);
  const [lessonError, setLessonError] = useState("");

  const loadLessonDetail = useCallback(async (code) => {
    setLessonLoading(true);
    setLessonError("");
    const res = await client.getLesson(code);
    setLessonLoading(false);
    if (!res.ok) setLessonError(res.message || res.error || "Lesson not available");
    else setLessonDetail(res.data);
  }, [client]);

  useEffect(() => {
    if (currentLessonCode) loadLessonDetail(currentLessonCode);
  }, [currentLessonCode, loadLessonDetail]);

  // ---------------- Certificate Verification State ----------------
  const certCodeMatch = p.match(/^certificates\/([A-Z0-9-]{6,80})$/);
  const currentCertCode = certCodeMatch ? certCodeMatch[1] : null;
  const [certDetail, setCertDetail] = useState(null);
  const [certLoading, setCertLoading] = useState(false);
  const [certError, setCertError] = useState("");

  useEffect(() => {
    if (currentCertCode) {
      setCertLoading(true);
      client.getCertificate(currentCertCode).then((res) => {
        setCertLoading(false);
        if (!res.ok) setCertError(res.message || res.error || "Certificate not found");
        else setCertDetail(res.data);
      });
    }
  }, [currentCertCode, client]);

  // ---------------- My Learning & Passport State ----------------
  const [myLearningData, setMyLearningData] = useState({ active: [], completed: [] });
  const [myLearningLoading, setMyLearningLoading] = useState(false);
  const [myLearningError, setMyLearningError] = useState("");

  const loadMyLearning = useCallback(async () => {
    setMyLearningLoading(true);
    setMyLearningError("");
    const res = await client.getMyLearning();
    setMyLearningLoading(false);
    if (!res.ok) setMyLearningError(res.message || res.error || "Failed to load your learning dashboard");
    else setMyLearningData(res.data || { active: [], completed: [] });
  }, [client]);

  useEffect(() => {
    if (user && (p === "mine" || p === "passport")) {
      loadMyLearning();
    }
  }, [user, p, loadMyLearning]);

  // ---------------- Teacher Workspace State ----------------
  const [teacherData, setTeacherData] = useState({ items: [], categories: [], levels: [] });
  const [teacherLoading, setTeacherLoading] = useState(false);
  const [teacherError, setTeacherError] = useState("");

  const loadTeacherWorkspace = useCallback(async () => {
    setTeacherLoading(true);
    setTeacherError("");
    const res = await client.getTeacherCourses();
    setTeacherLoading(false);
    if (!res.ok) setTeacherError(res.message || res.error || "Failed to load teacher workspace");
    else setTeacherData(res.data || { items: [], categories: [], levels: [] });
  }, [client]);

  useEffect(() => {
    if (user && p === "teach") {
      loadTeacherWorkspace();
    }
  }, [user, p, loadTeacherWorkspace]);

  // ---------------- Teacher Course Details State ----------------
  const teachCourseCodeMatch = p.match(/^teach\/(CRS-[0-9A-F]{12})$/);
  const currentTeachCourseCode = teachCourseCodeMatch ? teachCourseCodeMatch[1] : null;
  const [teachCourseData, setTeachCourseData] = useState(null);
  const [teachCourseLoading, setTeachCourseLoading] = useState(false);
  const [teachCourseError, setTeachCourseError] = useState("");

  useEffect(() => {
    if (user && currentTeachCourseCode) {
      setTeachCourseLoading(true);
      client.getTeacherCourseDetails(currentTeachCourseCode).then((res) => {
        setTeachCourseLoading(false);
        if (!res.ok) setTeachCourseError(res.message || res.error || "Failed to load course details");
        else setTeachCourseData(res.data);
      });
    }
  }, [user, currentTeachCourseCode, client]);

  // ---------------- Role Application State ----------------
  const applyMatch = p.match(/^apply\/(teacher|institute|startup|pharmacy)$/);
  const currentApplyRole = applyMatch ? applyMatch[1] : null;
  const [roleAppData, setRoleAppData] = useState(null);
  const [roleAppLoading, setRoleAppLoading] = useState(false);
  const [roleAppError, setRoleAppError] = useState("");

  const loadRoleApplication = useCallback(async (role) => {
    setRoleAppLoading(true);
    setRoleAppError("");
    const res = await client.getRoleApplication(role);
    setRoleAppLoading(false);
    if (!res.ok) setRoleAppError(res.message || res.error || "Failed to load application");
    else setRoleAppData(res.data);
  }, [client]);

  useEffect(() => {
    if (user && currentApplyRole) {
      loadRoleApplication(currentApplyRole);
    }
  }, [user, currentApplyRole, loadRoleApplication]);

  // ---------------- Navigation & Actions Handlers ----------------
  const handleEnrollCourse = async ({ pin, idemKey }) => {
    if (!currentCourseCode) return { ok: false, error: "Course code missing" };
    const res = await client.enroll(currentCourseCode, { pin, idemKey });
    if (res.ok) {
      ui?.toast({ title: res.data?.paid ? `Joined — ₹${res.data.paid} paid with HPay` : "You have joined this course" });
      loadCourseDetail(currentCourseCode);
    }
    return res;
  };

  const handleCompleteLesson = async () => {
    if (!currentLessonCode) return { ok: false, error: "Lesson code missing" };
    const res = await client.completeLesson(currentLessonCode);
    if (res.ok) {
      ui?.toast({ title: res.data?.completed ? "Course complete! Certificate earned 🎓" : "Lesson marked complete" });
      loadLessonDetail(currentLessonCode);
    }
    return res;
  };

  const handleSubmitLessonWork = async ({ lessonCode, note, fileName }) => {
    const courseCode = lessonDetail?.course?.public_key;
    if (!courseCode) return { ok: false, error: "Course context missing" };
    return client.submitWork(courseCode, {
      lesson: lessonCode,
      note,
      file: fileName ? { name: fileName } : null,
    });
  };

  const handleCreateCourse = async (courseData) => {
    const res = await client.createCourse(courseData);
    if (res.ok) {
      ui?.toast({ title: courseData.publish ? "Course published!" : "Course draft created" });
      loadTeacherWorkspace();
    }
    return res;
  };

  const handlePublishToggle = async (code, publish) => {
    const res = await client.setCoursePublish(code, publish);
    if (res.ok) {
      ui?.toast({ title: publish ? "Course published" : "Course unpublished (draft)" });
      if (currentTeachCourseCode) {
        client.getTeacherCourseDetails(currentTeachCourseCode).then((r) => {
          if (r.ok) setTeachCourseData(r.data);
        });
      } else {
        loadTeacherWorkspace();
      }
    }
  };

  return (
    <div className="v8-page v8s v8l" id="v8-main">
      {/* Zen V2 Floating Top Navigation Bar */}
      {!applyMatch && (
        <nav className="v8s-top v8l-nav-top" aria-label="Learn & Earn Navigation">
          <button
            type="button"
            className={`v8-link ${activeTopTab === "courses" ? "is-active" : ""}`}
            onClick={() => onNavigate("courses")}
          >
            Courses
          </button>

          <span className="v8l-nav-divider" />

          <button
            type="button"
            className={`v8-btn ${activeTopTab === "mine" ? "v8-btn-active" : ""}`}
            onClick={() => onNavigate("mine")}
          >
            <V8Icon name="learn" size={16} /> My learning
          </button>

          <button
            type="button"
            className={`v8-btn ${activeTopTab === "passport" ? "v8-btn-active" : ""}`}
            onClick={() => onNavigate("passport")}
          >
            <V8Icon name="award" size={16} /> Skill Passport
          </button>

          <button
            type="button"
            className={`v8-btn ${activeTopTab === "teach" ? "v8-btn-active" : ""}`}
            onClick={() => onNavigate("teach")}
          >
            <V8Icon name="star" size={16} /> Teach
          </button>

          <button
            type="button"
            className={`v8-btn ${activeTopTab === "school" ? "v8-btn-active" : ""}`}
            onClick={() => onNavigate("school")}
          >
            <V8Icon name="cap" size={16} /> School OS
          </button>

          <button
            type="button"
            className={`v8-btn ${activeTopTab === "live" ? "v8-btn-active" : ""}`}
            onClick={() => onNavigate("live")}
          >
            <V8Icon name="play" size={16} /> Live classes &amp; Batches
          </button>
        </nav>
      )}

      {/* Main Content Router */}
      <main className="v8l-content-container">
        {courseCompleteMatch ? (
          <CourseComplete
            course={courseDetail}
            loading={courseLoading}
            error={courseError}
            onNavigate={onNavigate}
          />
        ) : courseCodeMatch ? (
          <CourseDetail
            course={courseDetail}
            loading={courseLoading}
            error={courseError}
            user={user}
            onEnroll={handleEnrollCourse}
            onNavigate={onNavigate}
            onRequireLogin={onRequireLogin}
          />
        ) : lessonDownloadMatch ? (
          <LessonDownload
            lesson={lessonDetail}
            course={courseDetail}
            loading={lessonLoading}
            error={lessonError}
            onNavigate={onNavigate}
          />
        ) : lessonCodeMatch ? (
          <LessonPlayer
            lesson={lessonDetail}
            loading={lessonLoading}
            error={lessonError}
            onComplete={handleCompleteLesson}
            onSubmitWork={handleSubmitLessonWork}
            onNavigate={onNavigate}
            onRequireLogin={onRequireLogin}
          />
        ) : isLive ? (
          <LiveClassRoom onNavigate={onNavigate} />
        ) : certCodeMatch ? (
          <CertificateView
            certificate={certDetail}
            loading={certLoading}
            error={certError}
            onNavigate={onNavigate}
          />
        ) : p === "mine" || p === "passport" ? (
          needAuth(
            <StudentDashboard
              data={myLearningData}
              loading={myLearningLoading}
              error={myLearningError}
              onNavigate={onNavigate}
            />
          )
        ) : teachCourseCodeMatch ? (
          needAuth(
            <TeacherCourseDetail
              data={teachCourseData}
              loading={teachCourseLoading}
              error={teachCourseError}
              onNavigate={onNavigate}
              onPublishToggle={handlePublishToggle}
            />
          )
        ) : p === "teach" ? (
          needAuth(
            <TeacherWorkspace
              data={teacherData}
              loading={teacherLoading}
              error={teacherError}
              user={user}
              onNavigate={onNavigate}
              onCreateCourse={handleCreateCourse}
              onPublishToggle={handlePublishToggle}
            />
          )
        ) : p === "school" ? (
          <SchoolPortal user={user} onNavigate={onNavigate} />
        ) : applyMatch ? (
          needAuth(
            <RoleApply
              role={applyMatch[1]}
              application={roleAppData?.application}
              formMeta={roleAppData?.form}
              loading={roleAppLoading}
              error={roleAppError}
              onSave={(fields, declaration) => client.saveRoleApplication(applyMatch[1], fields, declaration)}
              onSubmit={() => client.submitRoleApplication(applyMatch[1])}
              onNavigate={onNavigate}
            />
          )
        ) : (
          <LearnDiscovery
            courses={coursesData.items}
            categories={coursesData.categories}
            loading={coursesLoading}
            error={coursesError}
            query={searchQuery}
            onSearch={setSearchQuery}
            onSelectCourse={(code) => onNavigate(`courses/${code}`)}
            onNavigate={onNavigate}
            user={user}
          />
        )}
      </main>
    </div>
  );
}
