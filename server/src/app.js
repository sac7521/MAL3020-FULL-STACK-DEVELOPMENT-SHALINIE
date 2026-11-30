const express = require('express');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { User, Course, TimetableEntry, Assignment, Submission, Announcement, Message, CampusAlert, ActivityLog } = require('./models');
const universityEmailPattern = /^[^\s@]+@ilmara\.edu\.my$/i;
const strongPasswordPattern = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/;
const courseCodePattern = /^[A-Z]{3}\d{6}$/i;
const MAX_UPLOAD_BYTES = 750 * 1024;
const {
  balanceClasses,
  getCourseLecturerIds,
  getLecturerClass,
  idOf,
  isAssignedLecturer,
} = require('./class-assignment');

function presentCourse(course, user) {
  const result = course.toObject();
  const groups = course.classes || [];
  result.studentCount = (course.students || []).length;
  delete result.classes;
  delete result.students;
  result.textResources = (course.textResources || []).map(resource => ({
    id: resource.id,
    title: resource.title,
    content: resource.content,
  }));
  result.fileResources = (course.fileResources || []).map(resource => ({
    id: resource.id,
    name: resource.name,
    mimeType: resource.mimeType,
    size: resource.size,
    data: resource.data,
  }));

  if (user.role === 'student') {
    result.isEnrolled=(course.students||[]).some(student=>idOf(student)===String(user.id));
    const group = groups.find(entry =>
      (entry.students || []).some(student => idOf(student) === String(user.id)),
    );
    if (group) {
      const lecturer = group.lecturer;
      result.classAssignment = {
        classId: idOf(group._id),
        className: group.name || 'Assigned class',
        lecturer: {
          id: idOf(lecturer),
          name: lecturer?.name || 'Assigned lecturer',
        },
      };
    }
  } else if (user.role === 'lecturer') {
    const assignedClass = getLecturerClass(course, user.id);
    result.assignedStudentCount = assignedClass?.students.length || 0;
    if (assignedClass) {
      result.classAssignment = { classId: idOf(assignedClass._id), className: assignedClass.name || 'Assigned class' };
    }
  } else if (user.role === 'admin') {
    result.enrolledStudentIds=(course.students||[]).map(idOf);
    result.classGroups = groups.map(group => ({
      id: idOf(group._id),
      name: group.name || `Class · ${group.lecturer?.name || 'Lecturer'}`,
      lecturer: { id: idOf(group.lecturer), name: group.lecturer?.name || 'Lecturer' },
      studentCount: group.students.length,
      studentIds: (group.students||[]).map(idOf),
    }));
  }

  return result;
}

async function synchronizeCourseClasses(course) {
  const lecturerIds=getCourseLecturerIds(course);
  if(!lecturerIds.length) {
    return;
  }
  const balanced=balanceClasses(lecturerIds,course.classes,course.students);
  const current=(course.classes||[]).map(group=>({
    lecturer:idOf(group.lecturer),
    students:(group.students||[]).map(idOf),
  }));
  const next=balanced.map(group=>({
    lecturer:group.lecturer,
    students:group.students,
  }));
  if(JSON.stringify(current)!==JSON.stringify(next)) {
    course.classes=balanced;
    await course.save();
  }
}

function createApp(io) {
  const socketServer = () => typeof io === 'function' ? io() : io;
  const app = express(); app.use(cors()); app.use(express.json({ limit: '1mb' }));
  const parseFile = (file) => {
    if (!file || typeof file !== 'object') { return { error: 'Choose a file to upload.' }; }
    const name = typeof file.name === 'string' ? file.name.trim() : '';
    const mimeType = typeof file.mimeType === 'string' ? file.mimeType.trim() : '';
    const data = typeof file.data === 'string' ? file.data : '';
    const size = Number(file.size);
    if (!name || name.length > 160 || !mimeType || mimeType.length > 120 || !data.startsWith('data:')) {
      return { error: 'A valid file name, type, and data are required.' };
    }
    if (!Number.isInteger(size) || size < 1 || size > MAX_UPLOAD_BYTES) {
      return { error: 'Files must be between 1 byte and 750 KB.' };
    }
    if (Buffer.byteLength(data, 'utf8') > 950 * 1024) {
      return { error: 'The encoded file is too large. Choose a file no larger than 750 KB.' };
    }
    return { value: { name, mimeType, size, data } };
  };
  const auth = async (req,res,next) => {
    const token=(req.headers.authorization||'').replace(/^Bearer\s+/,'');
    let payload;
    try {
      if(!token) {return res.status(401).json({error:'Valid authentication required'});}
      payload=jwt.verify(token,process.env.JWT_SECRET||'local-development-secret-change-me');
    } catch {
      return res.status(401).json({error:'Valid authentication required'});
    }
    if(typeof payload==='string'||!payload.id) {return res.status(401).json({error:'Valid authentication required'});}
    const user=await User.findById(payload.id).select('name email role createdAt');
    if(!user) {return res.status(401).json({error:'Valid authentication required'});}
    req.user={id:user.id,name:user.name,email:user.email,role:user.role,createdAt:user.createdAt};
    next();
  };
  const roles = (...allowed) => (req,res,next) => allowed.includes(req.user.role) ? next() : res.status(403).json({error:'Insufficient role'});
  const courseAccess = async (req,res,next) => { const c=await Course.findById(req.params.courseId||req.params.id); if(!c) {return res.status(404).json({error:'Course not found'});} req.course=c; const uid=String(req.user.id); if(!(req.user.role==='admin'||(req.user.role==='lecturer'&&isAssignedLecturer(c,uid))||c.students.some(s=>idOf(s)===uid))) {return res.status(403).json({error:'Course access denied'});} await synchronizeCourseClasses(c); return next(); };
  const timetableBody = body => {
    const dayOfWeek=Number(body.dayOfWeek);
    const startTime=typeof body.startTime==='string'?body.startTime:'';
    const endTime=typeof body.endTime==='string'?body.endTime:'';
    const period=typeof body.period==='string'?body.period.trim():'';
    const room=typeof body.room==='string'?body.room.trim():'';
    if(!Number.isInteger(dayOfWeek)||dayOfWeek<0||dayOfWeek>6||!period||period.length>40||!room||room.length>80||!/^([01]\d|2[0-3]):[0-5]\d$/.test(startTime)||!/^([01]\d|2[0-3]):[0-5]\d$/.test(endTime)||startTime>=endTime) {
      return {error:'Choose a day, period, valid start and end times, and a room. End time must be after start time.'};
    }
    return {dayOfWeek,period,startTime,endTime,room};
  };
  const timetableConflict = async (entry,excludeId) => {
    const filter={
      dayOfWeek:entry.dayOfWeek,
      startTime:{$lt:entry.endTime},
      endTime:{$gt:entry.startTime},
    };
    if(excludeId) {filter._id={$ne:excludeId};}
    const overlapping=await TimetableEntry.find(filter);
    return overlapping.find(current=>
      idOf(current.lecturer)===idOf(entry.lecturer)||
      String(current.room).trim().toLowerCase()===String(entry.room).trim().toLowerCase(),
    );
  };
  app.get('/api/health',(req,res)=>res.json({status:'ok'}));
  app.get('/api/dashboard',auth,async(req,res)=>{
    const filter=req.user.role==='lecturer'?{$or:[{lecturer:req.user.id},{lecturers:req.user.id}]}:{};
    const courseDocuments=await Course.find(filter);
    await Promise.all(courseDocuments.map(synchronizeCourseClasses));
    await Promise.all(courseDocuments.map(course=>course.populate([
      {path:'lecturer',select:'name'},
      {path:'lecturers',select:'name'},
      {path:'classes.lecturer',select:'name'},
    ])));
    const courses=courseDocuments.map(course=>presentCourse(course,req.user));
    const visibleCourses=req.user.role==='student'
      ?courseDocuments.filter(course=>course.students.some(student=>idOf(student)===String(req.user.id)))
      :courseDocuments;
    const courseIds=visibleCourses.map(course=>course.id);
    const assignments=courseIds.length
      ?await Assignment.find({course:{$in:courseIds}}).sort({dueAt:1})
      :[];
    const assignmentIds=assignments.map(assignment=>assignment.id);
    const submissionFilter={assignment:{$in:assignmentIds}};
    if(req.user.role==='student') {
      submissionFilter.student=req.user.id;
    } else if(req.user.role==='lecturer') {
      const studentIds=visibleCourses.flatMap(course=>getLecturerClass(course,req.user.id)?.students||[]);
      submissionFilter.student={$in:studentIds};
    }
    const submissions=assignmentIds.length
      ?await Submission.find(submissionFilter).populate('student','name email')
      :[];
    const announcements=courseIds.length
      ?await Announcement.find({course:{$in:courseIds}}).populate('author','name').sort({createdAt:-1}).limit(8)
      :[];
    const assignmentById=new Map(assignments.map(assignment=>[String(assignment.id),assignment]));
    const courseById=new Map(visibleCourses.map(course=>[String(course.id),course]));
    const enrichedAssignments=assignments.map(assignment=>{
      const course=courseById.get(String(assignment.course));
      return {...assignment.toObject(),course:{id:course.id,code:course.code,title:course.title}};
    });
    const enrichedSubmissions=submissions.map(submission=>{
      const value=submission.toObject();
      const assignment=assignmentById.get(String(value.assignment));
      const course=assignment&&courseById.get(String(assignment.course));
      return {...value,assignment:assignment?{id:assignment.id,title:assignment.title}:null,course:course?{id:course.id,code:course.code,title:course.title}:null};
    });
    const graded=submissions.filter(submission=>submission.grade!==undefined&&submission.grade!==null&&Number.isFinite(Number(submission.grade)));
    const averageMark=graded.length
      ?Math.round(graded.reduce((total,submission)=>total+Number(submission.grade),0)/graded.length*10)/10
      :null;
    const stats={
      courses:visibleCourses.length,
      enrolledCourses:req.user.role==='student'?visibleCourses.length:undefined,
      students:visibleCourses.reduce((total,course)=>total+course.students.length,0),
      pendingSubmissions:submissions.filter(submission=>submission.grade===undefined||submission.grade===null).length,
      activeAnnouncements:announcements.length,
      averageMark,
      databaseReady:Course.db?.readyState===1,
      connectedUsers:socketServer()?.engine?.clientsCount||0,
    };
    if(req.user.role==='admin') {
      [stats.totalUsers,stats.studentAccounts,stats.teacherAccounts,stats.adminAccounts]=await Promise.all([
        User.countDocuments(),
        User.countDocuments({role:'student'}),
        User.countDocuments({role:'lecturer'}),
        User.countDocuments({role:'admin'}),
      ]);
    }
    res.json({
      courses,
      assignments:enrichedAssignments,
      submissions:enrichedSubmissions,
      announcements:announcements.map(announcement=>{
        const value=announcement.toObject();
        const course=courseById.get(String(value.course));
        return {...value,course:course?{id:course.id,code:course.code,title:course.title}:null};
      }),
      stats,
    });
  });
  app.get('/api/continuity/alerts',auth,async(req,res)=>{
    const courseFilter=req.user.role==='admin'?{}:req.user.role==='lecturer'
      ?{$or:[{lecturer:req.user.id},{lecturers:req.user.id}]}
      :{students:req.user.id};
    const courses=await Course.find(courseFilter);
    const courseIds=courses.map(course=>course.id);
    const visibleClassIds=new Set(courses.flatMap(course => (course.classes || [])
      .filter(group => req.user.role === 'admin'
        || (req.user.role === 'lecturer' && idOf(group.lecturer) === String(req.user.id))
        || (req.user.role === 'student' && (group.students || []).some(student => idOf(student) === String(req.user.id))))
      .map(group => idOf(group._id))));
    const alerts=await CampusAlert.find({course:{$in:courseIds}})
      .populate('course','title code').populate('author','name').sort({createdAt:-1}).limit(100);
    res.json(req.user.role === 'admin' ? alerts : alerts.filter(alert => !alert.classIds?.length || alert.classIds.some(classId => visibleClassIds.has(String(classId)))));
  });
  app.get('/api/activity',auth,async(req,res)=>{
    if(req.user.role==='admin') {
      const logs=await ActivityLog.find({}).sort({createdAt:-1}).limit(100);
      return res.json(logs);
    }
    const courseFilter=req.user.role==='lecturer'
      ?{$or:[{lecturer:req.user.id},{lecturers:req.user.id}]}
      :{students:req.user.id};
    const courses=await Course.find(courseFilter).select('_id');
    const logs=await ActivityLog.find({course:{$in:courses.map(course=>course.id)}})
      .sort({createdAt:-1}).limit(100);
    res.json(logs);
  });
  app.post('/api/continuity/alerts',auth,roles('admin'),async(req,res)=>{
    const courseId=typeof req.body.course==='string'?req.body.course:'';
    const title=typeof req.body.title==='string'?req.body.title.trim():'';
    const message=typeof req.body.message==='string'?req.body.message.trim():'';
    const sourceUrl=typeof req.body.sourceUrl==='string'?req.body.sourceUrl.trim():'';
    const sourceProvider=['public_infobanjir','metmalaysia','other_official','none'].includes(req.body.sourceProvider)?req.body.sourceProvider:'none';
    const alertType=['general','external','class_switch'].includes(req.body.alertType)?req.body.alertType:'general';
    const requestedClassIds=Array.isArray(req.body.classIds)?[...new Set(req.body.classIds.filter(classId => typeof classId === 'string'))]:[];
    let sourceName=typeof req.body.sourceName==='string'?req.body.sourceName.trim(): '';
    let parsedSource;
    if(['public_infobanjir','metmalaysia','other_official'].includes(sourceProvider)&&!sourceUrl) {
      return res.status(400).json({error:'Choose an official source and provide its HTTPS link.'});
    }
    if(sourceUrl) {
      try { parsedSource=new URL(sourceUrl); } catch { parsedSource=null; }
      if(parsedSource?.protocol!=='https:'||sourceUrl.length>500) {
        return res.status(400).json({error:'Source links must be valid HTTPS URLs.'});
      }
      if(sourceProvider==='public_infobanjir'&&parsedSource.hostname.toLowerCase()!=='publicinfobanjir.water.gov.my') {
        return res.status(400).json({error:'The Public InfoBanjir source must use publicinfobanjir.water.gov.my.'});
      }
      if(sourceProvider==='metmalaysia'&&(parsedSource.hostname.toLowerCase()!=='www.met.gov.my'&&parsedSource.hostname.toLowerCase()!=='met.gov.my')) {
        return res.status(400).json({error:'The METMalaysia source must use met.gov.my.'});
      }
      if(sourceProvider==='other_official'&&!sourceName) {
        return res.status(400).json({error:'Provide an official source name for a custom source.'});
      }
    }
    if(sourceProvider==='public_infobanjir') {sourceName='Public InfoBanjir';}
    if(sourceProvider==='metmalaysia') {sourceName='METMalaysia';}
    if(sourceProvider==='none') {sourceName='';}
    if(!courseId||!title||title.length>120||!message||message.length>2000||sourceUrl.length>500) {
      return res.status(400).json({error:'Choose a course, provide a title and update, and use an HTTPS source link if supplied.'});
    }
    const course=await Course.findById(courseId);
    if(!course) {return res.status(404).json({error:'Course not found'});}
    const courseClassIds=new Set((course.classes || []).map(group => idOf(group._id)));
    if (requestedClassIds.some(classId => !courseClassIds.has(classId))) {
      return res.status(400).json({error:'Every selected class must belong to the affected course.'});
    }
    if (alertType === 'class_switch' && !requestedClassIds.length) {
      return res.status(400).json({error:'Select at least one class for a class switching notice.'});
    }
    const classIds=alertType === 'class_switch' ? requestedClassIds : [];
    const alert=await CampusAlert.create({course:course.id,author:req.user.id,title,message,sourceUrl,sourceProvider,sourceName,alertType,classIds,status:'active'});
    const result=await alert.populate([{path:'course',select:'title code'},{path:'author',select:'name'}]);
    const activity=await ActivityLog.create({
      course:course.id,
      courseCode:course.code,
      courseTitle:course.title,
      actor:req.user.id,
      actorName:req.user.name,
      actorRole:req.user.role,
      action:'campus_alert.published',
      summary:`Published campus alert: ${title}`,
      alertId:alert.id,
    });
    const target=classIds.length ? classIds.map(classId => `${course.id}:class:${classId}`) : [String(course.id)];
    target.forEach(room => {
      socketServer()?.to(room).emit('campus-alert:new',result);
      socketServer()?.to(room).emit('activity:new',activity);
    });
    res.status(201).json(result);
  });
  app.patch('/api/continuity/alerts/:id/status',auth,roles('admin'),async(req,res)=>{
    if(!['active','resolved'].includes(req.body.status)) {return res.status(400).json({error:'Status must be active or resolved.'});}
    const alert=await CampusAlert.findById(req.params.id);
    if(!alert) {return res.status(404).json({error:'Campus alert not found'});}
    alert.status=req.body.status;
    await alert.save();
    const result=await alert.populate([{path:'course',select:'title code'},{path:'author',select:'name'}]);
    const course=typeof alert.course==='object'&&alert.course?alert.course:null;
    const courseId=idOf(alert.course);
    const activity=await ActivityLog.create({
      course:courseId,
      courseCode:course?.code||'',
      courseTitle:course?.title||'',
      actor:req.user.id,
      actorName:req.user.name,
      actorRole:req.user.role,
      action:'campus_alert.status_changed',
      summary:`Marked campus alert as ${alert.status}: ${alert.title}`,
      alertId:alert.id,
    });
    const target=alert.classIds?.length ? alert.classIds.map(classId => `${courseId}:class:${classId}`) : [courseId];
    target.forEach(room => {
      socketServer()?.to(room).emit('campus-alert:updated',result);
      socketServer()?.to(room).emit('activity:new',activity);
    });
    res.json(result);
  });
  
  app.post('/api/auth/register',(req,res)=>res.status(403).json({error:'Public registration is disabled. An administrator must create your account.'}));
  app.post('/api/auth/login',async(req,res)=>{
    const user=await User.findOne({email:String(req.body.email||'').trim().toLowerCase()});
    if(!user||!await bcrypt.compare(req.body.password||'',user.passwordHash)) {return res.status(401).json({error:'Email or password is incorrect'});}
    const token=jwt.sign({id:user.id,role:user.role,name:user.name},process.env.JWT_SECRET||'local-development-secret-change-me',{expiresIn:'8h'});
    res.json({token,user:{id:user.id,name:user.name,email:user.email,role:user.role,createdAt:user.createdAt}});
  });
  app.get('/api/auth/me',auth,(req,res)=>res.json(req.user));
  app.post('/api/users',auth,roles('admin'),async(req,res)=>{
    const name=typeof req.body.name==='string'?req.body.name.trim():'';
    const email=typeof req.body.email==='string'?req.body.email.trim().toLowerCase():'';
    const password=req.body.password;
    const role=req.body.role;
    if(!name||name.length>100||!universityEmailPattern.test(email)||typeof password!=='string'||!strongPasswordPattern.test(password)||!['student','lecturer','admin'].includes(role)) {
      return res.status(400).json({error:'Provide a name, an @ilmara.edu.my email, a valid role, and a password with at least 8 characters including uppercase, lowercase, a number, and a symbol.'});
    }
    try {
      const user=await User.create({name,email,passwordHash:await bcrypt.hash(password,12),role});
      res.status(201).json({id:user.id,name:user.name,email:user.email,role:user.role});
    } catch(error) {
      if(error.code===11000) {return res.status(409).json({error:'Email is already registered.'});}
      throw error;
    }
  });
  app.get('/api/users',auth,roles('admin'),async(req,res)=>{const filter=req.query.role?{role:req.query.role}:{};if(req.query.role&&!['student','lecturer','admin'].includes(req.query.role)){return res.status(400).json({error:'Invalid user role filter'});}res.json(await User.find(filter).select('name email role createdAt'));});
  app.patch('/api/users/:id/role',auth,roles('admin'),async(req,res)=>{if(!['student','lecturer','admin'].includes(req.body.role)){return res.status(400).json({error:'Invalid role'});}const u=await User.findByIdAndUpdate(req.params.id,{role:req.body.role},{new:true}).select('name email role');if(!u){return res.status(404).json({error:'User not found'});}res.json(u);});
  app.patch('/api/users/:id/profile',auth,roles('admin'),async(req,res)=>{
    const name=typeof req.body.name==='string'?req.body.name.trim():'';
    const email=typeof req.body.email==='string'?req.body.email.trim().toLowerCase():'';
    if(!name||name.length>100||!universityEmailPattern.test(email)) {
      return res.status(400).json({error:'Provide a name and a valid @ilmara.edu.my email address.'});
    }
    const user=await User.findById(req.params.id);
    if(!user) {return res.status(404).json({error:'User not found'});}
    user.name=name;
    user.email=email;
    try {
      await user.save();
    } catch(error) {
      if(error.code===11000) {return res.status(409).json({error:'Email is already registered.'});}
      throw error;
    }
    res.json({id:user.id,name:user.name,email:user.email,role:user.role});
  });
  app.patch('/api/users/:id/password',auth,roles('admin'),async(req,res)=>{
    const {password}=req.body;
    if(typeof password!=='string'||!strongPasswordPattern.test(password)) {
      return res.status(400).json({error:'Password must have at least 8 characters including uppercase, lowercase, a number, and a symbol.'});
    }
    const user=await User.findById(req.params.id);
    if(!user) {return res.status(404).json({error:'User not found'});}
    user.passwordHash=await bcrypt.hash(password,12);
    await user.save();
    res.json({message:'Password updated.'});
  });
  app.get('/api/timetable',auth,async(req,res)=>{
    let entries;
    if(req.user.role==='admin') {
      entries=await TimetableEntry.find({});
    } else if(req.user.role==='lecturer') {
      entries=await TimetableEntry.find({lecturer:req.user.id});
    } else {
      const enrolledCourses=await Course.find({students:req.user.id});
      const assignedClasses=enrolledCourses.flatMap(course=>(course.classes||[])
        .filter(group=>(group.students||[]).some(student=>idOf(student)===String(req.user.id)))
        .map(group=>({course:course.id,lecturer:idOf(group.lecturer)})));
      entries=assignedClasses.length
        ?await TimetableEntry.find({$or:assignedClasses})
        :[];
    }
    await Promise.all(entries.map(entry=>entry.populate([
      {path:'course',select:'title code classes',populate:{path:'classes.lecturer',select:'name'}},
      {path:'lecturer',select:'name email'},
    ])));
    const results=entries.map(entry=>{
      const value=entry.toObject();
      const group=value.course?.classes?.find(item=>idOf(item.lecturer)===idOf(value.lecturer));
      return {...value,className:group?.name||`Class · ${value.lecturer?.name||'Lecturer'}`};
    });
    results.sort((a,b)=>a.dayOfWeek-b.dayOfWeek||a.startTime.localeCompare(b.startTime));
    res.json(results);
  });
  app.post('/api/timetable',auth,roles('admin'),async(req,res)=>{
    const schedule=timetableBody(req.body);
    if(schedule.error) {return res.status(400).json({error:schedule.error});}
    const course=await Course.findById(req.body.course);
    if(!course) {return res.status(404).json({error:'Course not found'});}
    const lecturerId=String(req.body.lecturer||'');
    if(!getCourseLecturerIds(course).includes(lecturerId)) {return res.status(400).json({error:'Choose a lecturer assigned to this course.'});}
    const entry={...schedule,course:course.id,lecturer:lecturerId};
    const conflict=await timetableConflict(entry);
    if(conflict) {return res.status(409).json({error:`This room or lecturer already has a class on this day between ${conflict.startTime} and ${conflict.endTime}.`});}
    const created=await TimetableEntry.create(entry);
    res.status(201).json(created);
  });
  app.patch('/api/timetable/:id',auth,roles('admin'),async(req,res)=>{
    const schedule=timetableBody(req.body);
    if(schedule.error) {return res.status(400).json({error:schedule.error});}
    const current=await TimetableEntry.findById(req.params.id);
    if(!current) {return res.status(404).json({error:'Timetable entry not found'});}
    const course=await Course.findById(req.body.course);
    if(!course) {return res.status(404).json({error:'Course not found'});}
    const lecturerId=String(req.body.lecturer||'');
    if(!getCourseLecturerIds(course).includes(lecturerId)) {return res.status(400).json({error:'Choose a lecturer assigned to this course.'});}
    const entry={...schedule,course:course.id,lecturer:lecturerId};
    const conflict=await timetableConflict(entry,current.id);
    if(conflict) {return res.status(409).json({error:`This room or lecturer already has a class on this day between ${conflict.startTime} and ${conflict.endTime}.`});}
    Object.assign(current,entry);
    await current.save();
    res.json(current);
  });
  app.delete('/api/timetable/:id',auth,roles('admin'),async(req,res)=>{
    const result=await TimetableEntry.findByIdAndDelete(req.params.id);
    if(!result) {return res.status(404).json({error:'Timetable entry not found'});}
    res.status(204).end();
  });
  app.get('/api/courses',auth,async(req,res)=>{
    const filter=req.user.role==='lecturer'?{$or:[{lecturer:req.user.id},{lecturers:req.user.id}]}:{};
    const courses=await Course.find(filter);
    await Promise.all(courses.map(synchronizeCourseClasses));
    await Promise.all(courses.map(course=>course.populate([
      {path:'lecturer',select:'name'},
      {path:'lecturers',select:'name'},
      {path:'classes.lecturer',select:'name'},
    ])));
    res.json(courses.map(course=>presentCourse(course,req.user)));
  });
  app.post('/api/courses',auth,roles('admin'),async(req,res)=>{
    if(typeof req.body.title!=='string'||!req.body.title.trim()) {
      return res.status(400).json({error:'Course title is required.'});
    }
    if(typeof req.body.code!=='string'||!courseCodePattern.test(req.body.code.trim())) {
      return res.status(400).json({error:'Course code must contain three letters followed by six digits.'});
    }
    try {
      const lecturerIds=[...new Set((Array.isArray(req.body.lecturers)?req.body.lecturers:req.body.lecturer?[req.body.lecturer]:[]).map(String))];
      if(!lecturerIds.length) {return res.status(400).json({error:'Select at least one lecturer for the course'});}
      const teachers=await User.find({_id:{$in:lecturerIds},role:'lecturer'}).select('_id');
      if(teachers.length!==lecturerIds.length) {return res.status(400).json({error:'One or more selected lecturers are invalid'});}
      const classNames=req.body.classNames;
      if(classNames!==undefined&&(!classNames||typeof classNames!=='object'||Array.isArray(classNames))) {
        return res.status(400).json({error:'Provide class names keyed by assigned lecturer.'});
      }
      const groups=[];
      for(const [index,lecturer] of lecturerIds.entries()) {
        const name=classNames?.[lecturer];
        if(name!==undefined&&(typeof name!=='string'||!name.trim()||name.trim().length>40)) {
          return res.status(400).json({error:'Class names must be 1–40 characters.'});
        }
        groups.push({lecturer,name:name?.trim()||`Class ${index+1}`,students:[]});
      }
      const textResources=Array.isArray(req.body.textResources)
        ?req.body.textResources.filter(resource=>resource&&typeof resource.title==='string'&&resource.title.trim()&&typeof resource.content==='string'&&resource.content.trim()).map(resource=>({
          title:resource.title.trim().slice(0,120),
          content:resource.content.trim().slice(0,10000),
        }))
        :[];
      const course=await Course.create({
        title:req.body.title.trim(),
        code:req.body.code.trim().toUpperCase(),
        diploma:typeof req.body.diploma==='string'?req.body.diploma.trim():undefined,
        description:req.body.description,
        lecturer:lecturerIds[0],
        lecturers:lecturerIds,
        classes:groups,
        textResources,
      });
      res.status(201).json(course);
    } catch(e) {
      res.status(400).json({error:e.code===11000?'Course code is already in use':'Course code and title are required'});
    }
  });
  app.get('/api/courses/:id',auth,courseAccess,async(req,res)=>{
    const course=await req.course.populate([
      {path:'lecturer',select:'name'},
      {path:'lecturers',select:'name'},
      {path:'classes.lecturer',select:'name'},
    ]);
    res.json(presentCourse(course,req.user));
  });
  app.post('/api/courses/:courseId/resources',auth,roles('lecturer','admin'),courseAccess,async(req,res)=>{
    if(req.user.role==='lecturer'&&!isAssignedLecturer(req.course,req.user.id)) {
      return res.status(403).json({error:'Only an assigned lecturer can publish course resources'});
    }
    const parsed=parseFile(req.body.file);
    if(parsed.error) { return res.status(400).json({error:parsed.error}); }
    req.course.fileResources=req.course.fileResources||[];
    req.course.fileResources.push(parsed.value);
    await req.course.save();
    res.status(201).json(req.course.fileResources.at(-1));
  });
  app.delete('/api/courses/:courseId/resources/:resourceId',auth,roles('lecturer','admin'),courseAccess,async(req,res)=>{
    if(req.user.role==='lecturer'&&!isAssignedLecturer(req.course,req.user.id)) {
      return res.status(403).json({error:'Only an assigned lecturer can delete course resources'});
    }
    const resources=req.course.fileResources||[];
    const resource=resources.find(item=>String(item.id||item._id)===String(req.params.resourceId));
    if(!resource) {return res.status(404).json({error:'Course resource not found'});}
    req.course.fileResources=resources.filter(item=>String(item.id||item._id)!==String(req.params.resourceId));
    await req.course.save();
    res.status(204).end();
  });
  app.patch('/api/courses/:id',auth,roles('admin'),courseAccess,async(req,res)=>{
    const updatedCode=typeof req.body.code==='string'?req.body.code.trim().toUpperCase():req.body.code;
    const codeChanged=req.body.code!==undefined&&updatedCode!==req.course.code;
    if(codeChanged&&(typeof req.body.code!=='string'||!courseCodePattern.test(req.body.code.trim()))) {
      return res.status(400).json({error:'Course code must contain three letters followed by six digits.'});
    }
    for(const field of ['title','description','materials','diploma']) {
      if(req.body[field]!==undefined) {
        req.course[field]=req.body[field];
      }
    }
    if(codeChanged) {req.course.code=updatedCode;}
    if(req.body.textResources!==undefined) {
      if(!Array.isArray(req.body.textResources)) {
        return res.status(400).json({error:'Text resources must be provided as a list.'});
      }
      const invalid=req.body.textResources.some(resource=>!resource||typeof resource.title!=='string'||!resource.title.trim()||typeof resource.content!=='string'||!resource.content.trim());
      if(invalid) {
        return res.status(400).json({error:'Each text resource requires a title and text content.'});
      }
      req.course.textResources=req.body.textResources.map(resource=>({
        title:resource.title.trim().slice(0,120),
        content:resource.content.trim().slice(0,10000),
      }));
    }
    if(req.body.lecturers!==undefined) {
      const lecturerIds=[...new Set((Array.isArray(req.body.lecturers)?req.body.lecturers:[]).map(String))];
      if(!lecturerIds.length) {return res.status(400).json({error:'Assign at least one lecturer to the course.'});}
      const teachers=await User.find({_id:{$in:lecturerIds},role:'lecturer'}).select('_id');
      if(teachers.length!==lecturerIds.length) {return res.status(400).json({error:'One or more selected lecturers are invalid.'});}
      const currentGroups=req.course.classes||[];
      const names=new Map(currentGroups.map(group=>[idOf(group.lecturer),group.name]));
      req.course.classes=balanceClasses(lecturerIds,currentGroups,req.course.students)
        .map((group,index)=>({
          ...group,
          name:names.get(group.lecturer)||`Class ${index+1}`,
        }));
      req.course.lecturers=lecturerIds;
      req.course.lecturer=lecturerIds[0];
      await TimetableEntry.deleteMany({course:req.course.id,lecturer:{$nin:lecturerIds}});
    }
    if(req.body.classNames!==undefined) {
      if(!req.body.classNames||typeof req.body.classNames!=='object'||Array.isArray(req.body.classNames)) {
        return res.status(400).json({error:'Provide class names keyed by assigned lecturer.'});
      }
      for(const group of req.course.classes||[]) {
        const name=req.body.classNames[idOf(group.lecturer)];
        if(name!==undefined) {
          if(typeof name!=='string'||!name.trim()||name.trim().length>40) {return res.status(400).json({error:'Class names must be 1–40 characters.'});}
          group.name=name.trim();
        }
      }
    }
    await req.course.save();
    res.json(req.course);
  });
  app.delete('/api/courses/:id',auth,roles('admin'),courseAccess,async(req,res)=>{
    const assignments=await Assignment.find({course:req.course.id}).select('_id');
    const assignmentIds=assignments.map(assignment=>assignment.id);
    await Promise.all([
      TimetableEntry.deleteMany({course:req.course.id}),
      Announcement.deleteMany({course:req.course.id}),
      Message.deleteMany({course:req.course.id}),
      CampusAlert.deleteMany({course:req.course.id}),
      assignmentIds.length?Submission.deleteMany({assignment:{$in:assignmentIds}}):Promise.resolve(),
      Assignment.deleteMany({course:req.course.id}),
    ]);
    await req.course.deleteOne();
    res.status(204).end();
  });
  app.post('/api/courses/:id/enrol',auth,roles('admin'),async(req,res)=>{
    return res.status(403).json({error:'Only an administrator can enrol students. Use the course student roster.'});
  });
  app.post('/api/courses/:id/students',auth,roles('admin'),async(req,res)=>{
    const course=await Course.findById(req.params.id);
    if(!course){return res.status(404).json({error:'Course not found'});}
    if(!Array.isArray(req.body.assignments)){return res.status(400).json({error:'Provide student-to-class assignments.'});}
    const lecturerIds=getCourseLecturerIds(course);
    if(!lecturerIds.length){return res.status(409).json({error:'This course has no assigned lecturers'});}
    const assignments=new Map();
    for(const assignment of req.body.assignments){
      if(!assignment||typeof assignment.studentId!=='string'||typeof assignment.lecturerId!=='string'){
        return res.status(400).json({error:'Each roster entry requires a student and lecturer.'});
      }
      if(!lecturerIds.includes(String(assignment.lecturerId))){
        return res.status(400).json({error:'Choose a lecturer assigned to this course.'});
      }
      assignments.set(String(assignment.studentId),String(assignment.lecturerId));
    }
    const studentIds=[...assignments.keys()];
    const students=await User.find({_id:{$in:studentIds},role:'student'}).select('_id');
    if(students.length!==studentIds.length){return res.status(400).json({error:'One or more selected users are not students.'});}
    const names=new Map((course.classes||[]).map(group=>[idOf(group.lecturer),group.name]));
    course.students=studentIds;
    course.classes=lecturerIds.map((lecturerId,index)=>({
      lecturer:lecturerId,
      name:names.get(String(lecturerId))||`Class ${index+1}`,
      students:[...assignments].filter(([,assignedLecturer])=>assignedLecturer===String(lecturerId)).map(([studentId])=>studentId),
    }));
    await course.save();
    res.json({enrolled:studentIds.length});
  });
  app.post('/api/courses/:courseId/assignments',auth,roles('lecturer','admin'),courseAccess,async(req,res)=>{
    if(req.user.role==='lecturer'&&!isAssignedLecturer(req.course,req.user.id)) {
      return res.status(403).json({error:'Only an assigned lecturer can publish assignments'});
    }
    const title=typeof req.body.title==='string'?req.body.title.trim():'';
    const instructions=typeof req.body.instructions==='string'?req.body.instructions.trim():'';
    if(!title) {return res.status(400).json({error:'Assignment title is required.'});}
    if(title.length>160) {return res.status(400).json({error:'Assignment title must be 160 characters or fewer.'});}
    if(req.body.instructions!==undefined&&typeof req.body.instructions!=='string') {
      return res.status(400).json({error:'Assignment instructions must be text.'});
    }
    if(instructions.length>10000) {return res.status(400).json({error:'Assignment instructions must be 10,000 characters or fewer.'});}
    let dueAt;
    if(req.body.dueAt!==undefined&&req.body.dueAt!=='') {
      if(typeof req.body.dueAt!=='string') {return res.status(400).json({error:'Enter a valid assignment due date.'});}
      dueAt=new Date(req.body.dueAt);
      if(Number.isNaN(dueAt.getTime())) {return res.status(400).json({error:'Enter a valid assignment due date.'});}
    }
    const a=await Assignment.create({
      title,
      instructions,
      ...(dueAt?{dueAt}:{}),
      course:req.course.id,
    });
    const activity=await ActivityLog.create({
      course:req.course.id,
      courseCode:req.course.code,
      courseTitle:req.course.title,
      actor:req.user.id,
      actorName:req.user.name,
      actorRole:req.user.role,
      action:'assignment.published',
      summary:`Published assessment: ${title}`,
      assignmentId:a.id,
    });
    socketServer()?.to(String(req.course.id)).emit('assignment:new',a);
    socketServer()?.to(String(req.course.id)).emit('activity:new',activity);
    res.status(201).json(a);
  });
  app.get('/api/courses/:courseId/assignments',auth,courseAccess,async(req,res)=>res.json(await Assignment.find({course:req.course.id}).sort({dueAt:1})));
  app.patch('/api/assignments/:id',auth,roles('lecturer','admin'),async(req,res)=>{
    const assignment=await Assignment.findById(req.params.id);
    if(!assignment) {return res.status(404).json({error:'Assignment not found'});}
    const course=await Course.findById(assignment.course);
    if(!course) {return res.status(404).json({error:'Course not found'});}
    const uid=String(req.user.id);
    if(req.user.role==='lecturer'&&!isAssignedLecturer(course,uid)) {
      return res.status(403).json({error:'Only an assigned lecturer can edit this assignment'});}
    if(req.body.title!==undefined) {
      if(typeof req.body.title!=='string'||!req.body.title.trim()) {return res.status(400).json({error:'Assignment title is required.'});}
      if(req.body.title.trim().length>160) {return res.status(400).json({error:'Assignment title must be 160 characters or fewer.'});}
      assignment.title=req.body.title.trim();
    }
    if(req.body.instructions!==undefined) {
      if(typeof req.body.instructions!=='string') {return res.status(400).json({error:'Assignment instructions must be text.'});}
      if(req.body.instructions.trim().length>10000) {return res.status(400).json({error:'Assignment instructions must be 10,000 characters or fewer.'});}
      assignment.instructions=req.body.instructions.trim();
    }
    if(req.body.dueAt!==undefined) {
      if(req.body.dueAt===null||req.body.dueAt==='') {
        assignment.dueAt=undefined;
      } else {
        if(typeof req.body.dueAt!=='string') {return res.status(400).json({error:'Enter a valid assignment due date.'});}
        const dueAt=new Date(req.body.dueAt);
        if(Number.isNaN(dueAt.getTime())) {return res.status(400).json({error:'Enter a valid assignment due date.'});}
        assignment.dueAt=dueAt;
      }
    }
    await assignment.save();
    socketServer()?.to(String(course.id)).emit('assignment:updated',assignment);
    res.json(assignment);
  });
  app.delete('/api/assignments/:id',auth,roles('lecturer','admin'),async(req,res)=>{
    const assignment=await Assignment.findById(req.params.id);
    if(!assignment) {return res.status(404).json({error:'Assignment not found'});}
    const course=await Course.findById(assignment.course);
    if(!course) {return res.status(404).json({error:'Course not found'});}
    if(req.user.role==='lecturer'&&!isAssignedLecturer(course,String(req.user.id))) {
      return res.status(403).json({error:'Only an assigned lecturer can delete this assignment'});
    }
    await Submission.deleteMany({assignment:assignment.id});
    await assignment.deleteOne();
    socketServer()?.to(String(course.id)).emit('assignment:deleted',{id:assignment.id});
    res.status(204).end();
  });
  app.post('/api/assignments/:id/submissions',auth,roles('student'),async(req,res)=>{
    const a=await Assignment.findById(req.params.id);
    if(!a){return res.status(404).json({error:'Assignment not found'});}
    const c=await Course.findById(a.course);
    if(!c.students.some(s=>String(s)===req.user.id)){return res.status(403).json({error:'Enrol in this course before submitting'});}
    const text=typeof req.body.text==='string'?req.body.text.trim(): '';
    const fileUrl=typeof req.body.fileUrl==='string'?req.body.fileUrl.trim(): '';
    const parsedFile=req.body.file ? parseFile(req.body.file) : { value: undefined };
    if(parsedFile.error) { return res.status(400).json({error:parsedFile.error}); }
    if(!text&&!fileUrl&&!parsedFile.value){return res.status(400).json({error:'Provide text or a file URL, or upload a file, for your submission.'});}
    if(text.length>10000){return res.status(400).json({error:'Submission text must be 10,000 characters or fewer.'});}
    try{
      const s=await Submission.findOneAndUpdate(
        {assignment:a.id,student:req.user.id},
        {text,fileUrl,file:parsedFile.value,assignment:a.id,student:req.user.id,submittedAt:new Date()},
        {new:true,upsert:true,runValidators:true},
      );
      res.status(201).json(s);
    }catch{res.status(400).json({error:'Submission could not be saved'});}
  });
  app.get('/api/assignments/:id/my-submission',auth,roles('student'),async(req,res)=>{const a=await Assignment.findById(req.params.id);if(!a){return res.status(404).json({error:'Assignment not found'});}const c=await Course.findById(a.course);if(!c.students.some(s=>String(s)===req.user.id)){return res.status(403).json({error:'Course access denied'});}const s=await Submission.findOne({assignment:a.id,student:req.user.id});if(!s){return res.status(404).json({error:'No submission yet'});}res.json(s);});
  app.get('/api/assignments/:id/submissions',auth,roles('lecturer','admin'),async(req,res)=>{
    const assignment=await Assignment.findById(req.params.id);
    if(!assignment) {return res.status(404).json({error:'Assignment not found'});}
    const course=await Course.findById(assignment.course);
    if(!course) {return res.status(404).json({error:'Course not found'});}
    const filter={assignment:assignment.id};
    if(req.user.role==='lecturer') {
      if(!isAssignedLecturer(course,req.user.id)) {return res.status(403).json({error:'Not your course'});}
      await synchronizeCourseClasses(course);
      const group=getLecturerClass(course,req.user.id);
      filter.student={$in:group?.students||[]};
    }
    res.json(await Submission.find(filter).populate('student','name email'));
  });
  app.patch('/api/submissions/:id/grade',auth,roles('lecturer','admin'),async(req,res)=>{
    const submission=await Submission.findById(req.params.id).populate('assignment');
    if(!submission) {return res.status(404).json({error:'Submission not found'});}
    const course=await Course.findById(submission.assignment.course);
    if(!course) {return res.status(404).json({error:'Course not found'});}
    if(req.user.role==='lecturer') {
      if(!isAssignedLecturer(course,req.user.id)) {return res.status(403).json({error:'You can only grade students in your class'});}
      await synchronizeCourseClasses(course);
      const group=getLecturerClass(course,req.user.id);
      if(!group?.students.some(student=>idOf(student)===idOf(submission.student))) {
        return res.status(403).json({error:'You can only grade students in your class'});
      }
    }
    if(!Number.isFinite(Number(req.body.grade))||Number(req.body.grade)<0||Number(req.body.grade)>100){return res.status(400).json({error:'Grade must be from 0 to 100'});}
    submission.grade=req.body.grade;submission.feedback=req.body.feedback||'';await submission.save();res.json(submission);
  });
  app.get('/api/courses/:courseId/announcements',auth,courseAccess,async(req,res)=>res.json(await Announcement.find({course:req.course.id}).populate('author','name').sort({createdAt:-1})));
  app.post('/api/courses/:courseId/announcements',auth,roles('lecturer','admin'),courseAccess,async(req,res)=>{
    if(req.user.role==='lecturer'&&!isAssignedLecturer(req.course,req.user.id)){return res.status(403).json({error:'Only an assigned lecturer can post announcements'});}
    const title=typeof req.body.title==='string'?req.body.title.trim():'';
    const body=typeof req.body.body==='string'?req.body.body.trim():'';
    if(!title||title.length>160){return res.status(400).json({error:'Announcement title is required and must be 160 characters or fewer.'});}
    if(body.length>10000){return res.status(400).json({error:'Announcement text must be 10,000 characters or fewer.'});}
    const a=await Announcement.create({title,body,course:req.course.id,author:req.user.id});
    const populated=await a.populate('author','name');
    const activity=await ActivityLog.create({
      course:req.course.id,
      courseCode:req.course.code,
      courseTitle:req.course.title,
      actor:req.user.id,
      actorName:req.user.name,
      actorRole:req.user.role,
      action:'announcement.published',
      summary:`Posted announcement: ${title}`,
      announcementId:a.id,
    });
    socketServer()?.to(String(req.course.id)).emit('announcement:new',populated);
    socketServer()?.to(String(req.course.id)).emit('activity:new',activity);
    res.status(201).json(populated);
  });
  app.patch('/api/announcements/:id',auth,roles('lecturer','admin'),async(req,res)=>{
    const announcement=await Announcement.findById(req.params.id);
    if(!announcement){return res.status(404).json({error:'Announcement not found'});}
    const course=await Course.findById(announcement.course);
    if(!course){return res.status(404).json({error:'Course not found'});}
    if(req.user.role==='lecturer'&&(!isAssignedLecturer(course,req.user.id)||String(announcement.author)!==String(req.user.id))){
      return res.status(403).json({error:'Only the announcement author or an administrator can edit it'});
    }
    if(req.body.title!==undefined){
      if(typeof req.body.title!=='string'||!req.body.title.trim()||req.body.title.trim().length>160){return res.status(400).json({error:'Announcement title is required and must be 160 characters or fewer.'});}
      announcement.title=req.body.title.trim();
    }
    if(req.body.body!==undefined){
      if(typeof req.body.body!=='string'||req.body.body.trim().length>10000){return res.status(400).json({error:'Announcement text must be 10,000 characters or fewer.'});}
      announcement.body=req.body.body.trim();
    }
    await announcement.save();
    const populated=await announcement.populate('author','name');
    socketServer()?.to(String(course.id)).emit('announcement:updated',populated);
    res.json(populated);
  });
  app.delete('/api/announcements/:id',auth,roles('lecturer','admin'),async(req,res)=>{
    const announcement=await Announcement.findById(req.params.id);
    if(!announcement){return res.status(404).json({error:'Announcement not found'});}
    const course=await Course.findById(announcement.course);
    if(!course){return res.status(404).json({error:'Course not found'});}
    if(req.user.role==='lecturer'&&(!isAssignedLecturer(course,req.user.id)||String(announcement.author)!==String(req.user.id))){
      return res.status(403).json({error:'Only the announcement author or an administrator can delete it'});
    }
    await announcement.deleteOne();
    socketServer()?.to(String(course.id)).emit('announcement:deleted',{id:announcement.id});
    res.status(204).end();
  });
  app.get('/api/courses/:courseId/messages',auth,courseAccess,async(req,res)=>res.json(await Message.find({course:req.course.id}).populate('sender','name role').sort({createdAt:1}).limit(100)));
  app.post('/api/courses/:courseId/messages/topic',auth,roles('lecturer','admin'),courseAccess,async(req,res)=>{
    if(req.user.role==='lecturer'&&!isAssignedLecturer(req.course,req.user.id)){return res.status(403).json({error:'Only an assigned lecturer can post a chat topic'});}
    const text=typeof req.body.text==='string'?req.body.text.trim():'';
    if(!text||text.length>2000){return res.status(400).json({error:'Chat topic must be 1–2000 characters.'});}
    const message=await Message.create({course:req.course.id,sender:req.user.id,text,isTopic:true});
    const sender=await User.findById(req.user.id).select('name role');
    const result={...message.toObject(),sender};
    socketServer()?.to(String(req.course.id)).emit('chat:new',result);
    res.status(201).json(result);
  });
  app.patch('/api/messages/:id',auth,async(req,res)=>{
    const message=await Message.findById(req.params.id);
    if(!message){return res.status(404).json({error:'Chat message not found'});}
    const course=await Course.findById(message.course);
    if(!course){return res.status(404).json({error:'Course not found'});}
    const uid=String(req.user.id);
    if(req.user.role!=='admin'&&!(req.user.role==='lecturer'&&isAssignedLecturer(course,uid))&&!course.students?.some(student=>idOf(student)===uid)){
      return res.status(403).json({error:'Course access denied'});
    }
    const owns=String(message.sender)===uid;
    const within24=Date.now()-new Date(message.createdAt).getTime()<24*60*60*1000;
    const topicAllowed=(req.user.role==='admin'||req.user.role==='lecturer')&&message.isTopic;
    if(req.user.role!=='admin'){
      if(!topicAllowed&&!owns){return res.status(403).json({error:'You can only edit your own chat discussion'});}
      if(!topicAllowed&&!within24){return res.status(403).json({error:'Chat discussions can only be edited within 24 hours'});}
    }
    const text=typeof req.body.text==='string'?req.body.text.trim():'';
    if(!text||text.length>2000){return res.status(400).json({error:'Chat text must be 1–2000 characters.'});}
    message.text=text;
    await message.save();
    const sender=await User.findById(message.sender).select('name role');
    const result={...message.toObject(),sender};
    socketServer()?.to(String(course.id)).emit('chat:updated',result);
    res.json(result);
  });
  app.delete('/api/messages/:id',auth,async(req,res)=>{
    const message=await Message.findById(req.params.id);
    if(!message){return res.status(404).json({error:'Chat message not found'});}
    const course=await Course.findById(message.course);
    if(!course){return res.status(404).json({error:'Course not found'});}
    const uid=String(req.user.id);
    if(req.user.role!=='admin'&&!(req.user.role==='lecturer'&&isAssignedLecturer(course,uid))&&!course.students?.some(student=>idOf(student)===uid)){
      return res.status(403).json({error:'Course access denied'});
    }
    const owns=String(message.sender)===uid;
    const within24=Date.now()-new Date(message.createdAt).getTime()<24*60*60*1000;
    const topicAllowed=(req.user.role==='admin'||req.user.role==='lecturer')&&message.isTopic;
    if(req.user.role!=='admin'){
      if(!topicAllowed&&!owns){return res.status(403).json({error:'You can only delete your own chat discussion'});}
      if(!topicAllowed&&!within24){return res.status(403).json({error:'Chat discussions can only be deleted within 24 hours'});}
    }
    await message.deleteOne();
    socketServer()?.to(String(course.id)).emit('chat:deleted',{id:message.id});
    res.status(204).end();
  });
  app.get('/api/openapi.json',(req,res)=>res.json({
    openapi:'3.0.3',
    info:{title:'ILMARA API',version:'1.0.0'},
    servers:[{url:'/api'}],
    components:{securitySchemes:{bearerAuth:{type:'http',scheme:'bearer',bearerFormat:'JWT'}}},
    paths:{
      '/auth/register':{post:{summary:'Disabled; accounts are created by administrators'}},
      '/auth/login':{post:{summary:'Authenticate and receive JWT'}},
      '/activity':{get:{summary:'Get role-filtered campus activity and audit logs',security:[{bearerAuth:[]}]}},
      '/users/{id}/profile':{patch:{summary:'Update a user name and university email (administrator only)',security:[{bearerAuth:[]}]}},
      '/users/{id}/password':{patch:{summary:'Set a user password (administrator only)',security:[{bearerAuth:[]}]}},
      '/dashboard':{get:{summary:'Get role-filtered dashboard data',security:[{bearerAuth:[]}]}},
      '/courses':{get:{summary:'List role-visible courses'},post:{summary:'Create course',security:[{bearerAuth:[]}]}},
      '/courses/{id}':{patch:{summary:'Edit course and administrator class assignments',security:[{bearerAuth:[]}]},delete:{summary:'Delete course and related learning records',security:[{bearerAuth:[]}]}},
      '/timetable':{get:{summary:'Get role-specific weekly timetable',security:[{bearerAuth:[]}]},post:{summary:'Create administrator timetable entry',security:[{bearerAuth:[]}]}},
      '/timetable/{id}':{patch:{summary:'Edit administrator timetable entry',security:[{bearerAuth:[]}]},delete:{summary:'Delete administrator timetable entry',security:[{bearerAuth:[]}]}},
      '/courses/{courseId}/assignments':{get:{summary:'List course assignments'},post:{summary:'Publish assignment',security:[{bearerAuth:[]}]}},
      '/assignments/{id}/submissions':{post:{summary:'Submit assignment',security:[{bearerAuth:[]}]},get:{summary:'List submissions for grading',security:[{bearerAuth:[]}]}}
    }
  }));
  return app;
}
module.exports={createApp};
