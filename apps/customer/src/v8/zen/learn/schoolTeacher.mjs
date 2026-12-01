const invalidResponse = () => Object.assign(new Error("The assigned-class response was incomplete. Refresh and try again."), { code: "INVALID_RESPONSE" });
const cleanText = (value) => typeof value === "string" && value.trim() ? value.trim() : null;

/** Parse the school-scoped /me/classes response without guessing missing year or assignment fields. */
export function parseTeachingAssignments(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)
    || !Array.isArray(value.classes) || !Array.isArray(value.subjects)) throw invalidResponse();

  const seenClasses = new Set();
  const classes = value.classes.map((row) => {
    if (!row || typeof row !== "object" || Array.isArray(row)) throw invalidResponse();
    const klass = cleanText(row.class), section = cleanText(row.section), year = cleanText(row.year);
    if (!klass || !section || !year || typeof row.is_class_teacher !== "boolean"
      || !Number.isSafeInteger(row.students) || row.students < 0) throw invalidResponse();
    const key = JSON.stringify([year, klass, section]);
    if (seenClasses.has(key)) throw invalidResponse();
    seenClasses.add(key);
    return { class: klass, section, year, is_class_teacher: row.is_class_teacher, students: row.students };
  });

  // The existing endpoint omits the academic year on subject assignments. Keep these separate from
  // class-year rows, and collapse identical labels that may represent repeated year assignments.
  const seenSubjects = new Set();
  const subjects = value.subjects.map((row) => {
    if (!row || typeof row !== "object" || Array.isArray(row)) throw invalidResponse();
    const klass = cleanText(row.class), section = cleanText(row.section), subject = cleanText(row.subject);
    if (!klass || !section || !subject) throw invalidResponse();
    return { class: klass, section, subject };
  }).filter((row) => {
    const key = JSON.stringify([row.class, row.section, row.subject]);
    if (seenSubjects.has(key)) return false;
    seenSubjects.add(key);
    return true;
  });

  return { classes, subjects };
}
