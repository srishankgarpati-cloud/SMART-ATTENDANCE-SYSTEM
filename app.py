import os
import json
import base64
import csv
import shutil
from datetime import datetime, date, timedelta
from flask import Flask, render_template, request, jsonify, send_file, redirect, url_for
from config import Config
from database import db, Student, Attendance
from io import StringIO

app = Flask(__name__)
app.config.from_object(Config)

# Initialize database
db.init_app(app)

# Create tables and directories
with app.app_context():
    db.create_all()

# --- Page Routes ---

@app.route('/')
def dashboard():
    """Renders the dashboard with analytics."""
    today = date.today()
    
    # KPIs
    total_students = Student.query.count()
    registered_faces = Student.query.filter_by(face_registered=True).count()
    
    # Count unique student attendances today
    today_start = datetime.combine(today, datetime.min.time())
    today_end = datetime.combine(today, datetime.max.time())
    
    attendance_today = Attendance.query.filter(
        Attendance.timestamp >= today_start,
        Attendance.timestamp <= today_end
    ).group_by(Attendance.student_id).count()
    
    attendance_rate = (attendance_today / total_students * 100) if total_students > 0 else 0.0
    
    # Recent logs (last 8)
    recent_logs = Attendance.query.order_by(Attendance.timestamp.desc()).limit(8).all()
    
    # Chart Data 1: Attendance over past 7 days
    chart_dates = []
    chart_rates = []
    for i in range(6, -1, -1):
        day = today - timedelta(days=i)
        d_start = datetime.combine(day, datetime.min.time())
        d_end = datetime.combine(day, datetime.max.time())
        
        att_count = Attendance.query.filter(
            Attendance.timestamp >= d_start,
            Attendance.timestamp <= d_end
        ).group_by(Attendance.student_id).count()
        
        rate = (att_count / total_students * 100) if total_students > 0 else 0.0
        chart_dates.append(day.strftime('%b %d'))
        chart_rates.append(round(rate, 1))
        
    # Chart Data 2: Department Breakdown (Students Count & Attendance Count today)
    depts = [r[0] for r in db.session.query(Student.department).distinct().all() if r[0]]
    dept_labels = depts if depts else ["No Departments"]
    dept_student_counts = []
    dept_present_counts = []
    
    for dept in dept_labels:
        # Total in dept
        tot = Student.query.filter_by(department=dept).count()
        dept_student_counts.append(tot)
        
        # Present in dept today
        pres = Attendance.query.join(Student).filter(
            Student.department == dept,
            Attendance.timestamp >= today_start,
            Attendance.timestamp <= today_end
        ).group_by(Attendance.student_id).count()
        dept_present_counts.append(pres)
        
    return render_template(
        'dashboard.html',
        total_students=total_students,
        registered_faces=registered_faces,
        attendance_today=attendance_today,
        attendance_rate=round(attendance_rate, 1),
        recent_logs=recent_logs,
        chart_dates=chart_dates,
        chart_rates=chart_rates,
        dept_labels=dept_labels,
        dept_student_counts=dept_student_counts,
        dept_present_counts=dept_present_counts
    )

@app.route('/register')
def register_page():
    return render_template('register.html')

@app.route('/attendance')
def attendance_page():
    return render_template('attendance.html')

@app.route('/students')
def students_page():
    students = Student.query.order_by(Student.roll_number.asc()).all()
    departments = [r[0] for r in db.session.query(Student.department).distinct().all() if r[0]]
    return render_template('students.html', students=students, departments=departments)

@app.route('/reports')
def reports_page():
    departments = [r[0] for r in db.session.query(Student.department).distinct().all() if r[0]]
    return render_template('reports.html', departments=departments)

# --- API Endpoints ---

@app.route('/api/students', methods=['POST'])
def api_register_student():
    """Saves student textual registration data."""
    try:
        data = request.get_json()
        if not data:
            return jsonify({'success': False, 'message': 'No data provided'}), 400
            
        roll_number = data.get('roll_number', '').strip().upper()
        name = data.get('name', '').strip()
        department = data.get('department', '').strip()
        email = data.get('email', '').strip()
        mobile = data.get('mobile', '').strip()
        
        if not (roll_number and name and department and email and mobile):
            return jsonify({'success': False, 'message': 'All fields are required'}), 400
            
        # Check unique constraints
        if Student.query.filter_by(roll_number=roll_number).first():
            return jsonify({'success': False, 'message': f'Roll number {roll_number} is already registered'}), 400
            
        if Student.query.filter_by(email=email).first():
            return jsonify({'success': False, 'message': f'Email {email} is already registered'}), 400
            
        student = Student(
            roll_number=roll_number,
            name=name,
            department=department,
            email=email,
            mobile=mobile
        )
        db.session.add(student)
        db.session.commit()
        
        return jsonify({
            'success': True,
            'message': 'Student details saved successfully.',
            'student_id': student.id
        })
    except Exception as e:
        db.session.rollback()
        return jsonify({'success': False, 'message': f'Server Error: {str(e)}'}), 500

@app.route('/api/register_face', methods=['POST'])
def api_register_face():
    """Saves profile image and 128-dimensional face-descriptor values."""
    try:
        data = request.get_json()
        student_id = data.get('student_id')
        descriptor = data.get('descriptor') # Expecting array of 128 floats
        profile_image_base64 = data.get('profile_image') # base64 string
        
        if not student_id or not descriptor:
            return jsonify({'success': False, 'message': 'Missing descriptor data'}), 400
            
        student = Student.query.get(student_id)
        if not student:
            return jsonify({'success': False, 'message': 'Student not found'}), 404
            
        # Save profile image file if provided
        if profile_image_base64:
            if ',' in profile_image_base64:
                profile_image_base64 = profile_image_base64.split(',')[1]
                
            student_upload_dir = os.path.join(Config.UPLOAD_FOLDER, str(student.id))
            os.makedirs(student_upload_dir, exist_ok=True)
            
            filepath = os.path.join(student_upload_dir, "profile.jpg")
            with open(filepath, 'wb') as f:
                f.write(base64.b64decode(profile_image_base64))
                
        # Update database descriptors
        student.face_descriptor = json.dumps(descriptor)
        student.face_registered = True
        db.session.commit()
        
        return jsonify({
            'success': True,
            'message': 'Face descriptor registered successfully.'
        })
    except Exception as e:
        db.session.rollback()
        return jsonify({'success': False, 'message': f'Server Error: {str(e)}'}), 500

@app.route('/api/students_descriptors', methods=['GET'])
def api_students_descriptors():
    """Returns all registered student descriptors for client-side comparison."""
    try:
        students = Student.query.filter_by(face_registered=True).all()
        data = []
        for s in students:
            if s.face_descriptor:
                data.append({
                    'id': s.id,
                    'name': s.name,
                    'roll_number': s.roll_number,
                    'department': s.department,
                    'descriptor': json.loads(s.face_descriptor)
                })
        return jsonify(data)
    except Exception as e:
        return jsonify({'success': False, 'message': f'Error loading descriptors: {str(e)}'}), 500

@app.route('/api/mark_attendance', methods=['POST'])
def api_mark_attendance():
    """Logs check-in marks for verified students."""
    try:
        data = request.get_json()
        student_id = data.get('student_id')
        method = data.get('method', 'Face Recognition')
        
        if not student_id:
            return jsonify({'success': False, 'message': 'Student ID is required'}), 400
            
        student = Student.query.get(student_id)
        if not student:
            return jsonify({'success': False, 'message': 'Student not found'}), 404
            
        today = date.today()
        today_start = datetime.combine(today, datetime.min.time())
        today_end = datetime.combine(today, datetime.max.time())
        
        # Check if already marked today
        existing = Attendance.query.filter(
            Attendance.student_id == student.id,
            Attendance.timestamp >= today_start,
            Attendance.timestamp <= today_end
        ).first()
        
        formatted_time = datetime.now().strftime('%I:%M %p')
        
        if existing:
            return jsonify({
                'success': True,
                'already_marked': True,
                'name': student.name,
                'roll_number': student.roll_number,
                'department': student.department,
                'time': existing.timestamp.strftime('%I:%M %p')
            })
            
        new_log = Attendance(
            student_id=student.id,
            timestamp=datetime.now(),
            status='Present',
            method=method
        )
        db.session.add(new_log)
        db.session.commit()
        
        return jsonify({
            'success': True,
            'already_marked': False,
            'name': student.name,
            'roll_number': student.roll_number,
            'department': student.department,
            'time': formatted_time
        })
    except Exception as e:
        db.session.rollback()
        return jsonify({'success': False, 'message': f'Server Error: {str(e)}'}), 500

@app.route('/api/attendance/manual', methods=['POST'])
def api_manual_attendance():
    """Manual fallback attendance marker."""
    try:
        data = request.get_json()
        roll_number = data.get('roll_number', '').strip().upper()
        
        if not roll_number:
            return jsonify({'success': False, 'message': 'Roll Number is required'}), 400
            
        student = Student.query.filter_by(roll_number=roll_number).first()
        if not student:
            return jsonify({'success': False, 'message': 'Student roll number not found'}), 404
            
        today = date.today()
        today_start = datetime.combine(today, datetime.min.time())
        today_end = datetime.combine(today, datetime.max.time())
        
        existing = Attendance.query.filter(
            Attendance.student_id == student.id,
            Attendance.timestamp >= today_start,
            Attendance.timestamp <= today_end
        ).first()
        
        if existing:
            return jsonify({
                'success': True,
                'already_marked': True,
                'message': f'Attendance already marked today for {student.name}.'
            })
            
        new_log = Attendance(
            student_id=student.id,
            timestamp=datetime.now(),
            status='Present',
            method='Manual Entry'
        )
        db.session.add(new_log)
        db.session.commit()
        
        return jsonify({
            'success': True,
            'already_marked': False,
            'message': f'Attendance marked manually for {student.name}.',
            'log': {
                'name': student.name,
                'roll_number': student.roll_number,
                'department': student.department,
                'time': new_log.timestamp.strftime('%I:%M %p')
            }
        })
    except Exception as e:
        db.session.rollback()
        return jsonify({'success': False, 'message': f'Server Error: {str(e)}'}), 500

@app.route('/api/students/delete/<int:student_id>', methods=['POST', 'DELETE'])
def api_delete_student(student_id):
    """Deletes a student, their DB records, and their facial registration photos."""
    try:
        student = Student.query.get(student_id)
        if not student:
            return jsonify({'success': False, 'message': 'Student not found'}), 404
            
        # Delete image files
        student_dir = os.path.join(Config.UPLOAD_FOLDER, str(student.id))
        if os.path.exists(student_dir):
            shutil.rmtree(student_dir)
            
        db.session.delete(student)
        db.session.commit()
        
        return jsonify({'success': True, 'message': f'Student {student.name} deleted successfully.'})
    except Exception as e:
        db.session.rollback()
        return jsonify({'success': False, 'message': f'Error: {str(e)}'}), 500

@app.route('/api/reports/query')
def api_query_reports():
    """Queries and returns attendance logs based on filters."""
    try:
        start_date_str = request.args.get('start_date')
        end_date_str = request.args.get('end_date')
        department = request.args.get('department')
        search_query = request.args.get('search')
        
        query = Attendance.query.join(Student)
        
        if start_date_str:
            start_date = datetime.strptime(start_date_str, '%Y-%m-%d')
            query = query.filter(Attendance.timestamp >= start_date)
            
        if end_date_str:
            end_date = datetime.strptime(end_date_str, '%Y-%m-%d') + timedelta(days=1)
            query = query.filter(Attendance.timestamp < end_date)
            
        if department and department != 'All':
            query = query.filter(Student.department == department)
            
        if search_query:
            search_pattern = f"%{search_query}%"
            query = query.filter(
                (Student.name.like(search_pattern)) | 
                (Student.roll_number.like(search_pattern))
            )
            
        records = query.order_by(Attendance.timestamp.desc()).all()
        return jsonify([r.to_dict() for r in records])
    except Exception as e:
        return jsonify({'success': False, 'message': f'Error fetching records: {str(e)}'}), 500

# --- Report Exports ---

@app.route('/api/export/excel')
def export_excel():
    """Generates and downloads filtered logs in CSV format, fully compatible with Excel."""
    try:
        start_date_str = request.args.get('start_date')
        end_date_str = request.args.get('end_date')
        department = request.args.get('department')
        search_query = request.args.get('search')
        
        query = Attendance.query.join(Student)
        
        if start_date_str:
            start_date = datetime.strptime(start_date_str, '%Y-%m-%d')
            query = query.filter(Attendance.timestamp >= start_date)
            
        if end_date_str:
            end_date = datetime.strptime(end_date_str, '%Y-%m-%d') + timedelta(days=1)
            query = query.filter(Attendance.timestamp < end_date)
            
        if department and department != 'All':
            query = query.filter(Student.department == department)
            
        if search_query:
            search_pattern = f"%{search_query}%"
            query = query.filter(
                (Student.name.like(search_pattern)) | 
                (Student.roll_number.like(search_pattern))
            )
            
        records = query.order_by(Attendance.timestamp.desc()).all()
        
        # Generate CSV buffer
        si = StringIO()
        cw = csv.writer(si)
        
        # Write headers
        cw.writerow(['Roll Number', 'Student Name', 'Department', 'Email', 'Mobile', 'Date', 'Time', 'Status', 'Method'])
        
        # Write rows
        for r in records:
            cw.writerow([
                r.student.roll_number,
                r.student.name,
                r.student.department,
                r.student.email,
                r.student.mobile,
                r.timestamp.strftime('%Y-%m-%d'),
                r.timestamp.strftime('%I:%M %p'),
                r.status,
                r.method
            ])
            
        output = BytesIO()
        output.write(si.getvalue().encode('utf-8'))
        output.seek(0)
        
        filename = f"attendance_report_{datetime.now().strftime('%Y%m%d_%H%M%S')}.csv"
        return send_file(
            output,
            mimetype="text/csv",
            as_attachment=True,
            download_name=filename
        )
    except Exception as e:
        return f"Error exporting report: {str(e)}", 500

# --- Runner ---

if __name__ == '__main__':
    app.run(debug=True, host='0.0.0.0', port=5000)
