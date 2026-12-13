import { Student, ClassPackage, SchoolConfig, TimetableRow, Directive, AttendanceRecord } from '../types';
import { getSupabaseClient } from './supabase';
import { calculateTotals } from './gradeCalculator';

const STORAGE_KEYS = {
  CONFIG: 'diyala_school_config',
  PACKAGES: 'diyala_class_packages',
  STUDENTS: 'diyala_students_records',
  SCHEDULE: 'diyala_weekly_schedule',
  ATTENDANCE: 'diyala_daily_attendance',
  DIRECTIVES: 'diyala_school_directives',
  TEACHER_NAME: 'diyala_teacher_name'
};

export const StorageService = {
  // Config
  getConfig(): SchoolConfig {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.CONFIG);
      if (raw) return JSON.parse(raw);
    } catch (_) {}
    return {
      schoolId: 'school_01',
      schoolName: 'مدرسة نموذجية',
      pairingCode: '112233',
      isActivated: false,
      role: 'teacher',
      isCloudSyncEnabled: true
    };
  },

  saveConfig(config: SchoolConfig): void {
    localStorage.setItem(STORAGE_KEYS.CONFIG, JSON.stringify(config));
    if (config.schoolId) localStorage.setItem('diyala_school_id', config.schoolId);
    if (config.pairingCode) localStorage.setItem('diyala_pairing_code', config.pairingCode);
  },

  // Teacher Name
  getTeacherName(): string {
    return localStorage.getItem(STORAGE_KEYS.TEACHER_NAME) || 'أستاذ المادة';
  },

  setTeacherName(name: string): void {
    localStorage.setItem(STORAGE_KEYS.TEACHER_NAME, name.trim());
  },

  // Class Packages (الشعب والمواد المسندة)
  getPackages(): ClassPackage[] {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.PACKAGES);
      if (raw) return JSON.parse(raw);
    } catch (_) {}
    return [
      { id: 'pkg-1', grade: 'الأول المتوسط', section: 'أ', subject: 'الرياضيات', studentsCount: 0 },
      { id: 'pkg-2', grade: 'الأول المتوسط', section: 'ب', subject: 'الرياضيات', studentsCount: 0 }
    ];
  },

  savePackages(packages: ClassPackage[]): void {
    localStorage.setItem(STORAGE_KEYS.PACKAGES, JSON.stringify(packages));
  },

  addPackage(pkg: ClassPackage): void {
    const list = this.getPackages();
    const exists = list.some(p => p.grade === pkg.grade && p.section === pkg.section && p.subject === pkg.subject);
    if (!exists) {
      list.push(pkg);
      this.savePackages(list);
    }
  },

  deletePackage(pkgId: string): void {
    const list = this.getPackages().filter(p => p.id !== pkgId);
    this.savePackages(list);
  },

  updatePackage(pkg: ClassPackage): void {
    const list = this.getPackages().map(p => p.id === pkg.id ? pkg : p);
    this.savePackages(list);
  },

  // Students & Grades (الطلاب والدرجات)
  getStudents(grade?: string, section?: string, subject?: string): Student[] {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.STUDENTS);
      let all: Student[] = raw ? JSON.parse(raw) : [];
      if (grade && section && subject) {
        return all.filter(s => s.currentGrade === grade && s.section === section && s.subject === subject);
      }
      return all;
    } catch (_) {
      return [];
    }
  },

  saveStudents(students: Student[]): void {
    localStorage.setItem(STORAGE_KEYS.STUDENTS, JSON.stringify(students));
  },

  updateStudentMarks(studentId: string, updatedMarks: any): void {
    const all = this.getStudents();
    const idx = all.findIndex(s => s.id === studentId);
    if (idx > -1) {
      all[idx].marks = calculateTotals(updatedMarks, all[idx].subject);
      this.saveStudents(all);
    }
  },

  // Cloud Synchronization with Supabase
  async syncRosterFromCloud(grade: string, section: string, subject: string): Promise<{ success: boolean; count: number; message: string }> {
    const config = this.getConfig();
    const schoolId = config.schoolId || 'school_01';
    const client = getSupabaseClient(schoolId);

    const normalizeAr = (str: string) =>
      (str || '')
        .trim()
        .replace(/[أإآ]/g, 'ا')
        .replace(/ة/g, 'ه')
        .replace(/ى/g, 'ي')
        .replace(/^(الصف|صف)\s+/g, '')
        .replace(/(^|\s)ال/g, '$1')
        .replace(/\s+/g, '');

    const stdGrade = (g: string) => {
      const s = (g || '').trim().replace(/^(الصف|صف)\s+/g, '').trim();
      const lower = s.replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي');
      let base = 'الأول';
      if (lower.includes('سادس') || lower.includes('6') || lower.includes('٦')) base = 'السادس';
      else if (lower.includes('خامس') || lower.includes('5') || lower.includes('٥')) base = 'الخامس';
      else if (lower.includes('رابع') || lower.includes('4') || lower.includes('٤')) base = 'الرابع';
      else if (lower.includes('ثالث') || lower.includes('3') || lower.includes('٣')) base = 'الثالث';
      else if (lower.includes('ثاني') || lower.includes('2') || lower.includes('٢')) base = 'الثاني';
      else if (lower.includes('اول') || lower.includes('1') || lower.includes('١')) base = 'الأول';

      let branch = '';
      if (lower.includes('احيائي')) branch = 'الأحيائي';
      else if (lower.includes('تطبيقي')) branch = 'التطبيقي';
      else if (lower.includes('علمي')) branch = 'العلمي';
      else if (lower.includes('ادبي')) branch = 'الأدبي';
      else if (lower.includes('مهني')) branch = 'المهني';
      else if (lower.includes('صناعي')) branch = 'الصناعي';
      else if (lower.includes('تجاري')) branch = 'التجاري';
      else if (lower.includes('اعدادي') || lower.includes('ثانوي')) branch = 'الإعدادي';
      else if (lower.includes('ابتدائي')) branch = 'الابتدائي';
      else if (lower.includes('متوسط') || base === 'الأول' || base === 'الثاني' || base === 'الثالث') branch = 'المتوسط';
      else if (base === 'الرابع' || base === 'الخامس' || base === 'السادس') branch = 'الإعدادي';
      return branch ? `${base} ${branch}` : `${base} المتوسط`;
    };

    const stdSection = (sec: string) => {
      let clean = (sec || '').trim()
        .replace(/^[\[\(\{\<"'\s]+|[\]\)\}\>"'\s]+$/g, '')
        .replace(/^(شعبة|الشعبة|ش|الفرع|فرع|رمز|مجموعة)\s*[:\-\/\\]?\s*/i, '')
        .trim();
      const l = clean.toLowerCase();
      if (clean === 'ا' || clean === 'أ' || clean === 'إ' || clean === 'آ' || l === 'a' || l === '1' || clean === '١') return 'أ';
      if (clean === 'ب' || l === 'b' || l === '2' || clean === '٢') return 'ب';
      if (clean === 'ج' || l === 'c' || l === '3' || clean === '٣') return 'ج';
      if (clean === 'د' || l === 'd' || l === '4' || clean === '٤') return 'د';
      if (clean === 'ه' || clean === 'هـ' || l === 'e' || l === '5' || clean === '٥') return 'هـ';
      if (clean === 'و' || l === 'f' || l === '6' || clean === '٦') return 'و';
      if (clean === 'ز' || l === 'z' || l === '7' || clean === '٧') return 'ز';
      if (clean === 'ح' || l === 'h' || l === '8' || clean === '٨') return 'ح';
      if (clean === 'ط' || l === '9' || clean === '٩') return 'ط';
      if (clean === 'ي' || l === '10' || clean === '١٠') return 'ي';
      return clean || 'أ';
    };

    try {
      // 1. Fetch ALL students for this school paginated (bypasses Supabase 1,000-row cap)
      const PAGE_SIZE = 1000;
      const allSchoolStudents: any[] = [];
      let from = 0;
      while (true) {
        const { data: page, error: stdError } = await client
          .from('students')
          .select('*')
          .eq('school_id', schoolId)
          .order('record_number', { ascending: true })
          .order('id', { ascending: true })
          .range(from, from + PAGE_SIZE - 1);

        if (stdError) throw stdError;
        if (!page || page.length === 0) break;
        allSchoolStudents.push(...page);
        if (page.length < PAGE_SIZE) break;
        from += PAGE_SIZE;
      }

      const targetGradeStd = stdGrade(grade);
      const targetSecStd = stdSection(section);

      const seenRecs = new Set<string>();
      const cloudStudents = allSchoolStudents.filter(cs => {
        if (stdGrade(cs.current_grade || '') !== targetGradeStd) return false;
        if (stdSection(cs.section || '') !== targetSecStd) return false;
        const rec = String(cs.record_number || '').trim();
        const key = rec ? `REC:${rec}` : `ID:${cs.id || normalizeAr(cs.full_name || '')}`;
        if (seenRecs.has(key)) return false;
        seenRecs.add(key);
        return true;
      });

      if (cloudStudents.length === 0) {
        return { success: false, count: 0, message: 'لم يتم العثور على طلاب مسجلين في السحابة لهذه الشعبة.' };
      }

      // 2. Fetch existing grades for this subject
      const { data: cloudGrades } = await client
        .from('grades')
        .select('*')
        .eq('school_id', schoolId)
        .eq('grade', targetGradeStd)
        .eq('section', targetSecStd)
        .eq('subject', subject);

      const gradesMap = new Map<string, any>();
      if (cloudGrades) {
        cloudGrades.forEach(g => gradesMap.set(String(g.student_record_number || '').trim(), g.marks));
      }

      const existingClassStudents = this.getStudents(grade, section, subject);
      const localMarksByRec = new Map<string, any>();
      existingClassStudents.forEach(s => {
        if (s.recordNumber) localMarksByRec.set(String(s.recordNumber).trim(), s.marks);
      });

      // 3. Map into local students list (1-to-1 with Desktop, preserving local marks)
      const mappedStudents: Student[] = cloudStudents
        .map(cs => {
          const rec = String(cs.record_number || '').trim();
          const existingMark = gradesMap.get(rec) || localMarksByRec.get(rec);
          const marks = existingMark ? calculateTotals(existingMark, subject) : calculateTotals({
            m1Daily: [0, 0, 0, 0], m1Written: 0, m1MonthAvg: 0,
            m2Daily: [0, 0, 0, 0], m2Written: 0, m2MonthAvg: 0,
            firstTermAvg: 0, midtermOral: [0], midtermScore: 0, midtermTotal: 0, midtermFinalGrade: 0,
            m3Daily: [0, 0, 0, 0], m3Written: 0, m3MonthAvg: 0,
            m4Daily: [0, 0, 0, 0], m4Written: 0, m4MonthAvg: 0,
            secondTermAvg: 0, annualPursuit: 0, finalOral: [0], finalWrittenD1: 0,
            finalExamTotal: 0
          }, subject);

          const partsName = [cs.first_name, cs.second_name, cs.third_name, cs.fourth_name].filter(Boolean).join(' ').trim();
          const storedFull = (cs.full_name || '').trim();
          const fullName = (partsName.split(/\s+/).length > storedFull.split(/\s+/).length ? partsName : storedFull) || partsName || 'طالب';

          return {
            id: `std_${rec}_${subject}`,
            recordNumber: rec,
            fullName,
            currentGrade: grade,
            section: section,
            subject: subject,
            marks: marks,
            status: cs.status || 'مستمر'
          };
        })
        .sort((a, b) => a.fullName.localeCompare(b.fullName, 'ar'));

      // Merge with local storage
      const existingAll = this.getStudents();
      const filtered = existingAll.filter(s => !(s.currentGrade === grade && s.section === section && s.subject === subject));
      const merged = [...filtered, ...mappedStudents];
      this.saveStudents(merged);

      // Update package count
      const pkgs = this.getPackages();
      const pIdx = pkgs.findIndex(p => p.grade === grade && p.section === section && p.subject === subject);
      if (pIdx > -1) {
        pkgs[pIdx].studentsCount = mappedStudents.length;
        this.savePackages(pkgs);
      }

      return {
        success: true,
        count: mappedStudents.length,
        message: `تم تنزيل ومزامنة (${mappedStudents.length}) طالباً بنجاح من السحابة ☁️✓`
      };
    } catch (err: any) {
      return {
        success: false,
        count: 0,
        message: `تعذر الاتصال بالسحابة: ${err.message || 'خطأ غير متوقع'}`
      };
    }
  },

  async uploadGradesToCloud(grade: string, section: string, subject: string): Promise<{ success: boolean; message: string }> {
    const config = this.getConfig();
    const schoolId = config.schoolId || 'school_01';
    const client = getSupabaseClient(schoolId);
    const students = this.getStudents(grade, section, subject);

    if (students.length === 0) {
      return { success: false, message: 'لا يوجد طلاب لرفع درجاتهم.' };
    }

    try {
      const payload = students.map(s => ({
        school_id: schoolId,
        student_record_number: s.recordNumber,
        subject: subject,
        grade: grade,
        section: section,
        marks: s.marks,
        updated_at: new Date().toISOString()
      }));

      const { error } = await client
        .from('grades')
        .upsert(payload, { onConflict: 'school_id,student_record_number,subject' });

      if (error) throw error;

      return {
        success: true,
        message: `تم رفع وتأمين درجات (${students.length}) طالباً في السحابة بنجاح! ☁️✓`
      };
    } catch (err: any) {
      return {
        success: false,
        message: `فشل رفع الدرجات: ${err.message || 'خطأ غير معروف'}`
      };
    }
  }
};
