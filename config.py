import os

class Config:
    # Flask configuration
    SECRET_KEY = os.environ.get('SECRET_KEY', 'smart_attendance_futuristic_secret_key_98765')
    
    # Base directory
    BASE_DIR = os.path.abspath(os.path.dirname(__file__))
    
    # Database configuration
    # To use MySQL instead of SQLite:
    # 1. Install mysqlclient: pip install mysqlclient (or pymysql: pip install PyMySQL)
    # 2. Change SQLALCHEMY_DATABASE_URI to: 'mysql+pymysql://username:password@localhost/attendance_db'
    SQLALCHEMY_DATABASE_URI = os.environ.get(
        'DATABASE_URL', 
        f'sqlite:///{os.path.join(BASE_DIR, "attendance.db")}'
    )
    SQLALCHEMY_TRACK_MODIFICATIONS = False

    # Google Apps Script Web App URL for syncing student/attendance data
    GOOGLE_SHEETS_WEBAPP_URL = os.environ.get(
        'GOOGLE_SHEETS_WEBAPP_URL',
        'https://script.google.com/macros/s/AKfycby4WafSeTXaNaN1rcF9-wgTSuFBoqrigb5Ef9mRuh8HmOGo65wYsn-9C8oWDGTsfp0-/exec'
    )
    
    # Face recognition directories
    FACE_DATA_FOLDER = os.path.join(BASE_DIR, 'f_data')
    UPLOAD_FOLDER = FACE_DATA_FOLDER
    MODEL_FOLDER = os.path.join(BASE_DIR, 'static', 'models')
    
    # Create directories if they do not exist
    os.makedirs(UPLOAD_FOLDER, exist_ok=True)
    os.makedirs(MODEL_FOLDER, exist_ok=True)
    
    # Face registration/recognition settings
    REQUIRED_FACES_COUNT = 15
    LBPH_CONFIDENCE_THRESHOLD = 75.0  # LBPH confidence score limit (lower = more strict match)
