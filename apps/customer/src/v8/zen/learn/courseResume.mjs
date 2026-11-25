// The course endpoint supplies the next unfinished lesson and the ordered
// modules. Completion counts alone do not identify a lesson's position.
export function courseResume(course, lessons) {
  if (!course?.enrolled) return null;
  const key = course.next_lesson;
  if (key) {
    if (typeof key !== "string" || !/^LSN-[0-9A-F]{12}$/.test(key)) return null;
    const index = lessons.findIndex((lesson) => lesson.public_key === key);
    if (index < 0 || lessons[index].locked || lessons[index].done) return null;
    const label = index === 0 && course.done_count === 0 ? "Start first lesson" : `Continue lesson ${index + 1}`;
    return { kind: "lesson", key, label };
  }
  if (course.lessons > 0 && course.done_count >= course.lessons) return { kind: "completion" };
  return null;
}
