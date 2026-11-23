const { Types } = require('mongoose');
const {
  assignToLeastFullClass,
  balanceClasses,
  getCourseLecturerIds,
  getLecturerClass,
  idOf,
} = require('./class-assignment');

describe('course class assignment', () => {
  test('balances existing enrollments across selected teachers', () => {
    const classes = balanceClasses(
      ['teacher-1', 'teacher-2'],
      [],
      ['student-1', 'student-2', 'student-3', 'student-4', 'student-5'],
    );

    expect(classes.map(group => group.students.length)).toEqual([3, 2]);
    expect(classes.flatMap(group => group.students)).toHaveLength(5);
  });

  test('keeps current students in their classes and assigns new students to the least-full class', () => {
    const current = [
      { lecturer: 'teacher-1', students: ['student-1', 'student-2'] },
      { lecturer: 'teacher-2', students: ['student-3'] },
    ];
    const classes = balanceClasses(
      ['teacher-1', 'teacher-2'],
      current,
      ['student-1', 'student-2', 'student-3', 'student-4'],
    );

    expect(classes[0].students).toEqual(['student-1', 'student-2']);
    expect(classes[1].students).toEqual(['student-3', 'student-4']);

    const assigned = assignToLeastFullClass(classes, 'student-5');
    expect(assigned.lecturer).toBe('teacher-1');
  });

  test('supports ObjectId references in existing courses', () => {
    const teacherId = new Types.ObjectId();
    const studentId = new Types.ObjectId();
    const classes = balanceClasses(
      [teacherId],
      [],
      [studentId],
    );

    expect(idOf(classes[0].lecturer)).toBe(teacherId.toHexString());
    expect(getCourseLecturerIds({ lecturer: teacherId, lecturers: [] })).toEqual([teacherId.toHexString()]);
    expect(getLecturerClass({ classes }, teacherId).students).toEqual([studentId.toHexString()]);
  });

  test('preserves assigned class names while balancing the student roster', () => {
    const classes = balanceClasses(
      ['teacher-1', 'teacher-2'],
      [
        { lecturer: 'teacher-1', name: 'Morning group', students: ['student-1'] },
        { lecturer: 'teacher-2', name: 'Evening group', students: [] },
      ],
      ['student-1', 'student-2'],
    );

    expect(classes.map(group => group.name)).toEqual(['Morning group', 'Evening group']);
    expect(classes[1].students).toEqual(['student-2']);
  });
});
