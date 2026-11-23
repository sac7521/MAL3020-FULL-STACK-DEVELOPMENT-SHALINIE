function idOf(value) {
  if (value === null || value === undefined) {
    return String(value);
  }
  if (typeof value === 'string') {
    return value;
  }
  if (typeof value.toHexString === 'function') {
    return value.toHexString();
  }
  if (value._id !== undefined) {
    return idOf(value._id);
  }
  if (value.id !== undefined && typeof value.id !== 'object') {
    return idOf(value.id);
  }
  return String(value);
}

function getCourseLecturerIds(course) {
  const ids = [...(course.lecturers || []), ...(course.lecturer ? [course.lecturer] : [])]
    .map(idOf);
  return [...new Set(ids)];
}

function balanceClasses(lecturerIds, currentClasses = [], studentIds = []) {
  const classes = lecturerIds.map(lecturer => {
    const lecturerId=idOf(lecturer);
    const current=currentClasses.find(group=>idOf(group.lecturer)===lecturerId);
    return {
      lecturer: lecturerId,
      ...(current?.name?{name:current.name}:{}),
      students: [],
    };
  });
  const classByLecturer = new Map(classes.map(group => [group.lecturer, group]));
  const assignedStudents = new Set();

  for (const current of currentClasses) {
    const group = classByLecturer.get(idOf(current.lecturer));
    if (!group) {
      continue;
    }
    for (const student of current.students || []) {
      const studentId = idOf(student);
      if (!assignedStudents.has(studentId)) {
        group.students.push(studentId);
        assignedStudents.add(studentId);
      }
    }
  }

  for (const student of studentIds) {
    const studentId = idOf(student);
    if (assignedStudents.has(studentId) || classes.length === 0) {
      continue;
    }
    const leastFull = classes.reduce((least, group) =>
      group.students.length < least.students.length ? group : least,
    );
    leastFull.students.push(studentId);
    assignedStudents.add(studentId);
  }

  return classes;
}

function assignToLeastFullClass(classes, studentId) {
  const normalizedStudentId = idOf(studentId);
  const existing = classes.find(group =>
    group.students.some(student => idOf(student) === normalizedStudentId),
  );
  if (existing) {
    return existing;
  }
  if (classes.length === 0) {
    return null;
  }

  const leastFull = classes.reduce((least, group) =>
    group.students.length < least.students.length ? group : least,
  );
  leastFull.students.push(normalizedStudentId);
  return leastFull;
}

function isAssignedLecturer(course, lecturerId) {
  const id = idOf(lecturerId);
  return getCourseLecturerIds(course).includes(id);
}

function getLecturerClass(course, lecturerId) {
  const id = idOf(lecturerId);
  return (course.classes || []).find(group => idOf(group.lecturer) === id);
}

module.exports = {
  assignToLeastFullClass,
  balanceClasses,
  getCourseLecturerIds,
  getLecturerClass,
  idOf,
  isAssignedLecturer,
};
