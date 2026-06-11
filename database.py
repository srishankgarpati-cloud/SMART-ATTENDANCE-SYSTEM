from flask_sqlalchemy import SQLAlchemy
from datetime import datetime

db = SQLAlchemy()

class Student(db.Model):
    __tablename__ = 'students'
    
    id = db.Column(db.Integer, primary_key=True)
    roll_number = db.Column(db.String(50), unique=True, nullable=False, index=True)
    name = db.Column(db.String(100), nullable=False)
    department = db.Column(db.String(100), nullable=False)
    email = db.Column(db.String(120), unique=True, nullable=False)
    mobile = db.Column(db.String(20), nullable=False)
    face_registered = db.Column(db.Boolean, default=False)
    face_descriptor = db.Column(db.Text, nullable=True)  # Store face embeddings as JSON text
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    
    # Cascade delete attendance records if a student is deleted
    attendances = db.relationship(
        'Attendance', 
        backref='student', 
        lazy=True, 
        cascade='all, delete-orphan'
    )

    def to_dict(self):
        return {
            'id': self.id,
            'roll_number': self.roll_number,
            'name': self.name,
            'department': self.department,
            'email': self.email,
            'mobile': self.mobile,
            'face_registered': self.face_registered,
            'created_at': self.created_at.strftime('%Y-%m-%d %H:%M:%S')
        }

class Attendance(db.Model):
    __tablename__ = 'attendance'
    
    id = db.Column(db.Integer, primary_key=True)
    student_id = db.Column(db.Integer, db.ForeignKey('students.id', ondelete='CASCADE'), nullable=False)
    timestamp = db.Column(db.DateTime, default=datetime.utcnow, nullable=False)
    status = db.Column(db.String(20), default='Present', nullable=False)  # Present, Late, etc.
    method = db.Column(db.String(30), default='Face Recognition', nullable=False)  # Face Recognition, Manual

    def to_dict(self):
        return {
            'id': self.id,
            'student_id': self.student_id,
            'roll_number': self.student.roll_number if self.student else 'Unknown',
            'name': self.student.name if self.student else 'Unknown',
            'department': self.student.department if self.student else 'Unknown',
            'timestamp': self.timestamp.strftime('%Y-%m-%d %H:%M:%S'),
            'time': self.timestamp.strftime('%I:%M %p'),
            'date': self.timestamp.strftime('%Y-%m-%d'),
            'status': self.status,
            'method': self.method
        }
