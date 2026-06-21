import requests
from app import app
from database import db, Student, Attendance

APPS_SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbx78SiBEVQhQBquDSL3J_zVcT1LJ-iSIQgeCN1uGy4t1ogON68UVoMZHVeP3Gd_nUDX/exec'


def post(action, payload):
    response = requests.post(APPS_SCRIPT_URL, json={'action': action, **payload}, timeout=60)
    response.raise_for_status()
    return response.json()


with app.app_context():
    students = Student.query.order_by(Student.id.asc()).all()
    attendance = Attendance.query.order_by(Attendance.id.asc()).all()

    print(f'Migrating {len(students)} students and {len(attendance)} attendance logs...')

    for student in students:
        post('student_register', {
            'roll_number': student.roll_number,
            'name': student.name,
            'department': student.department,
            'email': student.email,
            'mobile': student.mobile,
            'face_registered': bool(student.face_registered),
            'created_at': student.created_at.isoformat() if student.created_at else None,
        })

    for log in attendance:
        post('attendance_mark', {
            'student_id': log.student_id,
            'roll_number': log.student.roll_number if log.student else '',
            'name': log.student.name if log.student else '',
            'department': log.student.department if log.student else '',
            'timestamp': log.timestamp.isoformat() if log.timestamp else None,
            'status': log.status,
            'method': log.method,
        })

    print('Migration completed.')
